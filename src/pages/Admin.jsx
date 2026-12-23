import { useState, useEffect, useRef } from "react"
import { collection, getDocs, getDoc, orderBy, query, updateDoc, doc, deleteDoc } from "firebase/firestore"
import { db, auth as ownerAuth } from "../firebase"
import { signOut } from "firebase/auth"
import { motion, AnimatePresence } from "framer-motion"
import SeatingPanel from "../components/SeatingPanel"
import DarkSelect from "../components/DarkSelect"
import { fetchRsvpsForWedding } from "../lib/rsvps"
import OrderEditSection from "../components/admin/OrderEditSection"
import BuildInvitationModal from "../components/admin/BuildInvitationModal"
import BuildBirthdayModal from "../components/admin/BuildBirthdayModal"
import BuildOccasionModal from "../components/admin/BuildOccasionModal"
import DashboardShell from "../components/dashboard/DashboardShell"
import StatCard from "../components/dashboard/StatCard"
import { ToastProvider, useToast } from "../components/dashboard/Toast"
import { ConfirmProvider, useConfirm } from "../components/dashboard/ConfirmDialog"
import StatusBoard from "../components/dashboard/StatusBoard"
import { StatusBreakdownChart, TrendChart } from "../components/dashboard/OverviewCharts"
import { last7DaysCounts } from "../lib/adminHelpers"

const normalizeName = s => (s || "").trim().toLowerCase().replace(/\s+/g, " ")

// A guest can RSVP more than once (e.g. declines, then later changes their mind) —
// each submission adds a new "rsvps" document rather than editing the old one, so
// only the most recent per guest (per wedding) should count. `rsvps` must already
// be sorted newest-first; keeping the first match per name+wedding keeps the latest.
function dedupeRsvps(rsvps) {
  const seen = new Set()
  return rsvps.filter(r => {
    const key = `${r.wedding}::${normalizeName(r.name)}`
    if (seen.has(key)) return false
    seen.add(key)
    return true
  })
}

// Shared by the Guest Links tab's live preview and its auto-save effect, so
// the saved guestList (used by Dashboard.jsx to compute who hasn't RSVP'd)
// always matches exactly what's shown/generated on screen.
// Reverses parseGuestLines, so a previously-saved guestList can be loaded
// back into the textarea exactly as it was typed (round-trips through the
// same comma format), letting the admin fix one line without retyping the
// rest of the list.
function guestListToLines(list) {
  return list.map(g => {
    const parts = [g.name]
    if (g.persons || g.hideGifts) parts.push(g.persons ? String(g.persons) : "")
    if (g.hideGifts) parts.push("NO")
    return parts.join(", ")
  }).join("\n")
}

function parseGuestLines(guestLines, guestSlug) {
  return guestLines
    .split("\n")
    .map(l => l.trim())
    .filter(Boolean)
    .map(line => {
      const parts = line.split(",")
      const name = parts[0].trim()
      const parsed = parseInt(parts[1]?.trim())
      const persons = !isNaN(parsed) && parsed > 0 ? parsed : null
      const hideGifts = /^(no|n|hide)\b/i.test(parts[2]?.trim() || "")
      const url = `https://www.lumivite.net/i/${guestSlug}?gn=${encodeURIComponent(name)}${persons ? `&np=${persons}` : ""}${hideGifts ? "&hg=1" : ""}`
      return { name, persons, hideGifts, url }
    })
}

const STATUS_CONFIG = {
  pending_payment: { label: "Awaiting Payment", color: "#f97316", bg: "#f9731620" },
  paid:            { label: "Paid ✓",           color: "#60a5fa", bg: "#60a5fa20" },
  in_progress:     { label: "In Progress",      color: "#a78bfa", bg: "#a78bfa20" },
  delivered:       { label: "Delivered 🎉",     color: "#4ade80", bg: "#4ade8020" },
}

export default function Admin() {
  return (
    <ToastProvider>
      <ConfirmProvider>
        <AdminInner />
      </ConfirmProvider>
    </ToastProvider>
  )
}

