import { useState, useEffect, useCallback } from "react"
import { useParams } from "react-router-dom"
import SeatingEditor, { emptySeating } from "../components/SeatingEditor"

// Venue-event equivalent of SeatingLink.jsx — for a standalone event with
// no linked Lumivite invitation. Fetches/saves through api/venue-events.js
// instead of reading Firestore directly (no security rules exist to allow
// that safely for venue data, unlike invitations).
export default function VenueSeatingLink() {
  const { venueId, eventId } = useParams()
  const [status, setStatus] = useState("loading") // loading | notfound | ready
  const [seating, setSeating] = useState(null)
  const [eventName, setEventName] = useState("")

  useEffect(() => {
    const load = async () => {
      try {
        const res = await fetch(`/api/venue-events?venueId=${venueId}&eventId=${eventId}&action=seating`)
        if (!res.ok) { setStatus("notfound"); return }
        const d = await res.json()
        setEventName(d.eventName || "")
        setSeating({ ...emptySeating(), ...(d.seating || {}) })
        setStatus("ready")
      } catch {
        setStatus("notfound")
      }
    }
    load()
  }, [venueId, eventId])

  const onSave = useCallback(async (next) => {
    await fetch(`/api/venue-events?venueId=${venueId}&action=seating`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eventId, seating: next }),
    })
  }, [venueId, eventId])

  if (status === "loading") return (
    <div className="min-h-screen bg-[#0c0b09] flex items-center justify-center">
      <p className="text-[#c9a96e] font-serif text-xl animate-pulse">Loading seating plan...</p>
    </div>
  )

  if (status === "notfound") return (
    <div className="min-h-screen bg-[#0c0b09] flex flex-col items-center justify-center gap-4 text-center px-6">
      <p className="text-4xl">🪑</p>
      <p className="text-white font-serif text-2xl">Seating link not found</p>
      <p className="text-white/40 text-sm">The link may be incorrect or expired.</p>
    </div>
  )

  return (
    <div className="min-h-screen bg-[#0c0b09] text-white" style={{ fontFamily: "'Jost', sans-serif" }}>
      <div className="text-center pt-10 pb-4 px-6"
        style={{ background: "radial-gradient(ellipse at 50% 0%, #1a1508, #0c0b09)" }}>
        <p className="text-[#c9a96e] tracking-[0.3em] text-xs uppercase mb-2">Seating Plan</p>
        <h1 className="font-serif text-3xl font-light text-white">{eventName}</h1>
      </div>
      <SeatingEditor
        docId={eventId}
        initialSeating={seating}
        onSave={onSave}
        title="🪑 Seating Arrangement"
        allowRsvpSync={false}
        seatUrl={`https://www.lumivite.net/venue-seat/${venueId}/${eventId}`}
        checkInUrl={`https://www.lumivite.net/venue-check-in/${venueId}/${eventId}`}
      />
    </div>
  )
}
