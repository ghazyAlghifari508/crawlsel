"use client";
/** @registry name="aurora" type="block" title="Aurora" description="Cinematic Northern Lights vertical curtains over a starry midnight sky and soft alpine ridge silhouette, leaning smoothly toward the pointer. Includes Arctic, Violet, Solar and Ice palettes plus a lightweight CSS Fields variant." */

import { type CSSProperties, useEffect, useMemo, useRef } from "react";
import { useLive } from "~/components/ui/knowns/illustrations/use-in-view";
import {
  type AuroraColors,
  type AuroraPalette,
  type AuroraPointerState,
  type AuroraPointerTarget,
  type AuroraStar,
  type AuroraVariant,
  auroraFallbackGradient,
  createStars,
  evaluateCurtainColumn,
  type Rgb,
  resolveAuroraPalette,
  rgbCss,
  rgbNorm,
  ridgeYAt,
  stepPointerLean,
} from "./aurora-utils";
import { BackgroundFrame } from "./background-frame";
import { fitCanvas, resolveRgba } from "./bg-canvas";
import {
  type BackgroundProps,
  densityScale,
  intensityScale,
  speedScale,
  tokenColor,
  withAlpha,
} from "./bg-utils";

export type { AuroraPalette, AuroraVariant } from "./aurora-utils";

export interface AuroraProps extends Omit<BackgroundProps, "color"> {
  /** Visual style: "curtains" (default cinematic Northern Lights) or "fields" (lightweight CSS 3-blob wash). */
  variant?: AuroraVariant;
  /** Art-directed Northern Lights colour palette for the curtains variant. Default "arctic". */
  palette?: AuroraPalette;
  /** One to three colours (tokens, CSS variables or CSS colours). Tints curtains or fills CSS fields. */
  color?: string | string[];
  /** Soft silhouetted mountain horizon ridge in curtains mode. Default true. */
  ridge?: boolean;
  /** Deterministic night-sky starfield and subtle photographic film grain in curtains mode. Default true. */
  stars?: boolean;
  /** Curtains smoothly lean toward the pointer with spring-like damping. Off on touch and reduced motion. Default true. */
  interactive?: boolean;
  /** Deterministic seed for stars and curtain phase offsets. Default 19. */
  seed?: number;
}

const DEFAULT_FIELDS = ["var(--kn-accent, #6366f1)", "#0ea5e9", "#8b5cf6"];

const FIELDS_CSS = `
@keyframes knbg-aurora-a { 0% { transform: translate(-6%, -4%) rotate(0deg) scale(1); } 100% { transform: translate(8%, 6%) rotate(18deg) scale(1.12); } }
@keyframes knbg-aurora-b { 0% { transform: translate(6%, 4%) rotate(0deg) scale(1.05); } 100% { transform: translate(-8%, -5%) rotate(-14deg) scale(0.95); } }
@keyframes knbg-aurora-c { 0% { transform: translate(0, 6%) scale(0.95); } 100% { transform: translate(-4%, -8%) scale(1.1); } }
[data-kn-bg="aurora"] .kn-field { will-change: transform; animation: var(--kn-name) var(--knbg-dur) var(--kn-ease-inout, cubic-bezier(.65,0,.35,1)) infinite alternate; }
`;

/** Where each CSS field sits and drifts in the classic "fields" variant. */
const FIELDS = [
  { name: "knbg-aurora-a", left: "-10%", top: "-25%", w: "70%", h: "90%", dur: 26 },
  { name: "knbg-aurora-b", left: "40%", top: "-15%", w: "70%", h: "80%", dur: 32 },
  { name: "knbg-aurora-c", left: "10%", top: "30%", w: "80%", h: "80%", dur: 38 },
];

const VERT_SRC = `
attribute vec2 a_pos;
void main() {
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

const FRAG_SRC = `
precision highp float;

uniform vec2 u_res;
uniform float u_time;
uniform vec2 u_pointer;
uniform float u_lean;
uniform float u_energy;
uniform float u_density;
uniform float u_intensity;
uniform float u_ridge;
uniform float u_stars;
uniform float u_seed;
uniform vec3 u_skyTop;
uniform vec3 u_skyMid;
uniform vec3 u_skyHorizon;
uniform vec3 u_curtainLow;
uniform vec3 u_curtainMid;
uniform vec3 u_curtainHigh;
uniform vec3 u_ridgeTop;
uniform vec3 u_ridgeBottom;

