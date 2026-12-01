import { useState, useEffect } from "react"
import { useParams } from "react-router-dom"

const STATUS_COLOR = {
  inquiry: "#8a8a8a", tentative: "#c9a96e", confirmed: "#4ade80",
  cancelled: "#f87171", completed: "#60a5fa",
}

export default function EventShareLink() {
  const { venueId, eventId } = useParams()
  const [status, setStatus] = useState("loading") // loading | notfound | ready
  const [event, setEvent] = useState(null)

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch(`/api/venue-events?venueId=${venueId}&eventId=${eventId}&public=client`)
        if (!res.ok) { setStatus("notfound"); return }
        setEvent(await res.json())
        setStatus("ready")
      } catch {
        setStatus("notfound")
      }
    }
    load()
  }, [venueId, eventId])

  if (status === "loading") return (
    <div className="min-h-screen bg-[#0c0b09] flex items-center justify-center">
      <p className="text-[#c9a96e] font-serif text-xl animate-pulse">Loading...</p>
    </div>
  )

  if (status === "notfound") return (
    <div className="min-h-screen bg-[#0c0b09] flex flex-col items-center justify-center gap-4 text-center px-6">
      <p className="text-4xl">💍</p>
      <p className="text-white font-serif text-2xl">Link not found</p>
      <p className="text-white/40 text-sm">This event link may be incorrect or expired.</p>
    </div>
  )

  return (
    <div className="min-h-screen bg-[#0c0b09] text-white px-6 py-10" style={{ fontFamily: "'Jost', sans-serif" }}>
      <div className="max-w-xl mx-auto">
        <div className="text-center mb-10">
          <p className="text-[#c9a96e] tracking-[0.3em] text-xs uppercase mb-2">Your Event</p>
          <h1 className="font-serif text-3xl font-light">{event.eventName}</h1>
          <p className="text-white/40 text-sm mt-2">
            {event.date} {event.startTime ? `· ${event.startTime}` : ""}{event.endTime ? ` – ${event.endTime}` : ""} {event.hallName ? `· ${event.hallName}` : ""}
          </p>
          {event.status && (
            <span className="inline-block mt-3 text-xs px-3 py-1 rounded-full capitalize" style={{ background: `${STATUS_COLOR[event.status]}22`, color: STATUS_COLOR[event.status] }}>
              {event.status}
            </span>
          )}
        </div>

        {event.budget?.clientCost > 0 && (
          <div className="mb-10 rounded-xl p-5" style={{ background: "rgba(255,255,255,0.03)", border: "1px solid rgba(255,255,255,0.08)" }}>
            <p className="text-[#c9a96e] text-xs uppercase tracking-widest mb-3">Payment</p>
            <div className="flex items-center justify-between">
              <p className="text-white/50 text-sm">Total</p>
              <p className="text-white text-sm">${event.budget.clientCost.toLocaleString()}</p>
            </div>
            <div className="flex items-center justify-between mt-1.5">
              <p className="text-white/50 text-sm">Remaining Balance</p>
              <p className="text-sm font-medium" style={{ color: event.budget.remaining <= 0 ? "#4ade80" : "#facc15" }}>
                {event.budget.remaining <= 0 ? "Paid in full" : `$${event.budget.remaining.toLocaleString()}`}
              </p>
            </div>
            {event.budget.scheduledDate && event.budget.remaining > 0 && (
              <p className="text-white/30 text-xs mt-2">Next payment expected: {event.budget.scheduledDate}</p>
            )}
          </div>
        )}

        {event.timeline?.length > 0 ? (
          <div>
            <p className="text-[#c9a96e] text-xs uppercase tracking-widest mb-3">Your Day's Timeline</p>
            <div className="grid gap-2">
              {event.timeline.map(t => (
                <div key={t.id} className="flex items-center gap-4 rounded-lg px-4 py-3" style={{ background: "rgba(255,255,255,0.03)" }}>
                  <span className="text-[#c9a96e] text-sm font-mono">{t.time}</span>
                  <span className="text-white/80 text-sm">{t.label}</span>
                </div>
              ))}
            </div>
          </div>
        ) : (
          <p className="text-white/30 text-sm text-center">The timeline hasn't been added yet — check back soon.</p>
        )}
      </div>
    </div>
  )
}
