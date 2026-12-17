import { useState } from "react"
import { updateDoc, doc } from "firebase/firestore"
import { db } from "../../firebase"

export default function OrderEditSection({ order, onSave }) {
  const isBirthday = order.template === "birthday"
  const isOccasion = order.template === "occasion"
  const [editing, setEditing] = useState(false)
  const [saving, setSaving] = useState(false)
  const [fields, setFields] = useState({
    groomName: order.groomName || "",
    brideName: order.brideName || "",
    age: order.age || "",
    eventType: order.eventType || "",
    yourName: order.yourName || "",
    yourPhone: order.yourPhone || "",
    yourEmail: order.yourEmail || "",
    weddingDate: order.weddingDate || "",
    city: order.city || "",
    guestCount: order.guestCount || "",
    ceremonyPlace: order.ceremonyPlace || "",
    ceremonyTime: order.ceremonyTime || "",
    partyPlace: order.partyPlace || "",
    partyTime: order.partyTime || "",
    dressCode: order.dressCode || "",
    music: order.music || "",
    notes: order.notes || "",
  })
  const set = (k, v) => setFields(p => ({ ...p, [k]: v }))

  const handleSave = async () => {
    setSaving(true)
    try {
      await updateDoc(doc(db, "orders", order.id), fields)
      onSave(fields)
      setEditing(false)
    } catch (e) { alert("Error: " + e.message) }
    setSaving(false)
  }

  const inp = "w-full bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-white text-sm focus:outline-none focus:border-[#c9a96e]"

  return (
    <div className="p-5 border-b border-white/5">
      {order.isGift && (
        <div className="mb-4 p-4 rounded-xl border" style={{ borderColor: "rgba(201,169,110,0.3)", background: "rgba(201,169,110,0.06)" }}>
          <p className="text-[#c9a96e] text-xs uppercase tracking-widest mb-2">🎁 Gift Order — Fill In Once You've Contacted the Couple</p>
          <div className="grid grid-cols-2 gap-3 text-sm mb-2">
            <div><p className="text-white/30 text-xs mb-0.5">Gift For</p><p className="text-white/80">{order.recipientName || "—"}</p></div>
            <div><p className="text-white/30 text-xs mb-0.5">Their Contact</p><p className="text-white/80">{order.recipientPhone || "—"}</p></div>
          </div>
          {order.giftMessage && (
            <div><p className="text-white/30 text-xs mb-0.5">Personal Note</p><p className="text-white/60 italic">"{order.giftMessage}"</p></div>
          )}
        </div>
      )}
      <div className="flex items-center justify-between mb-3">
        <p className="text-white/30 text-xs uppercase tracking-widest">Order Details</p>
        {editing ? (
          <div className="flex gap-2">
            <button onClick={() => setEditing(false)} className="text-xs px-3 py-1 rounded-lg border border-white/10 text-white/40 hover:text-white transition">Cancel</button>
            <button onClick={handleSave} disabled={saving} className="text-xs px-3 py-1 rounded-lg font-medium text-black transition" style={{ background: "#c9a96e" }}>
              {saving ? "Saving..." : "Save"}
            </button>
          </div>
        ) : (
          <button onClick={() => setEditing(true)} className="text-xs px-3 py-1 rounded-lg border border-white/10 text-white/40 hover:text-white hover:border-white/30 transition">
            ✏️ Edit
          </button>
        )}
      </div>
      <div className="grid grid-cols-2 md:grid-cols-3 gap-3 text-sm">
        {(isBirthday ? [
          ["Celebrant", "groomName"], ["Age", "age"],
          ["Client Name", "yourName"], ["Phone", "yourPhone"], ["Email", "yourEmail"],
          ["Event Date", "weddingDate"], ["City", "city"], ["Guests", "guestCount"],
          ["Venue Place", "ceremonyPlace"], ["Venue Time", "ceremonyTime"],
          ["Dress Code", "dressCode"], ["Music", "music"], ["Notes", "notes"],
        ] : isOccasion ? [
          ["Title", "groomName"], ["Event Type", "eventType"],
          ["Client Name", "yourName"], ["Phone", "yourPhone"], ["Email", "yourEmail"],
          ["Event Date", "weddingDate"], ["City", "city"], ["Guests", "guestCount"],
          ["Venue Place", "ceremonyPlace"], ["Venue Time", "ceremonyTime"],
          ["Dress Code", "dressCode"], ["Music", "music"], ["Notes", "notes"],
        ] : [
          ["Groom", "groomName"], ["Bride", "brideName"],
          ["Client Name", "yourName"], ["Phone", "yourPhone"], ["Email", "yourEmail"],
          ["Wedding Date", "weddingDate"], ["City", "city"], ["Guests", "guestCount"],
          ["Ceremony Place", "ceremonyPlace"], ["Ceremony Time", "ceremonyTime"],
          ["Party Place", "partyPlace"], ["Party Time", "partyTime"],
          ["Music", "music"], ["Notes", "notes"],
        ]).map(([label, key]) => (
          <div key={key}>
            <p className="text-white/30 text-xs mb-1">{label}</p>
            {editing
              ? <input value={fields[key]} onChange={e => set(key, e.target.value)} className={inp} />
              : <p className="text-white/70">{fields[key] || "—"}</p>
            }
          </div>
        ))}
      </div>
    </div>
  )
}

