interface JarvisRingsProps {
  isActive: boolean;
  isSpeaking: boolean;
  size?: number;
}

export default function JarvisRings({ isActive, isSpeaking, size = 320 }: JarvisRingsProps) {
  const cx = size / 2;
  const cy = size / 2;
  const stateClass = isActive || isSpeaking ? "ring-active" : "ring-idle";

  const tickCount = 60;
  const tickRadius = size * 0.47;
  const ticks = Array.from({ length: tickCount }, (_, i) => {
    const angle = (i * 360) / tickCount;
    const rad = (angle * Math.PI) / 180;
    const isLong = i % 5 === 0;
    const inner = tickRadius - (isLong ? 10 : 5);
    const outer = tickRadius;
    return {
      x1: cx + inner * Math.cos(rad),
      y1: cy + inner * Math.sin(rad),
      x2: cx + outer * Math.cos(rad),
      y2: cy + outer * Math.sin(rad),
      isLong,
    };
  });

  return (
    <div
      className={`${stateClass} flicker`}
      style={{ width: size, height: size, position: "relative", flexShrink: 0 }}
      data-testid="jarvis-rings"
    >
      <svg width={size} height={size} viewBox={`0 0 ${size} ${size}`} overflow="visible">
        <defs>
          <filter id="glow-strong">
            <feGaussianBlur stdDeviation="4" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
          <filter id="glow-subtle">
            <feGaussianBlur stdDeviation="2" result="blur" />
            <feMerge>
              <feMergeNode in="blur" />
              <feMergeNode in="SourceGraphic" />
            </feMerge>
          </filter>
        </defs>

        {/* Outermost tick ring */}
        <g className={isActive ? "rotate-cw-fast" : "rotate-cw-slow"} style={{ transformOrigin: `${cx}px ${cy}px` }}>
          {ticks.map((t, i) => (
            <line
              key={i}
              x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2}
              stroke="#00e5ff"
              strokeWidth={t.isLong ? 1.5 : 0.8}
              opacity={t.isLong ? 0.8 : 0.4}
              filter="url(#glow-subtle)"
            />
          ))}
        </g>

        {/* Outer dashed arc ring */}
        <g className={isActive ? "rotate-ccw-fast" : "rotate-ccw-slow"} style={{ transformOrigin: `${cx}px ${cy}px` }}>
          <circle
            cx={cx} cy={cy}
            r={size * 0.43}
            fill="none"
            stroke="#00e5ff"
            strokeWidth="1.5"
            strokeDasharray="8 4"
            opacity="0.5"
            filter="url(#glow-subtle)"
          />
          {/* Arc accent */}
          <path
            d={`M ${cx + size * 0.43} ${cy} A ${size * 0.43} ${size * 0.43} 0 0 1 ${cx} ${cy - size * 0.43}`}
            fill="none"
            stroke="#00e5ff"
            strokeWidth="3"
            opacity="0.9"
            filter="url(#glow-strong)"
          />
        </g>

        {/* Ring 3 */}
        <g className={isActive ? "rotate-cw-fast" : "rotate-cw-slow"} style={{ transformOrigin: `${cx}px ${cy}px`, animationDuration: isActive ? "10s" : "30s" }}>
          <circle
            cx={cx} cy={cy}
            r={size * 0.37}
            fill="none"
            stroke="#00e5ff"
            strokeWidth="2"
            strokeDasharray="120 20"
            opacity="0.7"
            filter="url(#glow-strong)"
          />
        </g>

        {/* Ring 4 */}
        <g className={isActive ? "rotate-ccw-fast" : "rotate-ccw-slow"} style={{ transformOrigin: `${cx}px ${cy}px`, animationDuration: isActive ? "7s" : "18s" }}>
          <circle
            cx={cx} cy={cy}
            r={size * 0.30}
            fill="none"
            stroke="#00e5ff"
            strokeWidth="2.5"
            strokeDasharray="60 10"
            opacity="0.75"
            filter="url(#glow-strong)"
          />
        </g>

        {/* Ring 5 - inner solid */}
        <g style={{ transformOrigin: `${cx}px ${cy}px` }}>
          <circle
            cx={cx} cy={cy}
            r={size * 0.22}
            fill="none"
            stroke="#00e5ff"
            strokeWidth="2"
            opacity="0.85"
            filter="url(#glow-strong)"
          />
        </g>

        {/* Innermost ring */}
        <circle
          cx={cx} cy={cy}
          r={size * 0.155}
          fill="hsl(187 100% 50% / 0.04)"
          stroke="#00e5ff"
          strokeWidth="1.5"
          opacity="0.9"
          filter="url(#glow-strong)"
        />

        {/* Center text */}
        <text
          x={cx} y={cy - 4}
          textAnchor="middle"
          dominantBaseline="middle"
          fill="#00e5ff"
          fontFamily="'Orbitron', sans-serif"
          fontSize={size * 0.07}
          fontWeight="700"
          letterSpacing="0.15em"
          filter="url(#glow-strong)"
          opacity="0.95"
        >
          J.A.R.V.I.S
        </text>
        <text
          x={cx} y={cy + size * 0.075}
          textAnchor="middle"
          dominantBaseline="middle"
          fill="#00e5ff"
          fontFamily="'Share Tech Mono', monospace"
          fontSize={size * 0.028}
          letterSpacing="0.2em"
          opacity="0.5"
        >
          {isActive ? "PROCESSING..." : isSpeaking ? "SPEAKING..." : "ONLINE"}
        </text>
      </svg>
    </div>
  );
}
