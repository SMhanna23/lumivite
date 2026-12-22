import { motion } from "framer-motion"
import { useDashboardTheme } from "./ThemeContext"

// The gold/green/blue accent palette used across both dashboards was chosen
// to pop against a near-black page -- those same colors have genuinely poor
// contrast as *text* on a light background (they're all fairly light/mid-
// tone colors themselves). Darker equivalents for the few accents actually
// used here keep numbers legible in light mode without changing dark mode.
const LIGHT_ACCENT = {
  "#c9a96e": "#8a6a2f",
  "#4ade80": "#15803d",
  "#60a5fa": "#1d4ed8",
}

// Renders a small 7-day trend line from real counts (never fake/decorative
// data) -- e.g. how many orders came in each of the last 7 days.
function Sparkline({ data, color }) {
  if (!data || data.length < 2) return null
  const max = Math.max(...data, 1)
  const w = 100, h = 28
  const points = data.map((v, i) => {
    const x = (i / (data.length - 1)) * w
    const y = h - (v / max) * (h - 4) - 2
    return `${x},${y}`
  }).join(" ")
  return (
    <svg viewBox={`0 0 ${w} ${h}`} className="w-full h-7 mt-2" preserveAspectRatio="none">
      <polyline points={points} fill="none" stroke={color} strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" opacity="0.7" />
    </svg>
  )
}

export default function StatCard({ label, value, icon, color = "#c9a96e", delta, sparkline, delay = 0 }) {
  const theme = useDashboardTheme()
  const isLight = theme === "light"
  const displayColor = isLight ? (LIGHT_ACCENT[color] || color) : color

  return (
    <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
      transition={{ delay }}
      className="bg-white/3 border border-white/8 rounded-2xl p-5">
      <div className="flex items-center justify-between mb-3">
        <div className="w-11 h-11 rounded-xl flex items-center justify-center text-xl flex-shrink-0"
          style={{ background: `${color}${isLight ? "4d" : "1f"}` }}>
          {icon}
        </div>
        {typeof delta === "number" && delta !== 0 && (
          <span className="text-xs font-medium px-2 py-1 rounded-full"
            style={{ color: isLight ? "#15803d" : "#4ade80", background: isLight ? "#15803d26" : "#4ade8018" }}>
            +{delta} this week
          </span>
        )}
      </div>
      <p className="text-3xl font-light mb-1" style={{ color: displayColor }}>{value}</p>
      <p className="text-white/40 text-xs uppercase tracking-wider">{label}</p>
      {sparkline && <Sparkline data={sparkline} color={displayColor} />}
    </motion.div>
  )
}
