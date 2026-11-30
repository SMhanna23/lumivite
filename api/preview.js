import { initializeApp, getApps, cert } from "firebase-admin/app"
import { getFirestore } from "firebase-admin/firestore"

// Initialise Firebase Admin once per cold start
if (!getApps().length) {
  try {
    const sa = JSON.parse(process.env.FIREBASE_SERVICE_ACCOUNT || "{}")
    initializeApp({ credential: cert(sa) })
  } catch (_) {}
}

function escapeHtml(str) {
  return String(str || "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#x27;")
}

// Dashboard and Memories previews share this file with the invitation
// preview below (?type=dashboard | ?type=memories, default = invitation)
// rather than their own serverless functions, to stay under Vercel's
// Hobby-plan function-per-deployment cap.
async function buildDashboardPreview(slug) {
  let title = "Wedding RSVP Dashboard \uD83D\uDC8D"
  let description = "Track who's attending your wedding in real time. View all your RSVPs, guest count, and messages."
  const image = "https://www.lumivite.net/WeddingGuestDashboard.jpeg"
  try {
    const snap = await getFirestore().collection("invitations").doc(slug).get()
    if (snap.exists) {
      const d = snap.data()
      const groom = d.groom || d.groomAr || "", bride = d.bride || d.brideAr || ""
      if (groom && bride) {
        title = `${groom} & ${bride} \u2014 Wedding Dashboard \uD83D\uDC8D`
        description = `Track who's attending ${groom} & ${bride}'s wedding. View all RSVPs, guest count, and messages in real time.`
      }
    }
  } catch (_) {}
  return { title, description, image, pageUrl: `https://www.lumivite.net/dashboard/${slug}`, appUrl: `https://www.lumivite.net/dashboard/${slug}?_app=1` }
}

async function buildMemoriesPreview(slug) {
  let title = "Wedding Memory Wall \uD83D\uDCF8"
  let description = "Share your photos from the celebration and relive the magic of the wedding day together."
  const image = "https://www.lumivite.net/WeddingGuestMemories.jpeg"
  try {
    const snap = await getFirestore().collection("invitations").doc(slug).get()
    if (snap.exists) {
      const d = snap.data()
      const groom = d.groom || d.groomAr || "", bride = d.bride || d.brideAr || ""
      if (groom && bride) {
        title = `${groom} & ${bride} \u2014 Memory Wall \uD83D\uDCF8`
        description = `Share your photos from ${groom} & ${bride}'s wedding and relive every beautiful moment together.`
      }
    }
  } catch (_) {}
  return { title, description, image, pageUrl: `https://www.lumivite.net/memories/${slug}`, appUrl: `https://www.lumivite.net/memories/${slug}?_app=1` }
}

