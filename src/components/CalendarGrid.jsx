import { useState } from "react"

const STATUS_COLOR = {
  inquiry: "#8a8a8a", tentative: "#c9a96e", confirmed: "#4ade80",
  cancelled: "#f87171", completed: "#60a5fa",
}
const APPOINTMENT_STATUS_COLOR = { scheduled: "#c9a96e", completed: "#4ade80", cancelled: "#f87171" }

// Pure client-side derivation of already-loaded events + appointments —
// no backend involved. Month grid with prev/next nav, today highlighted,
// colored dots per day, click a day to see that day's items below.
export default function CalendarGrid({ events, appointments, onSelectTab }) {
  const [month, setMonth] = useState(() => { const d = new Date(); d.setDate(1); return d })
  const [selectedDate, setSelectedDate] = useState(null)

  const todayStr = new Date().toISOString().slice(0, 10)
  const year = month.getFullYear(), monthIdx = month.getMonth()
  const firstDay = new Date(year, monthIdx, 1)
  const daysInMonth = new Date(year, monthIdx + 1, 0).getDate()
  const startWeekday = firstDay.getDay()

  const itemsByDate = {}
  for (const e of events) {
    if (!e.date) continue
    itemsByDate[e.date] = itemsByDate[e.date] || []
    itemsByDate[e.date].push({ kind: "event", label: e.eventName, color: STATUS_COLOR[e.status] || "#8a8a8a" })
  }
  for (const a of appointments) {
    if (!a.date) continue
    itemsByDate[a.date] = itemsByDate[a.date] || []
    itemsByDate[a.date].push({ kind: "appointment", label: a.title, color: APPOINTMENT_STATUS_COLOR[a.status] || "#8a8a8a" })
  }

  const cells = []
  for (let i = 0; i < startWeekday; i++) cells.push(null)
  for (let d = 1; d <= daysInMonth; d++) cells.push(d)

  const dateStr = d => `${year}-${String(monthIdx + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`
  const selectedItems = selectedDate ? (itemsByDate[selectedDate] || []) : []

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <button onClick={() => { const d = new Date(month); d.setMonth(d.getMonth() - 1); setMonth(d); setSelectedDate(null) }}
          className="text-white/40 hover:text-white transition px-2">‹</button>
        <p className="text-white font-serif text-lg">{month.toLocaleDateString("en-US", { month: "long", year: "numeric" })}</p>
        <button onClick={() => { const d = new Date(month); d.setMonth(d.getMonth() + 1); setMonth(d); setSelectedDate(null) }}
          className="text-white/40 hover:text-white transition px-2">›</button>
      </div>

      <div className="grid grid-cols-7 gap-1 mb-1">
        {["S", "M", "T", "W", "T", "F", "S"].map((d, i) => (
          <p key={i} className="text-center text-white/30 text-xs py-1">{d}</p>
        ))}
      </div>

      <div className="grid grid-cols-7 gap-1">
        {cells.map((d, i) => {
          if (!d) return <div key={i} />
          const ds = dateStr(d)
          const items = itemsByDate[ds] || []
          const isToday = ds === todayStr
          const isSelected = ds === selectedDate
          return (
            <button key={i} onClick={() => setSelectedDate(ds === selectedDate ? null : ds)}
              className="aspect-square rounded-lg flex flex-col items-center justify-center gap-0.5 transition p-1"
              style={{
                background: isSelected ? "rgba(201,169,110,0.15)" : "rgb(var(--lumi-fg) / 0.03)",
                border: isToday ? "1px solid #c9a96e" : "1px solid rgb(var(--lumi-fg) / 0.05)",
              }}>
              <span className="text-xs text-white/60">{d}</span>
              <div className="flex gap-0.5 flex-wrap justify-center">
                {items.slice(0, 3).map((it, j) => (
                  <span key={j} className="w-1.5 h-1.5 rounded-full" style={{ background: it.color }} />
                ))}
              </div>
            </button>
          )
        })}
      </div>

      {selectedDate && (
        <div className="mt-4 grid gap-2">
          <p className="text-white/40 text-xs uppercase tracking-widest">{selectedDate}</p>
          {selectedItems.length === 0 ? (
            <p className="text-white/30 text-sm">Nothing scheduled.</p>
          ) : (
            selectedItems.map((it, i) => (
              <button key={i} onClick={() => onSelectTab?.(it.kind === "event" ? "events" : "appointments")}
                className="text-left rounded-lg px-3 py-2 flex items-center gap-2 hover:bg-white/5 transition"
                style={{ background: "rgb(var(--lumi-fg) / 0.03)", border: "1px solid rgb(var(--lumi-fg) / 0.08)" }}>
                <span>{it.kind === "event" ? "🎉" : "🗓️"}</span>
                <span className="text-sm text-white/80">{it.label}</span>
              </button>
            ))
          )}
        </div>
      )}
    </div>
  )
}
