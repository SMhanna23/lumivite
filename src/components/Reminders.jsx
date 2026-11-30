import { useState, useEffect } from "react"

// Self-contained Dashboard widget — owns its own fetch/add/toggle/delete so
// PartnerPortal.jsx doesn't have to carry reminder state. In-app checklist
// only, no email/SMS/push — that's out of scope for this project.
export default function Reminders({ user, venueId }) {
  const [reminders, setReminders] = useState([])
  const [loading, setLoading] = useState(true)
  const [title, setTitle] = useState("")
  const [dueDate, setDueDate] = useState("")
  const [adding, setAdding] = useState(false)

  const authHeader = async () => {
    const token = await user.getIdToken()
    return { Authorization: `Bearer ${token}` }
  }

  const load = async () => {
    if (!user || !venueId) return
    setLoading(true)
    try {
      const headers = await authHeader()
      const res = await fetch(`/api/venue-appointments?venueId=${venueId}&resource=reminders&list=1`, { headers })
      if (res.ok) setReminders((await res.json()).reminders || [])
    } catch (_) {}
    setLoading(false)
  }

  useEffect(() => { load() }, [user, venueId])

  const add = async () => {
    if (!title.trim()) return
    setAdding(true)
    try {
      const headers = { ...(await authHeader()), "Content-Type": "application/json" }
      const res = await fetch(`/api/venue-appointments?venueId=${venueId}&resource=reminders`, {
        method: "PUT", headers, body: JSON.stringify({ title, dueDate, done: false }),
      })
      if (res.ok) { setTitle(""); setDueDate(""); load() }
    } catch (_) {}
    setAdding(false)
  }

  const toggleDone = async (r) => {
    setReminders(rs => rs.map(x => x.id === r.id ? { ...x, done: !x.done } : x))
    try {
      const headers = { ...(await authHeader()), "Content-Type": "application/json" }
      await fetch(`/api/venue-appointments?venueId=${venueId}&resource=reminders`, {
        method: "PUT", headers, body: JSON.stringify({ reminderId: r.id, title: r.title, dueDate: r.dueDate, linkedEventId: r.linkedEventId, done: !r.done }),
      })
    } catch (_) {}
  }

  const remove = async (id) => {
    setReminders(rs => rs.filter(x => x.id !== id))
    try {
      const headers = await authHeader()
      await fetch(`/api/venue-appointments?venueId=${venueId}&resource=reminders&reminderId=${id}`, { method: "DELETE", headers })
    } catch (_) {}
  }

  const todayStr = new Date().toISOString().slice(0, 10)
  const inputCls = "bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder-white/30 focus:outline-none focus:border-[#c9a96e] transition"

  return (
    <div className="bg-white/3 border border-white/8 rounded-2xl p-5">
      <p className="text-[#c9a96e] text-xs uppercase tracking-widest mb-3">📌 Reminders</p>

      <div className="flex flex-col sm:flex-row gap-2 mb-4">
        <input className={`${inputCls} flex-1`} placeholder="e.g. Call florist about centerpieces"
          value={title} onChange={e => setTitle(e.target.value)} onKeyDown={e => e.key === "Enter" && add()} />
        <input type="date" className={inputCls} value={dueDate} onChange={e => setDueDate(e.target.value)} />
        <button onClick={add} disabled={adding || !title.trim()}
          className="text-sm px-4 py-2 rounded-lg bg-[#c9a96e] text-black font-medium hover:bg-[#b8965d] transition disabled:opacity-50 whitespace-nowrap">
          + Add
        </button>
      </div>

      {loading ? (
        <p className="text-white/30 text-sm">Loading...</p>
      ) : reminders.length === 0 ? (
        <p className="text-white/30 text-sm">Nothing on your list yet.</p>
      ) : (
        <div className="grid gap-1.5">
          {reminders.map(r => {
            const overdue = r.dueDate && r.dueDate < todayStr && !r.done
            return (
              <div key={r.id} className="flex items-center gap-3 py-1.5 px-2 rounded-lg hover:bg-white/5 transition">
                <input type="checkbox" checked={!!r.done} onChange={() => toggleDone(r)}
                  className="flex-shrink-0 accent-[#c9a96e] w-4 h-4" />
                <p className={`flex-1 text-sm ${r.done ? "line-through text-white/30" : "text-white/80"}`}>{r.title}</p>
                {r.dueDate && (
                  <span className={`text-xs px-2 py-0.5 rounded-full flex-shrink-0 ${overdue ? "bg-red-400/15 text-red-400" : "bg-white/5 text-white/40"}`}>
                    {overdue ? "Overdue" : r.dueDate}
                  </span>
                )}
                <button onClick={() => remove(r.id)} className="flex-shrink-0 text-white/20 hover:text-red-400 transition text-xs px-1">✕</button>
              </div>
            )
          })}
        </div>
      )}
    </div>
  )
}
