const AURORA_VIEWBOX = "0 0 1440 900";

/**
 * Decorative aurora for the hero. Curved gradient ribbons are painted once in
 * SVG; only their wrapper groups animate, so the slow drift is transform-based
 * rather than an animated blur or filter calculation.
 */
export function HeroAurora() {
  return (
    <div className="landing-hero__aurora" aria-hidden="true">
      <svg
        className="landing-hero__aurora-canvas"
        viewBox={AURORA_VIEWBOX}
        preserveAspectRatio="xMidYMid slice"
        aria-hidden="true"
        focusable="false"
      >
        <defs>
          <linearGradient id="aurora-left-gradient" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#6a1791" stopOpacity="0" />
            <stop offset="30%" stopColor="#993abe" stopOpacity="0.9" />
            <stop offset="64%" stopColor="#b24bd6" stopOpacity="0.72" />
            <stop offset="100%" stopColor="#390e4d" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="aurora-right-gradient" x1="1" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor="#390e4d" stopOpacity="0" />
            <stop offset="32%" stopColor="#6a1791" stopOpacity="0.88" />
            <stop offset="66%" stopColor="#993abe" stopOpacity="0.8" />
            <stop offset="100%" stopColor="#b24bd6" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="aurora-low-gradient" x1="0" y1="0" x2="1" y2="0.4">
            <stop offset="0%" stopColor="#390e4d" stopOpacity="0" />
            <stop offset="28%" stopColor="#6a1791" stopOpacity="0.78" />
            <stop offset="58%" stopColor="#993abe" stopOpacity="0.68" />
            <stop offset="100%" stopColor="#390e4d" stopOpacity="0" />
          </linearGradient>
          <linearGradient id="aurora-detail-gradient" x1="0" y1="1" x2="1" y2="0">
            <stop offset="0%" stopColor="#390e4d" stopOpacity="0" />
            <stop offset="45%" stopColor="#b24bd6" stopOpacity="0.62" />
            <stop offset="100%" stopColor="#6a1791" stopOpacity="0" />
          </linearGradient>
        </defs>

        <g className="aurora-ribbon aurora-ribbon--left">
          <g className="aurora-ribbon__paint" fill="none" strokeLinecap="round">
            <path
              d="M -140 170 C 140 20 380 200 300 420 C 230 610 60 680 -140 620"
              stroke="url(#aurora-left-gradient)"
              strokeWidth="190"
            />
          </g>
        </g>

        <g className="aurora-ribbon aurora-ribbon--right">
          <g className="aurora-ribbon__paint" fill="none" strokeLinecap="round">
            <path
              d="M 1580 110 C 1280 150 1160 380 1260 560 C 1340 710 1520 760 1620 690"
              stroke="url(#aurora-right-gradient)"
              strokeWidth="210"
            />
          </g>
        </g>

        <g className="aurora-ribbon aurora-ribbon--low">
          <g className="aurora-ribbon__paint" fill="none" strokeLinecap="round">
            <path
              d="M -120 780 C 220 620 480 800 740 700 C 980 610 1230 540 1560 720"
              stroke="url(#aurora-low-gradient)"
              strokeWidth="160"
            />
          </g>
        </g>

        <g className="aurora-ribbon aurora-ribbon--detail">
          <g className="aurora-ribbon__paint" fill="none" strokeLinecap="round">
            <path
              d="M 1510 360 C 1300 430 1240 560 1350 690"
              stroke="url(#aurora-detail-gradient)"
              strokeWidth="96"
            />
          </g>
        </g>

        <g className="aurora-ribbon aurora-ribbon--mobile-left">
          <g className="aurora-ribbon__paint" fill="none" strokeLinecap="round">
            <path
              d="M 470 100 C 390 300 430 540 540 790"
              stroke="url(#aurora-left-gradient)"
              strokeWidth="130"
            />
          </g>
        </g>

        <g className="aurora-ribbon aurora-ribbon--mobile-right">
          <g className="aurora-ribbon__paint" fill="none" strokeLinecap="round">
            <path
              d="M 970 80 C 1050 300 1010 540 900 790"
              stroke="url(#aurora-right-gradient)"
              strokeWidth="140"
            />
          </g>
        </g>
      </svg>
      <div className="landing-hero__aurora-shade" />
    </div>
  );
}
