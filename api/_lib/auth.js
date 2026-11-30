import { getAuth } from "firebase-admin/auth"
import { getFirestore } from "firebase-admin/firestore"

function bearerToken(req) {
  const header = req.headers.authorization || ""
  return header.startsWith("Bearer ") ? header.slice(7) : null
}

// Verifies the token belongs to the owner (the single business-owner account).
// Use for anything that should never be visible to a venue account: finance,
// planner-link management, venue account management itself, etc.
export async function requireOwner(req) {
  const token = bearerToken(req)
  if (!token) return false
  try {
    const decoded = await getAuth().verifyIdToken(token)
    return decoded.role === "owner"
  } catch {
    return false
  }
}

// Verifies the token belongs to the owner, OR to the venue account matching
// venueId. Use for venue-scoped data (events, seating, vendors) so a venue
// can only ever touch its own data, while the owner can still manage/support
// any venue.
export async function requireVenue(req, venueId) {
  const token = bearerToken(req)
  if (!token) return false
  try {
    const decoded = await getAuth().verifyIdToken(token)
    if (decoded.role === "owner") return true
    if (decoded.role !== "venue" || decoded.venueId !== venueId) return false
    if (decoded.active === false) return false
    // api/venues.js keeps the `active` claim in sync on pause/activate/
    // delete, but an ALREADY-ISSUED token won't reflect a change until it
    // refreshes — this Firestore check is the authoritative one, checked
    // here since every venue-scoped endpoint already calls through this.
    const snap = await getFirestore().collection("venues").doc(venueId).get()
    return snap.exists && snap.data().status !== "paused"
  } catch {
    return false
  }
}