// Static, no slug/Firestore lookup — just a branded card for sharing the
// Event Partner Portal link itself (e.g. to a venue or planner on WhatsApp).
function partnerPreviewHtml() {
  const t = "Lumivite — Event Partner Portal"
  const d = "The all-in-one platform for venues, hotels &amp; wedding planners — bookings, appointments, finance, and seating in one place."
  const img = "https://www.lumivite.net/og-partner.jpg"
  const u = "https://www.lumivite.net/partner"
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${t}</title>
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${u}" />
  <meta property="og:title" content="${t}" />
  <meta property="og:description" content="${d}" />
  <meta property="og:image" content="${img}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:site_name" content="Lumivite" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${t}" />
  <meta name="twitter:description" content="${d}" />
  <meta name="twitter:image" content="${img}" />
</head>
<body>
  <script>window.location.replace("https://www.lumivite.net/partner?_app=1")</script>
</body>
</html>`
}

export default async function handler(req, res) {
  if (req.query.type === "partner") {
    res.setHeader("Content-Type", "text/html; charset=utf-8")
    res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=120")
    return res.status(200).send(partnerPreviewHtml())
  }

  const slug = req.query.slug
  const guestName = typeof req.query.gn === "string" ? req.query.gn : ""
  const numPersons = typeof req.query.np === "string" ? req.query.np : ""
  const hideGifts = req.query.hg === "1"

  if (!slug || !/^[a-zA-Z0-9_-]{1,100}$/.test(slug)) {
    return res.redirect(302, "https://www.lumivite.net")
  }

  if (req.query.type === "dashboard" || req.query.type === "memories") {
    const built = req.query.type === "dashboard" ? await buildDashboardPreview(slug) : await buildMemoriesPreview(slug)
    const t = escapeHtml(built.title), d = escapeHtml(built.description), img = escapeHtml(built.image), u = escapeHtml(built.pageUrl)
    const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${t}</title>
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${u}" />
  <meta property="og:title" content="${t}" />
  <meta property="og:description" content="${d}" />
  <meta property="og:image" content="${img}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:site_name" content="Lumivite" />
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${t}" />
  <meta name="twitter:description" content="${d}" />
  <meta name="twitter:image" content="${img}" />
</head>
<body>
  <script>window.location.replace("${built.appUrl}")</script>
</body>
</html>`
    res.setHeader("Content-Type", "text/html; charset=utf-8")
    res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=120")
    return res.status(200).send(html)
  }

  let title       = "You're Invited \uD83D\uDC8D"
  let description = "You have received a beautiful digital wedding invitation. Open to experience this special moment."
  let image       = "https://images.unsplash.com/photo-1519741497674-611481863552?w=1200&h=630&fit=crop&q=80"
  const pageUrl   = `https://www.lumivite.net/i/${slug}`

  try {
    const db   = getFirestore()
    const snap = await db.collection("invitations").doc(slug).get()

    if (snap.exists) {
      const d     = snap.data()
      const date  = d.date   || ""
      const photos = Array.isArray(d.photos) ? d.photos : []

      if (d.template === "birthday" && d.name) {
        title = `${d.name} is turning ${d.age}! \uD83C\uDF82`
        const dateStr = date
          ? new Date(date).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })
          : ""
        description = dateStr
          ? `Join us in celebrating ${d.name}'s ${d.age}th birthday on ${dateStr}. Open to view the full invitation.`
          : `Join us in celebrating ${d.name}'s ${d.age}th birthday! Open to view the full invitation.`
        if (d.photo) image = d.photo
      } else if (d.template === "occasion" && d.title) {
        const icon = d.icon || "✨"
        title = `${d.title} — ${d.eventType || "You're Invited"} ${icon}`
        const dateStr = date
          ? new Date(date).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })
          : ""
        description = dateStr
          ? `You're invited to ${d.title}'s ${d.eventType || "celebration"} on ${dateStr}. Open to view the full invitation.`
          : `You're invited to ${d.title}'s ${d.eventType || "celebration"}! Open to view the full invitation.`
        if (d.photo) image = d.photo
      } else {
        const groom = d.groom  || d.groomAr || ""
        const bride = d.bride  || d.brideAr || ""
        if (groom && bride) {
          title = `${groom} & ${bride} \uD83D\uDC8D`
          const dateStr = date
            ? new Date(date).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" })
            : ""
          description = dateStr
            ? `${groom} & ${bride} are getting married on ${dateStr}. You are invited to celebrate their love \u2014 open to view the full invitation.`
            : `${groom} & ${bride} are getting married and you\u2019re invited! Open to view their beautiful wedding invitation.`
        }
        if (photos.length > 0 && typeof photos[0] === "string") {
          image = photos[0]
        }
      }
    }
  } catch (_) {}

  if (guestName) {
    description = `${guestName} — ${description}`
  }

  const t      = escapeHtml(title)
  const d      = escapeHtml(description)
  const img    = escapeHtml(image)
  const u      = escapeHtml(pageUrl)

  const appParams = new URLSearchParams({ _app: "1" })
  if (guestName) appParams.set("gn", guestName)
  if (numPersons) appParams.set("np", numPersons)
  if (hideGifts) appParams.set("hg", "1")
  const appUrl = `${pageUrl}?${appParams.toString()}`

  const html = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0" />
  <title>${t}</title>

  <!-- Open Graph / WhatsApp / Facebook -->
  <meta property="og:type" content="website" />
  <meta property="og:url" content="${u}" />
  <meta property="og:title" content="${t}" />
  <meta property="og:description" content="${d}" />
  <meta property="og:image" content="${img}" />
  <meta property="og:image:width" content="1200" />
  <meta property="og:image:height" content="630" />
  <meta property="og:site_name" content="Lumivite" />

  <!-- Twitter Card -->
  <meta name="twitter:card" content="summary_large_image" />
  <meta name="twitter:title" content="${t}" />
  <meta name="twitter:description" content="${d}" />
  <meta name="twitter:image" content="${img}" />
</head>
<body>
  <script>window.location.replace("${appUrl}")</script>
</body>
</html>`

  res.setHeader("Content-Type", "text/html; charset=utf-8")
  res.setHeader("Cache-Control", "public, s-maxage=60, stale-while-revalidate=120")
  res.status(200).send(html)
}
