import { useParams } from "react-router-dom"
import CheckInView from "../components/CheckInView"

// Door check-in for a standalone venue event — fetches/toggles through
// api/venue-events.js instead of a direct Firestore read.
export default function VenueCheckIn() {
  const { venueId, eventId } = useParams()

  const fetchSeating = async () => {
    const res = await fetch(`/api/venue-events?venueId=${venueId}&eventId=${eventId}&action=seating`)
    if (!res.ok) return null
    const d = await res.json()
    if (!d.seating?.enabled) return null
    return { ...d.seating, title: d.eventName }
  }

  const toggleGuest = async (guestId) => {
    await fetch(`/api/venue-events?venueId=${venueId}&action=toggle-checkin`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ eventId, guestId }),
    })
  }

  return <CheckInView fetchSeating={fetchSeating} toggleGuest={toggleGuest} />
}
