import { initializeApp, getApps, cert } from "firebase-admin/app"
import { getFirestore, FieldValue } from "firebase-admin/firestore"
import { getStorage } from "firebase-admin/storage"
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
const EVENT_TYPES = ["wedding", "corporate", "other"]
const STATUSES = ["inquiry", "tentative", "confirmed", "cancelled", "completed"]
const CEREMONY_SETTINGS = ["indoor", "outdoor"]
const MAX_VENDORS = 30
const MAX_TIMELINE = 60
const MAX_PAYMENTS = 24
const MAX_STR = 150
const STORAGE_BUCKET = "lumivite-caa28.firebasestorage.app"
const ATTACHMENT_MIME_TYPES = ["application/pdf", "image/jpeg", "image/png", "image/webp"]
const MAX_ATTACHMENT_BYTES = 3 * 1024 * 1024 // 3MB raw — keeps the base64 body comfortably under Vercel's 4.5MB request cap
const MAX_ATTACHMENTS = 10

function sanitizeFilename(name) {
  return String(name || "file").replace(/[^a-zA-Z0-9._-]/g, "_").slice(-100) || "file"
}

const MAX_TABLES = 300
const MAX_ELEMENTS = 100
const MAX_GUESTS = 3000

// Copied from api/seating.js's sanitizeSeating (not shared — matches this
// project's per-file convention) for standalone events with no linked
// Lumivite invitation. This endpoint has no auth beyond venueId+eventId
// unguessability, same trust model as api/seating.js, so nothing here may
// be trusted beyond shape/size.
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

function cleanStr(v, max = MAX_STR) {
  return typeof v === "string" ? v.trim().slice(0, max) : ""
}

function sanitizeVendors(input) {
  if (!Array.isArray(input)) return []
  return input.slice(0, MAX_VENDORS).map(v => ({
    id: cleanStr(v?.id, 40) || Math.random().toString(36).slice(2, 10),
    // Free text, not a whitelist — the admin UI offers presets but also
    // lets the venue type a role that isn't listed.
    role: cleanStr(v?.role, 40) || "other",
    name: cleanStr(v?.name),
    phone: cleanStr(v?.phone, 40),
    email: cleanStr(v?.email, 150),
    notes: cleanStr(v?.notes, 300),
  })).filter(v => v.name)
}

function sanitizeTimeline(input) {
  if (!Array.isArray(input)) return []
  return input.slice(0, MAX_TIMELINE).map(t => ({
    id: cleanStr(t?.id, 40) || Math.random().toString(36).slice(2, 10),
    time: cleanStr(t?.time, 20),
    label: cleanStr(t?.label, 150),
    assignedVendorId: t?.assignedVendorId ? cleanStr(t.assignedVendorId, 40) : null,
  })).filter(t => t.label)
}

function sanitizePayments(input) {
  if (!Array.isArray(input)) return []
  return input.slice(0, MAX_PAYMENTS).map(p => ({
    id: cleanStr(p?.id, 40) || Math.random().toString(36).slice(2, 10),
    amount: Math.max(0, Math.min(1000000, Number(p?.amount) || 0)),
    date: typeof p?.date === "string" && DATE_RE.test(p.date) ? p.date : "",
    note: cleanStr(p?.note, 150),
  }))
}

function sanitizeEvent(input) {
  const budget = input?.budget || {}
  return {
    eventName: cleanStr(input?.eventName) || "Untitled Event",
    eventType: EVENT_TYPES.includes(input?.eventType) ? input.eventType : "wedding",
    date: typeof input?.date === "string" && DATE_RE.test(input.date) ? input.date : "",
    startTime: cleanStr(input?.startTime, 10),
    endTime: cleanStr(input?.endTime, 10),
    hallName: cleanStr(input?.hallName),
    status: STATUSES.includes(input?.status) ? input.status : "inquiry",
    expectedGuestCount: Math.max(0, Math.min(10000, Number(input?.expectedGuestCount) || 0)),
    ceremonySetting: CEREMONY_SETTINGS.includes(input?.ceremonySetting) ? input.ceremonySetting : "indoor",
    seatingCount: Math.max(0, Math.min(100000, Number(input?.seatingCount) || 0)),
    venueMeasurements: cleanStr(input?.venueMeasurements, 200),
    churchMeasurements: cleanStr(input?.churchMeasurements, 200),
    brideHouseLocation: cleanStr(input?.brideHouseLocation, 200),
    groomHouseLocation: cleanStr(input?.groomHouseLocation, 200),
    budget: {
      realCost: Math.max(0, Math.min(1000000, Number(budget.realCost) || 0)),
      clientCost: Math.max(0, Math.min(1000000, Number(budget.clientCost) || 0)),
      payments: sanitizePayments(budget.payments),
      scheduledDate: typeof budget.scheduledDate === "string" && DATE_RE.test(budget.scheduledDate) ? budget.scheduledDate : "",
      note: cleanStr(budget.note, 300),
    },
    linkedInvitationSlug: input?.linkedInvitationSlug ? cleanStr(input.linkedInvitationSlug, 100) : null,
    vendors: sanitizeVendors(input?.vendors),
    timeline: sanitizeTimeline(input?.timeline),
  }
}

