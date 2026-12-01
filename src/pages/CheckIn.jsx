import { useParams } from "react-router-dom"
import { doc, getDoc } from "firebase/firestore"
import { db } from "../firebase"
import CheckInView from "../components/CheckInView"

// Door check-in for an event linked to a Lumivite invitation — reads
// Firestore directly, matching SeatFinder.jsx's existing precedent for
// invitation data (the no-direct-read rule is for venue data, not this).
export default function CheckIn() {
  const { slug } = useParams()

  const fetchSeating = async () => {
    const snap = await getDoc(doc(db, "invitations", slug))
    if (!snap.exists()) return null
    const d = snap.data()
    if (!d.seating?.enabled) return null
    const title = d.template === "birthday" ? d.name
      : d.template === "occasion" ? d.title
      : `${d.groom} & ${d.bride}`
    return { ...d.seating, title }
  }

  const toggleGuest = async (guestId) => {
    await fetch("/api/seating?action=toggle-checkin", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ slug, guestId }),
    })
  }

  return <CheckInView fetchSeating={fetchSeating} toggleGuest={toggleGuest} />
}
