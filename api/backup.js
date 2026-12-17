import { initializeApp, getApps, cert } from "firebase-admin/app"
import { getFirestore, Timestamp } from "firebase-admin/firestore"
import { requireOwner } from "./_lib/auth.js"

// Lets the daily automated backup (a scheduled task on the owner's own PC,
// which can't sign in interactively to get a Firebase ID token) authenticate
// with a long-lived shared secret instead. The "Download Backup" button in
// Admin keeps using the normal owner login.
function hasBackupKey(req) {
  const key = req.headers["x-backup-key"]
  return !!key && !!process.env.BACKUP_API_KEY && key === process.env.BACKUP_API_KEY
}

// Initialise Firebase Admin once per cold start
if (!getApps().length) {
  try {
    const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || "{}")
    initializeApp({ credential: cert(sa) })
  } catch (_) {}
}

// Firestore Timestamps don't survive JSON.stringify as readable dates —
// walk the data and turn them into ISO strings so the export is plain,
// human-readable, restorable JSON.
function serialize(value) {
  if (value instanceof Timestamp) return value.toDate().toISOString()
  if (Array.isArray(value)) return value.map(serialize)
  if (value && typeof value === "object") {
    const out = {}
    for (const [k, v] of Object.entries(value)) out[k] = serialize(v)
    return out
  }
  return value
}

async function dumpCollection(col) {
  const snap = await col.get()
  return snap.docs.map(d => ({ id: d.id, ...serialize(d.data()) }))
}

// Owner-only, manual trigger (no cron, no Storage upload) — the admin
// clicks "Download Backup" and gets the whole database as one JSON file.
// Simple on purpose: no new infrastructure, and a file the owner saves
// themselves is genuinely offsite the moment it downloads.
export default async function handler(req, res) {
  if (!hasBackupKey(req) && !(await requireOwner(req))) return res.status(401).json({ error: "Unauthorized" })

  try {
    const db = getFirestore()

    const [invitations, orders, rsvps, memories, financeEntries, plannerLinks, system, venueDocs] = await Promise.all([
      dumpCollection(db.collection("invitations")),
      dumpCollection(db.collection("orders")),
      dumpCollection(db.collection("rsvps")),
      dumpCollection(db.collection("memories")),
      dumpCollection(db.collection("financeEntries")),
      dumpCollection(db.collection("plannerLinks")),
      dumpCollection(db.collection("system")),
      db.collection("venues").get(),
    ])

    const venues = []
    for (const venueDoc of venueDocs.docs) {
      const venue = { id: venueDoc.id, ...serialize(venueDoc.data()) }
      const subcollections = await venueDoc.ref.listCollections()
      for (const sub of subcollections) {
        venue[sub.id] = await dumpCollection(sub)
      }
      venues.push(venue)
    }

    const backup = {
      exportedAt: new Date().toISOString(),
      invitations, orders, rsvps, memories, financeEntries, plannerLinks, system, venues,
    }

    const filename = `lumivite-backup-${new Date().toISOString().slice(0, 10)}.json`
    res.setHeader("Content-Type", "application/json")
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`)
    return res.status(200).send(JSON.stringify(backup, null, 2))
  } catch (e) {
    return res.status(500).json({ error: "Backup failed" })
  }
}
