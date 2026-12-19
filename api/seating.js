import { initializeApp, getApps, cert } from "firebase-admin/app"
import { getFirestore } from "firebase-admin/firestore"

// Initialise Firebase Admin once per cold start
if (!getApps().length) {
  try {
    const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || "{}")
    initializeApp({ credential: cert(sa) })
  } catch (_) {}
}

const MAX_TABLES = 300
const MAX_ELEMENTS = 100
const MAX_GUESTS = 3000
const MAX_STR = 120

function cleanStr(v, max = MAX_STR) {
  return typeof v === "string" ? v.slice(0, max) : ""
}

// Trust nothing from the client beyond shape/size — this endpoint has no auth,
// only the invitation's slug (which is a human-chosen couple name, not a
// random token, so this is a soft deterrent rather than a hard guarantee),
// so a corrupt or oversized payload must be rejected rather than written
// as-is.
function sanitizeSeating(input) {
  if (!input || typeof input !== "object") return null

  const tables = Array.isArray(input.tables) ? input.tables.slice(0, MAX_TABLES).map(t => ({
    id: cleanStr(t?.id, 40),
    label: cleanStr(t?.label) || "Table",
    capacity: Math.max(1, Math.min(200, Number(t?.capacity) || 1)),
    shape: t?.shape === "rect" ? "rect" : "round",
    side: ["groom", "bride", "mixed"].includes(t?.side) ? t.side : "mixed",
    x: Number.isFinite(t?.x) ? t.x : 0,
    y: Number.isFinite(t?.y) ? t.y : 0,
  })).filter(t => t.id) : []

  const elements = Array.isArray(input.elements) ? input.elements.slice(0, MAX_ELEMENTS).map(e => ({
    id: cleanStr(e?.id, 40),
    type: cleanStr(e?.type, 40) || "dancefloor",
    label: cleanStr(e?.label) || "Element",
    x: Number.isFinite(e?.x) ? e.x : 0,
    y: Number.isFinite(e?.y) ? e.y : 0,
  })).filter(e => e.id) : []

  const guests = Array.isArray(input.guests) ? input.guests.slice(0, MAX_GUESTS).map(g => ({
    id: cleanStr(g?.id, 40),
    name: cleanStr(g?.name),
    persons: Math.max(1, Math.min(50, Number(g?.persons) || 1)),
    side: ["groom", "bride", "mixed"].includes(g?.side) ? g.side : "mixed",
    tableId: g?.tableId ? cleanStr(g.tableId, 40) : null,
    source: g?.source === "rsvp" ? "rsvp" : "manual",
    rsvpId: g?.rsvpId ? cleanStr(g.rsvpId, 60) : null,
    checkedIn: !!g?.checkedIn,
    checkedInAt: g?.checkedIn && typeof g?.checkedInAt === "string" ? cleanStr(g.checkedInAt, 40) : null,
  })).filter(g => g.id && g.name) : []

  return { enabled: !!input.enabled, tables, elements, guests }
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.setHeader("Allow", "POST")
    return res.status(405).json({ error: "Method not allowed" })
  }

  // Narrow, transactional toggle for door check-in — never a full-seating
  // overwrite. A coordinator's editor and a door-staff phone can both be
  // open at once; two full-object POSTs racing would silently clobber each
  // other, so this reads the doc fresh inside the transaction and flips
  // exactly one guest.
  if (req.query?.action === "toggle-checkin") {
    const { slug, guestId } = req.body || {}
    if (!slug || !/^[a-zA-Z0-9_-]{1,100}$/.test(slug)) return res.status(400).json({ error: "Invalid slug" })
    if (!guestId || typeof guestId !== "string") return res.status(400).json({ error: "Invalid guestId" })
    try {
      const db = getFirestore()
      const ref = db.collection("invitations").doc(slug)
      const checkedIn = await db.runTransaction(async (tx) => {
        const snap = await tx.get(ref)
        if (!snap.exists) throw new Error("not-found")
        const guests = Array.isArray(snap.data().seating?.guests) ? snap.data().seating.guests : []
        let next = null
        const updated = guests.map(g => {
          if (g.id !== guestId) return g
          next = !g.checkedIn
          return { ...g, checkedIn: next, checkedInAt: next ? new Date().toISOString() : null }
        })
        tx.update(ref, { "seating.guests": updated, updatedAt: new Date() })
        return next
      })
      return res.status(200).json({ success: true, checkedIn })
    } catch (e) {
      if (e.message === "not-found") return res.status(404).json({ error: "Not found" })
      return res.status(500).json({ error: "Toggle failed" })
    }
  }

  const { slug, seating } = req.body || {}

  if (!slug || !/^[a-zA-Z0-9_-]{1,100}$/.test(slug)) {
    return res.status(400).json({ error: "Invalid slug" })
  }

  const clean = sanitizeSeating(seating)
  if (!clean) {
    return res.status(400).json({ error: "Invalid seating payload" })
  }

  try {
    const db = getFirestore()
    const ref = db.collection("invitations").doc(slug)
    const snap = await ref.get()
    if (!snap.exists) {
      return res.status(404).json({ error: "Invitation not found" })
    }
    await ref.update({ seating: clean, updatedAt: new Date() })
    return res.status(200).json({ success: true })
  } catch (e) {
    return res.status(500).json({ error: "Save failed" })
  }
}
