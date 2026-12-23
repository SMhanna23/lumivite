import { useState } from "react"

// Hand-built SVG charts, same technique as FinanceCharts.jsx (no new chart
// library dependency) -- real counts only, never decorative data.

// One horizontal bar per status -- status colors are the already-reserved
// STATUS_CONFIG/STATUS_COLOR palette used everywhere else in these dashboards,
// each bar carries its own name + count directly, so no legend is needed.
export function StatusBreakdownChart({ data }) {
  const total = data.reduce((sum, d) => sum + d.count, 0)
  if (total === 0) return <p className="text-white/30 text-sm">Nothing yet.</p>
  const max = Math.max(...data.map(d => d.count), 1)

  return (
    <div className="space-y-3">
      {data.map(d => (
        <div key={d.label}>
          <div className="flex items-center justify-between text-xs mb-1">
            <span className="text-white/60">{d.label}</span>
            <span className="font-medium" style={{ color: d.color }}>{d.count}</span>
          </div>
          <div className="h-2 rounded-full bg-white/5 overflow-hidden">
            <div className="h-full rounded-full transition-all duration-500"
              style={{ width: `${(d.count / max) * 100}%`, background: d.color }} />
          </div>
        </div>
      ))}
    </div>
  )
}

// Two-series 7-day trend (orders vs RSVPs) -- direct-labeled legend (2 series),
// per-point hover tooltip matching the pattern already established in
// FinanceCharts.jsx's bar charts.
export function TrendChart({ series }) {
  const [hover, setHover] = useState(null)
  const width = 640, height = 180, padding = 24
  const allVals = series.flatMap(s => s.data)
  const max = Math.max(...allVals, 1)
  const days = series[0]?.data.length || 7
  const stepX = (width - padding * 2) / (days - 1)
  const scaleY = (height - padding * 2) / max

  const pointsFor = (data) => data.map((v, i) => ({
    x: padding + i * stepX,
    y: height - padding - v * scaleY,
    v,
  }))

  return (
    <div className="relative">
      <div className="flex items-center gap-4 mb-2 text-xs text-white/60">
        {series.map(s => (
          <span key={s.label} className="flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-full inline-block" style={{ background: s.color }} />
            {s.label}
          </span>
        ))}
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto" style={{ maxHeight: 200 }}>
        <line x1={padding} y1={height - padding} x2={width - padding} y2={height - padding} stroke="rgb(var(--lumi-fg) / 0.15)" strokeWidth="1" />
        {series.map(s => {
          const pts = pointsFor(s.data)
          return (
            <g key={s.label}>
              <polyline points={pts.map(p => `${p.x},${p.y}`).join(" ")} fill="none" stroke={s.color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" opacity="0.85" />
              {pts.map((p, i) => (
                <circle key={i} cx={p.x} cy={p.y} r={hover?.key === `${s.label}-${i}` ? 5 : 3.5} fill={s.color}
                  style={{ cursor: "pointer" }}
                  onMouseEnter={() => setHover({ key: `${s.label}-${i}`, x: p.x, y: p.y, label: s.label, value: p.v })}
                  onMouseLeave={() => setHover(null)} />
              ))}
            </g>
          )
        })}
      </svg>
      {hover && (
        <div className="absolute pointer-events-none text-xs bg-black/90 border border-white/10 rounded-lg px-2.5 py-1.5 text-white whitespace-nowrap z-10"
          style={{ left: `${(hover.x / width) * 100}%`, top: `${(hover.y / height) * 100}%`, transform: "translate(-50%, -130%)" }}>
          <p className="font-medium">{hover.label}</p>
          <p>{hover.value}</p>
        </div>
      )}
    </div>
  )
}
