import { buildICS, downloadICS } from "../lib/addToCalendar"

// A single generic "Add to Calendar" button, reused across every invitation
// template. Downloads a .ics file — works with Apple Calendar, Google
// Calendar, and Outlook without any backend call.
export default function AddToCalendarButton({ groom, bride, date, venue, location, durationHours = 6, ar, className, style, children }) {
  const handleClick = () => {
    const ics = buildICS({
      title: ar ? `زفاف ${groom} و${bride}` : `${groom} & ${bride}'s Wedding`,
      description: ar ? "يسعدنا حضوركم حفل زفافنا" : "We'd love for you to join us for our wedding celebration.",
      location: [venue, location].filter(Boolean).join(", "),
      start: new Date(date),
      durationHours,
    })
    downloadICS(`${groom}-${bride}-wedding`, ics)
  }

  return (
    <button type="button" onClick={handleClick} className={className} style={style}>
      {children || (ar ? "🗓️ أضف إلى التقويم" : "🗓️ Add to Calendar")}
    </button>
  )
}
