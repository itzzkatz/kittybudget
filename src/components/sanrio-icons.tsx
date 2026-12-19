import type { SVGProps } from "react";

/** Hello Kitty style bow: two loops, a center knot, soft highlights. */
export function BowIcon({ size = 32, color = "#E63956", ...props }: SVGProps<SVGSVGElement> & { size?: number; color?: string }) {
  return (
    <svg width={size * 1.5} height={size} viewBox="0 0 72 48" fill="none" aria-hidden="true" {...props}>
      <path
        d="M32 24C26 10 10 4 5 12c-4 7 1 22 9 24 8 2 15-6 18-12Z"
        fill={color}
        stroke="#B8243F"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path
        d="M40 24c6-14 22-20 27-12 4 7-1 22-9 24-8 2-15-6-18-12Z"
        fill={color}
        stroke="#B8243F"
        strokeWidth="2"
        strokeLinejoin="round"
      />
      <path d="M12 16c3-4 9-5 13-3" stroke="#fff" strokeOpacity=".55" strokeWidth="2.5" strokeLinecap="round" />
      <path d="M60 16c-3-4-9-5-13-3" stroke="#fff" strokeOpacity=".55" strokeWidth="2.5" strokeLinecap="round" />
      <ellipse cx="36" cy="24" rx="7.5" ry="8.5" fill={color} stroke="#B8243F" strokeWidth="2" />
    </svg>
  );
}

export function StarIcon({ size = 16, color = "#FFE082", ...props }: SVGProps<SVGSVGElement> & { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path
        d="M12 2.5l2.8 6 6.5.7-4.9 4.4 1.4 6.4L12 16.7 6.2 20l1.4-6.4L2.7 9.2l6.5-.7L12 2.5Z"
        fill={color}
        stroke="#E0B23C"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

export function HeartIcon({ size = 16, color = "#FF7EB6", ...props }: SVGProps<SVGSVGElement> & { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" fill="none" aria-hidden="true" {...props}>
      <path
        d="M12 20.5S3.5 15.4 3.5 9.4C3.5 6.4 5.8 4.5 8.2 4.5c1.7 0 3 .9 3.8 2.1.8-1.2 2.1-2.1 3.8-2.1 2.4 0 4.7 1.9 4.7 4.9 0 6-8.5 11.1-8.5 11.1Z"
        fill={color}
        stroke="#E0568F"
        strokeWidth="1.2"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Ribbon divider with a tiny bow in the middle. */
export function RibbonDivider() {
  return (
    <div className="kb-ribbon" aria-hidden="true">
      <span />
      <BowIcon size={14} />
      <span />
    </div>
  );
}

/** Kitty face: white head, ears, whiskers, yellow nose and a bow. Used on the chat welcome. */
export function KittyFace({ size = 96 }: { size?: number }) {
  return (
    <svg width={size} height={size * 0.86} viewBox="0 0 120 104" fill="none" aria-hidden="true">
      <path
        d="M20 44 14 12c0-3 3-4 5-2l22 18M100 44l6-32c0-3-3-4-5-2L79 28"
        fill="#FFFFFF"
        stroke="#3B2A33"
        strokeWidth="3"
        strokeLinejoin="round"
      />
      <ellipse cx="60" cy="60" rx="48" ry="38" fill="#FFFFFF" stroke="#3B2A33" strokeWidth="3" />
      <ellipse cx="42" cy="60" rx="3.6" ry="5" fill="#3B2A33" />
      <ellipse cx="78" cy="60" rx="3.6" ry="5" fill="#3B2A33" />
      <ellipse cx="60" cy="69" rx="5" ry="3.6" fill="#F6C445" stroke="#3B2A33" strokeWidth="1.5" />
      <path d="M8 58h18M6 68l20-3M112 58H94M114 68l-20-3" stroke="#3B2A33" strokeWidth="2.4" strokeLinecap="round" />
      <g transform="translate(70 8) scale(0.62)">
        <path d="M32 24C26 10 10 4 5 12c-4 7 1 22 9 24 8 2 15-6 18-12Z" fill="#E63956" stroke="#B8243F" strokeWidth="2.5" strokeLinejoin="round" />
        <path d="M40 24c6-14 22-20 27-12 4 7-1 22-9 24-8 2-15-6-18-12Z" fill="#E63956" stroke="#B8243F" strokeWidth="2.5" strokeLinejoin="round" />
        <ellipse cx="36" cy="24" rx="7.5" ry="8.5" fill="#E63956" stroke="#B8243F" strokeWidth="2.5" />
      </g>
    </svg>
  );
}
