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
const MAX_STR = 150

function cleanStr(v, max = MAX_STR) {
  return typeof v === "string" ? v.trim().slice(0, max) : ""
}

function sanitizeReminder(input) {
  return {
    title: cleanStr(input?.title) || "Untitled Reminder",
    dueDate: typeof input?.dueDate === "string" && DATE_RE.test(input.dueDate) ? input.dueDate : "",
    linkedEventId: input?.linkedEventId ? cleanStr(input.linkedEventId, 40) : null,
    done: !!input?.done,
  }
}

export default async function handler(req, res) {
  const { venueId } = req.query || {}
  if (!venueId || !ID_RE.test(venueId)) return res.status(400).json({ error: "Invalid venueId" })
  if (!(await requireVenue(req, venueId))) return res.status(401).json({ error: "Unauthorized" })

  if (req.method === "GET") {
    try {
      const db = getFirestore()
      const col = db.collection("venues").doc(venueId).collection("reminders")

      if (req.query?.list === "1") {
        const snap = await col.orderBy("createdAt", "desc").get()
        return res.status(200).json({ reminders: snap.docs.map(d => ({ id: d.id, ...d.data() })) })
      }

      const { reminderId } = req.query || {}
      if (!reminderId || !ID_RE.test(reminderId)) return res.status(400).json({ error: "Invalid reminderId" })
      const snap = await col.doc(reminderId).get()
      if (!snap.exists) return res.status(404).json({ error: "Reminder not found" })
      return res.status(200).json({ id: snap.id, ...snap.data() })
    } catch (e) {
      return res.status(500).json({ error: "Lookup failed" })
    }
  }

  if (req.method === "PUT") {
    const { reminderId } = req.body || {}
    const clean = sanitizeReminder(req.body || {})

    try {
      const db = getFirestore()
      const col = db.collection("venues").doc(venueId).collection("reminders")

      if (reminderId && ID_RE.test(reminderId)) {
        await col.doc(reminderId).set(clean, { merge: true })
        return res.status(200).json({ id: reminderId })
      }

      const ref = await col.add({ ...clean, createdAt: new Date() })
      return res.status(200).json({ id: ref.id })
    } catch (e) {
      return res.status(500).json({ error: "Save failed" })
    }
  }

  if (req.method === "DELETE") {
    const { reminderId } = req.query || {}
    if (!reminderId || !ID_RE.test(reminderId)) return res.status(400).json({ error: "Invalid reminderId" })
    try {
      const db = getFirestore()
      await db.collection("venues").doc(venueId).collection("reminders").doc(reminderId).delete()
      return res.status(200).json({ success: true })
    } catch (e) {
      return res.status(500).json({ error: "Delete failed" })
    }
  }

  res.setHeader("Allow", "GET, PUT, DELETE")
  return res.status(405).json({ error: "Method not allowed" })
}
