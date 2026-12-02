import { useEffect, useState } from "react"
import { useParams } from "react-router-dom"
import { doc, getDoc, deleteDoc, collection, query, where, getDocs } from "firebase/firestore"
import { onAuthStateChanged } from "firebase/auth"
import { db, auth as ownerAuth } from "../firebase"
import { motion } from "framer-motion"

function MemoriesGallery({ slug }) {
  const [memories, setMemories] = useState([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    getDocs(query(collection(db, "memories"), where("slug", "==", slug)))
      .then(snap => {
        setMemories(
          snap.docs
            .map(d => ({ id: d.id, ...d.data() }))
            .sort((a, b) => (b.uploadedAt?.seconds || 0) - (a.uploadedAt?.seconds || 0))
        )
      })
      .finally(() => setLoading(false))
  }, [slug])

  if (loading) return <div className="text-white/20 text-xs text-center py-8">Loading memories...</div>

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <p className="text-[#c9a96e] text-xs tracking-widest uppercase">📸 Guest Memories ({memories.length})</p>
        {memories.length > 0 && (
          <a href={`/memories/${slug}`} target="_blank" rel="noopener noreferrer"
            className="text-xs px-3 py-1.5 rounded-full border border-white/10 text-white/40 hover:border-[#c9a96e] hover:text-[#c9a96e] transition">
            Open Wall →
          </a>
        )}
      </div>
      {memories.length === 0 ? (
        <div className="text-center py-10 bg-white/3 border border-white/8 rounded-2xl">
          <p className="text-3xl mb-2">📸</p>
          <p className="text-white/20 text-sm">No memories uploaded yet</p>
          <p className="text-white/15 text-xs mt-1">Share the memory wall link with guests on the wedding day</p>
        </div>
      ) : (
        <div className="columns-2 md:columns-3 gap-3">
          {memories.map((m, i) => (
            <motion.div key={m.id} initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }}
              transition={{ delay: Math.min(i * 0.04, 0.4) }}
              className="break-inside-avoid mb-3 rounded-xl overflow-hidden relative group">
              <img src={m.url} alt="memory" className="w-full object-cover" loading="lazy" />
              {m.guestName && m.guestName !== "A Guest" && (
                <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/70 to-transparent px-3 py-2 opacity-0 group-hover:opacity-100 transition">
                  <p className="text-white text-xs">{m.guestName}</p>
                </div>
              )}
            </motion.div>
          ))}
        </div>
      )}
    </div>
  )
}

const normalizeName = s => (s || "").trim().toLowerCase().replace(/\s+/g, " ")

function eventChoiceLabel(choice, venues) {
  if (!choice || !venues?.length) return null
  if (choice === "both") return `${venues[0]?.label} & ${venues[1]?.label}`
  if (choice === "venue0") return `${venues[0]?.label} only`
  if (choice === "venue1") return `${venues[1]?.label} only`
  return null
}

