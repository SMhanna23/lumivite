import QRCode from "qrcode"

// Shared by every "Invitation is LIVE!" panel's QR buttons (wedding, birthday,
// occasion) — generates a QR PNG for any link and triggers a download, e.g.
// for a planner to print on thank-you cards next to the memory wall link.
export async function downloadQrFor(url, filename) {
  const dataUrl = await QRCode.toDataURL(url, { width: 600, margin: 2, color: { dark: "#0c0b09", light: "#ffffff" } })
  const a = document.createElement("a")
  a.href = dataUrl
  a.download = filename
  a.click()
}

export function formatTime12(t) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t || "")
  if (!m) return t || ""
  let h = parseInt(m[1], 10)
  const ampm = h >= 12 ? "PM" : "AM"
  h = h % 12 || 12
  return `${h}:${m[2]} ${ampm}`
}

function toJsDate(value) {
  if (!value) return null
  if (typeof value.toDate === "function") return value.toDate()
  const d = new Date(value)
  return isNaN(d) ? null : d
}

// Used by the dashboard stat cards (Admin + Partner Portal) for a real,
// non-decorative "+N this week" badge and a 7-day sparkline -- counts how
// many items (by a Firestore Timestamp or date-ish field) fall on each of
// the last 7 calendar days, computed purely from data already in state (no
// extra reads).
export function last7DaysCounts(items, dateField = "createdAt") {
  const today = new Date()
  today.setHours(0, 0, 0, 0)
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(today)
    d.setDate(d.getDate() - (6 - i))
    return d
  })
  return days.map(day => {
    const next = new Date(day)
    next.setDate(next.getDate() + 1)
    return items.filter(it => {
      const t = toJsDate(it[dateField])
      return t && t >= day && t < next
    }).length
  })
}