function AdminInner() {
  const toast = useToast()
  const confirm = useConfirm()
  const [tab, setTab] = useState("overview")
  const [ordersView, setOrdersView] = useState("list")
  const [orders, setOrders] = useState([])
  const [rsvps, setRsvps] = useState([])
  const [loading, setLoading] = useState(true)
  const [selectedOrder, setSelectedOrder] = useState(null)
  const [seatingOrderId, setSeatingOrderId] = useState(null)
  const [rsvpFilter, setRsvpFilter] = useState("all")
  const [rsvpWedding, setRsvpWedding] = useState("all")
  const [guestSlug, setGuestSlug] = useState("")
  const [guestLines, setGuestLines] = useState("")
  const [guestCopied, setGuestCopied] = useState(null)
  const [guestListSaveStatus, setGuestListSaveStatus] = useState("idle") // idle | saving | saved | error
  useEffect(() => {
    if (!guestSlug || !guestLines.trim()) return
    setGuestListSaveStatus("saving")
    const t = setTimeout(async () => {
      try {
        const list = parseGuestLines(guestLines, guestSlug).map(g => ({ name: g.name, persons: g.persons, hideGifts: g.hideGifts }))
        await updateDoc(doc(db, "invitations", guestSlug), { guestList: list })
        setGuestListSaveStatus("saved")
      } catch {
        setGuestListSaveStatus("error")
      }
    }, 1000)
    return () => clearTimeout(t)
  }, [guestSlug, guestLines])
  const [guestSearch, setGuestSearch] = useState("")
  const guestTextareaRef = useRef(null)
  // Jumping focuses the textarea, which would steal keystrokes away from the search box
  // mid-typing — so this only runs on an explicit action (Enter), never while typing.
  const jumpToGuestMatch = () => {
    const q = guestSearch.trim().toLowerCase()
    const ta = guestTextareaRef.current
    if (!q || !ta) return
    const lines = guestLines.split("\n")
    const idx = lines.findIndex(l => l.toLowerCase().includes(q))
    if (idx === -1) return
    let start = 0
    for (let i = 0; i < idx; i++) start += lines[i].length + 1
    const end = start + lines[idx].length
    ta.focus()
    ta.setSelectionRange(start, end)
    const lineHeight = parseFloat(getComputedStyle(ta).lineHeight) || 20
    ta.scrollTop = Math.max(0, idx * lineHeight - ta.clientHeight / 2)
  }
  const [guestListRestoring, setGuestListRestoring] = useState(false)
  const guestRestoreRequestRef = useRef(null)
  const restoreSavedGuestList = async (slug, { silent } = {}) => {
    if (!slug) return
    guestRestoreRequestRef.current = slug
    if (!silent) setGuestListRestoring(true)
    try {
      const snap = await getDoc(doc(db, "invitations", slug))
      if (guestRestoreRequestRef.current !== slug) return // a newer request superseded this one
      if (snap.exists() && snap.data().guestList?.length) {
        setGuestLines(guestListToLines(snap.data().guestList))
      } else if (!silent) {
        toast.error("No saved guest list found for this wedding yet.")
      }
    } catch {
      if (!silent) toast.error("Couldn't load the saved list — try again.")
    }
    if (!silent && guestRestoreRequestRef.current === slug) setGuestListRestoring(false)
  }
  const [sentLinks, setSentLinks] = useState(new Set())
  useEffect(() => {
    // Clear immediately on every slug change so leftover text from a
    // previously selected wedding can never get saved onto the wrong one.
    setGuestLines("")
    if (!guestSlug) { setSentLinks(new Set()); return }
    try {
      setSentLinks(new Set(JSON.parse(localStorage.getItem(`lumivite_sent_${guestSlug}`) || "[]")))
    } catch { setSentLinks(new Set()) }
    restoreSavedGuestList(guestSlug, { silent: true })
  }, [guestSlug])
  const markLinkSent = (url) => {
    setSentLinks(prev => {
      const next = new Set(prev)
      next.add(url)
      try { localStorage.setItem(`lumivite_sent_${guestSlug}`, JSON.stringify([...next])) } catch {}
      return next
    })
  }
  const [orderPage, setOrderPage] = useState(0)
  const ORDERS_PER_PAGE = 15
  const [plannerLinks, setPlannerLinks] = useState([])
  const [plannerForm, setPlannerForm] = useState({ eventType: "wedding", package: "bronze", template: "dark", customPrice: "", note: "" })
  const [plannerCreating, setPlannerCreating] = useState(false)
  const [plannerCopied, setPlannerCopied] = useState(null)
  const [financeEntries, setFinanceEntries] = useState([])
  const [financeForm, setFinanceForm] = useState({ clientName: "", amount: "", date: new Date().toISOString().slice(0, 10), note: "" })
  const [financeSaving, setFinanceSaving] = useState(false)
  const [venues, setVenues] = useState([])
  const [venueForm, setVenueForm] = useState({ name: "", contactName: "", contactEmail: "", contactPhone: "", ownerNote: "" })
  const [venueCreating, setVenueCreating] = useState(false)
  const [backingUp, setBackingUp] = useState(false)
  const [venueResetLink, setVenueResetLink] = useState(null)
  const [venueLinkCopied, setVenueLinkCopied] = useState(false)

  useEffect(() => { fetchAll() }, [])

  // Keeps Admin's data current without a manual click. Runs quietly in the
  // background (no loading spinner, so it never interrupts whatever the
  // admin is doing) and only while this tab is actually visible, so it
  // doesn't burn Firestore reads for a tab left open in the background --
  // it catches up immediately the moment the tab is switched back to.
  useEffect(() => {
    const interval = setInterval(() => {
      if (document.visibilityState === "visible") fetchAll(true)
    }, 30000)
    const onVisible = () => { if (document.visibilityState === "visible") fetchAll(true) }
    document.addEventListener("visibilitychange", onVisible)
    return () => {
      clearInterval(interval)
      document.removeEventListener("visibilitychange", onVisible)
    }
  }, [])

  const fetchAll = async (silent = false) => {
    if (!silent) setLoading(true)
    try {
      const [oSnap, rSnap] = await Promise.all([
        getDocs(query(collection(db, "orders"), orderBy("createdAt", "desc"))),
        getDocs(query(collection(db, "rsvps"), orderBy("createdAt", "desc"))),
      ])
      setOrders(oSnap.docs.map(d => ({ id: d.id, ...d.data() })))
      setRsvps(dedupeRsvps(rSnap.docs.map(d => ({ id: d.id, ...d.data() }))))
    } catch (e) { console.error(e) }
    if (!silent) setLoading(false)

    try {
      const token = await ownerAuth.currentUser.getIdToken()
      const res = await fetch("/api/planner-link?list=1", { headers: { Authorization: `Bearer ${token}` } })
      const data = await res.json()
      setPlannerLinks(data.links || [])
    } catch (e) { console.error(e) }

    try {
      const token = await ownerAuth.currentUser.getIdToken()
      const res = await fetch("/api/finance", { headers: { Authorization: `Bearer ${token}` } })
      const data = await res.json()
      setFinanceEntries(data.entries || [])
    } catch (e) { console.error(e) }

    try {
      const token = await ownerAuth.currentUser.getIdToken()
      const res = await fetch("/api/venues?list=1", { headers: { Authorization: `Bearer ${token}` } })
      const data = await res.json()
      setVenues(data.venues || [])
    } catch (e) { console.error(e) }
  }

  const createVenue = async () => {
    if (!venueForm.name.trim() || !venueForm.contactEmail.trim()) return
    setVenueCreating(true)
    setVenueResetLink(null)
    try {
      const token = await ownerAuth.currentUser.getIdToken()
      const res = await fetch("/api/venues", {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(venueForm),
      })
      const data = await res.json()
      if (res.ok) {
        setVenueResetLink(data.resetLink || null)
        setVenueForm({ name: "", contactName: "", contactEmail: "", contactPhone: "", ownerNote: "" })
        toast.success("Partner account created")
        fetchAll()
      } else {
        toast.error(data.error || "Could not create venue")
      }
    } catch (e) { console.error(e) }
    setVenueCreating(false)
  }

  const toggleVenueStatus = async (id, status) => {
    try {
      const token = await ownerAuth.currentUser.getIdToken()
      const res = await fetch("/api/venues", {
        method: "POST",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({ id, status }),
      })
      if (res.ok) setVenues(vs => vs.map(v => v.id === id ? { ...v, status } : v))
    } catch (e) { console.error(e) }
  }

  const deleteVenue = async (id) => {
    if (!(await confirm({ title: "Delete this venue account?", body: "This also deletes their login." }))) return
    try {
      const token = await ownerAuth.currentUser.getIdToken()
      const res = await fetch(`/api/venues?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      })
      if (res.ok) { setVenues(vs => vs.filter(v => v.id !== id)); toast.success("Partner account deleted") }
    } catch (e) { console.error(e) }
  }

  const addFinanceEntry = async () => {
    const amount = Number(financeForm.amount)
    if (!financeForm.clientName.trim() || !amount || amount <= 0 || !financeForm.date) return
    setFinanceSaving(true)
    try {
      const entry = {
        clientName: financeForm.clientName.trim(),
        amount,
        date: financeForm.date,
        note: financeForm.note.trim(),
      }
      const token = await ownerAuth.currentUser.getIdToken()
      const res = await fetch("/api/finance", {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify(entry),
      })
      if (res.ok) {
        const { id } = await res.json()
        setFinanceEntries(entries => [...entries, { id, ...entry }].sort((a, b) => b.date.localeCompare(a.date)))
        setFinanceForm(f => ({ ...f, clientName: "", amount: "", note: "" }))
      }
    } catch (e) { console.error(e) }
    setFinanceSaving(false)
  }

  const deleteFinanceEntry = async (id) => {
    if (!(await confirm({ title: "Delete this finance entry?" }))) return
    try {
      const token = await ownerAuth.currentUser.getIdToken()
      const res = await fetch(`/api/finance?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      })
      if (res.ok) setFinanceEntries(entries => entries.filter(e => e.id !== id))
    } catch (e) { console.error(e) }
  }

  const createPlannerLink = async () => {
    const price = Number(plannerForm.customPrice)
    if (!price || price <= 0) return
    setPlannerCreating(true)
    try {
      const token = await ownerAuth.currentUser.getIdToken()
      const res = await fetch("/api/planner-link", {
        method: "PUT",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          eventType: plannerForm.eventType,
          package: plannerForm.eventType === "wedding" ? plannerForm.package : "gold",
          template: plannerForm.eventType === "wedding" ? plannerForm.template : plannerForm.eventType,
          customPrice: price,
          note: plannerForm.note,
        }),
      })
      if (res.ok) {
        const { id } = await res.json()
        setPlannerLinks(links => [{ id, eventType: plannerForm.eventType, package: plannerForm.eventType === "wedding" ? plannerForm.package : "gold", template: plannerForm.eventType === "wedding" ? plannerForm.template : plannerForm.eventType, customPrice: price, note: plannerForm.note, usedAt: null, orderId: null }, ...links])
        setPlannerForm(f => ({ ...f, customPrice: "", note: "" }))
      }
    } catch (e) { console.error(e) }
    setPlannerCreating(false)
  }

  const deletePlannerLink = async (id) => {
    if (!(await confirm({ title: "Delete this planner link?", body: "This can't be undone." }))) return
    try {
      const token = await ownerAuth.currentUser.getIdToken()
      const res = await fetch(`/api/planner-link?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      })
      if (res.ok) setPlannerLinks(links => links.filter(l => l.id !== id))
    } catch (e) { console.error(e) }
  }

  const handleStatusChange = async (orderId, newStatus) => {
    try {
      await updateDoc(doc(db, "orders", orderId), { status: newStatus })
      setOrders(prev => prev.map(o => o.id === orderId ? { ...o, status: newStatus } : o))
    } catch (e) { toast.error("Error: " + e.message) }
  }

  const handleDeleteOrder = async (orderId) => {
    if (!(await confirm({ title: "Delete this order?", body: "This will also delete the invitation and all RSVPs. Cannot be undone." }))) return
    try {
      const order = orders.find(o => o.id === orderId)
      const slug = order.slug || (order.template === "birthday"
        ? `${order.groomName?.toLowerCase()}-birthday`.replace(/\s/g, "")
        : order.template === "occasion"
        ? `${order.groomName?.toLowerCase()}-occasion`.replace(/\s/g, "")
        : `${order.groomName?.toLowerCase()}-${order.brideName?.toLowerCase()}`.replace(/\s/g, ""))
      const weddingName = orderTitle(order)

      // Delete invitation
      await deleteDoc(doc(db, "invitations", slug)).catch(() => {})

      // Delete all RSVPs for this wedding — matched by slug (reliable even if the
      // couple's name was edited after they started receiving RSVPs) as well as
      // by the current name text (for RSVPs submitted before slugs were tracked).
      const toDelete = await fetchRsvpsForWedding(slug, weddingName)
      await Promise.all(toDelete.map(r => deleteDoc(doc(db, "rsvps", r.id))))

      // Delete the order
      await deleteDoc(doc(db, "orders", orderId))

      const deletedIds = new Set(toDelete.map(r => r.id))
      setOrders(prev => prev.filter(o => o.id !== orderId))
      setRsvps(prev => prev.filter(r => !deletedIds.has(r.id)))
      if (selectedOrder?.id === orderId) setSelectedOrder(null)
      toast.success("Order deleted")
    } catch (e) { toast.error("Error: " + e.message) }
  }

  const handleDeleteRsvp = async (rsvpId) => {
    if (!(await confirm({ title: "Remove this RSVP?" }))) return
    try {
      await deleteDoc(doc(db, "rsvps", rsvpId))
      setRsvps(prev => prev.filter(r => r.id !== rsvpId))
    } catch (e) { toast.error("Error: " + e.message) }
  }

  const exportRSVP = () => {
    const filtered = filteredRsvps
    const csv = ["Name,Email,Attending,Persons,Wishes,Wedding,Date",
      ...filtered.map(r => `"${r.name}","${r.email || ""}","${r.attending ? "Yes" : "No"}","${r.persons || 1}","${r.wishes || ""}","${r.wedding || ""}","${r.createdAt?.toDate?.()?.toLocaleDateString() || ""}"`)
    ].join("\n")
    const blob = new Blob([csv], { type: "text/csv" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a"); a.href = url; a.download = "rsvps.csv"; a.click()
  }

  const exportOrders = () => {
    const csv = ["Name,Phone,Email,Package,Template,Groom,Bride,Age,EventType,Date,City,Guests,Ceremony,Party,Notes",
      ...orders.map(o => `"${o.yourName}","${o.yourPhone}","${o.yourEmail || ""}","${o.package}","${o.template || ""}","${o.groomName || ""}","${o.brideName || ""}","${o.age || ""}","${o.eventType || ""}","${o.weddingDate || ""}","${o.city || ""}","${o.guestCount || ""}","${o.ceremonyPlace || ""}","${o.partyPlace || ""}","${o.notes || ""}"`)
    ].join("\n")
    const blob = new Blob([csv], { type: "text/csv" })
    const url = URL.createObjectURL(blob)
    const a = document.createElement("a"); a.href = url; a.download = "orders.csv"; a.click()
  }

  const orderTitle = o => o.isGift && !o.groomName ? `🎁 Gift for ${o.recipientName}`
    : o.template === "birthday" ? `${o.groomName}'s ${o.age}th Birthday`
    : o.template === "occasion" ? `${o.groomName} — ${o.eventType}`
    : `${o.groomName} & ${o.brideName}`
  const weddings = orders.map(orderTitle)
  const weddingRsvps = rsvpWedding === "all" ? rsvps : rsvps.filter(r => r.wedding === rsvpWedding)

  const attending = weddingRsvps.filter(r => r.attending).length
  const declined = weddingRsvps.filter(r => !r.attending).length
  const totalPersons = weddingRsvps.filter(r => r.attending).reduce((sum, r) => sum + (r.persons || 1), 0)

  const packageColor = { bronze: "#cd7f32", silver: "#c9a96e", gold: "#ffd700" }
  const templateIcon = { dark: "🌑", botanical: "🌿", rosegold: "🌸", sand: "🏺", premiere: "🎬", birthday: "🎂", occasion: "✨" }
  const templateName = { dark: "Dark Luxury", botanical: "Botanical", rosegold: "Rose Gold", sand: "Cinematic Sand & Seal", premiere: "Premiere", birthday: "Golden Soirée", occasion: "The Occasion" }

  const filteredRsvps = weddingRsvps.filter(r => rsvpFilter === "all" ? true : rsvpFilter === "attending" ? r.attending : !r.attending)

  const financeTotal = financeEntries.reduce((sum, e) => sum + (e.amount || 0), 0)
  const financeByMonth = (() => {
    const groups = {}
    for (const e of financeEntries) {
      const key = e.date ? e.date.slice(0, 7) : "Unknown"
      if (!groups[key]) groups[key] = []
      groups[key].push(e)
    }
    return Object.entries(groups).sort((a, b) => b[0].localeCompare(a[0]))
  })()
  const monthLabel = key => key === "Unknown" ? "Unknown Date" : new Date(key + "-02").toLocaleDateString("en-US", { month: "long", year: "numeric" })

  const guestLinks = parseGuestLines(guestLines, guestSlug)

  const downloadBackup = async () => {
    setBackingUp(true)
    try {
      const token = await ownerAuth.currentUser.getIdToken()
      const res = await fetch("/api/backup", { headers: { Authorization: `Bearer ${token}` } })
      if (!res.ok) { toast.error("Backup failed — try again."); return }
      const blob = await res.blob()
      const a = document.createElement("a")
      a.href = URL.createObjectURL(blob)
      a.download = `lumivite-backup-${new Date().toISOString().slice(0, 10)}.json`
      a.click()
      toast.success("Backup downloaded")
    } catch (e) {
      toast.error("Backup failed — try again.")
    }
    setBackingUp(false)
  }

  const ordersTrend = last7DaysCounts(orders)
  const rsvpsTrend = last7DaysCounts(rsvps)

  return (
    <DashboardShell
      navItems={[
        { id: "overview", label: "Overview", icon: "📊" },
        { id: "orders", label: `Orders (${orders.length})`, icon: "📦" },
        { id: "rsvps", label: `RSVPs (${rsvps.length})`, icon: "💌" },
        { id: "guests", label: "Guest Links", icon: "🔗" },
        { id: "planner", label: "Planner Orders", icon: "🧑‍💼" },
        { id: "venues", label: "Partners", icon: "🏛️" },
        { id: "finance", label: "Finance", icon: "💰" },
      ]}
      activeTab={tab}
      onTabChange={setTab}
      title="Lumivite"
      subtitle="Admin Dashboard"
      actions={
        <>
          <button onClick={() => fetchAll()} className="text-white/40 hover:text-white text-sm transition px-3 py-2 rounded-lg hover:bg-white/5">
            ↻ Refresh
          </button>
          <button onClick={downloadBackup} disabled={backingUp}
            title="Download a full backup of your database as a JSON file"
            className="text-white/40 hover:text-white text-sm transition px-3 py-2 rounded-lg hover:bg-white/5 disabled:opacity-50">
            {backingUp ? "Backing up..." : "⬇ Download Backup"}
          </button>
          <button onClick={() => signOut(ownerAuth)}
            className="text-white/40 hover:text-white text-sm transition px-3 py-2 rounded-lg hover:bg-white/5">
            Sign Out
          </button>
        </>
      }>

        {loading ? (
          <div className="text-center py-20 text-white/30">Loading...</div>
        ) : (

          <AnimatePresence mode="wait">
            {/* OVERVIEW TAB */}
            {tab === "overview" && (
              <motion.div key="overview" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.15 }}>
                <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
                  <StatCard label="Total Orders" value={orders.length} icon="📦" color="#c9a96e"
                    delta={ordersTrend.reduce((a, b) => a + b, 0)} sparkline={ordersTrend} delay={0} />
                  <StatCard label="Total RSVPs" value={rsvps.length} icon="💌" color="#c9a96e"
                    delta={rsvpsTrend.reduce((a, b) => a + b, 0)} sparkline={rsvpsTrend} delay={0.05} />
                  <StatCard label="Attending" value={attending} icon="✅" color="#4ade80" delay={0.1} />
                  <StatCard label="Total Guests" value={totalPersons} icon="👥" color="#60a5fa" delay={0.15} />
                </div>

                <div className="grid md:grid-cols-2 gap-6 mb-8">
                  <div className="bg-white/3 border border-white/8 rounded-2xl p-5">
                    <h3 className="text-white/70 text-sm uppercase tracking-wider mb-4">Orders by Status</h3>
                    <StatusBreakdownChart data={Object.entries(STATUS_CONFIG).map(([key, cfg]) => ({
                      label: cfg.label, color: cfg.color,
                      count: orders.filter(o => (o.status || "pending_payment") === key).length,
                    }))} />
                  </div>
                  <div className="bg-white/3 border border-white/8 rounded-2xl p-5">
                    <h3 className="text-white/70 text-sm uppercase tracking-wider mb-4">Last 7 Days</h3>
                    <TrendChart series={[
                      { label: "Orders", color: "#c9a96e", data: ordersTrend },
                      { label: "RSVPs", color: "#60a5fa", data: rsvpsTrend },
                    ]} />
                  </div>
                </div>

                <h3 className="text-white/70 text-sm uppercase tracking-wider mb-4">Recent Activity</h3>
                <motion.div className="space-y-2" variants={{ show: { transition: { staggerChildren: 0.04 } } }} initial="hidden" animate="show">
                  {[
                    ...orders.map(o => ({ type: "order", id: o.id, at: o.createdAt, label: `New order — ${orderTitle(o)}`, tabTo: "orders" })),
                    ...rsvps.map(r => ({ type: "rsvp", id: r.id, at: r.createdAt, label: `${r.attending ? "✅" : "❌"} RSVP from ${r.name} — ${r.wedding}`, tabTo: "rsvps" })),
                  ]
                    .filter(item => item.at)
                    .sort((a, b) => (b.at?.toMillis?.() || 0) - (a.at?.toMillis?.() || 0))
                    .slice(0, 8)
                    .map(item => (
                      <motion.button key={`${item.type}-${item.id}`} onClick={() => setTab(item.tabTo)}
                        variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0 } }}
                        whileHover={{ y: -2 }}
                        className="w-full text-left flex items-center justify-between gap-3 bg-white/3 border border-white/8 rounded-xl px-4 py-3 hover:border-[#c9a96e]/30 transition-colors">
                        <span className="text-white/70 text-sm truncate">{item.label}</span>
                        <span className="text-white/25 text-xs flex-shrink-0">
                          {item.at?.toDate ? item.at.toDate().toLocaleDateString() : ""}
                        </span>
                      </motion.button>
                    ))}
                  {orders.length === 0 && rsvps.length === 0 && (
                    <p className="text-white/20 text-sm">Nothing yet.</p>
                  )}
                </motion.div>
              </motion.div>
            )}

            {/* ORDERS TAB */}
            {tab === "orders" && (
              <motion.div key="orders" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.15 }}>
                <div className="flex justify-between items-center mb-4">
                  <p className="text-white/40 text-sm">{orders.length} orders received</p>
                  <div className="flex items-center gap-2">
                    <div className="flex gap-1">
                      {[{ id: "list", label: "☰ List" }, { id: "board", label: "▦ Board" }].map(v => (
                        <button key={v.id} onClick={() => setOrdersView(v.id)}
                          className="text-xs px-3 py-1.5 rounded-lg transition"
                          style={{ background: ordersView === v.id ? "#c9a96e" : "rgb(var(--lumi-fg) / 0.05)", color: ordersView === v.id ? "black" : "rgb(var(--lumi-fg) / 0.5)" }}>
                          {v.label}
                        </button>
                      ))}
                    </div>
                    <button onClick={exportOrders}
                      className="text-sm px-4 py-2 rounded-xl border border-white/10 text-white/50 hover:border-[#c9a96e] hover:text-[#c9a96e] transition">
                      ⬇ Export CSV
                    </button>
                  </div>
                </div>

                {orders.length === 0 ? (
                  <div className="text-center py-20 text-white/20">No orders yet</div>
                ) : ordersView === "board" ? (
                  <StatusBoard
                    columns={Object.entries(STATUS_CONFIG).map(([key, cfg]) => ({ key, label: cfg.label, color: cfg.color }))}
                    items={orders}
                    getStatus={o => o.status || "pending_payment"}
                    onSelect={o => { setOrdersView("list"); setSelectedOrder(o) }}
                    renderCard={order => (
                      <>
                        <p className="text-white text-sm font-medium truncate">{orderTitle(order)}</p>
                        <p className="text-white/40 text-xs mt-1 truncate">{templateName[order.template]} {order.isGift ? "· 🎁 Gift" : `· ${order.package?.toUpperCase() || ""}`}</p>
                        <p className="text-[#c9a96e] text-xs mt-1.5">
                          {order.customPrice ? `$${order.customPrice}` : order.template === "birthday" || order.template === "occasion" ? "$80" : order.package === "bronze" ? "$89" : order.package === "silver" ? "$139" : "$279"}
                        </p>
                      </>
                    )}
                  />
                ) : (
                  <div className="grid gap-4">
                    {orders.slice(orderPage * ORDERS_PER_PAGE, (orderPage + 1) * ORDERS_PER_PAGE).map(order => (
                      <motion.div key={order.id} layout whileHover={{ y: -2 }}
                        className="bg-white/3 border border-white/8 rounded-2xl overflow-hidden hover:border-[#c9a96e]/20 transition-colors cursor-pointer"
                        onClick={() => setSelectedOrder(selectedOrder?.id === order.id ? null : order)}>
                        <div className="p-5 flex items-center gap-4">
                          <div className="text-2xl">{order.isGift ? "🎁" : templateIcon[order.template] || "💍"}</div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center gap-2 mb-1 flex-wrap">
                              <p className="font-medium text-white">{orderTitle(order)}</p>
                              {order.isGift && (
                                <span className="text-xs px-2 py-0.5 rounded-full font-semibold" style={{ background: "rgba(201,169,110,0.2)", color: "#c9a96e" }}>
                                  GIFT
                                </span>
                              )}
                              <span className="text-xs px-2 py-0.5 rounded-full font-semibold"
                                style={{
                                  background: order.template === "birthday" || order.template === "occasion" ? "rgba(191,161,95,0.2)" : `${packageColor[order.package]}20`,
                                  color: order.template === "birthday" || order.template === "occasion" ? "#bfa15f" : packageColor[order.package],
                                }}>
                                {order.template === "birthday" || order.template === "occasion" ? "ALL-INCLUSIVE" : order.package?.toUpperCase()}
                              </span>
                              <span className="text-xs text-white/30">
                                {templateName[order.template]}
                              </span>
                              {(() => {
                                const s = STATUS_CONFIG[order.status || "pending_payment"]
                                return (
                                  <span className="text-xs px-2 py-0.5 rounded-full font-medium"
                                    style={{ background: s.bg, color: s.color }}>
                                    {s.label}
                                  </span>
                                )
                              })()}
                            </div>
                            <p className="text-white/40 text-sm truncate">
                              {order.isGift
                                ? `🎁 from ${order.yourName} · 📞 ${order.yourPhone}${order.recipientPhone ? ` · 💝 their contact: ${order.recipientPhone}` : ""}`
                                : `👤 ${order.yourName} · 📞 ${order.yourPhone} · 📅 ${order.weddingDate}`}
                            </p>
                          </div>
                          <div className="text-right flex-shrink-0 flex flex-col items-end gap-2">
                            <p className="text-[#c9a96e] font-semibold">
                              {order.customPrice ? `$${order.customPrice}` : order.template === "birthday" || order.template === "occasion" ? "$80" : order.package === "bronze" ? "$89" : order.package === "silver" ? "$139" : "$279"}
                            </p>
                            <p className="text-white/30 text-xs">
                              {order.createdAt?.toDate?.()?.toLocaleDateString() || ""}
                            </p>
                            {(!order.status || order.status === "pending_payment") && (
                              <button
                                onClick={e => { e.stopPropagation(); handleStatusChange(order.id, "paid") }}
                                className="text-xs px-3 py-1 rounded-lg font-semibold transition"
                                style={{ background: "rgba(74,222,128,0.15)", color: "#4ade80", border: "1px solid rgba(74,222,128,0.3)" }}>
                                ✅ Confirm Payment
                              </button>
                            )}
                          </div>
                        </div>

                        {/* Expanded Details */}
                        <AnimatePresence>
                          {selectedOrder?.id === order.id && (
                            <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: "auto", opacity: 1 }}
                              exit={{ height: 0, opacity: 0 }}
                              onClick={e => e.stopPropagation()}
                              className="border-t border-white/5 overflow-hidden">
                              <OrderEditSection order={order} onSave={updated => setOrders(prev => prev.map(o => o.id === order.id ? { ...o, ...updated } : o))} />
                              {/* Status buttons */}
                              <div className="px-5 pb-3">
                                <p className="text-white/30 text-xs mb-2 uppercase tracking-widest">Order Status</p>
                                <div className="flex gap-2 flex-wrap">
                                  {Object.entries(STATUS_CONFIG).map(([key, cfg]) => (
                                    <button key={key}
                                      onClick={() => handleStatusChange(order.id, key)}
                                      className="text-xs px-3 py-1.5 rounded-xl font-medium transition border"
                                      style={{
                                        background: (order.status || "pending_payment") === key ? cfg.bg : "transparent",
                                        color: (order.status || "pending_payment") === key ? cfg.color : "rgb(var(--lumi-fg) / 0.3)",
                                        borderColor: (order.status || "pending_payment") === key ? cfg.color : "rgb(var(--lumi-fg) / 0.1)",
                                      }}>
                                      {cfg.label}
                                    </button>
                                  ))}
                                </div>
                              </div>

                              <div className="px-5 pb-5 flex gap-3">
                                <a href={`https://wa.me/${order.yourPhone?.replace(/[^0-9]/g, "")}?text=${encodeURIComponent(order.template === "birthday" ? `Hi ${order.yourName}! 👋 Thank you for ordering your birthday invitation with Lumivite! We're working on ${order.groomName}'s ${order.age}th birthday invitation and will send you a preview soon. 🎂` : order.template === "occasion" ? `Hi ${order.yourName}! 👋 Thank you for ordering your ${order.eventType || "event"} invitation with Lumivite! We're working on ${order.groomName}'s invitation and will send you a preview soon. ✨` : `Hi ${order.yourName}! 👋 Thank you for ordering your wedding invitation with Lumivite! We're working on ${order.groomName} & ${order.brideName}'s invitation and will send you a preview soon. 💍`)}`}
                                  target="_blank" rel="noopener noreferrer"
                                  className="flex items-center gap-2 text-sm px-4 py-2 rounded-xl transition text-black font-medium"
                                  style={{ background: "#25D366" }}>
                                  💬 WhatsApp Client
                                </a>
                                {order.template !== "birthday" && order.template !== "occasion" && (
                                  <button onClick={e => { e.stopPropagation(); setSeatingOrderId(seatingOrderId === order.id ? null : order.id) }}
                                    className="flex items-center gap-2 text-sm px-4 py-2 rounded-xl transition font-medium"
                                    style={{ background: seatingOrderId === order.id ? "rgba(201,169,110,0.15)" : "rgb(var(--lumi-fg) / 0.05)", color: seatingOrderId === order.id ? "#c9a96e" : "rgb(var(--lumi-fg) / 0.5)", border: "1px solid rgba(201,169,110,0.25)" }}>
                                    🪑 Seating
                                  </button>
                                )}
                                <button onClick={() => handleDeleteOrder(order.id)}
                                  className="text-sm px-4 py-2 rounded-xl border border-red-500/30 text-red-400 hover:bg-red-500/10 transition">
                                  🗑 Delete Order
                                </button>
                              </div>
                            </motion.div>
                          )}
                        </AnimatePresence>
                          {/* Build Invitation Button */}
                              {selectedOrder?.id === order.id && (
                               <div onClick={e => e.stopPropagation()}>
                                 {order.template === "birthday"
                                   ? <BuildBirthdayModal order={order} onClose={() => setSelectedOrder(null)} />
                                   : order.template === "occasion"
                                   ? <BuildOccasionModal order={order} onClose={() => setSelectedOrder(null)} />
                                   : <BuildInvitationModal order={order} onClose={() => setSelectedOrder(null)} />}
                               </div>
                                )}
                          {seatingOrderId === order.id && (
                            <div onClick={e => e.stopPropagation()}>
                              <SeatingPanel order={order} onClose={() => setSeatingOrderId(null)} />
                            </div>
                          )}

                      </motion.div>
                    ))}
                  </div>
                )}
                {/* Pagination */}
                {ordersView === "list" && orders.length > ORDERS_PER_PAGE && (
                  <div className="flex items-center justify-center gap-3 mt-6">
                    <button onClick={() => setOrderPage(p => Math.max(0, p - 1))} disabled={orderPage === 0}
                      className="px-4 py-2 rounded-xl text-sm border border-white/10 text-white/50 hover:border-[#c9a96e] hover:text-[#c9a96e] transition disabled:opacity-30">
                      ← Prev
                    </button>
                    <span className="text-white/30 text-sm">
                      Page {orderPage + 1} of {Math.ceil(orders.length / ORDERS_PER_PAGE)}
                    </span>
                    <button onClick={() => setOrderPage(p => Math.min(Math.ceil(orders.length / ORDERS_PER_PAGE) - 1, p + 1))} disabled={orderPage >= Math.ceil(orders.length / ORDERS_PER_PAGE) - 1}
                      className="px-4 py-2 rounded-xl text-sm border border-white/10 text-white/50 hover:border-[#c9a96e] hover:text-[#c9a96e] transition disabled:opacity-30">
                      Next →
                    </button>
                  </div>
                )}
              </motion.div>
            )}

            {/* RSVPs TAB */}
            {tab === "rsvps" && (
              <motion.div key="rsvps" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.15 }}>

                {/* Wedding Selector */}
                {weddings.length > 1 && (
                  <div className="flex gap-2 mb-4 flex-wrap">
                    <button onClick={() => { setRsvpWedding("all"); setRsvpFilter("all") }}
                      className="px-4 py-2 rounded-xl text-xs font-medium transition"
                      style={{ background: rsvpWedding === "all" ? "#c9a96e" : "rgb(var(--lumi-fg) / 0.05)", color: rsvpWedding === "all" ? "black" : "rgb(var(--lumi-fg) / 0.5)" }}>
                      📋 All Events
                    </button>
                    {weddings.map(w => (
                      <button key={w} onClick={() => { setRsvpWedding(w); setRsvpFilter("all") }}
                        className="px-4 py-2 rounded-xl text-xs font-medium transition"
                        style={{ background: rsvpWedding === w ? "#c9a96e" : "rgb(var(--lumi-fg) / 0.05)", color: rsvpWedding === w ? "black" : "rgb(var(--lumi-fg) / 0.5)" }}>
                        {w.includes("Birthday") ? "🎂" : "💒"} {w}
                      </button>
                    ))}
                  </div>
                )}

                <div className="flex items-center justify-between mb-4 flex-wrap gap-3">
                  <div className="flex gap-2">
                    {[
                      { id: "all", label: `All (${weddingRsvps.length})` },
                      { id: "attending", label: `✅ Attending (${attending})` },
                      { id: "declined", label: `❌ Declined (${declined})` },
                    ].map(f => (
                      <button key={f.id} onClick={() => setRsvpFilter(f.id)}
                        className="px-4 py-2 rounded-xl text-xs font-medium transition"
                        style={{ background: rsvpFilter === f.id ? "#c9a96e" : "rgb(var(--lumi-fg) / 0.05)", color: rsvpFilter === f.id ? "black" : "rgb(var(--lumi-fg) / 0.5)" }}>
                        {f.label}
                      </button>
                    ))}
                  </div>
                  <button onClick={exportRSVP}
                    className="text-sm px-4 py-2 rounded-xl border border-white/10 text-white/50 hover:border-[#c9a96e] hover:text-[#c9a96e] transition">
                    ⬇ Export CSV
                  </button>
                </div>

                {/* RSVP Stats Bar */}
                <div className="bg-white/3 border border-white/8 rounded-2xl p-5 mb-6">
                  <div className="flex justify-between text-sm mb-3">
                    <span className="text-[#4ade80]">{attending} attending</span>
                    <span className="text-white/40">{rsvps.length > 0 ? Math.round(attending / rsvps.length * 100) : 0}% response rate</span>
                    <span className="text-red-400">{declined} declined</span>
                  </div>
                  <div className="h-2 rounded-full bg-white/5 overflow-hidden">
                    <div className="h-full rounded-full transition-all duration-500"
                      style={{ width: `${rsvps.length > 0 ? (attending / rsvps.length) * 100 : 0}%`, background: "linear-gradient(to right, #4ade80, #c9a96e)" }} />
                  </div>
                  <p className="text-white/30 text-xs mt-2 text-center">{totalPersons} total persons attending</p>
                </div>

                {filteredRsvps.length === 0 ? (
                  <div className="text-center py-20 text-white/20">No RSVPs yet</div>
                ) : (
                  <motion.div className="grid gap-3" variants={{ show: { transition: { staggerChildren: 0.03 } } }} initial="hidden" animate="show">
                    {filteredRsvps.map(rsvp => (
                      <motion.div key={rsvp.id} layout whileHover={{ y: -2 }}
                        variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0 } }}
                        className="bg-white/3 border border-white/8 rounded-xl p-4 flex items-center gap-4 hover:border-white/15 transition-colors">
                        <div className={`w-2.5 h-2.5 rounded-full flex-shrink-0 ${rsvp.attending ? "bg-[#4ade80]" : "bg-red-400"}`} />
                        <div className="flex-1 min-w-0">
                          <p className="font-medium text-white">{rsvp.name}</p>
                          <div className="flex items-center gap-3 mt-0.5">
                            {rsvp.email && <p className="text-white/30 text-xs truncate">{rsvp.email}</p>}
                            {rsvp.wedding && <p className="text-white/30 text-xs">💒 {rsvp.wedding}</p>}
                          </div>
                          {rsvp.wishes && <p className="text-white/40 text-xs mt-1 italic">"{rsvp.wishes}"</p>}
                        </div>
                        <div className="text-right flex-shrink-0 flex flex-col items-end gap-1">
                          <span className={`text-xs px-2 py-1 rounded-full font-medium ${rsvp.attending ? "bg-[#4ade80]/15 text-[#4ade80]" : "bg-red-400/15 text-red-400"}`}>
                            {rsvp.attending ? `✓ ${rsvp.persons || 1} person${(rsvp.persons || 1) > 1 ? "s" : ""}` : "Declined"}
                          </span>
                          <p className="text-white/20 text-xs">
                            {rsvp.createdAt?.toDate?.()?.toLocaleDateString() || ""}
                          </p>
                          <button onClick={() => handleDeleteRsvp(rsvp.id)}
                            className="text-xs text-red-400/50 hover:text-red-400 transition">
                            🗑
                          </button>
                        </div>
                      </motion.div>
                    ))}
                  </motion.div>
                )}
              </motion.div>
            )}
            {/* GUEST LINKS TAB */}
            {tab === "guests" && (
              <motion.div key="guests" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.15 }}>
                <div className="max-w-2xl">
                  <p className="text-white/40 text-sm mb-6">
                    Generate a personalized invitation link per guest — their name will be pre-filled in the RSVP form automatically.
                  </p>

                  <div className="bg-white/3 border border-white/8 rounded-2xl p-5 mb-5">
                    <p className="text-[#c9a96e] text-xs uppercase tracking-widest mb-4">① Choose the Order</p>
                    {/* Invitation selector */}
                    <div className="mb-4">
                      <label className="text-white/30 text-xs uppercase tracking-widest mb-2 block">Select Order</label>
                      <DarkSelect value={guestSlug} onChange={setGuestSlug} placeholder="— Select an order —"
                        className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-[#c9a96e]"
                        options={orders.map(o => {
                          const slug = o.slug || (o.template === "birthday"
                            ? `${o.groomName?.toLowerCase()}-birthday`.replace(/\s/g, "")
                            : o.template === "occasion"
                            ? `${o.groomName?.toLowerCase()}-occasion`.replace(/\s/g, "")
                            : `${o.groomName?.toLowerCase()}-${o.brideName?.toLowerCase()}`.replace(/\s/g, ""))
                          return { value: slug, label: orderTitle(o) }
                        })} />
                    </div>

                    {/* Slug override */}
                    <div>
                      <label className="text-white/30 text-xs uppercase tracking-widest mb-2 block">
                        Slug <span className="text-white/20 normal-case font-normal">(auto-filled — override if you used a custom slug)</span>
                      </label>
                      <div className="flex items-center gap-2">
                        <span className="text-white/20 text-sm whitespace-nowrap">lumivite.net/i/</span>
                        <input value={guestSlug} onChange={e => setGuestSlug(e.target.value)}
                          placeholder="e.g. john-sarah"
                          className="flex-1 bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
                      </div>
                    </div>
                  </div>

                  {/* Guest names input */}
                  <div className="bg-white/3 border border-white/8 rounded-2xl p-5 mb-5">
                    <p className="text-[#c9a96e] text-xs uppercase tracking-widest mb-4">② Build the Guest List</p>
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-white/30 text-xs uppercase tracking-widest">
                        Guest List <span className="text-white/20 normal-case font-normal">(one per line — add ", 2" for couples/families, then ", NO" to hide the gift registry from them)</span>
                      </label>
                      <div className="flex items-center gap-2">
                        {guestSlug && (
                          <button type="button" onClick={() => restoreSavedGuestList(guestSlug)} disabled={guestListRestoring}
                            className="text-xs px-3 py-1.5 rounded-lg border transition flex items-center gap-1.5 disabled:opacity-50"
                            style={{ borderColor: "rgb(var(--lumi-fg) / 0.15)", color: "rgb(var(--lumi-fg) / 0.5)" }}>
                            ↺ {guestListRestoring ? "Restoring..." : "Restore Saved List"}
                          </button>
                        )}
                        <label className="cursor-pointer text-xs px-3 py-1.5 rounded-lg border transition flex items-center gap-1.5"
                          style={{ borderColor: "rgba(201,169,110,0.3)", color: "#c9a96e", background: "rgba(201,169,110,0.06)" }}>
                          📂 Import CSV
                          <input type="file" accept=".csv" className="hidden" onChange={e => {
                            const file = e.target.files[0]
                            if (!file) return
                            const reader = new FileReader()
                            reader.onload = ev => {
                              const lines = ev.target.result.split(/\r?\n/).map(l => l.trim()).filter(Boolean)
                              // Skip header row if first cell looks like "name"/"guest"
                              const start = /^(name|guest|full.?name)/i.test(lines[0]?.split(",")[0]) ? 1 : 0
                              setGuestLines(lines.slice(start).join("\n"))
                            }
                            reader.readAsText(file)
                            e.target.value = ""
                          }} />
                        </label>
                      </div>
                    </div>
                    <div className="relative mb-2">
                      <input value={guestSearch} onChange={e => setGuestSearch(e.target.value)}
                        onKeyDown={e => { if (e.key === "Enter") { e.preventDefault(); jumpToGuestMatch() } }}
                        placeholder="🔍 Type a name, then press Enter to find & edit its line..."
                        className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-2.5 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
                      {guestSearch && (
                        <button type="button" onClick={() => setGuestSearch("")}
                          className="absolute right-3 top-1/2 -translate-y-1/2 text-white/30 hover:text-white/60 transition text-sm">
                          ✕
                        </button>
                      )}
                    </div>
                    <textarea ref={guestTextareaRef} value={guestLines} onChange={e => setGuestLines(e.target.value)}
                      placeholder={"Sarah & Michael\nJohn Smith, 2\nNadia Haddad\nThe Abboud Family, 4\nElie & Joelle Khoury, 2, NO\nLara Khoury"}
                      rows={10}
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-[#c9a96e] resize-none font-mono" />
                    <p className="text-white/20 text-xs mt-1">
                      {guestLines.split("\n").filter(l => l.trim()).length} guests · Format: <span className="font-mono">Name</span>, <span className="font-mono">Name, 2</span>, or <span className="font-mono">Name, 2, NO</span> (NO hides the gift registry for that guest)
                    </p>
                    {guestSlug && guestLines.trim() && (
                      <p className="text-xs mt-1" style={{ color: guestListSaveStatus === "error" ? "#f87171" : guestListSaveStatus === "saved" ? "#4ade80" : "rgb(var(--lumi-fg) / 0.25)" }}>
                        {guestListSaveStatus === "saving" && "Saving list..."}
                        {guestListSaveStatus === "saved" && "✓ Saved — the dashboard will now show who hasn't replied yet"}
                        {guestListSaveStatus === "error" && "Couldn't save the list — check the slug is correct"}
                      </p>
                    )}
                  </div>

                  {/* Generated links */}
                  {guestLinks.length > 0 && guestSlug && (
                    <div className="bg-white/3 border border-white/8 rounded-2xl p-5">
                      <div className="flex items-center justify-between mb-3">
                        <p className="text-[#c9a96e] text-xs uppercase tracking-widest">③ {guestLinks.length} Personalized Links</p>
                        <button
                          onClick={() => {
                            const all = guestLinks.map(g => `${g.name}:\n${g.url}`).join("\n\n")
                            navigator.clipboard.writeText(all)
                            setGuestCopied("all")
                            setTimeout(() => setGuestCopied(null), 2000)
                          }}
                          className="text-xs px-4 py-2 rounded-xl border transition"
                          style={{
                            borderColor: guestCopied === "all" ? "rgba(74,222,128,0.4)" : "rgba(201,169,110,0.3)",
                            color: guestCopied === "all" ? "#4ade80" : "#c9a96e",
                            background: guestCopied === "all" ? "rgba(74,222,128,0.08)" : "rgba(201,169,110,0.06)"
                          }}>
                          {guestCopied === "all" ? "✓ Copied All!" : "📋 Copy All Links"}
                        </button>
                      </div>

                      <div className="grid gap-2">
                        {guestLinks.map((g, i) => {
                          const sent = sentLinks.has(g.url)
                          return (
                          <div key={i} className="rounded-xl p-3 flex items-center gap-3 transition"
                            style={{
                              background: sent ? "rgba(248,113,113,0.08)" : "rgb(var(--lumi-fg) / 0.03)",
                              border: `1px solid ${sent ? "rgba(248,113,113,0.35)" : "rgb(var(--lumi-fg) / 0.08)"}`
                            }}>
                            <div className="flex-1 min-w-0">
                              <p className="text-white text-sm font-medium">
                                {g.name}
                                {g.persons && <span className="text-white/40 text-xs ml-2">({g.persons} {g.persons === 1 ? "person" : "persons"})</span>}
                                {g.hideGifts && <span className="text-xs ml-2 px-2 py-0.5 rounded-full" style={{ background: "rgba(248,113,113,0.12)", color: "#f87171" }}>🚫 No Gifts</span>}
                                {sent && <span className="text-xs ml-2 px-2 py-0.5 rounded-full" style={{ background: "rgba(248,113,113,0.15)", color: "#f87171" }}>✓ Sent</span>}
                              </p>
                              <p className="text-white/25 text-xs truncate font-mono mt-0.5">{g.url}</p>
                            </div>
                            <button
                              onClick={() => {
                                navigator.clipboard.writeText(g.url)
                                setGuestCopied(i)
                                markLinkSent(g.url)
                                setTimeout(() => setGuestCopied(null), 2000)
                              }}
                              className="flex-shrink-0 text-xs px-3 py-1.5 rounded-lg border transition"
                              style={{
                                borderColor: guestCopied === i ? "rgba(74,222,128,0.4)" : "rgba(201,169,110,0.3)",
                                color: guestCopied === i ? "#4ade80" : "#c9a96e",
                                background: guestCopied === i ? "rgba(74,222,128,0.08)" : "rgba(201,169,110,0.06)"
                              }}>
                              {guestCopied === i ? "✓" : "Copy"}
                            </button>
                            {sent && (
                              <button onClick={() => {
                                setSentLinks(prev => {
                                  const next = new Set(prev)
                                  next.delete(g.url)
                                  try { localStorage.setItem(`lumivite_sent_${guestSlug}`, JSON.stringify([...next])) } catch {}
                                  return next
                                })
                              }}
                                title="Unmark as sent"
                                className="flex-shrink-0 text-xs px-2 py-1.5 rounded-lg border border-white/10 text-white/30 hover:text-white/60 hover:border-white/20 transition">
                                ↺
                              </button>
                            )}
                          </div>
                          )
                        })}
                      </div>
                    </div>
                  )}

                  {guestLinks.length > 0 && !guestSlug && (
                    <p className="text-yellow-400/60 text-sm text-center py-4">Select a wedding above to generate links.</p>
                  )}
                </div>
              </motion.div>
            )}

            {/* PLANNER ORDERS TAB */}
            {tab === "planner" && (
              <motion.div key="planner" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.15 }}>
                <div className="max-w-2xl">
                  <p className="text-white/40 text-sm mb-6">
                    Generate a locked order link for a wedding planner or a custom-price deal. The client opens the link, starts straight at Details, and never sees package pricing or a back button — the package, template, and price are already fixed by you.
                  </p>

                  <div className="bg-white/3 border border-white/8 rounded-2xl p-5 mb-5">
                  <p className="text-[#c9a96e] text-xs uppercase tracking-widest mb-4">① Configure the Link</p>
                  <div className="mb-4">
                    <label className="text-white/30 text-xs uppercase tracking-widest mb-2 block">Event Type</label>
                    <div className="flex gap-2">
                      {[
                        { id: "wedding", label: "💍 Wedding" },
                        { id: "birthday", label: "🎂 Birthday" },
                        { id: "occasion", label: "✨ Occasion" },
                      ].map(opt => (
                        <button key={opt.id} onClick={() => setPlannerForm(f => ({ ...f, eventType: opt.id }))}
                          className="px-4 py-2.5 rounded-xl text-sm font-medium transition"
                          style={{ background: plannerForm.eventType === opt.id ? "#c9a96e" : "rgb(var(--lumi-fg) / 0.05)", color: plannerForm.eventType === opt.id ? "black" : "rgb(var(--lumi-fg) / 0.5)" }}>
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {plannerForm.eventType === "wedding" && (
                    <>
                      <div className="mb-4">
                        <label className="text-white/30 text-xs uppercase tracking-widest mb-2 block">Package <span className="text-white/20 normal-case font-normal">(controls which features the client gets — not shown to them)</span></label>
                        <div className="flex gap-2">
                          {["bronze", "silver", "gold"].map(id => (
                            <button key={id} onClick={() => setPlannerForm(f => ({ ...f, package: id, template: id === "bronze" ? "dark" : f.template }))}
                              className="px-4 py-2.5 rounded-xl text-sm font-medium capitalize transition"
                              style={{ background: plannerForm.package === id ? packageColor[id] : "rgb(var(--lumi-fg) / 0.05)", color: plannerForm.package === id ? "black" : "rgb(var(--lumi-fg) / 0.5)" }}>
                              {id}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="mb-6">
                        <label className="text-white/30 text-xs uppercase tracking-widest mb-2 block">Template</label>
                        <div className="flex gap-2 flex-wrap">
                          {["dark", "botanical", "rosegold", "sand", "premiere"].map(id => {
                            const tmplLocked = plannerForm.package === "bronze" && id !== "dark"
                            return (
                              <button key={id} disabled={tmplLocked} onClick={() => setPlannerForm(f => ({ ...f, template: id }))}
                                className="px-4 py-2.5 rounded-xl text-sm font-medium transition disabled:opacity-30 disabled:cursor-not-allowed"
                                style={{ background: plannerForm.template === id ? "#c9a96e" : "rgb(var(--lumi-fg) / 0.05)", color: plannerForm.template === id ? "black" : "rgb(var(--lumi-fg) / 0.5)" }}>
                                {templateIcon[id]} {templateName[id]}
                              </button>
                            )
                          })}
                        </div>
                      </div>
                    </>
                  )}

                  <div className="mb-4">
                    <label className="text-white/30 text-xs uppercase tracking-widest mb-2 block">Fixed Price ($)</label>
                    <input value={plannerForm.customPrice} onChange={e => setPlannerForm(f => ({ ...f, customPrice: e.target.value }))}
                      type="number" placeholder="150"
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
                  </div>

                  <div className="mb-6">
                    <label className="text-white/30 text-xs uppercase tracking-widest mb-2 block">Note <span className="text-white/20 normal-case font-normal">(for your reference only — never shown to the client)</span></label>
                    <input value={plannerForm.note} onChange={e => setPlannerForm(f => ({ ...f, note: e.target.value }))}
                      placeholder="e.g. Maya — wedding planner deal"
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
                  </div>

                  <div className="mb-4 flex items-center gap-2 px-4 py-3 rounded-xl border"
                    style={{ borderColor: "rgba(201,169,110,0.3)", background: "rgba(201,169,110,0.06)" }}>
                    <span className="text-white/40 text-xs uppercase tracking-widest">About to create:</span>
                    <span className="text-[#c9a96e] text-sm font-medium">
                      {plannerForm.eventType === "wedding"
                        ? `${templateIcon[plannerForm.template] || ""} ${templateName[plannerForm.template] || plannerForm.template} · ${plannerForm.package} package`
                        : `${templateIcon[plannerForm.eventType] || ""} ${templateName[plannerForm.eventType] || plannerForm.eventType}`}
                      {" · "}{plannerForm.customPrice ? `$${plannerForm.customPrice}` : "no price set"}
                    </span>
                  </div>

                  <button onClick={createPlannerLink} disabled={plannerCreating || !plannerForm.customPrice}
                    className="px-6 py-3 rounded-xl font-semibold text-sm text-black disabled:opacity-30 transition"
                    style={{ background: "#c9a96e" }}>
                    {plannerCreating ? "Creating..." : "🔗 Create Order Link"}
                  </button>
                  </div>

                  {plannerLinks.length > 0 && (
                    <div className="bg-white/3 border border-white/8 rounded-2xl p-5">
                      <p className="text-[#c9a96e] text-xs uppercase tracking-widest mb-3">② {plannerLinks.length} Links Created</p>
                      <motion.div className="grid gap-2" variants={{ show: { transition: { staggerChildren: 0.03 } } }} initial="hidden" animate="show">
                        {plannerLinks.map(link => {
                          const url = `https://www.lumivite.net/planner-order/${link.id}`
                          return (
                            <motion.div key={link.id} whileHover={{ y: -2 }}
                              variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0 } }}
                              className="bg-white/3 border border-white/8 rounded-xl p-3 flex items-center gap-3 hover:border-white/15 transition-colors">
                              <div className="flex-1 min-w-0">
                                <p className="text-white text-sm font-medium">
                                  {link.eventType === "wedding" ? `${link.package} · ${templateName[link.template] || link.template}` : (templateName[link.template] || link.eventType)}
                                  <span className="text-[#c9a96e] ml-2">${link.customPrice}</span>
                                  {link.usedAt && <span className="text-xs ml-2 px-2 py-0.5 rounded-full" style={{ background: "rgba(74,222,128,0.12)", color: "#4ade80" }}>✓ Used</span>}
                                </p>
                                {link.note && <p className="text-white/30 text-xs mt-0.5">{link.note}</p>}
                                <p className="text-white/25 text-xs truncate font-mono mt-0.5">{url}</p>
                                {link.createdAt && <p className="text-white/20 text-xs mt-0.5">Created {new Date(link.createdAt).toLocaleString()}</p>}
                              </div>
                              <button
                                onClick={() => {
                                  navigator.clipboard.writeText(url)
                                  setPlannerCopied(link.id)
                                  setTimeout(() => setPlannerCopied(null), 2000)
                                }}
                                className="flex-shrink-0 text-xs px-3 py-1.5 rounded-lg border transition"
                                style={{
                                  borderColor: plannerCopied === link.id ? "rgba(74,222,128,0.4)" : "rgba(201,169,110,0.3)",
                                  color: plannerCopied === link.id ? "#4ade80" : "#c9a96e",
                                  background: plannerCopied === link.id ? "rgba(74,222,128,0.08)" : "rgba(201,169,110,0.06)"
                                }}>
                                {plannerCopied === link.id ? "✓" : "Copy"}
                              </button>
                              <button onClick={() => deletePlannerLink(link.id)}
                                className="flex-shrink-0 text-xs px-3 py-1.5 rounded-lg border border-white/10 text-white/40 hover:text-red-400 hover:border-red-400/30 transition">
                                🗑
                              </button>
                            </motion.div>
                          )
                        })}
                      </motion.div>
                    </div>
                  )}
                </div>
              </motion.div>
            )}

            {/* VENUES TAB */}
            {tab === "venues" && (
              <motion.div key="venues" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.15 }}>
                <div className="max-w-2xl">
                  <p className="text-white/40 text-sm mb-6">
                    Create a login for a venue, hotel, or event planner. They get their own Event Partner Portal at lumivite.net/partner/login to manage their event calendar, deposits, and vendor coordination — separate from your admin dashboard.
                  </p>

                  <div className="bg-white/3 border border-white/8 rounded-2xl p-5 mb-5">
                  <p className="text-[#c9a96e] text-xs uppercase tracking-widest mb-4">① Partner Details</p>
                  <div className="grid grid-cols-2 gap-3 mb-4">
                    <div>
                      <label className="text-white/30 text-xs uppercase tracking-widest mb-2 block">Partner Name</label>
                      <input value={venueForm.name} onChange={e => setVenueForm(f => ({ ...f, name: e.target.value }))}
                        placeholder="e.g. Phoenicia Ballroom"
                        className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
                    </div>
                    <div>
                      <label className="text-white/30 text-xs uppercase tracking-widest mb-2 block">Contact Name</label>
                      <input value={venueForm.contactName} onChange={e => setVenueForm(f => ({ ...f, contactName: e.target.value }))}
                        placeholder="e.g. Rami Abou Khalil"
                        className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
                    </div>
                    <div>
                      <label className="text-white/30 text-xs uppercase tracking-widest mb-2 block">Contact Email <span className="text-white/20 normal-case font-normal">(this is their login)</span></label>
                      <input value={venueForm.contactEmail} onChange={e => setVenueForm(f => ({ ...f, contactEmail: e.target.value }))}
                        type="email" placeholder="venue@email.com"
                        className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
                    </div>
                    <div>
                      <label className="text-white/30 text-xs uppercase tracking-widest mb-2 block">Contact Phone</label>
                      <input value={venueForm.contactPhone} onChange={e => setVenueForm(f => ({ ...f, contactPhone: e.target.value }))}
                        placeholder="+961 ..."
                        className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
                    </div>
                  </div>

                  <div className="mb-6">
                    <label className="text-white/30 text-xs uppercase tracking-widest mb-2 block">Note <span className="text-white/20 normal-case font-normal">(for your reference only)</span></label>
                    <input value={venueForm.ownerNote} onChange={e => setVenueForm(f => ({ ...f, ownerNote: e.target.value }))}
                      placeholder="e.g. 3 free months in exchange for feedback"
                      className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
                  </div>

                  <button onClick={createVenue} disabled={venueCreating || !venueForm.name.trim() || !venueForm.contactEmail.trim()}
                    className="px-6 py-3 rounded-xl font-semibold text-sm text-black disabled:opacity-30 transition"
                    style={{ background: "#c9a96e" }}>
                    {venueCreating ? "Creating..." : "🏛️ Create Partner Account"}
                  </button>
                  </div>

                  {venueResetLink && (
                    <div className="mt-4 p-4 rounded-xl border" style={{ borderColor: "rgba(74,222,128,0.3)", background: "rgba(74,222,128,0.06)" }}>
                      <p className="text-[#4ade80] text-sm font-medium mb-2">✓ Partner created — send them this link to set their password:</p>
                      <div className="flex items-center gap-2">
                        <p className="text-white/70 text-xs font-mono truncate flex-1">{venueResetLink}</p>
                        <button onClick={() => { navigator.clipboard.writeText(venueResetLink); setVenueLinkCopied(true); setTimeout(() => setVenueLinkCopied(false), 2000) }}
                          className="flex-shrink-0 text-xs px-3 py-1.5 rounded-lg border transition"
                          style={{ borderColor: venueLinkCopied ? "rgba(74,222,128,0.4)" : "rgba(201,169,110,0.3)", color: venueLinkCopied ? "#4ade80" : "#c9a96e" }}>
                          {venueLinkCopied ? "✓" : "Copy"}
                        </button>
                      </div>
                      <p className="text-white/30 text-xs mt-2">After setting their password, they log in at lumivite.net/partner/login with their email.</p>
                    </div>
                  )}

                  {venues.length > 0 && (
                    <div className="bg-white/3 border border-white/8 rounded-2xl p-5">
                      <p className="text-[#c9a96e] text-xs uppercase tracking-widest mb-3">② {venues.length} Partner{venues.length !== 1 ? "s" : ""}</p>
                      <motion.div className="grid gap-2" variants={{ show: { transition: { staggerChildren: 0.03 } } }} initial="hidden" animate="show">
                        {venues.map(v => (
                          <motion.div key={v.id} whileHover={{ y: -2 }}
                            variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0 } }}
                            className="rounded-xl p-3 flex items-center gap-3 transition-colors"
                            style={{ background: "rgb(var(--lumi-fg) / 0.03)", border: "1px solid rgb(var(--lumi-fg) / 0.08)" }}>
                            <div className="flex-1 min-w-0">
                              <p className="text-white text-sm font-medium">
                                {v.name}
                                <span className="text-xs ml-2 px-2 py-0.5 rounded-full"
                                  style={{ background: v.status === "active" ? "rgba(74,222,128,0.12)" : "rgba(248,113,113,0.12)", color: v.status === "active" ? "#4ade80" : "#f87171" }}>
                                  {v.status}
                                </span>
                              </p>
                              <p className="text-white/30 text-xs mt-0.5">{v.contactName} · {v.contactEmail} {v.contactPhone ? `· ${v.contactPhone}` : ""}</p>
                              {v.ownerNote && <p className="text-white/20 text-xs mt-0.5">{v.ownerNote}</p>}
                            </div>
                            <button onClick={() => toggleVenueStatus(v.id, v.status === "active" ? "paused" : "active")}
                              className="flex-shrink-0 text-xs px-3 py-1.5 rounded-lg border border-white/10 text-white/40 hover:text-white transition">
                              {v.status === "active" ? "Pause" : "Activate"}
                            </button>
                            <button onClick={() => deleteVenue(v.id)}
                              className="flex-shrink-0 text-xs px-3 py-1.5 rounded-lg border border-white/10 text-white/40 hover:text-red-400 hover:border-red-400/30 transition">
                              🗑
                            </button>
                          </motion.div>
                        ))}
                      </motion.div>
                    </div>
                  )}
                </div>
              </motion.div>
            )}

            {/* FINANCE TAB */}
            {tab === "finance" && (
              <motion.div key="finance" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.15 }}>
                <div className="max-w-2xl">
                  <p className="text-white/40 text-sm mb-6">
                    Keep a simple ledger of what clients actually paid — separate from the Orders tab, so you can log any payment (cash, a planner deal, a partial payment) with its own date.
                  </p>

                  <div className="grid grid-cols-2 gap-3 mb-6">
                    <div className="bg-white/3 border border-white/8 rounded-2xl p-5">
                      <p className="text-white/40 text-xs uppercase tracking-wider mb-2">Total Collected</p>
                      <p className="text-3xl font-light" style={{ color: "#c9a96e" }}>${financeTotal.toLocaleString()}</p>
                    </div>
                    <div className="bg-white/3 border border-white/8 rounded-2xl p-5">
                      <p className="text-white/40 text-xs uppercase tracking-wider mb-2">Entries</p>
                      <p className="text-3xl font-light text-white">{financeEntries.length}</p>
                    </div>
                  </div>

                  <div className="bg-white/3 border border-white/8 rounded-2xl p-5 mb-6">
                  <p className="text-[#c9a96e] text-xs uppercase tracking-widest mb-4">① Log a Payment</p>
                  <div className="grid grid-cols-2 gap-3 mb-3">
                    <div>
                      <label className="text-white/30 text-xs uppercase tracking-widest mb-2 block">Client Name</label>
                      <input value={financeForm.clientName} onChange={e => setFinanceForm(f => ({ ...f, clientName: e.target.value }))}
                        placeholder="e.g. Didier & Jessica-Rita"
                        className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
                    </div>
                    <div>
                      <label className="text-white/30 text-xs uppercase tracking-widest mb-2 block">Amount Paid ($)</label>
                      <input value={financeForm.amount} onChange={e => setFinanceForm(f => ({ ...f, amount: e.target.value }))}
                        type="number" min="0" placeholder="150"
                        className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
                    </div>
                  </div>
                  <div className="grid grid-cols-2 gap-3 mb-3">
                    <div>
                      <label className="text-white/30 text-xs uppercase tracking-widest mb-2 block">Date</label>
                      <input value={financeForm.date} onChange={e => setFinanceForm(f => ({ ...f, date: e.target.value }))}
                        type="date"
                        className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-[#c9a96e]" style={{ colorScheme: "dark" }} />
                    </div>
                    <div>
                      <label className="text-white/30 text-xs uppercase tracking-widest mb-2 block">Note (optional)</label>
                      <input value={financeForm.note} onChange={e => setFinanceForm(f => ({ ...f, note: e.target.value }))}
                        placeholder="e.g. Gold package, paid cash"
                        className="w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
                    </div>
                  </div>

                  <button onClick={addFinanceEntry} disabled={financeSaving || !financeForm.clientName || !financeForm.amount}
                    className="px-6 py-3 rounded-xl font-semibold text-sm text-black disabled:opacity-30 transition"
                    style={{ background: "#c9a96e" }}>
                    {financeSaving ? "Adding..." : "+ Add Entry"}
                  </button>
                  </div>

                  {financeByMonth.length === 0 ? (
                    <p className="text-white/20 text-sm text-center py-10">No finance entries yet</p>
                  ) : (
                    <div className="space-y-6">
                      {financeByMonth.map(([month, entries]) => {
                        const subtotal = entries.reduce((sum, e) => sum + (e.amount || 0), 0)
                        return (
                          <div key={month} className="bg-white/3 border border-white/8 rounded-2xl p-5">
                            <div className="flex items-center justify-between mb-3">
                              <p className="text-[#c9a96e] text-xs uppercase tracking-widest">{monthLabel(month)}</p>
                              <p className="text-white/40 text-xs">${subtotal.toLocaleString()}</p>
                            </div>
                            <motion.div className="grid gap-2" variants={{ show: { transition: { staggerChildren: 0.03 } } }} initial="hidden" animate="show">
                              {entries.map(entry => (
                                <motion.div key={entry.id} whileHover={{ y: -2 }}
                                  variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0 } }}
                                  className="rounded-xl p-3 flex items-center gap-3 transition-colors"
                                  style={{ background: "rgb(var(--lumi-fg) / 0.03)", border: "1px solid rgb(var(--lumi-fg) / 0.08)" }}>
                                  <div className="flex-1 min-w-0">
                                    <p className="text-white text-sm font-medium">
                                      {entry.clientName}
                                      <span className="text-[#c9a96e] ml-2">${Number(entry.amount).toLocaleString()}</span>
                                    </p>
                                    <p className="text-white/30 text-xs mt-0.5">
                                      {entry.date} {entry.note && `· ${entry.note}`}
                                    </p>
                                  </div>
                                  <button onClick={() => deleteFinanceEntry(entry.id)}
                                    className="flex-shrink-0 text-xs px-3 py-1.5 rounded-lg border border-white/10 text-white/40 hover:text-red-400 hover:border-red-400/30 transition">
                                    🗑
                                  </button>
                                </motion.div>
                              ))}
                            </motion.div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              </motion.div>
            )}

          </AnimatePresence>
        )}
    </DashboardShell>
  )
}