type Point = { label: string; percent: number; passed: boolean };

export function TrendChart({ data }: { data: Point[] }) {
  if (data.length === 0) {
    return <p className="text-sm text-slate-400 text-center py-4">No data yet.</p>;
  }

  const W = 400;
  const H = 100;
  const PAD = 12;
  const chartW = W - PAD * 2;
  const chartH = H - PAD * 2;

  const xs = data.map((_, i) =>
    PAD + (data.length === 1 ? chartW / 2 : (i / (data.length - 1)) * chartW)
  );
  const ys = data.map((d) => PAD + chartH - (d.percent / 100) * chartH);
  const polyline = xs.map((x, i) => `${x},${ys[i]}`).join(" ");

  // 75% passing line y-position
  const passingY = PAD + chartH - 0.75 * chartH;

  return (
    <svg viewBox={`0 0 ${W} ${H}`} className="w-full h-24" aria-label="Score trend chart">
      {/* Passing mark dashed line */}
      <line
        x1={PAD}
        y1={passingY}
        x2={W - PAD}
        y2={passingY}
        stroke="#F59E0B"
        strokeWidth="1"
        strokeDasharray="4 3"
      />
      <text x={W - PAD + 2} y={passingY + 4} fontSize="8" fill="#94a3b8">
        75%
      </text>

      {/* Score line */}
      <polyline
        fill="none"
        stroke="#800000"
        strokeWidth="2"
        points={polyline}
        strokeLinejoin="round"
        strokeLinecap="round"
      />

      {/* Data points — green if passed, red if failed */}
      {data.map((d, i) => (
        <circle
          key={i}
          cx={xs[i]}
          cy={ys[i]}
          r={4}
          fill={d.passed ? "#22c55e" : "#ef4444"}
          stroke="white"
          strokeWidth="1.5"
        >
          <title>
            {d.label}: {d.percent.toFixed(1)}% ({d.passed ? "PASS" : "FAIL"})
          </title>
        </circle>
      ))}
    </svg>
  );
}