float hash12(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * 0.1031);
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.x + p3.y) * p3.z);
}

vec2 hash22(vec2 p) {
  vec3 p3 = fract(vec3(p.xyx) * vec3(0.1031, 0.1030, 0.0973));
  p3 += dot(p3, p3.yzx + 33.33);
  return fract((p3.xx + p3.yz) * p3.zy);
}

float vnoise(vec2 p) {
  vec2 i = floor(p);
  vec2 f = fract(p);
  vec2 u = f * f * (3.0 - 2.0 * f);
  float a = hash12(i);
  float b = hash12(i + vec2(1.0, 0.0));
  float c = hash12(i + vec2(0.0, 1.0));
  float d = hash12(i + vec2(1.0, 1.0));
  return mix(mix(a, b, u.x), mix(c, d, u.x), u.y);
}

float ridgeY(float x) {
  float mainPeak = 0.132 * exp(-pow((x - 0.71) / 0.27, 2.0));
  float leftShoulder = 0.030 * exp(-pow((x - 0.03) / 0.16, 2.0));
  float undulation = 0.012 * sin(x * 6.8 + 0.65) + 0.006 * cos(x * 13.2 - 0.40);
  return 0.602 - mainPeak - leftShoulder + undulation;
}

vec3 curtainSheet(
  vec2 uv,
  float t,
  float phase,
  float yShift,
  float xScale,
  float rayScale,
  float speedMul,
  float gain
) {
  // Natural horizon arc matching the alpine contour (slightly higher above the right-center peak).
  float baseArc = 0.505 - 0.056 * exp(-pow((uv.x - 0.70) / 0.34, 2.0));
  float wave =
    0.026 * sin(uv.x * (3.8 + phase * 0.7) + t * 0.15 * speedMul + phase) +
    0.014 * cos(uv.x * (7.6 + phase * 1.1) - t * 0.11 * speedMul + phase * 1.7) +
    0.007 * sin(uv.x * 14.5 + t * 0.19 * speedMul - phase);

  float ptrFocus = u_energy * exp(-pow((uv.x - u_pointer.x) / 0.34, 2.0));
  float hemY = baseArc + yShift + wave - 0.024 * ptrFocus;

  float h = hemY - uv.y;
  float up = max(0.0, h);
  float leanCurve = up * (1.0 + 0.85 * up);

  // Global directional lean + subtle local magnetic pull toward pointer X as rays climb upward.
  float localPull = (u_pointer.x - uv.x) * exp(-pow((uv.x - u_pointer.x) / 0.42, 2.0)) * u_energy * 0.26;
  float sx = uv.x - (u_lean * 0.44 + localPull) * leanCurve;

  // Gentle 3D drapery warp so vertical folds billow softly instead of looking rigid.
  float drapeWarp = (vnoise(vec2(sx * 2.2 + t * 0.045 * speedMul + phase, uv.y * 0.45 + phase)) - 0.5) * 0.055;
  float rx = (sx + drapeWarp) * xScale * (0.85 + 0.28 * u_density);

  // Multi-octave horizontally compressed, vertically stretched noise = authentic vertical aurora light pillars.
  float broad = vnoise(vec2(rx * 1.9 + t * 0.07 * speedMul + phase * 3.1, uv.y * 0.28 - t * 0.025));
  float midRay = vnoise(vec2(rx * 5.2 - t * 0.11 * speedMul + phase * 5.7, uv.y * 0.48 + t * 0.045));
  float fineRay = vnoise(vec2(rx * 12.8 + t * 0.16 * speedMul + phase * 8.3, uv.y * 0.72 + t * 0.08));
  float microRay = vnoise(vec2(rx * 26.0 - t * 0.20 * speedMul + phase * 2.3, uv.y * 1.15 + t * 0.12));

  // Soft broad drapery envelope creates luminous clusters separated by dark misty valleys.
  float envelope = smoothstep(0.14, 0.88, vnoise(vec2(sx * 3.4 + phase * 2.2 + t * 0.04 * speedMul, phase * 0.5)));
  float rays = (0.30 * broad + 0.36 * midRay + 0.24 * fineRay + 0.10 * microRay);
  rays = pow(clamp(rays, 0.0, 1.0), 1.62) * (0.28 + 0.96 * envelope);

  // Ray height varies with ray brightness so bright pillars climb high into the midnight-plum zenith.
  // Both branches equal 1.0 at h = 0 for a completely seamless, silky lower hem.
  float rayHeight = rayScale * (0.52 + 0.86 * rays);
  float vert = h >= 0.0
    ? exp(-h / max(0.06, rayHeight))
    : exp(-pow(h / 0.095, 2.0));

  // Soft luminous lower curtain glow modulated strictly by vertical rays.
  float hemRibbon = exp(-pow((h - 0.025) / 0.095, 2.0)) * rays * 0.36;

  // Vertical spectral ramp: boreal emerald hem -> muted teal mid -> smoky plum-violet tips.
  float hNorm = clamp(up / max(0.16, rayHeight * 1.55), 0.0, 1.0);
  vec3 col = mix(u_curtainLow, u_curtainMid, smoothstep(0.04, 0.44, hNorm));
  col = mix(col, u_curtainHigh, smoothstep(0.32, 0.86, hNorm));

  // Subtle upward shimmer ripple along the curtain pillars.
  float shimmer = 0.92 + 0.08 * sin(uv.y * 12.0 - t * 0.85 * speedMul + rx * 2.4);
  float focusLift = 1.0 + 0.24 * ptrFocus;
  float total = (rays * vert * 1.24 + hemRibbon) * gain * shimmer * focusLift;

  // Whisper of plum-violet upper atmospheric veil above the brighter pillars.
  float upperVeil = smoothstep(0.20, 0.62, hNorm) * exp(-up / max(0.16, rayScale * 1.6)) * (0.22 + 0.78 * broad) * gain * 0.16;
  return col * total + u_curtainHigh * upperVeil;
}

