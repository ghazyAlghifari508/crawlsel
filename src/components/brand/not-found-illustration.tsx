/**
 * Brand-derived 404 illustration. Three overlapping website-page shapes echo
 * the Solid Carousel mark: dark supporting pages behind one upright purple
 * page that carries the 404 identifier. Static and lightweight by design.
 */
export function NotFoundIllustration() {
  return (
    <svg
      className="not-found-art"
      viewBox="0 0 240 176"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <g transform="rotate(-10 72 96)">
        <rect x="28" y="36" width="84" height="112" rx="10" fill="#1c1322" stroke="#8f3cb7" />
        <rect x="40" y="50" width="32" height="3" rx="1.5" fill="#8f3cb7" fillOpacity="0.75" />
        <rect x="40" y="62" width="56" height="3" rx="1.5" fill="#3e3e3e" />
        <rect x="40" y="72" width="46" height="3" rx="1.5" fill="#3e3e3e" />
        <rect x="40" y="82" width="52" height="3" rx="1.5" fill="#3e3e3e" />
      </g>
      <g transform="rotate(10 168 96)">
        <rect x="128" y="36" width="84" height="112" rx="10" fill="#1c1322" stroke="#8f3cb7" />
        <rect x="140" y="50" width="32" height="3" rx="1.5" fill="#8f3cb7" fillOpacity="0.75" />
        <rect x="140" y="62" width="56" height="3" rx="1.5" fill="#3e3e3e" />
        <rect x="140" y="72" width="46" height="3" rx="1.5" fill="#3e3e3e" />
        <rect x="140" y="82" width="52" height="3" rx="1.5" fill="#3e3e3e" />
      </g>
      <rect x="76" y="22" width="88" height="128" rx="11" fill="#b54cdb" />
      <rect x="90" y="37" width="34" height="4" rx="2" fill="#0d0d0d" fillOpacity="0.28" />
      <text x="120" y="93" textAnchor="middle" className="not-found-art__code">
        404
      </text>
      <rect x="98" y="112" width="44" height="4" rx="2" fill="#0d0d0d" fillOpacity="0.34" />
      <rect x="106" y="124" width="28" height="4" rx="2" fill="#0d0d0d" fillOpacity="0.22" />
    </svg>
  );
}
