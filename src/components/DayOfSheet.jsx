// A clean printable page combining one event's timeline + vendor contacts —
// meant for a venue to print and hand to staff/caterer on the day. Pure
// client-side render of data already in state; no backend involved.
export default function DayOfSheet({ event, onClose }) {
  return (
    <div className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 print:p-0 print:bg-white print:static" id="day-of-sheet">
      <style>{`
        @media print {
          body * { visibility: hidden; }
          #day-of-sheet, #day-of-sheet * { visibility: visible; }
          #day-of-sheet { position: fixed; inset: 0; background: white; }
          #day-of-sheet-print-hide { display: none; }
        }
      `}</style>
      <div className="bg-white text-black w-full max-w-2xl max-h-[90vh] overflow-auto rounded-xl print:max-h-none print:rounded-none p-8">
        <div className="flex items-center justify-between mb-6" id="day-of-sheet-print-hide">
          <p className="text-sm text-gray-400">Day-Of Sheet — print preview</p>
          <div className="flex gap-2">
            <button onClick={() => window.print()} className="text-sm px-4 py-2 rounded-lg bg-black text-white">🖨️ Print</button>
            <button onClick={onClose} className="text-sm px-4 py-2 rounded-lg border border-gray-300">Close</button>
          </div>
        </div>

        <h1 className="text-3xl font-serif mb-1">{event.eventName}</h1>
        <p className="text-gray-500 mb-6">
          {event.date} {event.startTime ? `· ${event.startTime}` : ""}{event.endTime ? ` – ${event.endTime}` : ""} {event.hallName ? `· ${event.hallName}` : ""}
          {event.expectedGuestCount ? ` · ${event.expectedGuestCount} guests` : ""}
        </p>

        <h2 className="text-sm uppercase tracking-widest text-gray-400 mb-3 mt-6">Timeline</h2>
        {(event.timeline || []).length === 0 ? (
          <p className="text-gray-400 text-sm">No timeline items added.</p>
        ) : (
          <div className="grid gap-1 mb-6">
            {event.timeline.map(t => (
              <div key={t.id} className="flex gap-4 py-1.5 border-b border-gray-100">
                <span className="font-mono text-sm w-16 flex-shrink-0">{t.time}</span>
                <span className="text-sm">{t.label}</span>
              </div>
            ))}
          </div>
        )}

        <h2 className="text-sm uppercase tracking-widest text-gray-400 mb-3 mt-6">Vendors</h2>
        {(event.vendors || []).length === 0 ? (
          <p className="text-gray-400 text-sm">No vendors added.</p>
        ) : (
          <div className="grid gap-2">
            {event.vendors.map(v => (
              <div key={v.id} className="py-1.5 border-b border-gray-100 text-sm">
                <span className="font-medium capitalize">{v.role}:</span> {v.name} {v.phone ? `· ${v.phone}` : ""} {v.email ? `· ${v.email}` : ""}
                {v.notes && <span className="text-gray-400"> — {v.notes}</span>}
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  )
}
