// Wedding/event dates are stored as a naive "YYYY-MM-DDTHH:MM:SS" string in
// Beirut local time (no UTC offset). `new Date(thatString)` parses it in the
// VIEWER's own browser timezone, not Beirut's -- so an overseas guest's
// countdown timer silently counts down to the wrong real-world instant
// (off by the difference between their timezone and Beirut's).
//
// This resolves the naive string to the correct real-world instant, using
// Beirut's actual UTC offset at that date (handles any DST shift
// automatically via the browser's IANA timezone data, so it stays correct
// even if Lebanon's DST rules change in the future).
export function beirutDateTime(naiveDateTimeString) {
  const reference = new Date(naiveDateTimeString)
  const asUTC = new Date(reference.toLocaleString("en-US", { timeZone: "UTC" }))
  const asBeirut = new Date(reference.toLocaleString("en-US", { timeZone: "Asia/Beirut" }))
  const beirutOffsetMs = asBeirut.getTime() - asUTC.getTime()
  const asIfUTC = new Date(naiveDateTimeString + "Z")
  return new Date(asIfUTC.getTime() - beirutOffsetMs)
}
