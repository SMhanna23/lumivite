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
