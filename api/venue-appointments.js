import { initializeApp, getApps, cert } from "firebase-admin/app"
import { getFirestore } from "firebase-admin/firestore"
import { requireVenue } from "./_lib/auth.js"

// Initialise Firebase Admin once per cold start
if (!getApps().length) {
  try {
    const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || "{}")
    initializeApp({ credential: cert(sa) })
  } catch (_) {}
}

const ID_RE = /^[a-zA-Z0-9_-]{1,64}$/
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/
const STATUSES = ["scheduled", "completed", "cancelled"]
const MAX_STR = 150

function cleanStr(v, max = MAX_STR) {
  return typeof v === "string" ? v.trim().slice(0, max) : ""
}

function sanitizeAppointment(input) {
  return {
    title: cleanStr(input?.title) || "Untitled Appointment",
    // Free text, not a whitelist — the UI offers presets but also lets the
    // planner type a meeting type that isn't listed (same pattern as
    // vendor roles in api/venue-events.js).
    type: cleanStr(input?.type, 40) || "other",
    date: typeof input?.date === "string" && DATE_RE.test(input.date) ? input.date : "",
    startTime: cleanStr(input?.startTime, 10),
    endTime: cleanStr(input?.endTime, 10),
    location: cleanStr(input?.location, 200),
    clientName: cleanStr(input?.clientName, 150),
    clientPhone: cleanStr(input?.clientPhone, 40),
    clientEmail: cleanStr(input?.clientEmail, 150),
    linkedEventId: input?.linkedEventId ? cleanStr(input.linkedEventId, 40) : null,
    status: STATUSES.includes(input?.status) ? input.status : "scheduled",
    notes: cleanStr(input?.notes, 300),
  }
}

export default async function handler(req, res) {
  const { venueId } = req.query || {}
  if (!venueId || !ID_RE.test(venueId)) return res.status(400).json({ error: "Invalid venueId" })
  if (!(await requireVenue(req, venueId))) return res.status(401).json({ error: "Unauthorized" })

  if (req.method === "GET") {
    try {
      const db = getFirestore()
      const col = db.collection("venues").doc(venueId).collection("appointments")

      if (req.query?.list === "1") {
        const snap = await col.orderBy("date", "asc").get()
        return res.status(200).json({ appointments: snap.docs.map(d => ({ id: d.id, ...d.data() })) })
      }

      const { appointmentId } = req.query || {}
      if (!appointmentId || !ID_RE.test(appointmentId)) return res.status(400).json({ error: "Invalid appointmentId" })
      const snap = await col.doc(appointmentId).get()
      if (!snap.exists) return res.status(404).json({ error: "Appointment not found" })
      return res.status(200).json({ id: snap.id, ...snap.data() })
    } catch (e) {
      return res.status(500).json({ error: "Lookup failed" })
    }
  }

  if (req.method === "PUT") {
    const { appointmentId } = req.body || {}
    const clean = sanitizeAppointment(req.body || {})

    try {
      const db = getFirestore()
      const col = db.collection("venues").doc(venueId).collection("appointments")

      if (appointmentId && ID_RE.test(appointmentId)) {
        await col.doc(appointmentId).set({ ...clean, updatedAt: new Date() }, { merge: true })
        return res.status(200).json({ id: appointmentId })
      }

      const ref = await col.add({ ...clean, createdAt: new Date(), updatedAt: new Date() })
      return res.status(200).json({ id: ref.id })
    } catch (e) {
      return res.status(500).json({ error: "Save failed" })
    }
  }

  if (req.method === "DELETE") {
    const { appointmentId } = req.query || {}
    if (!appointmentId || !ID_RE.test(appointmentId)) return res.status(400).json({ error: "Invalid appointmentId" })
    try {
      const db = getFirestore()
      await db.collection("venues").doc(venueId).collection("appointments").doc(appointmentId).delete()
      return res.status(200).json({ success: true })
    } catch (e) {
      return res.status(500).json({ error: "Delete failed" })
    }
  }

  res.setHeader("Allow", "GET, PUT, DELETE")
  return res.status(405).json({ error: "Method not allowed" })
}
