import { useState } from "react"

// Hand-built SVG charts — no chart library dependency, so these never add
// weight to the public invitation pages every guest loads (this app ships
// as one Vite bundle with no route-based code-splitting). Colors validated
// with the dataviz skill's palette validator against this app's own dark
// surface (#0a0806): status green/red for the single-series gain chart
// (paired with a direct $ label + sign, never color alone), two fixed
// categorical hues for the two-series revenue/cost chart.
const GOOD = "#0ca30c"
const CRITICAL = "#d03b3b"
const SERIES_REVENUE = "#3987e5"
const SERIES_COST = "#d95926"

function monthLabel(m) {
  return new Date(m + "-01").toLocaleDateString("en-US", { month: "short", year: "2-digit" })
}

export function GainByEventChart({ events }) {
  const data = events
    .filter(e => (e.budget?.clientCost || 0) > 0)
    .map(e => ({ id: e.id, label: e.eventName, date: e.date || "", gain: (Number(e.budget.clientCost) || 0) - (Number(e.budget.realCost) || 0) }))
    .sort((a, b) => a.date.localeCompare(b.date))

  const [hover, setHover] = useState(null)

  if (data.length === 0) return <p className="text-white/30 text-sm">No priced events yet — add a Cost Provided to Client on an event to see it here.</p>

  const width = 640, height = 240, padding = 28
  const maxAbs = Math.max(1, ...data.map(d => Math.abs(d.gain)))
  const zeroY = height / 2
  const scaleY = (height / 2 - 30) / maxAbs
  const groupW = (width - padding * 2) / data.length
  const barW = Math.min(44, groupW - 10)

  return (
    <div className="relative">
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto" style={{ maxHeight: 280 }}>
        <line x1={padding} y1={zeroY} x2={width - padding} y2={zeroY} stroke="rgb(var(--lumi-fg) / 0.15)" strokeWidth="1" />
        {data.map((d, i) => {
          const x = padding + i * groupW + (groupW - barW) / 2
          const barH = Math.max(Math.abs(d.gain) * scaleY, 2)
          const y = d.gain >= 0 ? zeroY - barH : zeroY
          const color = d.gain >= 0 ? GOOD : CRITICAL
          const isHover = hover?.id === d.id
          return (
            <g key={d.id}
              onMouseEnter={() => setHover({ id: d.id, x: x + barW / 2, y, label: d.label, value: d.gain })}
              onMouseLeave={() => setHover(null)} style={{ cursor: "pointer" }}>
              <rect x={x} y={y} width={barW} height={barH} rx={4} fill={color} opacity={isHover ? 1 : 0.85} />
              <text x={x + barW / 2} y={height - 6} textAnchor="middle" fontSize="9" fill="rgb(var(--lumi-fg) / 0.35)">
                {d.date ? d.date.slice(5) : ""}
              </text>
            </g>
          )
        })}
      </svg>
      {hover && (
        <div className="absolute pointer-events-none text-xs bg-black/90 border border-white/10 rounded-lg px-2.5 py-1.5 text-white whitespace-nowrap z-10"
          style={{ left: `${(hover.x / width) * 100}%`, top: `${(hover.y / height) * 100}%`, transform: "translate(-50%, -120%)" }}>
          <p className="font-medium">{hover.label}</p>
          <p style={{ color: hover.value >= 0 ? "#4ade80" : "#f87171" }}>
            {hover.value >= 0 ? "📈 +" : "📉 "}${Math.abs(hover.value).toLocaleString()}
          </p>
        </div>
      )}
    </div>
  )
}

export function RevenueVsCostChart({ events }) {
  const byMonth = {}
  for (const e of events) {
    if (!((e.budget?.clientCost || 0) > 0) || !e.date) continue
    const m = e.date.slice(0, 7)
    byMonth[m] = byMonth[m] || { revenue: 0, cost: 0 }
    byMonth[m].revenue += Number(e.budget.clientCost) || 0
    byMonth[m].cost += Number(e.budget.realCost) || 0
  }
  const months = Object.keys(byMonth).sort()
  const [hover, setHover] = useState(null)

  if (months.length === 0) return <p className="text-white/30 text-sm">No priced events yet.</p>

  const width = 640, height = 240, padding = 32
  const maxVal = Math.max(1, ...months.flatMap(m => [byMonth[m].revenue, byMonth[m].cost]))
  const groupW = (width - padding * 2) / months.length
  const barW = Math.min(26, groupW / 2 - 6)
  const scaleY = (height - padding - 24) / maxVal

  return (
    <div className="relative">
      <div className="flex items-center gap-4 mb-2 text-xs text-white/60">
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full inline-block" style={{ background: SERIES_REVENUE }} />Revenue</span>
        <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full inline-block" style={{ background: SERIES_COST }} />Real Cost</span>
      </div>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full h-auto" style={{ maxHeight: 280 }}>
        <line x1={padding} y1={height - padding} x2={width - padding} y2={height - padding} stroke="rgb(var(--lumi-fg) / 0.15)" strokeWidth="1" />
        {months.map((m, i) => {
          const gx = padding + i * groupW
          const rev = byMonth[m].revenue, cost = byMonth[m].cost
          const revH = Math.max(rev * scaleY, 2), costH = Math.max(cost * scaleY, 2)
          const revX = gx + groupW / 2 - barW - 2
          const costX = gx + groupW / 2 + 2
          return (
            <g key={m}>
              <rect x={revX} y={height - padding - revH} width={barW} height={revH} rx={3} fill={SERIES_REVENUE}
                opacity={hover?.key === `${m}-r` ? 1 : 0.85} style={{ cursor: "pointer" }}
                onMouseEnter={() => setHover({ key: `${m}-r`, x: revX + barW / 2, y: height - padding - revH, label: `${monthLabel(m)} · Revenue`, value: rev })}
                onMouseLeave={() => setHover(null)} />
              <rect x={costX} y={height - padding - costH} width={barW} height={costH} rx={3} fill={SERIES_COST}
                opacity={hover?.key === `${m}-c` ? 1 : 0.85} style={{ cursor: "pointer" }}
                onMouseEnter={() => setHover({ key: `${m}-c`, x: costX + barW / 2, y: height - padding - costH, label: `${monthLabel(m)} · Real Cost`, value: cost })}
                onMouseLeave={() => setHover(null)} />
              <text x={gx + groupW / 2} y={height - padding + 16} textAnchor="middle" fontSize="9" fill="rgb(var(--lumi-fg) / 0.4)">
                {monthLabel(m)}
              </text>
            </g>
          )
        })}
      </svg>
      {hover && (
        <div className="absolute pointer-events-none text-xs bg-black/90 border border-white/10 rounded-lg px-2.5 py-1.5 text-white whitespace-nowrap z-10"
          style={{ left: `${(hover.x / width) * 100}%`, top: `${(hover.y / height) * 100}%`, transform: "translate(-50%, -120%)" }}>
          <p className="font-medium">{hover.label}</p>
          <p>${hover.value.toLocaleString()}</p>
        </div>
      )}
    </div>
  )
}