export default async function handler(req, res) {
  const { venueId } = req.query || {}

  if (req.method === "GET") {
    if (!venueId || !ID_RE.test(venueId)) return res.status(400).json({ error: "Invalid venueId" })

    // Public, for standalone events with no linked Lumivite invitation:
    // the seating editor and guest-lookup pages. Explicit whitelist, never
    // snap.data() wholesale — that would leak budget/vendor contacts to an
    // unauthenticated page.
    if (req.query?.action === "seating") {
      const { eventId } = req.query || {}
      if (!eventId || !ID_RE.test(eventId)) return res.status(400).json({ error: "Invalid eventId" })
      try {
        const db = getFirestore()
        const snap = await db.collection("venues").doc(venueId).collection("events").doc(eventId).get()
        if (!snap.exists) return res.status(404).json({ error: "Event not found" })
        const d = snap.data()
        return res.status(200).json({ eventName: d.eventName, date: d.date, seating: d.seating || null })
      } catch (e) {
        return res.status(500).json({ error: "Lookup failed" })
      }
    }

    // Public: only what a vendor needs, nothing internal (no deposit, no guest counts).
    if (req.query?.public === "1") {
      const { eventId } = req.query || {}
      if (!eventId || !ID_RE.test(eventId)) return res.status(400).json({ error: "Invalid eventId" })
      try {
        const db = getFirestore()
        const snap = await db.collection("venues").doc(venueId).collection("events").doc(eventId).get()
        if (!snap.exists) return res.status(404).json({ error: "Event not found" })
        const d = snap.data()
        return res.status(200).json({
          eventName: d.eventName, date: d.date, hallName: d.hallName,
          vendors: d.vendors || [], timeline: d.timeline || [],
        })
      } catch (e) {
        return res.status(500).json({ error: "Lookup failed" })
      }
    }

    // Public, client-facing: what the couple should see about their own
    // event. Deliberately a hand-picked whitelist — never budget.realCost
    // or budget.note (profit-sensitive), never vendor contact details (not
    // the couple's business).
    if (req.query?.public === "client") {
      const { eventId } = req.query || {}
      if (!eventId || !ID_RE.test(eventId)) return res.status(400).json({ error: "Invalid eventId" })
      try {
        const db = getFirestore()
        const snap = await db.collection("venues").doc(venueId).collection("events").doc(eventId).get()
        if (!snap.exists) return res.status(404).json({ error: "Event not found" })
        const d = snap.data()
        const paid = (d.budget?.payments || []).reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
        return res.status(200).json({
          eventName: d.eventName, date: d.date, startTime: d.startTime, endTime: d.endTime,
          hallName: d.hallName, status: d.status, timeline: d.timeline || [],
          budget: {
            clientCost: d.budget?.clientCost || 0,
            scheduledDate: d.budget?.scheduledDate || "",
            remaining: Math.max(0, (Number(d.budget?.clientCost) || 0) - paid),
          },
        })
      } catch (e) {
        return res.status(500).json({ error: "Lookup failed" })
      }
    }

    if (!(await requireVenue(req, venueId))) return res.status(401).json({ error: "Unauthorized" })

    // Mints a fresh short-lived signed URL on demand — never persisted,
    // since Admin SDK signed URLs cap at 7 days max and a stored one would
    // silently stop working later with no obvious cause.
    if (req.query?.action === "attachment-url") {
      const { eventId, attachmentId } = req.query || {}
      if (!eventId || !ID_RE.test(eventId) || !attachmentId || !ID_RE.test(attachmentId)) {
        return res.status(400).json({ error: "Invalid id" })
      }
      try {
        const db = getFirestore()
        const snap = await db.collection("venues").doc(venueId).collection("events").doc(eventId).get()
        if (!snap.exists) return res.status(404).json({ error: "Event not found" })
        const attachment = (snap.data().attachments || []).find(a => a.id === attachmentId)
        if (!attachment) return res.status(404).json({ error: "Attachment not found" })
        const [url] = await getStorage().bucket(STORAGE_BUCKET).file(attachment.path).getSignedUrl({
          action: "read", expires: Date.now() + 10 * 60 * 1000,
        })
        return res.status(200).json({ url })
      } catch (e) {
        return res.status(500).json({ error: "Could not generate link" })
      }
    }

    try {
      const db = getFirestore()
      const col = db.collection("venues").doc(venueId).collection("events")

      if (req.query?.list === "1") {
        const snap = await col.orderBy("date", "desc").get()
        return res.status(200).json({ events: snap.docs.map(d => ({ id: d.id, ...d.data() })) })
      }

      const { eventId } = req.query || {}
      if (!eventId || !ID_RE.test(eventId)) return res.status(400).json({ error: "Invalid eventId" })
      const snap = await col.doc(eventId).get()
      if (!snap.exists) return res.status(404).json({ error: "Event not found" })
      return res.status(200).json({ id: snap.id, ...snap.data() })
    } catch (e) {
      return res.status(500).json({ error: "Lookup failed" })
    }
  }

  if (req.method === "PUT") {
    if (!venueId || !ID_RE.test(venueId)) return res.status(400).json({ error: "Invalid venueId" })
    if (!(await requireVenue(req, venueId))) return res.status(401).json({ error: "Unauthorized" })

    const { eventId } = req.body || {}
    const clean = sanitizeEvent(req.body || {})

    try {
      const db = getFirestore()
      const col = db.collection("venues").doc(venueId).collection("events")

      if (eventId && ID_RE.test(eventId)) {
        await col.doc(eventId).set({ ...clean, updatedAt: new Date() }, { merge: true })
        return res.status(200).json({ id: eventId })
      }

      const ref = await col.add({ ...clean, createdAt: new Date(), updatedAt: new Date() })
      return res.status(200).json({ id: ref.id })
    } catch (e) {
      return res.status(500).json({ error: "Save failed" })
    }
  }

  // Attachments are deliberately never part of sanitizeEvent()/PUT above —
  // that handler's .set(clean, {merge:true}) would overwrite `attachments`
  // with [] on every ordinary event edit, since the normal edit form never
  // sends that field. Mutated only here, via its own narrow .update().
  if (req.method === "POST" && req.query?.action === "upload") {
    if (!venueId || !ID_RE.test(venueId)) return res.status(400).json({ error: "Invalid venueId" })
    if (!(await requireVenue(req, venueId))) return res.status(401).json({ error: "Unauthorized" })

    const { eventId, filename, mimetype, base64 } = req.body || {}
    if (!eventId || !ID_RE.test(eventId)) return res.status(400).json({ error: "Invalid eventId" })
    if (!ATTACHMENT_MIME_TYPES.includes(mimetype)) return res.status(400).json({ error: "Unsupported file type" })
    if (typeof base64 !== "string" || !base64) return res.status(400).json({ error: "Missing file" })

    let buffer
    try {
      buffer = Buffer.from(base64, "base64")
    } catch {
      return res.status(400).json({ error: "Invalid file data" })
    }
    if (buffer.length > MAX_ATTACHMENT_BYTES) return res.status(400).json({ error: "File is too large (3MB max)" })

    try {
      const db = getFirestore()
      const eventRef = db.collection("venues").doc(venueId).collection("events").doc(eventId)
      const snap = await eventRef.get()
      if (!snap.exists) return res.status(404).json({ error: "Event not found" })
      if ((snap.data().attachments || []).length >= MAX_ATTACHMENTS) {
        return res.status(400).json({ error: `Limit of ${MAX_ATTACHMENTS} attachments per event reached` })
      }

      const id = Math.random().toString(36).slice(2, 10)
      const cleanName = sanitizeFilename(filename)
      const path = `venues/${venueId}/events/${eventId}/attachments/${id}-${cleanName}`
      // No .makePublic() — these are private business documents, served
      // only via a fresh short-lived signed URL (action=attachment-url).
      await getStorage().bucket(STORAGE_BUCKET).file(path).save(buffer, { metadata: { contentType: mimetype } })

      const attachment = { id, name: cleanName, path, mimetype, size: buffer.length, uploadedAt: new Date().toISOString() }
      await eventRef.update({ attachments: FieldValue.arrayUnion(attachment) })
      return res.status(200).json({ attachment })
    } catch (e) {
      // Temporary: surface the real reason (this endpoint is authenticated —
      // only the owner or this event's own venue can ever see it) since
      // Storage has never been exercised in this project before and the
      // failure mode is otherwise invisible without Vercel log access.
      return res.status(500).json({ error: "Upload failed", detail: e?.message || String(e), code: e?.code || null })
    }
  }

  if (req.method === "POST" && req.query?.action === "delete-attachment") {
    if (!venueId || !ID_RE.test(venueId)) return res.status(400).json({ error: "Invalid venueId" })
    if (!(await requireVenue(req, venueId))) return res.status(401).json({ error: "Unauthorized" })

    const { eventId, attachmentId } = req.body || {}
    if (!eventId || !ID_RE.test(eventId) || !attachmentId) return res.status(400).json({ error: "Invalid id" })

    try {
      const db = getFirestore()
      const eventRef = db.collection("venues").doc(venueId).collection("events").doc(eventId)
      const snap = await eventRef.get()
      if (!snap.exists) return res.status(404).json({ error: "Event not found" })
      const attachments = snap.data().attachments || []
      const target = attachments.find(a => a.id === attachmentId)
      if (!target) return res.status(404).json({ error: "Attachment not found" })

      try { await getStorage().bucket(STORAGE_BUCKET).file(target.path).delete() } catch (_) {}
      await eventRef.update({ attachments: attachments.filter(a => a.id !== attachmentId) })
      return res.status(200).json({ success: true })
    } catch (e) {
      return res.status(500).json({ error: "Delete failed" })
    }
  }

  // Public, for standalone events — same trust model as api/seating.js
  // (unguessable venueId+eventId, both independent random Firestore
  // auto-IDs, no auth). The update payload is built explicitly from the
  // sanitizer's output, never the raw request body, so this is structurally
  // incapable of touching budget/vendors/anything else on the event.
  if (req.method === "POST" && req.query?.action === "seating") {
    const { eventId, seating } = req.body || {}
    if (!venueId || !ID_RE.test(venueId)) return res.status(400).json({ error: "Invalid venueId" })
    if (!eventId || !ID_RE.test(eventId)) return res.status(400).json({ error: "Invalid eventId" })

    const clean = sanitizeSeating(seating)
    if (!clean) return res.status(400).json({ error: "Invalid seating payload" })

    try {
      const db = getFirestore()
      const ref = db.collection("venues").doc(venueId).collection("events").doc(eventId)
      const snap = await ref.get()
      if (!snap.exists) return res.status(404).json({ error: "Event not found" })
      await ref.update({ seating: clean, updatedAt: new Date() })
      return res.status(200).json({ success: true })
    } catch (e) {
      return res.status(500).json({ error: "Save failed" })
    }
  }

  // Narrow, transactional toggle for door check-in — never a full-seating
  // overwrite, same reasoning as api/seating.js's equivalent branch.
  if (req.method === "POST" && req.query?.action === "toggle-checkin") {
    const { eventId, guestId } = req.body || {}
    if (!venueId || !ID_RE.test(venueId)) return res.status(400).json({ error: "Invalid venueId" })
    if (!eventId || !ID_RE.test(eventId)) return res.status(400).json({ error: "Invalid eventId" })
    if (!guestId || typeof guestId !== "string") return res.status(400).json({ error: "Invalid guestId" })
    try {
      const db = getFirestore()
      const ref = db.collection("venues").doc(venueId).collection("events").doc(eventId)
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

  if (req.method === "DELETE") {
    if (!venueId || !ID_RE.test(venueId)) return res.status(400).json({ error: "Invalid venueId" })
    if (!(await requireVenue(req, venueId))) return res.status(401).json({ error: "Unauthorized" })

    const { eventId } = req.query || {}
    if (!eventId || !ID_RE.test(eventId)) return res.status(400).json({ error: "Invalid eventId" })
    try {
      const db = getFirestore()
      await db.collection("venues").doc(venueId).collection("events").doc(eventId).delete()
      return res.status(200).json({ success: true })
    } catch (e) {
      return res.status(500).json({ error: "Delete failed" })
    }
  }

  res.setHeader("Allow", "GET, PUT, POST, DELETE")
  return res.status(405).json({ error: "Method not allowed" })
}
