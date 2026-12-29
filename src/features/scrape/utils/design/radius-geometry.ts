/** Effective corner geometry after CSS overlap reduction (CSS Backgrounds 3). */
export type RadiusShape = "pill" | "circle" | "ellipse" | "exact";

function uniformAxis(axis: string, size: number): number | null {
  const parts = axis.trim().split(/\s+/);
  if (parts.length > 4 || !parts.every((part) => part === parts[0])) return null;
  const match = parts[0]?.match(/^(\d+(?:\.\d+)?|\.\d+)(?:e([+-]?\d+))?(px|%)$/i);
  if (!match) return null;
  const value = Number(match[1]) * 10 ** Number(match[2] ?? 0);
  if (!Number.isFinite(value) || value <= 0) return null;
  return match[3] === "%" ? (value / 100) * size : value;
}

export function radiusShape(value: string, width: number, height: number): RadiusShape {
  if (!(width > 0 && height > 0) || !Number.isFinite(width + height)) return "exact";
  const [horizontal, vertical = horizontal, ...rest] = value.split("/");
  if (!horizontal || !vertical || rest.length) return "exact";
  const x = uniformAxis(horizontal, width);
  const y = uniformAxis(vertical, height);
  if (x === null || y === null) return "exact";
  const factor = Math.min(1, width / (2 * x), height / (2 * y));
  const rx = x * factor;
  const ry = y * factor;
  const same = (a: number, b: number) => Math.abs(a - b) < 1e-6;
  if (same(rx, width / 2) && same(ry, height / 2))
    return same(width, height) ? "circle" : "ellipse";
  if (same(rx, ry) && same(rx, Math.min(width, height) / 2)) return "pill";
  return "exact";
}

export function radiusShapeLabel(token: { shape?: RadiusShape; pill?: boolean }): string | null {
  const shape = token.shape ?? (token.pill ? "pill" : "exact");
  if (shape === "pill") return "Fully rounded";
  if (shape === "circle") return "Circle";
  if (shape === "ellipse") return "Ellipse";
  return null;
}