float starLayer(vec2 p, float scale, float densityCut, float t, float seedOff) {
  vec2 g = p * scale;
  vec2 cell = floor(g);
  vec2 f = fract(g);
  vec2 rnd = hash22(cell + seedOff);
  if (rnd.x < densityCut) return 0.0;
  vec2 center = 0.18 + 0.64 * hash22(cell + seedOff + 19.7);
  float d = length(f - center);
  float bright = pow(hash12(cell + seedOff + 41.3), 3.6);
  float radius = mix(0.032, 0.088, bright);
  float dotVal = 1.0 - smoothstep(radius * 0.28, radius, d);
  float twinkle = 0.82 + 0.18 * sin(t * (0.7 + rnd.y * 1.6) + rnd.x * 40.0);
  return dotVal * (0.14 + 0.72 * bright) * twinkle;
}

void main() {
  vec2 uv = vec2(gl_FragCoord.x / u_res.x, 1.0 - gl_FragCoord.y / u_res.y);
  float aspect = u_res.x / max(1.0, u_res.y);

  // 1. Deep midnight-violet night sky with subtle smoky plum zenith haze.
  vec3 sky = mix(u_skyTop, u_skyMid, smoothstep(0.0, 0.34, uv.y));
  sky = mix(sky, u_skyHorizon, smoothstep(0.30, 0.58, uv.y));
  sky = mix(sky, u_skyTop * 0.85, smoothstep(0.58, 1.0, uv.y));

  float zenithHaze = exp(-pow((uv.y - 0.16) / 0.22, 2.0));
  sky += (u_skyMid * 0.20 + u_curtainHigh * 0.05) * zenithHaze;

  // 2. Layered Northern Lights vertical curtains.
  float t = u_time;
  float sd = u_seed * 0.37;
  vec3 aurora = vec3(0.0);
  aurora += curtainSheet(uv, t, 0.6 + sd, -0.060, 2.4, 0.38, 0.72, 0.48);
  aurora += curtainSheet(uv, t, 2.3 + sd, -0.014, 3.2, 0.34, 0.94, 0.74);
  aurora += curtainSheet(uv, t, 4.1 + sd,  0.018, 4.0, 0.27, 1.15, 0.64);
  aurora += curtainSheet(uv, t, 5.7 + sd,  0.036, 5.2, 0.20, 1.32, 0.42);

  // Soft diffused horizon mist illuminated by the aurora base.
  float hemArc = 0.505 - 0.056 * exp(-pow((uv.x - 0.70) / 0.34, 2.0));
  float mist = exp(-pow((uv.y - (hemArc - 0.02)) / 0.13, 2.0));
  aurora += mix(u_curtainMid, u_curtainLow, 0.30) * mist * 0.17;

  // Without the alpine ridge, softly taper the lower sky so full-height cards stay serene at bottom.
  if (u_ridge < 0.5) {
    aurora *= 1.0 - smoothstep(0.62, 0.96, uv.y) * 0.65;
  }

  aurora *= u_intensity;

  // Soft filmic knee so overlapping curtains feel luminous and photographic, never harsh neon.
  vec3 col = sky + aurora * 0.78;
  col = col / (vec3(1.0) + col * 0.28);

  // 3. Delicate starfield (dimmed softly behind bright curtains).
  if (u_stars > 0.5) {
    vec2 sp = vec2(uv.x * aspect, uv.y);
    float sDensity = clamp(0.84 - 0.06 * u_density, 0.66, 0.90);
    float st = 0.0;
    st += starLayer(sp, 34.0, sDensity, t, u_seed + 1.0);
    st += starLayer(sp, 62.0, sDensity + 0.04, t, u_seed + 17.0) * 0.72;
    float auroraLum = dot(aurora, vec3(0.299, 0.587, 0.114));
    float skyFade = 1.0 - smoothstep(0.62, 0.95, uv.y);
    float starVis = st * (1.0 - clamp(auroraLum * 1.15, 0.0, 0.80)) * skyFade;
    vec3 starColor = mix(vec3(0.84, 0.90, 1.0), vec3(1.0, 0.96, 0.90), hash12(floor(sp * 34.0)));
    col += starColor * starVis * 0.82;
  }

  // 4. Softly feathered dark alpine ridge silhouette.
  if (u_ridge > 0.5) {
    float ry = ridgeY(uv.x);
    float ridgeMask = smoothstep(ry - 0.024, ry + 0.030, uv.y);
    float depthT = smoothstep(ry, 1.0, uv.y);
    vec3 ridgeCol = mix(u_ridgeTop, u_ridgeBottom, depthT);
    // Faint crest depth shadow just below the feathered skyline.
    float crestShadow = exp(-pow((uv.y - (ry + 0.045)) / 0.06, 2.0));
    ridgeCol *= (1.0 - 0.18 * crestShadow);
    // Whisper of ambient boreal bounce right along the misty ridge top.
    float rimGlow = exp(-pow((uv.y - ry) / 0.022, 2.0)) * 0.035 * u_intensity;
    ridgeCol += u_curtainLow * rimGlow;
    col = mix(col, ridgeCol, ridgeMask);
  }

  // 5. Fine static photographic sensor grain + anti-banding dither.
  float grain = hash12(floor(gl_FragCoord.xy) + u_seed * 13.0) - 0.5;
  float grainAmp = u_stars > 0.5 ? 0.028 : 0.007;
  col += vec3(grain * grainAmp);

  gl_FragColor = vec4(clamp(col, 0.0, 1.0), 1.0);
}
`;

interface GlRenderer {
  gl: WebGLRenderingContext;
  program: WebGLProgram;
  buffer: WebGLBuffer;
  loc: Record<string, WebGLUniformLocation | null>;
  destroy: () => void;
}

function createGlRenderer(cv: HTMLCanvasElement): GlRenderer | null {
  const opts: WebGLContextAttributes = {
    alpha: false,
    antialias: false,
    depth: false,
    stencil: false,
    powerPreference: "default",
    preserveDrawingBuffer: false,
  };
  let gl: WebGLRenderingContext | null = null;
  try {
    gl = cv.getContext("webgl2", opts) ?? cv.getContext("webgl", opts);
  } catch {
    return null;
  }
  if (!gl) return null;
  const context = gl;

  const compile = (type: number, src: string): WebGLShader | null => {
    const sh = context.createShader(type);
    if (!sh) return null;
    context.shaderSource(sh, src);
    context.compileShader(sh);
    if (!context.getShaderParameter(sh, context.COMPILE_STATUS)) {
      context.deleteShader(sh);
      return null;
    }
    return sh;
  };

  const vs = compile(gl.VERTEX_SHADER, VERT_SRC);
  const fs = compile(gl.FRAGMENT_SHADER, FRAG_SRC);
  if (!vs || !fs) {
    if (vs) gl.deleteShader(vs);
    if (fs) gl.deleteShader(fs);
    return null;
  }

  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vs);
    gl.deleteShader(fs);
    return null;
  }
  gl.attachShader(program, vs);
  gl.attachShader(program, fs);
  gl.linkProgram(program);
  gl.deleteShader(vs);
  gl.deleteShader(fs);

  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    gl.deleteProgram(program);
    return null;
  }

  const buffer = gl.createBuffer();
  if (!buffer) {
    gl.deleteProgram(program);
    return null;
  }
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.bufferData(
    gl.ARRAY_BUFFER,
    new Float32Array([-1, -1, 1, -1, -1, 1, -1, 1, 1, -1, 1, 1]),
    gl.STATIC_DRAW,
  );

  const posLoc = gl.getAttribLocation(program, "a_pos");
  gl.enableVertexAttribArray(posLoc);
  gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

  const names = [
    "u_res",
    "u_time",
    "u_pointer",
    "u_lean",
    "u_energy",
    "u_density",
    "u_intensity",
    "u_ridge",
    "u_stars",
    "u_seed",
    "u_skyTop",
    "u_skyMid",
    "u_skyHorizon",
    "u_curtainLow",
    "u_curtainMid",
    "u_curtainHigh",
    "u_ridgeTop",
    "u_ridgeBottom",
  ];
  const loc: Record<string, WebGLUniformLocation | null> = {};
  for (const n of names) loc[n] = gl.getUniformLocation(program, n);

  return {
    gl,
    program,
    buffer,
    loc,
    destroy: () => {
      context.deleteBuffer(buffer);
      context.deleteProgram(program);
    },
  };
}

/** Pre-bakes a tiny deterministic photographic grain pattern for the Canvas 2D fallback. */
function makeGrainPattern(ctx: CanvasRenderingContext2D, seed: number): CanvasPattern | null {
  try {
    const size = 96;
    const tile = document.createElement("canvas");
    tile.width = size;
    tile.height = size;
    const tctx = tile.getContext("2d");
    if (!tctx) return null;
    const img = tctx.createImageData(size, size);
    const data = img.data;
    let s = (seed * 1664525 + 1013904223) >>> 0;
    for (let i = 0; i < data.length; i += 4) {
      s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
      const v = (s >>> 24) & 255;
      data[i] = v;
      data[i + 1] = v;
      data[i + 2] = v;
      data[i + 3] = 10;
    }
    tctx.putImageData(img, 0, 0);
    return ctx.createPattern(tile, "repeat");
  } catch {
    return null;
  }
}

/** High-craft Canvas 2D fallback rendering the same sky, vertical curtains, pointer lean, stars, ridge and grain. */
function drawAurora2D(
  ctx: CanvasRenderingContext2D,
  W: number,
  H: number,
  t: number,
  colors: AuroraColors,
  ptr: AuroraPointerState,
  density: number,
  intensity: number,
  ridge: boolean,
  starsOn: boolean,
  starList: AuroraStar[],
  grain: CanvasPattern | null,
): void {
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;

  // 1. Midnight-violet night sky
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, rgbCss(colors.skyTop));
  sky.addColorStop(0.32, rgbCss(colors.skyMid));
  sky.addColorStop(0.56, rgbCss(colors.skyHorizon));
  sky.addColorStop(1, rgbCss(colors.skyTop));
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // 2. Layered vertical striated aurora curtains
  const cols = Math.max(54, Math.min(130, Math.round(76 * Math.sqrt(density))));
  const colW = (W / cols) * 1.9;
  ctx.globalCompositeOperation = "screen";

  for (const layer of [0, 1, 2] as const) {
    const layerAlpha = (layer === 0 ? 0.24 : layer === 1 ? 0.34 : 0.28) * intensity;
    for (let i = 0; i <= cols; i++) {
      const xNorm = i / cols;
      const { hemY, strength, height } = evaluateCurtainColumn(
        xNorm,
        t,
        layer,
        ptr.x,
        ptr.energy,
        density,
      );
      if (strength < 0.04) continue;

      const baseX = xNorm * W;
      const baseY = hemY * H;
      const rayH = height * H;
      const topY = baseY - rayH;
      const bottomY = baseY + H * 0.085;
      const localPull =
        (ptr.x - xNorm) * Math.exp(-(((xNorm - ptr.x) / 0.4) ** 2)) * ptr.energy * 0.22;
      const leanPx = (ptr.lean * 0.42 + localPull) * rayH;

      const grad = ctx.createLinearGradient(baseX + leanPx, topY, baseX, bottomY);
      const a = Math.min(0.85, strength * layerAlpha);
      grad.addColorStop(0, rgbCss(colors.curtainHigh, 0));
      grad.addColorStop(0.28, rgbCss(colors.curtainHigh, a * 0.36));
      grad.addColorStop(0.62, rgbCss(colors.curtainMid, a * 0.68));
      grad.addColorStop(0.86, rgbCss(colors.curtainLow, a));
      grad.addColorStop(1, rgbCss(colors.curtainLow, 0));

      ctx.fillStyle = grad;
      ctx.beginPath();
      ctx.moveTo(baseX - colW * 0.5, bottomY);
      ctx.lineTo(baseX + colW * 0.5, bottomY);
      ctx.lineTo(baseX + leanPx + colW * 0.62, topY);
      ctx.lineTo(baseX + leanPx - colW * 0.62, topY);
      ctx.closePath();
      ctx.fill();
    }
  }

  ctx.globalCompositeOperation = "source-over";

  // 3. Deterministic starfield
  if (starsOn) {
    for (let i = 0; i < starList.length; i++) {
      const s = starList[i];
      if (!s) continue;
      if (ridge && s.y > ridgeYAt(s.x) - 0.01) continue;
      const tw = 0.84 + 0.16 * Math.sin(t * s.freq + s.phase);
      const a = s.alpha * tw * 0.72;
      ctx.fillStyle =
        s.warmth > 0.65
          ? `rgb(255 245 230 / ${a.toFixed(3)})`
          : `rgb(218 232 255 / ${a.toFixed(3)})`;
      ctx.beginPath();
      ctx.arc(s.x * W, s.y * H, Math.max(0.6, s.r * (W / 900)), 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // 4. Softly feathered dark alpine ridge silhouette
  if (ridge) {
    const drawRidgePath = (yOffset: number) => {
      ctx.beginPath();
      ctx.moveTo(-20, H + 20);
      const steps = 64;
      for (let i = 0; i <= steps; i++) {
        const xn = i / steps;
        ctx.lineTo(xn * W, (ridgeYAt(xn) + yOffset) * H);
      }
      ctx.lineTo(W + 20, H + 20);
      ctx.closePath();
    };
    const ridgeGrad = ctx.createLinearGradient(0, H * 0.45, 0, H);
    ridgeGrad.addColorStop(0, rgbCss(colors.ridgeTop));
    ridgeGrad.addColorStop(1, rgbCss(colors.ridgeBottom));
    try {
      ctx.save();
      ctx.filter = `blur(${Math.max(6, Math.round(H * 0.018))}px)`;
      drawRidgePath(0);
      ctx.fillStyle = ridgeGrad;
      ctx.fill();
      ctx.restore();
    } catch {
      // Fallback for test DOMs without ctx.filter
    }
    drawRidgePath(0.015);
    ctx.fillStyle = ridgeGrad;
    ctx.fill();
  }

  // 5. Subtle photographic grain
  if (starsOn && grain) {
    ctx.fillStyle = grain;
    ctx.fillRect(0, 0, W, H);
  }
}

/**
 * Aurora: cinematic Northern Lights curtains shimmering over a starry night sky and softly feathered
 * alpine ridge, leaning smoothly toward the pointer. Supports four art-directed palettes (arctic,
 * violet, solar, ice), custom colour overrides, and a lightweight CSS "fields" variant.
 */
export function Aurora({
  variant = "curtains",
  palette = "arctic",
  ridge = true,
  stars = true,
  interactive = true,
  seed = 19,
  density,
  speed,
  color,
  mask,
  focus,
  intensity,
  paused = false,
  className,
  style,
  children,
}: AuroraProps) {
  const root = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const { live, reduced } = useLive(root, paused);

  const s = speedScale(speed);
  const k = intensityScale(intensity);
  const d = densityScale(density);
  const resolvedMask = mask ?? (variant === "curtains" ? "none" : "radial");

  // Stable key for custom color prop so effects only re-run when values change.
  const colorKey = Array.isArray(color) ? color.join("|") : (color ?? "");

  // Composed initial clock offset so even a paused/static frame has lush organic drape curvature.
  const clockRef = useRef(4.2);
  const pointerRef = useRef<AuroraPointerState>({ x: 0.5, y: 0.45, lean: 0, energy: 0 });
  const targetRef = useRef<AuroraPointerTarget>({ x: 0.5, y: 0.45, active: false });

  const fallbackBg = useMemo(
    () => auroraFallbackGradient(resolveAuroraPalette(palette), ridge),
    [palette, ridge],
  );

  useEffect(() => {
    if (variant !== "curtains") return;
    const el = root.current;
    const cv = canvasRef.current;
    if (!el || !cv) return;

    const customList = colorKey ? colorKey.split("|").filter(Boolean).slice(0, 3) : [];
    const customRgb: Rgb[] | null = customList.length
      ? customList.map((c): Rgb => {
          const [r, g, b] = resolveRgba(el, tokenColor(c));
          return [r, g, b];
        })
      : null;

    const colors = resolveAuroraPalette(palette, customRgb);
    const glr = createGlRenderer(cv);
    const ctx2d = glr ? null : cv.getContext("2d");
    if (!glr && !ctx2d) return;

    const starList = createStars(Math.round(128 * Math.sqrt(d)), seed);
    const grain = ctx2d ? makeGrainPattern(ctx2d, seed) : null;

    let W = 1;
    let H = 1;
    let lost = false;

    const resize = () => {
      const fit = fitCanvas(cv, el, 2);
      W = fit.W;
      H = fit.H;
      if (glr && !lost) glr.gl.viewport(0, 0, W, H);
    };

    const draw = (t: number) => {
      if (!W || !H || lost) return;
      const ptr = pointerRef.current;

      if (glr) {
        const { gl: glContext, program, loc } = glr;
        const bindProgram = glContext.useProgram.bind(glContext);
        bindProgram(program);
        glContext.uniform2f(loc.u_res, W, H);
        glContext.uniform1f(loc.u_time, t);
        glContext.uniform2f(loc.u_pointer, ptr.x, ptr.y);
        glContext.uniform1f(loc.u_lean, ptr.lean);
        glContext.uniform1f(loc.u_energy, ptr.energy);
        glContext.uniform1f(loc.u_density, d);
        glContext.uniform1f(loc.u_intensity, k);
        glContext.uniform1f(loc.u_ridge, ridge ? 1 : 0);
        glContext.uniform1f(loc.u_stars, stars ? 1 : 0);
        glContext.uniform1f(loc.u_seed, seed);
        const sTop = rgbNorm(colors.skyTop);
        const sMid = rgbNorm(colors.skyMid);
        const sHor = rgbNorm(colors.skyHorizon);
        const cLow = rgbNorm(colors.curtainLow);
        const cMid = rgbNorm(colors.curtainMid);
        const cHi = rgbNorm(colors.curtainHigh);
        const rTop = rgbNorm(colors.ridgeTop);
        const rBot = rgbNorm(colors.ridgeBottom);
        glContext.uniform3f(loc.u_skyTop, sTop[0], sTop[1], sTop[2]);
        glContext.uniform3f(loc.u_skyMid, sMid[0], sMid[1], sMid[2]);
        glContext.uniform3f(loc.u_skyHorizon, sHor[0], sHor[1], sHor[2]);
        glContext.uniform3f(loc.u_curtainLow, cLow[0], cLow[1], cLow[2]);
        glContext.uniform3f(loc.u_curtainMid, cMid[0], cMid[1], cMid[2]);
        glContext.uniform3f(loc.u_curtainHigh, cHi[0], cHi[1], cHi[2]);
        glContext.uniform3f(loc.u_ridgeTop, rTop[0], rTop[1], rTop[2]);
        glContext.uniform3f(loc.u_ridgeBottom, rBot[0], rBot[1], rBot[2]);
        glContext.drawArrays(glContext.TRIANGLES, 0, 6);
        return;
      }

      if (ctx2d) {
        drawAurora2D(ctx2d, W, H, t, colors, ptr, d, k, ridge, stars, starList, grain);
      }
    };

    const onContextLost = (e: Event) => {
      e.preventDefault();
      lost = true;
    };
    const onContextRestored = () => {
      lost = false;
      resize();
      draw(clockRef.current);
    };

    cv.addEventListener("webglcontextlost", onContextLost);
    cv.addEventListener("webglcontextrestored", onContextRestored);

    resize();
    // Draw one rich composed static aurora frame immediately (also serves paused & reduced-motion states).
    draw(clockRef.current);

    const ro = new ResizeObserver(() => {
      resize();
      draw(clockRef.current);
    });
    ro.observe(el);

    const onPointerMove = (e: PointerEvent) => {
      if (!interactive || !live || reduced || paused) return;
      if (e.pointerType === "touch") return;
      const r = el.getBoundingClientRect();
      if (r.width <= 0 || r.height <= 0) return;
      const nx = (e.clientX - r.left) / r.width;
      const ny = (e.clientY - r.top) / r.height;
      const inside = nx >= -0.05 && nx <= 1.05 && ny >= -0.05 && ny <= 1.05;
      targetRef.current = {
        x: Math.max(0, Math.min(1, nx)),
        y: Math.max(0, Math.min(1, ny)),
        active: inside,
      };
    };

    const onPointerLeave = () => {
      targetRef.current.active = false;
    };

    document.addEventListener("pointermove", onPointerMove, { passive: true });
    el.addEventListener("pointerleave", onPointerLeave, { passive: true });

    const shouldAnimate = live && !reduced && !paused && s > 0;
    let raf = 0;
    let last = performance.now();

    const tick = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.001, (now - last) / 1000));
      last = now;
      clockRef.current += dt * s;
      pointerRef.current = stepPointerLean(
        pointerRef.current,
        interactive ? targetRef.current : { x: 0.5, y: 0.45, active: false },
        dt,
      );
      draw(clockRef.current);
      raf = requestAnimationFrame(tick);
    };

    if (shouldAnimate) {
      raf = requestAnimationFrame(tick);
    }

    return () => {
      cancelAnimationFrame(raf);
      document.removeEventListener("pointermove", onPointerMove);
      el.removeEventListener("pointerleave", onPointerLeave);
      cv.removeEventListener("webglcontextlost", onContextLost);
      cv.removeEventListener("webglcontextrestored", onContextRestored);
      ro.disconnect();
      glr?.destroy();
    };
  }, [variant, palette, colorKey, ridge, stars, interactive, seed, d, s, k, live, reduced, paused]);

  if (variant === "fields") {
    const resolvedColors = (Array.isArray(color) ? color : color ? [color] : DEFAULT_FIELDS)
      .slice(0, 3)
      .map((c) => tokenColor(c));
    const colors = resolvedColors.length > 0 ? resolvedColors : DEFAULT_FIELDS;
    const fields = FIELDS.slice(0, Math.max(1, Array.isArray(color) || !color ? colors.length : 3));
    return (
      <BackgroundFrame
        ref={root}
        name="aurora"
        live={live && !paused && s > 0}
        mask={resolvedMask}
        focus={focus}
        css={FIELDS_CSS}
        className={className}
        style={style}
        layer={
          <div className="absolute inset-0 opacity-[0.75] dark:opacity-100">
            {fields.map((f, i) => {
              const c = colors[i % colors.length] ?? colors[0] ?? "";
              const fieldStyle: CSSProperties & Record<"--kn-name" | "--knbg-dur", string> = {
                left: f.left,
                top: f.top,
                width: `calc(${f.w} * ${d})`,
                height: `calc(${f.h} * ${d})`,
                background: `radial-gradient(closest-side, ${withAlpha(c, 0.32 * k)}, ${withAlpha(c, 0.12 * k)} 55%, transparent)`,
                animationPlayState: s === 0 ? "paused" : undefined,
                "--kn-name": f.name,
                "--knbg-dur": `${(f.dur / Math.max(0.05, s)).toFixed(1)}s`,
              };
              return (
                <div key={f.name} className="kn-field absolute rounded-full" style={fieldStyle} />
              );
            })}
          </div>
        }
      >
        {children}
      </BackgroundFrame>
    );
  }

  return (
    <BackgroundFrame
      ref={root}
      name="aurora"
      live={live && !paused && s > 0}
      mask={resolvedMask}
      focus={focus}
      className={className}
      style={style}
      layer={
        <div className="absolute inset-0" style={{ background: fallbackBg }}>
          <canvas ref={canvasRef} className="absolute inset-0 size-full" />
        </div>
      }
    >
      {children}
    </BackgroundFrame>
  );
}
