// Generates a standard .ics calendar file client-side — no backend call needed.
// Times are anchored to Asia/Beirut so the event shows at the correct local
// wall-clock time on any guest's device, wherever they are.
const VTIMEZONE_BEIRUT = [
  "BEGIN:VTIMEZONE",
  "TZID:Asia/Beirut",
  "X-LIC-LOCATION:Asia/Beirut",
  "BEGIN:DAYLIGHT",
  "TZOFFSETFROM:+0200",
  "TZOFFSETTO:+0300",
  "TZNAME:EEST",
  "DTSTART:19700329T000000",
  "RRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=3",
  "END:DAYLIGHT",
  "BEGIN:STANDARD",
  "TZOFFSETFROM:+0300",
  "TZOFFSETTO:+0200",
  "TZNAME:EET",
  "DTSTART:19701025T000000",
  "RRULE:FREQ=YEARLY;BYDAY=-1SU;BYMONTH=10",
  "END:STANDARD",
  "END:VTIMEZONE",
].join("\r\n")

const pad = (n) => String(n).padStart(2, "0")

const toLocalICSDate = (d) =>
  `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}T${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`

const toUTCICSDate = (d) =>
  `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}T${pad(d.getUTCHours())}${pad(d.getUTCMinutes())}${pad(d.getUTCSeconds())}Z`

const escapeICS = (text = "") =>
  String(text).replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\n/g, "\\n")

export function buildICS({ title, description, location, start, durationHours = 6 }) {
  const end = new Date(start.getTime() + durationHours * 3600000)
  const uid = `${start.getTime()}-${Math.random().toString(36).slice(2, 10)}@lumivite.net`
  const lines = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "PRODID:-//Lumivite//Wedding Invitation//EN",
    "CALSCALE:GREGORIAN",
    "METHOD:PUBLISH",
    VTIMEZONE_BEIRUT,
    "BEGIN:VEVENT",
    `UID:${uid}`,
    `DTSTAMP:${toUTCICSDate(new Date())}`,
    `DTSTART;TZID=Asia/Beirut:${toLocalICSDate(start)}`,
    `DTEND;TZID=Asia/Beirut:${toLocalICSDate(end)}`,
    `SUMMARY:${escapeICS(title)}`,
    description ? `DESCRIPTION:${escapeICS(description)}` : null,
    location ? `LOCATION:${escapeICS(location)}` : null,
    "END:VEVENT",
    "END:VCALENDAR",
  ].filter(Boolean)
  return lines.join("\r\n")
}

export function downloadICS(filename, icsContent) {
  const blob = new Blob([icsContent], { type: "text/calendar;charset=utf-8" })
  const url = URL.createObjectURL(blob)
  const a = document.createElement("a")
  a.href = url
  a.download = filename.endsWith(".ics") ? filename : `${filename}.ics`
  document.body.appendChild(a)
  a.click()
  document.body.removeChild(a)
  URL.revokeObjectURL(url)
}
