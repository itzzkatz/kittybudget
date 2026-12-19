"use client";

import { useId } from "react";

type SavingsJarVisualProps = {
  saved: number;
  target: number;
  percent?: number;
  compact?: boolean;
  label?: string;
};

const clamp01 = (n: number) => Math.max(0, Math.min(1, Number.isFinite(n) ? n : 0));

// Interior of the jar (where money lives), in viewBox units.
const INNER_TOP = 66;
const INNER_BOTTOM = 204;
const INNER_H = INNER_BOTTOM - INNER_TOP;

/**
 * Cute Sanrio-styled glass mason jar that fills with coins and bills as the
 * goal's saved amount grows toward its target.
 */
export default function SavingsJarVisual({ saved, target, percent, compact = false, label }: SavingsJarVisualProps) {
  const rawId = useId().replace(/[^a-zA-Z0-9_-]/g, "");
  const uid = "jar" + rawId;
  const ratio = target > 0 ? clamp01(saved / target) : 0;
  const pct = percent ?? Math.round(ratio * 100);
  const empty = saved <= 0 || ratio <= 0;
  const reached = target > 0 && saved >= target;

  const money = "#jarMoney-" + uid;
  const glass = "#jarGlass-" + uid;
  const lid = "#jarLid-" + uid;
  const clip = "#jarClip-" + uid;
  const gold = "#jarGold-" + uid;
  const shine = "#jarShine-" + uid;

  return (
    <div
      className={`kb-jar ${compact ? "kb-jar-compact" : ""} ${empty ? "is-empty" : ""} ${reached ? "is-reached" : ""}`}
      data-jar-fill={ratio.toFixed(3)}
      data-jar-empty={empty ? "true" : "false"}
      role="img"
      aria-label={`${label ? label + " savings jar" : "Savings jar"}: ${pct}% filled${empty ? ", empty" : ""}${reached ? ", goal reached" : ""}`}
    >
      <svg viewBox="0 0 180 236" width="100%" height="100%" aria-hidden="true" focusable="false">
        <defs>
          <clipPath id={clip.slice(1)}>
            <path d="M50 64 H130 Q140 64 140 76 V190 Q140 206 124 206 H56 Q40 206 40 190 V76 Q40 64 50 64 Z" />
          </clipPath>
          <linearGradient id={glass.slice(1)} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#ffffff" stopOpacity="0.95" />
            <stop offset="0.45" stopColor="#f3f8ff" stopOpacity="0.7" />
            <stop offset="1" stopColor="#e3ecfb" stopOpacity="0.9" />
          </linearGradient>
          <linearGradient id={money.slice(1)} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffd4e6" />
            <stop offset="0.35" stopColor="#ffc1da" />
            <stop offset="1" stopColor="#f7a8c8" />
          </linearGradient>
          <linearGradient id={lid.slice(1)} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0" stopColor="#ffb3d1" />
            <stop offset="1" stopColor="#f27cab" />
          </linearGradient>
          <linearGradient id={gold.slice(1)} x1="0" y1="0" x2="1" y2="1">
            <stop offset="0" stopColor="#ffe9a3" />
            <stop offset="0.55" stopColor="#f6c453" />
            <stop offset="1" stopColor="#e0a12c" />
          </linearGradient>
          <linearGradient id={shine.slice(1)} x1="0" y1="0" x2="1" y2="0">
            <stop offset="0" stopColor="#fff6c9" stopOpacity="0" />
            <stop offset="0.5" stopColor="#fffbe6" stopOpacity="0.85" />
            <stop offset="1" stopColor="#fff6c9" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* soft shadow */}
        <ellipse cx="90" cy="222" rx="58" ry="7" fill="#e7b8cc" opacity="0.35" />

        {/* glass body */}
        <path
          d="M48 60 H132 Q146 60 146 76 V192 Q146 212 126 212 H54 Q34 212 34 192 V76 Q34 60 48 60 Z"
          fill={`url(${glass})`}
          stroke="#d8c3d6"
          strokeWidth="2.2"
        />

        {/* money inside, clipped to the jar interior */}
        <g clipPath={`url(${clip})`}>
          <g
            className="kb-jar-fill"
            style={{ transform: `translateY(${(INNER_H * (1 - ratio)).toFixed(2)}px)` }}
          >
            {/* pink money pool with a wavy surface */}
            <path
              d={`M30 ${INNER_TOP + 3} Q45 ${INNER_TOP - 3} 60 ${INNER_TOP + 3} T90 ${INNER_TOP + 3} T120 ${INNER_TOP + 3} T150 ${INNER_TOP + 3} V212 H30 Z`}
              fill={`url(${money})`}
            />
            <path
              d={`M30 ${INNER_TOP + 3} Q45 ${INNER_TOP - 3} 60 ${INNER_TOP + 3} T90 ${INNER_TOP + 3} T120 ${INNER_TOP + 3} T150 ${INNER_TOP + 3}`}
              fill="none"
              stroke="#ffffff"
              strokeOpacity="0.7"
              strokeWidth="2"
            />

            {/* pastel green bills */}
            <g transform="rotate(-12 66 192)">
              <rect x="46" y="182" width="40" height="20" rx="3" fill="#bfe8c8" stroke="#7fc496" strokeWidth="1.4" />
              <circle cx="66" cy="192" r="5.5" fill="#e6f8ea" stroke="#7fc496" strokeWidth="1" />
              <text x="66" y="195" textAnchor="middle" fontSize="7" fontWeight="700" fill="#4f9a6b">$</text>
            </g>
            <g transform="rotate(9 116 186)">
              <rect x="96" y="176" width="40" height="20" rx="3" fill="#c9efd3" stroke="#7fc496" strokeWidth="1.4" />
              <circle cx="116" cy="186" r="5.5" fill="#e6f8ea" stroke="#7fc496" strokeWidth="1" />
              <text x="116" y="189" textAnchor="middle" fontSize="7" fontWeight="700" fill="#4f9a6b">$</text>
            </g>
            <g transform="rotate(-4 92 160)">
              <rect x="70" y="150" width="42" height="20" rx="3" fill="#bfe8c8" stroke="#7fc496" strokeWidth="1.4" />
              <circle cx="91" cy="160" r="5.5" fill="#e6f8ea" stroke="#7fc496" strokeWidth="1" />
              <text x="91" y="163" textAnchor="middle" fontSize="7" fontWeight="700" fill="#4f9a6b">$</text>
            </g>
            <g transform="rotate(14 62 128)">
              <rect x="44" y="118" width="38" height="19" rx="3" fill="#c9efd3" stroke="#7fc496" strokeWidth="1.4" />
              <circle cx="63" cy="127.5" r="5" fill="#e6f8ea" stroke="#7fc496" strokeWidth="1" />
              <text x="63" y="130.5" textAnchor="middle" fontSize="7" fontWeight="700" fill="#4f9a6b">$</text>
            </g>
            <g transform="rotate(-10 118 120)">
              <rect x="99" y="111" width="38" height="19" rx="3" fill="#bfe8c8" stroke="#7fc496" strokeWidth="1.4" />
              <circle cx="118" cy="120.5" r="5" fill="#e6f8ea" stroke="#7fc496" strokeWidth="1" />
              <text x="118" y="123.5" textAnchor="middle" fontSize="7" fontWeight="700" fill="#4f9a6b">$</text>
            </g>
            <g transform="rotate(6 90 92)">
              <rect x="70" y="83" width="40" height="19" rx="3" fill="#c9efd3" stroke="#7fc496" strokeWidth="1.4" />
              <circle cx="90" cy="92.5" r="5" fill="#e6f8ea" stroke="#7fc496" strokeWidth="1" />
              <text x="90" y="95.5" textAnchor="middle" fontSize="7" fontWeight="700" fill="#4f9a6b">$</text>
            </g>

            {/* gold coins */}
            {[
              [56, 172, 11],
              [124, 170, 10],
              [90, 184, 12],
              [74, 146, 10],
              [112, 142, 11],
              [52, 104, 9],
              [128, 100, 10],
              [92, 112, 10],
              [70, 78, 9],
              [112, 76, 9],
            ].map(([cx, cy, r], i) => (
              <g key={i}>
                <circle cx={cx} cy={cy + 1.5} r={r} fill="#d99a2b" opacity="0.55" />
                <circle cx={cx} cy={cy} r={r} fill={`url(${gold})`} stroke="#c98d22" strokeWidth="1.3" />
                <circle cx={cx} cy={cy} r={r - 3} fill="none" stroke="#fff1bf" strokeWidth="1" opacity="0.9" />
                <text x={cx} y={cy + r * 0.38} textAnchor="middle" fontSize={r * 1.05} fontWeight="800" fill="#a86f12">$</text>
              </g>
            ))}

            {/* sparkles inside the money */}
            <path d="M132 150 l1.6 3.6 3.6 1.6 -3.6 1.6 -1.6 3.6 -1.6 -3.6 -3.6 -1.6 3.6 -1.6z" fill="#fff7d1" />
            <path d="M48 142 l1.3 3 3 1.3 -3 1.3 -1.3 3 -1.3 -3 -3 -1.3 3 -1.3z" fill="#ffffff" opacity="0.9" />
          </g>

          {/* empty-jar sparkles */}
          {empty && (
            <g className="kb-jar-empty-sparkles">
              <path d="M64 110 l2 4.5 4.5 2 -4.5 2 -2 4.5 -2 -4.5 -4.5 -2 4.5 -2z" fill="#ffd1e3" />
              <path d="M116 140 l1.6 3.6 3.6 1.6 -3.6 1.6 -1.6 3.6 -1.6 -3.6 -3.6 -1.6 3.6 -1.6z" fill="#cfe3ff" />
              <path d="M92 170 l1.4 3.2 3.2 1.4 -3.2 1.4 -1.4 3.2 -1.4 -3.2 -3.2 -1.4 3.2 -1.4z" fill="#ffe6a8" />
              <text x="90" y="196" textAnchor="middle" fontSize="11" fontWeight="700" fill="#d27ba0" fontFamily="inherit">
                Start saving!
              </text>
              <path d="M52 200 H128" stroke="#e7b8cc" strokeWidth="1.4" strokeDasharray="3 4" strokeLinecap="round" />
            </g>
          )}

          {/* golden shimmer when full */}
          {reached && (
            <rect className="kb-jar-shimmer" x="20" y="60" width="40" height="150" fill={`url(${shine})`} transform="skewX(-14)" />
          )}
        </g>

        {/* glass highlights */}
        <path d="M48 80 Q46 130 48 186" stroke="#ffffff" strokeWidth="5" strokeLinecap="round" opacity="0.8" fill="none" />
        <path d="M58 76 Q57 92 57 104" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" opacity="0.7" fill="none" />
        <path d="M132 92 Q134 130 132 176" stroke="#ffffff" strokeWidth="2.5" strokeLinecap="round" opacity="0.45" fill="none" />

        {/* measurement ticks */}
        {[0.25, 0.5, 0.75, 1].map((t) => {
          const y = INNER_BOTTOM - INNER_H * t;
          return (
            <g key={t}>
              <path d={`M132 ${y} H140`} stroke="#c9a3b8" strokeWidth="1.6" strokeLinecap="round" />
              {!compact && (
                <text x="150" y={y + 3.2} fontSize="8.5" fontWeight="700" fill="#b98aa2">
                  {Math.round(t * 100)}%
                </text>
              )}
            </g>
          );
        })}

        {/* neck */}
        <path d="M56 48 H124 V62 H56 Z" fill="#fbfdff" stroke="#d8c3d6" strokeWidth="2" />

        {/* lid */}
        <rect x="48" y="30" width="84" height="20" rx="6" fill={`url(${lid})`} stroke="#e26a9b" strokeWidth="1.6" />
        <path d="M56 36 H124" stroke="#ffd6e6" strokeWidth="2.2" strokeLinecap="round" opacity="0.9" />
        {[62, 76, 90, 104, 118].map((x) => (
          <path key={x} d={`M${x} 41 V48`} stroke="#e26a9b" strokeWidth="1.2" opacity="0.55" strokeLinecap="round" />
        ))}
        <rect x="52" y="26" width="76" height="7" rx="3.5" fill="#ffc2d9" stroke="#e26a9b" strokeWidth="1.2" />

        {/* bow tied around the neck */}
        <g className="kb-jar-bow">
          <path d="M88 60 C78 50 62 50 62 60 C62 70 78 70 88 62 Z" fill="#ff5d8f" stroke="#d93d72" strokeWidth="1.2" />
          <path d="M92 60 C102 50 118 50 118 60 C118 70 102 70 92 62 Z" fill="#ff5d8f" stroke="#d93d72" strokeWidth="1.2" />
          <path d="M86 64 L78 78 L86 75 Z" fill="#ff7aa3" stroke="#d93d72" strokeWidth="1" />
          <path d="M94 64 L102 78 L94 75 Z" fill="#ff7aa3" stroke="#d93d72" strokeWidth="1" />
          <ellipse cx="90" cy="61" rx="5" ry="4.5" fill="#ff85aa" stroke="#d93d72" strokeWidth="1.2" />
          <circle cx="88.5" cy="59.5" r="1.3" fill="#ffd6e6" />
        </g>

        {/* goal reached sparkle crown */}
        {reached && (
          <g className="kb-jar-crown">
            <path d="M70 22 L74 8 L83 17 L90 3 L97 17 L106 8 L110 22 Z" fill="#ffd75e" stroke="#d9a12a" strokeWidth="1.4" strokeLinejoin="round" />
            <circle cx="74" cy="8" r="2" fill="#ff8fb5" />
            <circle cx="90" cy="3.5" r="2.2" fill="#ff8fb5" />
            <circle cx="106" cy="8" r="2" fill="#ff8fb5" />
            <path d="M36 40 l1.8 4 4 1.8 -4 1.8 -1.8 4 -1.8 -4 -4 -1.8 4 -1.8z" fill="#ffd75e" />
            <path d="M144 46 l1.8 4 4 1.8 -4 1.8 -1.8 4 -1.8 -4 -4 -1.8 4 -1.8z" fill="#ffd75e" />
          </g>
        )}
      </svg>
      {reached && !compact && <span className="kb-jar-badge">Goal reached! ✦</span>}
    </div>
  );
}
