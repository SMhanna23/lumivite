import { useState, useEffect, useMemo } from "react"

// Shared UI for door check-in — no camera/QR-scanning logic at all (the QR
// code just links here; scanning it with a phone camera opens this page,
// nothing more). Door staff search a name and tap to toggle. Decoupled
// from its backend via fetchSeating/toggleGuest props, same pattern
// SeatingEditor.jsx already uses via its onSave prop — one page reads an
// invitation directly, the other goes through api/venue-events.js.
export default function CheckInView({ fetchSeating, toggleGuest }) {
  const [data, setData] = useState(null)
  const [status, setStatus] = useState("loading") // loading | disabled | notfound | ready
  const [queryText, setQueryText] = useState("")

  const load = async () => {
    try {
      const result = await fetchSeating()
      if (!result) { setStatus("disabled"); return }
      setData(result)
      setStatus("ready")
    } catch {
      setStatus("notfound")
    }
  }

  useEffect(() => { load() }, [])

  const guests = data?.guests || []
  const tables = data?.tables || []
  const tableById = useMemo(() => Object.fromEntries(tables.map(t => [t.id, t])), [tables])
  const arrived = guests.filter(g => g.checkedIn).length

  const matches = useMemo(() => {
    const q = queryText.trim().toLowerCase()
    if (!q) return guests
    return guests.filter(g => g.name.toLowerCase().includes(q))
  }, [queryText, guests])

  const onToggle = async (guest) => {
    setData(d => ({ ...d, guests: d.guests.map(g => g.id === guest.id ? { ...g, checkedIn: !g.checkedIn } : g) }))
    try { await toggleGuest(guest.id) } catch (_) {}
  }

  if (status === "loading") return (
    <div className="min-h-screen bg-[#0c0b09] flex items-center justify-center">
      <p className="text-[#c9a96e] font-serif text-xl animate-pulse">Loading...</p>
    </div>
  )

  if (status === "disabled" || status === "notfound") return (
    <div className="min-h-screen bg-[#0c0b09] flex flex-col items-center justify-center gap-4 text-center px-6">
      <p className="text-4xl">🚪</p>
      <p className="text-white font-serif text-2xl">Check-in not available</p>
      <p className="text-white/40 text-sm">This link may be incorrect, or seating hasn't been enabled yet.</p>
    </div>
  )

  return (
    <div className="min-h-screen bg-[#0c0b09] text-white" style={{ fontFamily: "'Jost', sans-serif" }}>
      <div className="text-center pt-10 pb-6 px-6" style={{ background: "radial-gradient(ellipse at 50% 0%, #1a1508, #0c0b09)" }}>
        <p className="text-[#c9a96e] tracking-[0.3em] text-xs uppercase mb-2">Door Check-In</p>
        <h1 className="font-serif text-3xl font-light text-white mb-2">{data.title}</h1>
        <p className="text-white/40 text-sm">{arrived} of {guests.length} arrived</p>
      </div>

      <div className="max-w-md mx-auto px-6 pb-20">
        <input autoFocus value={queryText} onChange={e => setQueryText(e.target.value)} placeholder="Search guest name..."
          className="w-full bg-white/5 border border-white/10 rounded-xl px-5 py-4 text-white placeholder-white/25 text-base focus:outline-none focus:border-[#c9a96e] transition mb-4" />
        <div className="grid gap-2">
          {matches.map(g => {
            const table = tableById[g.tableId]
            return (
              <button key={g.id} onClick={() => onToggle(g)}
                className="w-full flex items-center justify-between px-5 py-3.5 rounded-xl text-left transition"
                style={{ background: g.checkedIn ? "rgba(74,222,128,0.1)" : "rgba(255,255,255,0.03)", border: `1px solid ${g.checkedIn ? "rgba(74,222,128,0.3)" : "rgba(255,255,255,0.08)"}` }}>
                <span className="flex flex-col">
                  <span className="text-white text-sm">{g.name} {g.persons > 1 ? `(${g.persons})` : ""}</span>
                  <span className="text-xs mt-0.5" style={{ color: table ? "#c9a96e" : "rgba(255,255,255,0.25)" }}>
                    {table ? `🪑 ${table.label}` : "No table assigned"}
                  </span>
                </span>
                <span className="text-xs flex-shrink-0 ml-3" style={{ color: g.checkedIn ? "#4ade80" : "rgba(255,255,255,0.3)" }}>
                  {g.checkedIn ? "✓ Arrived" : "Tap to check in"}
                </span>
              </button>
            )
          })}
          {matches.length === 0 && <p className="text-white/30 text-sm text-center py-6">No guests found.</p>}
        </div>
      </div>
    </div>
  )
}