export default function Dashboard() {
  const { slug } = useParams()
  const [invitation, setInvitation] = useState(null)
  const [rsvps, setRsvps] = useState([])
  const [status, setStatus] = useState("loading")
  const [filter, setFilter] = useState("all")
  const [search, setSearch] = useState("")
  const [isAdmin, setIsAdmin] = useState(false)

  useEffect(() => {
    return onAuthStateChanged(ownerAuth, u => setIsAdmin(!!u))
  }, [])

  const exportCsv = (rsvps, pending, weddingLabel) => {
    const rows = [["Name", "Status", "Persons", "Event Choice", "Message"]]
    for (const r of rsvps) {
      rows.push([
        r.name,
        r.attending ? "Attending" : "Declined",
        r.attending ? (r.persons || 1) : "",
        eventChoiceLabel(r.eventChoice, invitation?.venues) || "",
        r.wishes || "",
      ])
    }
    for (const g of pending) rows.push([g.name, "Pending", g.persons || "", "", ""])
    const csv = rows.map(row => row.map(c => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n")
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" })
    const a = document.createElement("a")
    a.href = URL.createObjectURL(blob)
    a.download = `rsvps-${(weddingLabel || "guestlist").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")}.csv`
    a.click()
  }

  const handleDeleteRsvp = async (rsvpId) => {
    if (!confirm("Remove this RSVP?")) return
    try {
      await deleteDoc(doc(db, "rsvps", rsvpId))
      setRsvps(prev => prev.filter(r => r.id !== rsvpId))
    } catch (e) { alert("Error: " + e.message) }
  }

  useEffect(() => {
    const load = async () => {
      try {
        const invSnap = await getDoc(doc(db, "invitations", slug))
        if (!invSnap.exists()) { setStatus("notfound"); return }
        const inv = invSnap.data()
        setInvitation(inv)
        const weddingName = inv.template === "birthday" ? `${inv.name}'s ${inv.age}th Birthday`
          : inv.template === "occasion" ? `${inv.title} — ${inv.eventType}`
          : `${inv.groom} & ${inv.bride}`
        const rSnap = await getDocs(query(collection(db, "rsvps"), where("wedding", "==", weddingName)))
        setRsvps(rSnap.docs.map(d => ({ id: d.id, ...d.data() })).sort((a, b) => b.createdAt?.toDate?.() - a.createdAt?.toDate?.()))
        setStatus("ready")
      } catch (e) {
        setStatus("notfound")
      }
    }
    load()
  }, [slug])

  if (status === "loading") return (
    <div className="min-h-screen bg-[#0a0806] flex items-center justify-center">
      <p className="text-[#c9a96e] font-serif text-xl animate-pulse">Loading your dashboard...</p>
    </div>
  )

  if (status === "notfound") return (
    <div className="min-h-screen bg-[#0a0806] flex flex-col items-center justify-center gap-4 text-center px-6">
      <p className="text-5xl">💍</p>
      <p className="text-white font-serif text-2xl">Dashboard not found</p>
      <p className="text-white/40 text-sm">This link may be incorrect or the invitation hasn't been published yet.</p>
    </div>
  )

  const attending = rsvps.filter(r => r.attending)
  const declined = rsvps.filter(r => !r.attending)
  const totalPersons = attending.reduce((sum, r) => sum + (r.persons || 1), 0)
  const responseRate = rsvps.length > 0 ? Math.round((attending.length / rsvps.length) * 100) : 0

  const guestList = invitation.guestList || []
  const respondedNames = new Set(rsvps.map(r => normalizeName(r.name)))
  const pending = guestList.filter(g => !respondedNames.has(normalizeName(g.name)))
  const hasGuestList = guestList.length > 0

  const weddingDate = invitation.date ? new Date(invitation.date) : null
  const daysLeft = weddingDate ? Math.ceil((weddingDate - new Date()) / (1000 * 60 * 60 * 24)) : null

  const searchQuery = search.trim().toLowerCase()
  const matchesSearch = name => !searchQuery || name.toLowerCase().includes(searchQuery)

  const filteredRsvps = (filter === "all" ? rsvps : filter === "attending" ? attending : filter === "declined" ? declined : [])
    .filter(r => matchesSearch(r.name))
  const filteredPending = pending.filter(g => matchesSearch(g.name))
  // While actively searching, surface pending matches alongside whichever tab is open
  // (Pending tab already shows them on its own) — a name search should find a guest
  // no matter their RSVP status, instead of requiring the user to guess the right tab first.
  const searchPendingOverlay = searchQuery && filter !== "pending" ? filteredPending : []

  return (
    <div className="min-h-screen bg-[#0a0806] text-white"
      style={{ background: "radial-gradient(ellipse at 50% 0%, #1a0f07 0%, #0a0806 70%)" }}>

      {/* Header */}
      <div className="text-center pt-14 pb-8 px-6">
        <p className="text-[#c9a96e] text-xs tracking-[0.3em] uppercase mb-2">
          {invitation.template === "birthday" ? "Birthday RSVP Dashboard" : invitation.template === "occasion" ? `${invitation.eventType || "Event"} RSVP Dashboard` : "Wedding RSVP Dashboard"}
        </p>
        <h1 className="font-serif text-4xl font-light text-white mb-1">
          {invitation.template === "birthday" ? `${invitation.name}'s ${invitation.age}th Birthday`
            : invitation.template === "occasion" ? `${invitation.title} — ${invitation.eventType}`
            : `${invitation.groom} & ${invitation.bride}`}
        </h1>
        {weddingDate && (
          <p className="text-white/40 text-sm mt-2">
            {weddingDate.toLocaleDateString("en-US", { weekday: "long", year: "numeric", month: "long", day: "numeric" })}
          </p>
        )}
        {daysLeft !== null && daysLeft > 0 && (
          <div className="inline-block mt-3 px-4 py-1.5 rounded-full text-xs font-medium"
            style={{ background: "rgba(201,169,110,0.15)", color: "#c9a96e", border: "1px solid rgba(201,169,110,0.3)" }}>
            {daysLeft} days to go
          </div>
        )}
      </div>

      <div className="max-w-2xl mx-auto px-6 pb-20">

        {rsvps.length > 0 && (
          <div className="flex justify-end mb-4">
            <button
              onClick={() => exportCsv(rsvps, pending, invitation.template === "birthday" ? invitation.name : invitation.template === "occasion" ? invitation.title : `${invitation.groom}-${invitation.bride}`)}
              className="text-xs px-4 py-2 rounded-lg border border-white/10 text-white/50 hover:text-[#c9a96e] hover:border-[#c9a96e]/40 transition flex items-center gap-1.5">
              ⬇ Export to Excel
            </button>
          </div>
        )}

        {/* Stats Cards */}
        <div className={`grid gap-4 mb-8 ${hasGuestList ? "grid-cols-2 sm:grid-cols-4" : "grid-cols-3"}`}>
          {[
            { label: "Attending", value: attending.length, icon: "✅", color: "#4ade80", sub: `${totalPersons} persons` },
            { label: "Declined", value: declined.length, icon: "❌", color: "#f87171", sub: "can't make it" },
            ...(hasGuestList ? [{ label: "Pending", value: pending.length, icon: "⏳", color: "#facc15", sub: "haven't replied" }] : []),
            { label: "Response Rate", value: `${responseRate}%`, icon: "💌", color: "#c9a96e", sub: `${rsvps.length} total` },
          ].map((s, i) => (
            <motion.div key={i} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.08 }}
              className="bg-white/3 border border-white/8 rounded-2xl p-4 text-center">
              <div className="text-2xl mb-1">{s.icon}</div>
              <div className="text-2xl font-light mb-0.5" style={{ color: s.color }}>{s.value}</div>
              <p className="text-white/50 text-xs font-medium">{s.label}</p>
              <p className="text-white/20 text-xs mt-0.5">{s.sub}</p>
            </motion.div>
          ))}
        </div>

        {/* Progress Bar */}
        {rsvps.length > 0 && (
          <div className="bg-white/3 border border-white/8 rounded-2xl p-5 mb-8">
            <div className="flex justify-between text-xs mb-3">
              <span className="text-[#4ade80]">{attending.length} attending</span>
              <span className="text-white/30">{totalPersons} total guests coming</span>
              <span className="text-red-400">{declined.length} declined</span>
            </div>
            <div className="h-2.5 rounded-full bg-white/5 overflow-hidden">
              <motion.div className="h-full rounded-full"
                initial={{ width: 0 }} animate={{ width: `${responseRate}%` }}
                transition={{ duration: 1, ease: "easeOut" }}
                style={{ background: "linear-gradient(to right, #4ade80, #c9a96e)" }} />
            </div>
          </div>
        )}

        {/* Search */}
        {(rsvps.length > 0 || pending.length > 0) && (
          <div className="relative mb-5">
            <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search guest by name..."
              className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white placeholder-white/25 text-sm focus:outline-none focus:border-[#c9a96e] transition" />
            {search && (
              <button onClick={() => setSearch("")}
                className="absolute right-3 top-1/2 -translate-y-1/2 text-white/30 hover:text-white/60 transition text-sm">
                ✕
              </button>
            )}
          </div>
        )}

        {/* Filter Tabs */}
        <div className="flex gap-2 mb-5 flex-wrap">
          {[
            { id: "all", label: `All (${rsvps.length})` },
            { id: "attending", label: `✅ Attending (${attending.length})` },
            { id: "declined", label: `❌ Declined (${declined.length})` },
            ...(hasGuestList ? [{ id: "pending", label: `⏳ Pending (${pending.length})` }] : []),
          ].map(f => (
            <button key={f.id} onClick={() => setFilter(f.id)}
              className="px-4 py-2 rounded-xl text-xs font-medium transition"
              style={{ background: filter === f.id ? "#c9a96e" : "rgba(255,255,255,0.05)", color: filter === f.id ? "black" : "rgba(255,255,255,0.5)" }}>
              {f.label}
            </button>
          ))}
        </div>

        {/* Pending List */}
        {filter === "pending" && (
          filteredPending.length === 0 ? (
            <div className="text-center py-16 text-white/20">
              {searchQuery ? "No matching guests found." : "Everyone on the list has replied 🎉"}
            </div>
          ) : (
            <div className="grid gap-3">
              {filteredPending.map((g, i) => (
                <motion.div key={`${g.name}-${i}`} layout
                  initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.04 }}
                  className="bg-white/3 border border-white/8 rounded-xl p-4 flex items-center gap-4">
                  <div className="w-2.5 h-2.5 rounded-full flex-shrink-0 bg-yellow-400/60" />
                  <div className="flex-1 min-w-0">
                    <p className="font-medium text-white">{g.name}</p>
                  </div>
                  <span className="text-xs px-2.5 py-1 rounded-full font-medium flex-shrink-0 bg-yellow-400/15 text-yellow-400">
                    Hasn't replied
                  </span>
                </motion.div>
              ))}
            </div>
          )
        )}

        {/* RSVP List */}
        {filter !== "pending" && (filteredRsvps.length === 0 && searchPendingOverlay.length === 0 ? (
          <div className="text-center py-16 text-white/20">
            {searchQuery ? "No matching guests found." : "No responses yet"}
          </div>
        ) : (
          <div className="grid gap-3">
            {searchPendingOverlay.map((g, i) => (
              <motion.div key={`pending-${g.name}-${i}`} layout
                initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04 }}
                className="bg-white/3 border border-white/8 rounded-xl p-4 flex items-center gap-4">
                <div className="w-2.5 h-2.5 rounded-full flex-shrink-0 bg-yellow-400/60" />
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-white">{g.name}</p>
                </div>
                <span className="text-xs px-2.5 py-1 rounded-full font-medium flex-shrink-0 bg-yellow-400/15 text-yellow-400">
                  Hasn't replied
                </span>
              </motion.div>
            ))}
            {filteredRsvps.map((rsvp, i) => (
              <motion.div key={rsvp.id} layout
                initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.04 }}
                className="bg-white/3 border border-white/8 rounded-xl p-4 flex items-center gap-4">
                <div className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${rsvp.attending ? "bg-[#4ade80]" : "bg-red-400"}`} />
                <div className="flex-1 min-w-0">
                  <p className="font-medium text-white">{rsvp.name}</p>
                  {eventChoiceLabel(rsvp.eventChoice, invitation?.venues) && (
                    <p className="text-[#c9a96e]/70 text-xs mt-0.5">📍 {eventChoiceLabel(rsvp.eventChoice, invitation?.venues)}</p>
                  )}
                  {rsvp.wishes && (
                    <p className="text-white/40 text-xs mt-0.5 italic">"{rsvp.wishes}"</p>
                  )}
                </div>
                <span className={`text-xs px-2.5 py-1 rounded-full font-medium flex-shrink-0 ${rsvp.attending ? "bg-[#4ade80]/15 text-[#4ade80]" : "bg-red-400/15 text-red-400"}`}>
                  {rsvp.attending ? `✓ ${rsvp.persons || 1} person${(rsvp.persons || 1) > 1 ? "s" : ""}` : "Declined"}
                </span>
                {isAdmin && (
                  <button onClick={() => handleDeleteRsvp(rsvp.id)}
                    className="text-white/20 hover:text-red-400 transition flex-shrink-0 text-xs px-2 py-1"
                    title="Delete (admin only)">
                    ✕
                  </button>
                )}
              </motion.div>
            ))}
          </div>
        ))}

        {rsvps.length === 0 && (
          <div className="text-center py-20">
            <p className="text-5xl mb-4">💌</p>
            <p className="text-white/40 text-sm">No RSVPs received yet.</p>
            <p className="text-white/20 text-xs mt-1">Share your invitation link with guests to start receiving responses.</p>
          </div>
        )}

        {invitation.memoriesEnabled && (
          <div className="mt-10">
            <MemoriesGallery slug={slug} />
          </div>
        )}

        <p className="text-center text-white/15 text-xs mt-10">
          Powered by <span className="text-[#c9a96e]/40">Lumivite</span>
        </p>
      </div>
    </div>
  )
}
