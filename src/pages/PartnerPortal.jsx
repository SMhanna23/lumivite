import { useState, useEffect } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { signOut } from "firebase/auth"
import { venueAuth } from "../firebase"
import { useAuthRole } from "../hooks/useAuthRole"
import DarkSelect from "../components/DarkSelect"
import Reminders from "../components/Reminders"
import { GainByEventChart, RevenueVsCostChart } from "../components/FinanceCharts"
import DayOfSheet from "../components/DayOfSheet"
import CalendarGrid from "../components/CalendarGrid"
import DashboardShell from "../components/dashboard/DashboardShell"
import StatCard from "../components/dashboard/StatCard"
import { ToastProvider, useToast } from "../components/dashboard/Toast"
import { ConfirmProvider, useConfirm } from "../components/dashboard/ConfirmDialog"
import StatusBoard from "../components/dashboard/StatusBoard"

// Flip to true once Firebase Storage is activated (Blaze plan) on the console.
const ATTACHMENTS_ENABLED = false

const EVENT_TYPES = ["wedding", "corporate", "other"]
const STATUSES = ["inquiry", "tentative", "confirmed", "cancelled", "completed"]
const VENDOR_ROLES = ["caterer", "dj", "florist", "photographer", "rental_cars", "zaffa", "wedding_cake", "church", "venue", "fireworks", "hostess", "sound_lighting", "tables_chairs", "other"]
const CUSTOM_ROLE = "__custom__"
const VENDOR_ROLE_OPTIONS = [
  { value: "caterer", label: "Catering / Food" },
  { value: "dj", label: "Dj" },
  { value: "florist", label: "Florist" },
  { value: "photographer", label: "Photographer" },
  { value: "rental_cars", label: "Rental Cars" },
  { value: "zaffa", label: "Zaffa" },
  { value: "wedding_cake", label: "Wedding Cake" },
  { value: "church", label: "Church" },
  { value: "venue", label: "Venue" },
  { value: "fireworks", label: "Fireworks" },
  { value: "hostess", label: "Hostess" },
  { value: "sound_lighting", label: "Sound & Lighting" },
  { value: "tables_chairs", label: "Tables & Chairs" },
  { value: "other", label: "Other" },
  { value: CUSTOM_ROLE, label: "✎ Type my own..." },
]

const STATUS_COLOR = {
  inquiry: "#8a8a8a", tentative: "#c9a96e", confirmed: "#4ade80",
  cancelled: "#f87171", completed: "#60a5fa",
}

const CEREMONY_SETTINGS = ["indoor", "outdoor"]

const APPOINTMENT_TYPES = ["consultation", "venue_walkthrough", "vendor_meeting", "follow_up", "other"]
const APPOINTMENT_TYPE_OPTIONS = [
  { value: "consultation", label: "Consultation" },
  { value: "venue_walkthrough", label: "Venue Walkthrough" },
  { value: "vendor_meeting", label: "Vendor Meeting" },
  { value: "follow_up", label: "Follow Up" },
  { value: "other", label: "Other" },
  { value: CUSTOM_ROLE, label: "✎ Type my own..." },
]
const APPOINTMENT_TYPE_LABEL = Object.fromEntries(APPOINTMENT_TYPE_OPTIONS.filter(o => o.value !== CUSTOM_ROLE).map(o => [o.value, o.label]))
const APPOINTMENT_STATUSES = ["scheduled", "completed", "cancelled"]
const APPOINTMENT_STATUS_COLOR = { scheduled: "#c9a96e", completed: "#4ade80", cancelled: "#f87171" }

const emptyForm = () => ({
  eventName: "", eventType: "wedding", date: "", startTime: "", endTime: "", hallName: "",
  status: "inquiry", expectedGuestCount: "", linkedInvitationSlug: "",
  budget: { realCost: "", clientCost: "", payments: [], scheduledDate: "", note: "" },
  ceremonySetting: "indoor", seatingCount: "",
  venueMeasurements: "", churchMeasurements: "",
  brideHouseLocation: "", groomHouseLocation: "",
  vendors: [], timeline: [],
})

const emptyAppointmentForm = () => ({
  title: "", type: "consultation", date: "", startTime: "", endTime: "",
  location: "", clientName: "", clientPhone: "", clientEmail: "",
  linkedEventId: "", status: "scheduled", notes: "",
})

const remainingBalance = (budget) => {
  const paid = (budget?.payments || []).reduce((sum, p) => sum + (Number(p.amount) || 0), 0)
  return (Number(budget?.clientCost) || 0) - paid
}

export default function PartnerPortal() {
  return (
    <ToastProvider>
      <ConfirmProvider>
        <PartnerPortalInner />
      </ConfirmProvider>
    </ToastProvider>
  )
}

function PartnerPortalInner() {
  const toast = useToast()
  const confirm = useConfirm()
  const { user, venueId } = useAuthRole(venueAuth)
  const [eventsView, setEventsView] = useState("list")
  const [venueName, setVenueName] = useState("")
  const [accountState, setAccountState] = useState("checking") // checking | active | paused | deleted
  const [tab, setTab] = useState("dashboard") // dashboard | events | appointments
  const [events, setEvents] = useState([])
  const [appointments, setAppointments] = useState([])
  const [loading, setLoading] = useState(true)

  const [editingId, setEditingId] = useState(null) // "new" | eventId | null
  const [form, setForm] = useState(emptyForm())
  const [saving, setSaving] = useState(false)
  const [customRoleIds, setCustomRoleIds] = useState(new Set())

  const [dayOfSheetEvent, setDayOfSheetEvent] = useState(null)
  const [dashboardView, setDashboardView] = useState("agenda") // agenda | calendar
  const [editingAttachments, setEditingAttachments] = useState([])
  const [attachmentUploading, setAttachmentUploading] = useState(false)

  const [editingAppointmentId, setEditingAppointmentId] = useState(null)
  const [appointmentForm, setAppointmentForm] = useState(emptyAppointmentForm())
  const [savingAppointment, setSavingAppointment] = useState(false)
  const [customApptType, setCustomApptType] = useState(false)

  const authHeader = async () => {
    const token = await user.getIdToken()
    return { Authorization: `Bearer ${token}` }
  }

  const loadAll = async () => {
    if (!user || !venueId) return
    setLoading(true)
    try {
      const headers = await authHeader()
      const profileRes = await fetch(`/api/venues?self=1&id=${venueId}`, { headers })

      if (profileRes.status === 404) { setAccountState("deleted"); setLoading(false); return }
      if (!profileRes.ok) { setLoading(false); return }

      const profile = await profileRes.json()
      if (profile.status === "paused") { setAccountState("paused"); setLoading(false); return }

      setAccountState("active")
      setVenueName(profile.name || "")

      const [eventsRes, apptsRes] = await Promise.all([
        fetch(`/api/venue-events?venueId=${venueId}&list=1`, { headers }),
        fetch(`/api/venue-appointments?venueId=${venueId}&list=1`, { headers }),
      ])
      if (eventsRes.ok) setEvents((await eventsRes.json()).events || [])
      if (apptsRes.ok) setAppointments((await apptsRes.json()).appointments || [])
    } catch (_) {}
    setLoading(false)
  }

  useEffect(() => { loadAll() }, [user, venueId])

  const switchTab = (id) => { setTab(id); setEditingId(null); setEditingAppointmentId(null) }

  // ── Events ──────────────────────────────────────────────────────────────
  const startNew = () => { setForm(emptyForm()); setEditingAttachments([]); setEditingId("new") }
  const startEdit = (ev) => {
    setEditingAttachments(ev.attachments || [])
    setForm({
      eventName: ev.eventName || "", eventType: ev.eventType || "wedding",
      date: ev.date || "", startTime: ev.startTime || "", endTime: ev.endTime || "",
      hallName: ev.hallName || "", status: ev.status || "inquiry",
      expectedGuestCount: ev.expectedGuestCount || "", linkedInvitationSlug: ev.linkedInvitationSlug || "",
      budget: {
        realCost: ev.budget?.realCost || "", clientCost: ev.budget?.clientCost || "",
        payments: ev.budget?.payments || [], scheduledDate: ev.budget?.scheduledDate || "",
        note: ev.budget?.note || "",
      },
      ceremonySetting: ev.ceremonySetting || "indoor", seatingCount: ev.seatingCount || "",
      venueMeasurements: ev.venueMeasurements || "", churchMeasurements: ev.churchMeasurements || "",
      brideHouseLocation: ev.brideHouseLocation || "", groomHouseLocation: ev.groomHouseLocation || "",
      vendors: ev.vendors || [], timeline: ev.timeline || [],
    })
    setEditingId(ev.id)
  }

  const save = async () => {
    setSaving(true)
    try {
      const headers = { ...(await authHeader()), "Content-Type": "application/json" }
      const body = { ...form, eventId: editingId === "new" ? undefined : editingId }
      const res = await fetch(`/api/venue-events?venueId=${venueId}`, { method: "PUT", headers, body: JSON.stringify(body) })
      if (res.ok) { setEditingId(null); loadAll(); toast.success("Event saved") }
      else toast.error("Couldn't save the event — try again.")
    } catch (_) { toast.error("Couldn't save the event — try again.") }
    setSaving(false)
  }

  const exportMyData = () => {
    const rows = [["Type", "Name/Title", "Date", "Time", "Hall/Location", "Status", "Client Cost", "Client Name"]]
    for (const e of events) rows.push(["Event", e.eventName, e.date, e.startTime, e.hallName, e.status, e.budget?.clientCost || "", ""])
    for (const a of appointments) rows.push(["Appointment", a.title, a.date, a.startTime, a.location, a.status, "", a.clientName || ""])
    const csv = rows.map(r => r.map(c => `"${String(c ?? "").replace(/"/g, '""')}"`).join(",")).join("\n")
    const blob = new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8;" })
    const a = document.createElement("a")
    a.href = URL.createObjectURL(blob)
    a.download = `${(venueName || "my-data").toLowerCase().replace(/[^a-z0-9]+/g, "-")}-export-${new Date().toISOString().slice(0, 10)}.csv`
    a.click()
  }

  const remove = async (eventId) => {
    if (!(await confirm({ title: "Delete this event?", body: "This can't be undone." }))) return
    try {
      const headers = await authHeader()
      await fetch(`/api/venue-events?venueId=${venueId}&eventId=${eventId}`, { method: "DELETE", headers })
      loadAll()
    } catch (_) {}
  }

  // Attachments live outside `form`/`sanitizeEvent` on purpose — saving the
  // event form never touches them, so they can't be silently wiped.
  const uploadAttachment = async (file) => {
    if (!file) return
    if (file.size > 3 * 1024 * 1024) { toast.error("That file is too large — 3MB max."); return }
    setAttachmentUploading(true)
    try {
      const base64 = await new Promise((resolve, reject) => {
        const reader = new FileReader()
        reader.onload = () => resolve(String(reader.result).split(",")[1])
        reader.onerror = reject
        reader.readAsDataURL(file)
      })
      const headers = { ...(await authHeader()), "Content-Type": "application/json" }
      const res = await fetch(`/api/venue-events?venueId=${venueId}&action=upload`, {
        method: "POST", headers, body: JSON.stringify({ eventId: editingId, filename: file.name, mimetype: file.type, base64 }),
      })
      if (res.ok) {
        const { attachment } = await res.json()
        setEditingAttachments(a => [...a, attachment])
        loadAll()
      } else {
        const err = await res.json().catch(() => ({}))
        toast.error(`${err.error || "Upload failed"}${err.detail ? ` — ${err.detail}` : ""}`)
      }
    } catch (e) {
      toast.error(`Upload failed — ${e?.message || e}`)
    }
    setAttachmentUploading(false)
  }

  const downloadAttachment = async (att) => {
    try {
      const headers = await authHeader()
      const res = await fetch(`/api/venue-events?venueId=${venueId}&eventId=${editingId}&action=attachment-url&attachmentId=${att.id}`, { headers })
      if (res.ok) { const { url } = await res.json(); window.open(url, "_blank") }
    } catch (_) {}
  }

  const deleteAttachment = async (att) => {
    try {
      const headers = { ...(await authHeader()), "Content-Type": "application/json" }
      await fetch(`/api/venue-events?venueId=${venueId}&action=delete-attachment`, {
        method: "POST", headers, body: JSON.stringify({ eventId: editingId, attachmentId: att.id }),
      })
      setEditingAttachments(a => a.filter(x => x.id !== att.id))
      loadAll()
    } catch (_) {}
  }

  const addVendor = () => setForm(f => ({ ...f, vendors: [...f.vendors, { id: Math.random().toString(36).slice(2), role: "other", name: "", phone: "", email: "", notes: "" }] }))
  const updateVendor = (id, field, value) => setForm(f => ({ ...f, vendors: f.vendors.map(v => v.id === id ? { ...v, [field]: value } : v) }))
  const removeVendor = (id) => setForm(f => ({ ...f, vendors: f.vendors.filter(v => v.id !== id) }))

  const addPayment = () => setForm(f => ({ ...f, budget: { ...f.budget, payments: [...f.budget.payments, { id: Math.random().toString(36).slice(2), amount: "", date: "", note: "" }] } }))
  const updatePayment = (id, field, value) => setForm(f => ({ ...f, budget: { ...f.budget, payments: f.budget.payments.map(p => p.id === id ? { ...p, [field]: value } : p) } }))
  const removePayment = (id) => setForm(f => ({ ...f, budget: { ...f.budget, payments: f.budget.payments.filter(p => p.id !== id) } }))

  const addTimelineItem = () => setForm(f => ({ ...f, timeline: [...f.timeline, { id: Math.random().toString(36).slice(2), time: "", label: "" }] }))
  const updateTimelineItem = (id, field, value) => setForm(f => ({ ...f, timeline: f.timeline.map(t => t.id === id ? { ...t, [field]: value } : t) }))
  const removeTimelineItem = (id) => setForm(f => ({ ...f, timeline: f.timeline.filter(t => t.id !== id) }))

  // ── Appointments ────────────────────────────────────────────────────────
  const startNewAppointment = () => { setAppointmentForm(emptyAppointmentForm()); setCustomApptType(false); setEditingAppointmentId("new") }
  const startEditAppointment = (ap) => {
    setAppointmentForm({
      title: ap.title || "", type: ap.type || "consultation",
      date: ap.date || "", startTime: ap.startTime || "", endTime: ap.endTime || "",
      location: ap.location || "", clientName: ap.clientName || "", clientPhone: ap.clientPhone || "",
      clientEmail: ap.clientEmail || "", linkedEventId: ap.linkedEventId || "",
      status: ap.status || "scheduled", notes: ap.notes || "",
    })
    setCustomApptType(!!(ap.type && !APPOINTMENT_TYPES.includes(ap.type)))
    setEditingAppointmentId(ap.id)
  }

  const saveAppointment = async () => {
    setSavingAppointment(true)
    try {
      const headers = { ...(await authHeader()), "Content-Type": "application/json" }
      const body = { ...appointmentForm, appointmentId: editingAppointmentId === "new" ? undefined : editingAppointmentId }
      const res = await fetch(`/api/venue-appointments?venueId=${venueId}`, { method: "PUT", headers, body: JSON.stringify(body) })
      if (res.ok) { setEditingAppointmentId(null); loadAll(); toast.success("Appointment saved") }
      else toast.error("Couldn't save the appointment — try again.")
    } catch (_) { toast.error("Couldn't save the appointment — try again.") }
    setSavingAppointment(false)
  }

  const removeAppointment = async (appointmentId) => {
    if (!(await confirm({ title: "Delete this appointment?", body: "This can't be undone." }))) return
    try {
      const headers = await authHeader()
      await fetch(`/api/venue-appointments?venueId=${venueId}&appointmentId=${appointmentId}`, { method: "DELETE", headers })
      loadAll()
    } catch (_) {}
  }

  // ── Dashboard derivations ───────────────────────────────────────────────
  const todayStr = new Date().toISOString().slice(0, 10)
  const thisMonthStr = todayStr.slice(0, 7)
  const upcomingEventsCount = events.filter(e => e.date >= todayStr && e.status !== "cancelled").length
  const upcomingAppointmentsCount = appointments.filter(a => a.date >= todayStr && a.status === "scheduled").length
  const outstandingBalance = events.reduce((sum, e) => sum + Math.max(0, remainingBalance(e.budget)), 0)
  const eventsThisMonthCount = events.filter(e => (e.date || "").slice(0, 7) === thisMonthStr).length
  const pricedEvents = events.filter(e => (e.budget?.clientCost || 0) > 0)
  const totalRevenue = pricedEvents.reduce((sum, e) => sum + (Number(e.budget.clientCost) || 0), 0)
  const totalCost = pricedEvents.reduce((sum, e) => sum + (Number(e.budget.realCost) || 0), 0)
  const totalGain = totalRevenue - totalCost

  const agenda = [
    ...events.filter(e => e.date >= todayStr && e.status !== "cancelled").map(e => ({
      kind: "event", id: e.id, date: e.date, time: e.startTime || "", label: e.eventName,
      sub: e.hallName, status: e.status, color: STATUS_COLOR[e.status] || "#8a8a8a",
    })),
    ...appointments.filter(a => a.date >= todayStr && a.status === "scheduled").map(a => ({
      kind: "appointment", id: a.id, date: a.date, time: a.startTime || "", label: a.title,
      sub: a.location, status: a.status, color: APPOINTMENT_STATUS_COLOR[a.status] || "#8a8a8a",
    })),
  ].sort((a, b) => (a.date + a.time).localeCompare(b.date + b.time)).slice(0, 10)

  const leadAppointments = appointments.filter(a => !a.linkedEventId)

  const inputCls = "w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-sm text-white placeholder-white/30 focus:outline-none focus:border-[#c9a96e] transition"
  const labelCls = "block text-white/40 text-xs uppercase tracking-wider mb-1"

  // Warning only, never a hard block — venues sometimes deliberately
  // double-book a hall for back-to-back setup/teardown.
  const doubleBooking = form.hallName.trim() && form.date
    ? events.find(e => e.id !== editingId && e.status !== "cancelled" && e.date === form.date
        && e.hallName.trim().toLowerCase() === form.hallName.trim().toLowerCase())
    : null

  if (accountState === "paused" || accountState === "deleted") {
    return (
      <div className="min-h-screen bg-[#0a0806] text-white flex items-center justify-center px-6"
        style={{ fontFamily: "'Jost', sans-serif", colorScheme: "dark" }}>
        <div className="max-w-sm text-center">
          <p className="text-4xl mb-4">{accountState === "deleted" ? "🗑️" : "⏸️"}</p>
          <h1 className="font-serif text-2xl font-light mb-3">
            {accountState === "deleted" ? "Account Deleted" : "Account Paused"}
          </h1>
          <p className="text-white/50 text-sm mb-8">
            {accountState === "deleted"
              ? "This partner account has been deleted by Lumivite. If you believe this is a mistake, please contact Lumivite support."
              : "This account has been paused by Lumivite. Please contact Lumivite support to reactivate it."}
          </p>
          <button onClick={() => signOut(venueAuth)}
            className="text-sm px-5 py-2.5 rounded-lg border border-white/15 text-white/60 hover:bg-white/5 transition">
            Sign Out
          </button>
        </div>
      </div>
    )
  }

  return (
    <>
    <DashboardShell
      navItems={[
        { id: "dashboard", label: "Dashboard", icon: "📊" },
        { id: "events", label: `Events (${events.length})`, icon: "🎉" },
        { id: "appointments", label: `Appointments (${appointments.length})`, icon: "🗓️" },
        { id: "finance", label: "Finance", icon: "💰" },
        { id: "clients", label: "Clients", icon: "👥" },
      ]}
      activeTab={tab}
      onTabChange={switchTab}
      title={venueName || "..."}
      subtitle="Lumivite Event Partner Portal"
      actions={
        <>
          <button onClick={exportMyData} className="text-white/40 text-sm hover:text-white transition">⬇ Export My Data</button>
          <button onClick={() => signOut(venueAuth)} className="text-white/40 text-sm hover:text-white transition">Sign out</button>
        </>
      }>

        {loading && <p className="text-white/30 text-sm">Loading...</p>}

        <AnimatePresence mode="wait">
        {/* ══════════════════ DASHBOARD TAB ══════════════════ */}
        {!loading && tab === "dashboard" && (
          <motion.div key="dashboard" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.15 }}>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
              <StatCard label="Upcoming Events" value={upcomingEventsCount} icon="🎉" color="#4ade80" delay={0} />
              <StatCard label="Upcoming Appointments" value={upcomingAppointmentsCount} icon="🗓️" color="#c9a96e" delay={0.08} />
              <StatCard label="Outstanding Balance" value={`$${outstandingBalance}`} icon="💰" color={outstandingBalance > 0 ? "#facc15" : "#4ade80"} delay={0.16} />
              <StatCard label="Events This Month" value={eventsThisMonthCount} icon="📅" color="#60a5fa" delay={0.24} />
            </div>

            <div className="flex items-center justify-between mb-4">
              <h2 className="text-lg text-white/70">{dashboardView === "agenda" ? "What's Coming Up" : "Calendar"}</h2>
              <div className="flex gap-1">
                {[{ id: "agenda", label: "📋 Agenda" }, { id: "calendar", label: "📅 Calendar" }].map(v => (
                  <button key={v.id} onClick={() => setDashboardView(v.id)}
                    className="text-xs px-3 py-1.5 rounded-lg transition"
                    style={{ background: dashboardView === v.id ? "#c9a96e" : "rgb(var(--lumi-fg) / 0.05)", color: dashboardView === v.id ? "black" : "rgb(var(--lumi-fg) / 0.5)" }}>
                    {v.label}
                  </button>
                ))}
              </div>
            </div>

            {dashboardView === "calendar" ? (
              <CalendarGrid events={events} appointments={appointments} onSelectTab={switchTab} />
            ) : agenda.length === 0 ? (
              <p className="text-white/30 text-sm">Nothing scheduled yet. Add an event or appointment to see it here.</p>
            ) : (
              <motion.div className="grid gap-2" variants={{ show: { transition: { staggerChildren: 0.03 } } }} initial="hidden" animate="show">
                {agenda.map(item => (
                  <motion.button key={`${item.kind}-${item.id}`} onClick={() => switchTab(item.kind === "event" ? "events" : "appointments")}
                    variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0 } }}
                    whileHover={{ y: -2 }}
                    className="w-full text-left rounded-xl p-4 flex items-center gap-4 transition-colors hover:border-[#c9a96e]/30"
                    style={{ background: "rgb(var(--lumi-fg) / 0.03)", border: "1px solid rgb(var(--lumi-fg) / 0.08)" }}>
                    <span className="text-xl flex-shrink-0">{item.kind === "event" ? "🎉" : "🗓️"}</span>
                    <div className="flex-1 min-w-0">
                      <p className="text-white text-sm font-medium truncate">{item.label}</p>
                      <p className="text-white/40 text-xs mt-0.5">{item.date}{item.time ? ` · ${item.time}` : ""}{item.sub ? ` · ${item.sub}` : ""}</p>
                    </div>
                    <span className="text-xs px-2 py-0.5 rounded-full capitalize flex-shrink-0" style={{ background: `${item.color}22`, color: item.color }}>
                      {item.status}
                    </span>
                  </motion.button>
                ))}
              </motion.div>
            )}

            <div className="mt-8">
              <Reminders user={user} venueId={venueId} events={events} />
            </div>
          </motion.div>
        )}

        {/* ══════════════════ EVENTS TAB ══════════════════ */}
        {!loading && tab === "events" && (
          <motion.div key="events" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.15 }}>
            {!editingId && (
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-lg text-white/70">Your Events</h2>
                <div className="flex items-center gap-2">
                  <div className="flex gap-1">
                    {[{ id: "list", label: "☰ List" }, { id: "board", label: "▦ Board" }].map(v => (
                      <button key={v.id} onClick={() => setEventsView(v.id)}
                        className="text-xs px-3 py-1.5 rounded-lg transition"
                        style={{ background: eventsView === v.id ? "#c9a96e" : "rgb(var(--lumi-fg) / 0.05)", color: eventsView === v.id ? "black" : "rgb(var(--lumi-fg) / 0.5)" }}>
                        {v.label}
                      </button>
                    ))}
                  </div>
                  <button onClick={startNew}
                    className="text-sm px-4 py-2 rounded-lg bg-[#c9a96e] text-black font-medium hover:bg-[#b8965d] transition">
                    + New Event
                  </button>
                </div>
              </div>
            )}

            {!editingId && events.length === 0 && (
              <p className="text-white/30 text-sm">No events yet. Click "+ New Event" to add your first booking.</p>
            )}

            {!editingId && events.length > 0 && eventsView === "board" && (
              <StatusBoard
                columns={STATUSES.map(key => ({ key, label: key, color: STATUS_COLOR[key] }))}
                items={events}
                getStatus={ev => ev.status || "inquiry"}
                onSelect={ev => { setEventsView("list"); startEdit(ev) }}
                renderCard={ev => (
                  <>
                    <p className="text-white text-sm font-medium truncate capitalize">{ev.eventName}</p>
                    <p className="text-white/40 text-xs mt-1 truncate">{ev.date || "No date"} {ev.hallName ? `· ${ev.hallName}` : ""}</p>
                    {ev.budget?.clientCost > 0 && (
                      <p className="text-xs mt-1.5" style={{ color: remainingBalance(ev.budget) <= 0 ? "#4ade80" : "#facc15" }}>
                        ${ev.budget.clientCost} {remainingBalance(ev.budget) <= 0 ? "· Paid" : `· $${remainingBalance(ev.budget)} due`}
                      </p>
                    )}
                  </>
                )}
              />
            )}

            {!editingId && eventsView === "list" && (
              <motion.div className="grid gap-3" variants={{ show: { transition: { staggerChildren: 0.03 } } }} initial="hidden" animate="show">
                {events.map(ev => (
                  <motion.div key={ev.id} whileHover={{ y: -2 }}
                    variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0 } }}
                    className="rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 transition-colors"
                    style={{ background: "rgb(var(--lumi-fg) / 0.03)", border: "1px solid rgb(var(--lumi-fg) / 0.08)" }}>
                    <div className="flex-1 min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <p className="text-white font-medium">{ev.eventName}</p>
                        <span className="text-xs px-2 py-0.5 rounded-full capitalize" style={{ background: `${STATUS_COLOR[ev.status]}22`, color: STATUS_COLOR[ev.status] }}>
                          {ev.status}
                        </span>
                        {ev.linkedInvitationSlug && (
                          <span className="text-xs px-2 py-0.5 rounded-full bg-white/10 text-white/50">🔗 Lumivite invitation</span>
                        )}
                      </div>
                      <p className="text-white/40 text-sm mt-1">
                        {ev.date || "No date"} {ev.hallName ? `· ${ev.hallName}` : ""} {ev.expectedGuestCount ? `· ${ev.expectedGuestCount} guests` : ""}
                      </p>
                      {ev.budget?.clientCost > 0 && (
                        <p className="text-white/30 text-xs mt-1">
                          Client Cost: ${ev.budget.clientCost} · {ev.budget.payments?.length || 0} payment{(ev.budget.payments?.length || 0) !== 1 ? "s" : ""} ·{" "}
                          <span style={{ color: remainingBalance(ev.budget) <= 0 ? "#4ade80" : "#facc15" }}>
                            {remainingBalance(ev.budget) <= 0 ? "Paid in full" : `$${remainingBalance(ev.budget)} remaining`}
                          </span>
                        </p>
                      )}
                    </div>
                    <div className="flex items-center gap-2 flex-wrap">
                      <a href={ev.linkedInvitationSlug ? `/seating/${ev.linkedInvitationSlug}` : `/venue-seating/${venueId}/${ev.id}`} target="_blank" rel="noreferrer"
                        className="text-xs px-3 py-1.5 rounded-lg border border-[#c9a96e]/30 text-[#c9a96e] hover:bg-[#c9a96e]/10 transition whitespace-nowrap">
                        🪑 Seating
                      </a>
                      <a href={`/event/${venueId}/${ev.id}`} target="_blank" rel="noreferrer"
                        className="text-xs px-3 py-1.5 rounded-lg border border-[#c9a96e]/30 text-[#c9a96e] hover:bg-[#c9a96e]/10 transition whitespace-nowrap">
                        🔗 Share with Client
                      </a>
                      <a href={`/vendor/${venueId}/${ev.id}`} target="_blank" rel="noreferrer"
                        className="text-xs px-3 py-1.5 rounded-lg border border-white/15 text-white/60 hover:bg-white/5 transition whitespace-nowrap">
                        📋 Vendor Link
                      </a>
                      <button onClick={() => setDayOfSheetEvent(ev)}
                        className="text-xs px-3 py-1.5 rounded-lg border border-white/15 text-white/60 hover:bg-white/5 transition whitespace-nowrap">
                        🖨️ Day-Of Sheet
                      </button>
                      <button onClick={() => startEdit(ev)}
                        className="text-xs px-3 py-1.5 rounded-lg border border-white/15 text-white/60 hover:bg-white/5 transition">
                        Edit
                      </button>
                      <button onClick={() => remove(ev.id)}
                        className="text-xs px-2 py-1.5 rounded-lg text-white/30 hover:text-red-400 transition">
                        ✕
                      </button>
                    </div>
                  </motion.div>
                ))}
              </motion.div>
            )}

            {editingId && (
              <div className="rounded-xl p-4 sm:p-6" style={{ background: "rgb(var(--lumi-fg) / 0.03)", border: "1px solid rgb(var(--lumi-fg) / 0.08)" }}>
                <div className="flex items-center justify-between mb-5">
                  <h2 className="text-lg text-white/80">{editingId === "new" ? "New Event" : "Edit Event"}</h2>
                  <button onClick={() => setEditingId(null)} className="text-white/40 text-sm hover:text-white transition">Cancel</button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5">
                  <div>
                    <label className={labelCls}>Event Name</label>
                    <input className={inputCls} value={form.eventName} onChange={e => setForm(f => ({ ...f, eventName: e.target.value }))} placeholder="e.g. Khoury & Haddad Wedding" />
                  </div>
                  <div>
                    <label className={labelCls}>Event Type</label>
                    <DarkSelect capitalizeOptions className={inputCls} value={form.eventType} onChange={v => setForm(f => ({ ...f, eventType: v }))} options={EVENT_TYPES} />
                  </div>
                  <div>
                    <label className={labelCls}>Date</label>
                    <input type="date" className={inputCls} value={form.date} onChange={e => setForm(f => ({ ...f, date: e.target.value }))} />
                  </div>
                  <div>
                    <label className={labelCls}>Hall</label>
                    <input className={inputCls} value={form.hallName} onChange={e => setForm(f => ({ ...f, hallName: e.target.value }))} placeholder="e.g. Grand Ballroom" />
                  </div>
                  <div>
                    <label className={labelCls}>Start Time</label>
                    <input type="time" className={inputCls} value={form.startTime} onChange={e => setForm(f => ({ ...f, startTime: e.target.value }))} />
                  </div>
                  <div>
                    <label className={labelCls}>End Time</label>
                    <input type="time" className={inputCls} value={form.endTime} onChange={e => setForm(f => ({ ...f, endTime: e.target.value }))} />
                  </div>
                  <div>
                    <label className={labelCls}>Status</label>
                    <DarkSelect capitalizeOptions className={inputCls} value={form.status} onChange={v => setForm(f => ({ ...f, status: v }))} options={STATUSES} />
                  </div>
                  <div>
                    <label className={labelCls}>Expected Guest Count</label>
                    <input type="number" className={inputCls} value={form.expectedGuestCount} onChange={e => setForm(f => ({ ...f, expectedGuestCount: e.target.value }))} />
                  </div>
                  <div>
                    <label className={labelCls}>Ceremony Setting</label>
                    <DarkSelect capitalizeOptions className={inputCls} value={form.ceremonySetting} onChange={v => setForm(f => ({ ...f, ceremonySetting: v }))} options={CEREMONY_SETTINGS} />
                  </div>
                  <div>
                    <label className={labelCls}>{form.ceremonySetting === "outdoor" ? "Number of Chairs" : "Number of Pews (Church)"}</label>
                    <input type="number" className={inputCls} value={form.seatingCount} onChange={e => setForm(f => ({ ...f, seatingCount: e.target.value }))} />
                  </div>
                  <div>
                    <label className={labelCls}>Measurements of Venue</label>
                    <input className={inputCls} value={form.venueMeasurements} onChange={e => setForm(f => ({ ...f, venueMeasurements: e.target.value }))} placeholder="e.g. 40ft x 60ft" />
                  </div>
                  <div>
                    <label className={labelCls}>Measurements of Church</label>
                    <input className={inputCls} value={form.churchMeasurements} onChange={e => setForm(f => ({ ...f, churchMeasurements: e.target.value }))} placeholder="e.g. 30ft x 80ft" />
                  </div>
                  <div>
                    <label className={labelCls}>Bride's House Location</label>
                    <input className={inputCls} value={form.brideHouseLocation} onChange={e => setForm(f => ({ ...f, brideHouseLocation: e.target.value }))} placeholder="e.g. Achrafieh, Beirut" />
                  </div>
                  <div>
                    <label className={labelCls}>Groom's House Location</label>
                    <input className={inputCls} value={form.groomHouseLocation} onChange={e => setForm(f => ({ ...f, groomHouseLocation: e.target.value }))} placeholder="e.g. Jounieh" />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={labelCls}>Linked Lumivite Invitation Slug (optional)</label>
                    <input className={inputCls} value={form.linkedInvitationSlug} onChange={e => setForm(f => ({ ...f, linkedInvitationSlug: e.target.value }))} placeholder="e.g. khoury-haddad-2026" />
                    <p className="text-white/25 text-xs mt-1">If the couple bought a Lumivite invitation, enter its link slug here to unlock the seating plan tool for this event.</p>
                  </div>
                </div>

                <p className="text-[#c9a96e] text-xs uppercase tracking-widest mb-3">Budget & Payments (tracked manually — no online payment)</p>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 mb-3">
                  <div>
                    <label className={labelCls}>Real Cost ($) <span className="text-white/20 normal-case font-normal">(your actual cost)</span></label>
                    <input type="number" className={inputCls} value={form.budget.realCost} onChange={e => setForm(f => ({ ...f, budget: { ...f.budget, realCost: e.target.value } }))} />
                  </div>
                  <div>
                    <label className={labelCls}>Cost Provided to Client ($)</label>
                    <input type="number" className={inputCls} value={form.budget.clientCost} onChange={e => setForm(f => ({ ...f, budget: { ...f.budget, clientCost: e.target.value } }))} />
                  </div>
                  <div>
                    <label className={labelCls}>Payment Scheduled</label>
                    <input type="date" className={inputCls} value={form.budget.scheduledDate} onChange={e => setForm(f => ({ ...f, budget: { ...f.budget, scheduledDate: e.target.value } }))} />
                  </div>
                </div>

                <div className="grid gap-2 mb-3">
                  {form.budget.payments.map((p, i) => (
                    <div key={p.id} className="rounded-lg p-2 grid grid-cols-2 sm:grid-cols-12 gap-2 items-center"
                      style={{ background: "rgb(var(--lumi-fg) / 0.03)", border: "1px solid rgb(var(--lumi-fg) / 0.08)" }}>
                      <p className="text-white/40 text-xs sm:col-span-2">Payment {i + 1}</p>
                      <input type="number" className={`${inputCls} sm:col-span-3`} placeholder="Amount ($)" value={p.amount} onChange={e => updatePayment(p.id, "amount", e.target.value)} />
                      <input type="date" className={`${inputCls} sm:col-span-3`} value={p.date} onChange={e => updatePayment(p.id, "date", e.target.value)} />
                      <input className={`${inputCls} sm:col-span-3`} placeholder="Note" value={p.note} onChange={e => updatePayment(p.id, "note", e.target.value)} />
                      <button onClick={() => removePayment(p.id)} className="sm:col-span-1 text-white/30 hover:text-red-400 transition text-sm justify-self-end">✕</button>
                    </div>
                  ))}
                </div>
                <button onClick={addPayment} className="text-xs text-[#c9a96e] hover:underline mb-3">+ Add Payment</button>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5">
                  <div>
                    <label className={labelCls}>Note</label>
                    <input className={inputCls} value={form.budget.note} onChange={e => setForm(f => ({ ...f, budget: { ...f.budget, note: e.target.value } }))} placeholder="e.g. Paid via bank transfer" />
                  </div>
                  <div className="flex items-end">
                    <p className="text-sm font-medium" style={{ color: remainingBalance(form.budget) <= 0 ? "#4ade80" : "#facc15" }}>
                      Remaining Balance: ${remainingBalance(form.budget)}
                    </p>
                  </div>
                </div>

                <div className="flex items-center justify-between mb-3">
                  <p className="text-[#c9a96e] text-xs uppercase tracking-widest">Vendors</p>
                  <button onClick={addVendor} className="text-xs text-[#c9a96e] hover:underline">+ Add Vendor</button>
                </div>
                <div className="grid gap-3 mb-5">
                  {form.vendors.map(v => (
                    <div key={v.id} className="rounded-lg p-3 relative"
                      style={{ background: "rgb(var(--lumi-fg) / 0.03)", border: "1px solid rgb(var(--lumi-fg) / 0.08)" }}>
                      <button onClick={() => removeVendor(v.id)}
                        className="absolute top-2 right-2 text-white/30 hover:text-red-400 transition text-sm z-10">✕</button>
                      <div className="grid grid-cols-2 sm:grid-cols-12 gap-2 pr-6">
                        {customRoleIds.has(v.id) || (v.role && !VENDOR_ROLES.includes(v.role)) ? (
                          <div className="col-span-2 sm:col-span-2 flex items-center gap-1">
                            <input className={inputCls} placeholder="e.g. Wedding Car Rental" value={v.role} onChange={e => updateVendor(v.id, "role", e.target.value)} />
                            <button type="button" title="Choose from list instead"
                              onClick={() => { setCustomRoleIds(ids => { const n = new Set(ids); n.delete(v.id); return n }); updateVendor(v.id, "role", "other") }}
                              className="flex-shrink-0 text-white/30 hover:text-white transition text-xs px-1">☰</button>
                          </div>
                        ) : (
                          <DarkSelect capitalizeOptions wrapperClassName="col-span-2 sm:col-span-2" className={inputCls} value={v.role}
                            onChange={val => {
                              if (val === CUSTOM_ROLE) { setCustomRoleIds(ids => new Set(ids).add(v.id)); updateVendor(v.id, "role", "") }
                              else updateVendor(v.id, "role", val)
                            }} options={VENDOR_ROLE_OPTIONS} />
                        )}
                        <input className={`${inputCls} col-span-2 sm:col-span-3`} placeholder="Name" value={v.name} onChange={e => updateVendor(v.id, "name", e.target.value)} />
                        <input className={`${inputCls} sm:col-span-2`} placeholder="Phone" value={v.phone} onChange={e => updateVendor(v.id, "phone", e.target.value)} />
                        <input className={`${inputCls} sm:col-span-3`} placeholder="Email" value={v.email} onChange={e => updateVendor(v.id, "email", e.target.value)} />
                        <input className={`${inputCls} col-span-2 sm:col-span-2`} placeholder="Notes" value={v.notes} onChange={e => updateVendor(v.id, "notes", e.target.value)} />
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex items-center justify-between mb-3">
                  <p className="text-[#c9a96e] text-xs uppercase tracking-widest">Timeline</p>
                  <button onClick={addTimelineItem} className="text-xs text-[#c9a96e] hover:underline">+ Add Item</button>
                </div>
                <div className="grid gap-2 mb-6">
                  {form.timeline.map(t => (
                    <div key={t.id} className="rounded-lg p-2 grid gap-2 items-center"
                      style={{ background: "rgb(var(--lumi-fg) / 0.03)", border: "1px solid rgb(var(--lumi-fg) / 0.08)", gridTemplateColumns: "minmax(90px, auto) 1fr 24px" }}>
                      <input type="time" className={inputCls} value={t.time} onChange={e => updateTimelineItem(t.id, "time", e.target.value)} />
                      <input className={inputCls} placeholder="e.g. Bride & groom entrance" value={t.label} onChange={e => updateTimelineItem(t.id, "label", e.target.value)} />
                      <button onClick={() => removeTimelineItem(t.id)} className="text-white/30 hover:text-red-400 transition text-sm">✕</button>
                    </div>
                  ))}
                </div>

                {editingId !== "new" && (
                  <div className="mb-5">
                    <p className="text-[#c9a96e] text-xs uppercase tracking-widest mb-3">Checklist for this Event</p>
                    <Reminders user={user} venueId={venueId} filterEventId={editingId} compact />
                  </div>
                )}

                {editingId !== "new" && ATTACHMENTS_ENABLED && (
                  <div className="mb-5">
                    <div className="flex items-center justify-between mb-3">
                      <p className="text-[#c9a96e] text-xs uppercase tracking-widest">📎 Attachments</p>
                      <label className="text-xs text-[#c9a96e] hover:underline cursor-pointer">
                        {attachmentUploading ? "Uploading..." : "+ Upload File"}
                        <input type="file" className="hidden" accept="application/pdf,image/jpeg,image/png,image/webp"
                          disabled={attachmentUploading}
                          onChange={e => { uploadAttachment(e.target.files[0]); e.target.value = "" }} />
                      </label>
                    </div>
                    {editingAttachments.length === 0 ? (
                      <p className="text-white/30 text-sm">No files yet — contract, floor plan, menu (PDF or image, 3MB max).</p>
                    ) : (
                      <div className="grid gap-1.5">
                        {editingAttachments.map(att => (
                          <div key={att.id} className="flex items-center gap-3 py-1.5 px-2 rounded-lg hover:bg-white/5 transition">
                            <span className="text-sm">{att.mimetype === "application/pdf" ? "📄" : "🖼️"}</span>
                            <p className="flex-1 text-sm text-white/80 truncate">{att.name}</p>
                            <span className="text-white/30 text-xs flex-shrink-0">{(att.size / 1024).toFixed(0)} KB</span>
                            <button onClick={() => downloadAttachment(att)} className="flex-shrink-0 text-xs text-[#c9a96e] hover:underline">Download</button>
                            <button onClick={() => deleteAttachment(att)} className="flex-shrink-0 text-white/20 hover:text-red-400 transition text-xs px-1">✕</button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
                {editingId !== "new" && !ATTACHMENTS_ENABLED && (
                  <div className="mb-5">
                    <p className="text-[#c9a96e] text-xs uppercase tracking-widest mb-2">📎 Attachments</p>
                    <p className="text-white/30 text-sm">File attachments are launching soon.</p>
                  </div>
                )}

                {doubleBooking && (
                  <p className="text-xs text-center mb-3 px-3 py-2 rounded-lg" style={{ background: "rgba(250,204,21,0.1)", color: "#facc15" }}>
                    ⚠️ "{form.hallName}" is already booked on {form.date} for "{doubleBooking.eventName}"
                  </p>
                )}

                <button onClick={save} disabled={saving || !form.eventName}
                  className="w-full py-3 bg-[#c9a96e] text-black font-semibold rounded-lg hover:bg-[#b8965d] transition disabled:opacity-50">
                  {saving ? "Saving..." : "Save Event"}
                </button>
              </div>
            )}
          </motion.div>
        )}

        {/* ══════════════════ APPOINTMENTS TAB ══════════════════ */}
        {!loading && tab === "appointments" && (
          <motion.div key="appointments" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.15 }}>
            {!editingAppointmentId && (
              <div className="flex items-center justify-between mb-6">
                <h2 className="text-lg text-white/70">Your Appointments</h2>
                <button onClick={startNewAppointment}
                  className="text-sm px-4 py-2 rounded-lg bg-[#c9a96e] text-black font-medium hover:bg-[#b8965d] transition">
                  + New Appointment
                </button>
              </div>
            )}

            {!editingAppointmentId && appointments.length === 0 && (
              <p className="text-white/30 text-sm">No appointments yet. Click "+ New Appointment" to schedule your first client meeting.</p>
            )}

            {!editingAppointmentId && (
              <motion.div className="grid gap-3" variants={{ show: { transition: { staggerChildren: 0.03 } } }} initial="hidden" animate="show">
                {appointments.map(ap => {
                  const linkedEvent = events.find(e => e.id === ap.linkedEventId)
                  return (
                    <motion.div key={ap.id} whileHover={{ y: -2 }}
                      variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0 } }}
                      className="rounded-xl p-4 flex flex-col sm:flex-row sm:items-center gap-3 sm:gap-4 transition-colors"
                      style={{ background: "rgb(var(--lumi-fg) / 0.03)", border: "1px solid rgb(var(--lumi-fg) / 0.08)" }}>
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center gap-2 flex-wrap">
                          <p className="text-white font-medium">{ap.title}</p>
                          <span className="text-xs px-2 py-0.5 rounded-full capitalize" style={{ background: `${APPOINTMENT_STATUS_COLOR[ap.status]}22`, color: APPOINTMENT_STATUS_COLOR[ap.status] }}>
                            {ap.status}
                          </span>
                          <span className="text-xs px-2 py-0.5 rounded-full bg-white/10 text-white/50">
                            {APPOINTMENT_TYPE_LABEL[ap.type] || ap.type}
                          </span>
                          {linkedEvent && (
                            <span className="text-xs px-2 py-0.5 rounded-full bg-white/10 text-white/50">↳ {linkedEvent.eventName}</span>
                          )}
                        </div>
                        <p className="text-white/40 text-sm mt-1">
                          {ap.date || "No date"} {ap.startTime ? `· ${ap.startTime}` : ""} {ap.location ? `· ${ap.location}` : ""}
                        </p>
                        {ap.clientName && (
                          <p className="text-white/30 text-xs mt-1">Client: {ap.clientName} {ap.clientPhone ? `· ${ap.clientPhone}` : ""}</p>
                        )}
                      </div>
                      <div className="flex items-center gap-2 flex-wrap">
                        <button onClick={() => startEditAppointment(ap)}
                          className="text-xs px-3 py-1.5 rounded-lg border border-white/15 text-white/60 hover:bg-white/5 transition">
                          Edit
                        </button>
                        <button onClick={() => removeAppointment(ap.id)}
                          className="text-xs px-2 py-1.5 rounded-lg text-white/30 hover:text-red-400 transition">
                          ✕
                        </button>
                      </div>
                    </motion.div>
                  )
                })}
              </motion.div>
            )}

            {editingAppointmentId && (
              <div className="rounded-xl p-4 sm:p-6" style={{ background: "rgb(var(--lumi-fg) / 0.03)", border: "1px solid rgb(var(--lumi-fg) / 0.08)" }}>
                <div className="flex items-center justify-between mb-5">
                  <h2 className="text-lg text-white/80">{editingAppointmentId === "new" ? "New Appointment" : "Edit Appointment"}</h2>
                  <button onClick={() => setEditingAppointmentId(null)} className="text-white/40 text-sm hover:text-white transition">Cancel</button>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-5">
                  <div>
                    <label className={labelCls}>Title</label>
                    <input className={inputCls} value={appointmentForm.title} onChange={e => setAppointmentForm(f => ({ ...f, title: e.target.value }))} placeholder="e.g. Consultation call — Khoury family" />
                  </div>
                  <div>
                    <label className={labelCls}>Type</label>
                    {customApptType ? (
                      <div className="flex items-center gap-1">
                        <input className={inputCls} placeholder="e.g. Tasting Session" value={appointmentForm.type} onChange={e => setAppointmentForm(f => ({ ...f, type: e.target.value }))} />
                        <button type="button" title="Choose from list instead"
                          onClick={() => { setCustomApptType(false); setAppointmentForm(f => ({ ...f, type: "other" })) }}
                          className="flex-shrink-0 text-white/30 hover:text-white transition text-xs px-1">☰</button>
                      </div>
                    ) : (
                      <DarkSelect className={inputCls} value={appointmentForm.type}
                        onChange={v => {
                          if (v === CUSTOM_ROLE) { setCustomApptType(true); setAppointmentForm(f => ({ ...f, type: "" })) }
                          else setAppointmentForm(f => ({ ...f, type: v }))
                        }} options={APPOINTMENT_TYPE_OPTIONS} />
                    )}
                  </div>
                  <div>
                    <label className={labelCls}>Date</label>
                    <input type="date" className={inputCls} value={appointmentForm.date} onChange={e => setAppointmentForm(f => ({ ...f, date: e.target.value }))} />
                  </div>
                  <div>
                    <label className={labelCls}>Location</label>
                    <input className={inputCls} value={appointmentForm.location} onChange={e => setAppointmentForm(f => ({ ...f, location: e.target.value }))} placeholder="e.g. At venue, Zoom, client's home" />
                  </div>
                  <div>
                    <label className={labelCls}>Start Time</label>
                    <input type="time" className={inputCls} value={appointmentForm.startTime} onChange={e => setAppointmentForm(f => ({ ...f, startTime: e.target.value }))} />
                  </div>
                  <div>
                    <label className={labelCls}>End Time</label>
                    <input type="time" className={inputCls} value={appointmentForm.endTime} onChange={e => setAppointmentForm(f => ({ ...f, endTime: e.target.value }))} />
                  </div>
                  <div>
                    <label className={labelCls}>Status</label>
                    <DarkSelect capitalizeOptions className={inputCls} value={appointmentForm.status} onChange={v => setAppointmentForm(f => ({ ...f, status: v }))} options={APPOINTMENT_STATUSES} />
                  </div>
                  <div>
                    <label className={labelCls}>Related Event (optional)</label>
                    <DarkSelect className={inputCls} value={appointmentForm.linkedEventId}
                      onChange={v => setAppointmentForm(f => ({ ...f, linkedEventId: v }))}
                      placeholder="— None —"
                      options={[{ value: "", label: "— None —" }, ...events.map(ev => ({ value: ev.id, label: `${ev.eventName}${ev.date ? ` — ${ev.date}` : ""}` }))]} />
                  </div>
                  <div>
                    <label className={labelCls}>Client Name</label>
                    <input className={inputCls} value={appointmentForm.clientName} onChange={e => setAppointmentForm(f => ({ ...f, clientName: e.target.value }))} />
                  </div>
                  <div>
                    <label className={labelCls}>Client Phone</label>
                    <input className={inputCls} value={appointmentForm.clientPhone} onChange={e => setAppointmentForm(f => ({ ...f, clientPhone: e.target.value }))} />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={labelCls}>Client Email</label>
                    <input className={inputCls} value={appointmentForm.clientEmail} onChange={e => setAppointmentForm(f => ({ ...f, clientEmail: e.target.value }))} />
                  </div>
                  <div className="sm:col-span-2">
                    <label className={labelCls}>Notes</label>
                    <input className={inputCls} value={appointmentForm.notes} onChange={e => setAppointmentForm(f => ({ ...f, notes: e.target.value }))} placeholder="e.g. Bring contract draft" />
                  </div>
                </div>

                <button onClick={saveAppointment} disabled={savingAppointment || !appointmentForm.title}
                  className="w-full py-3 bg-[#c9a96e] text-black font-semibold rounded-lg hover:bg-[#b8965d] transition disabled:opacity-50">
                  {savingAppointment ? "Saving..." : "Save Appointment"}
                </button>
              </div>
            )}
          </motion.div>
        )}

        {/* ══════════════════ FINANCE TAB ══════════════════ */}
        {!loading && tab === "finance" && (
          <motion.div key="finance" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.15 }}>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
              {[
                { label: "Total Revenue", value: `$${totalRevenue.toLocaleString()}`, icon: "💵", color: "#3987e5" },
                { label: "Total Real Cost", value: `$${totalCost.toLocaleString()}`, icon: "📦", color: "#d95926" },
                { label: "Total Gain", value: `${totalGain >= 0 ? "+" : "-"}$${Math.abs(totalGain).toLocaleString()}`, icon: totalGain >= 0 ? "📈" : "📉", color: totalGain >= 0 ? "#4ade80" : "#f87171" },
                { label: "Outstanding Balance", value: `$${outstandingBalance.toLocaleString()}`, icon: "⏳", color: outstandingBalance > 0 ? "#facc15" : "#4ade80" },
              ].map((s, i) => (
                <motion.div key={i} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.08 }}
                  className="bg-white/3 border border-white/8 rounded-2xl p-4 text-center">
                  <div className="text-2xl mb-1">{s.icon}</div>
                  <div className="text-xl font-light mb-0.5" style={{ color: s.color }}>{s.value}</div>
                  <p className="text-white/50 text-xs font-medium">{s.label}</p>
                </motion.div>
              ))}
            </div>

            <div className="bg-white/3 border border-white/8 rounded-2xl p-5 mb-6">
              <p className="text-[#c9a96e] text-xs uppercase tracking-widest mb-4">Gain by Wedding</p>
              <GainByEventChart events={events} />
            </div>

            <div className="bg-white/3 border border-white/8 rounded-2xl p-5">
              <p className="text-[#c9a96e] text-xs uppercase tracking-widest mb-4">Revenue vs Cost by Month</p>
              <RevenueVsCostChart events={events} />
            </div>
          </motion.div>
        )}

        {/* ══════════════════ CLIENTS TAB ══════════════════ */}
        {!loading && tab === "clients" && (
          <motion.div key="clients" initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -8 }} transition={{ duration: 0.15 }}>
            <h2 className="text-lg text-white/70 mb-4">Clients</h2>
            {events.length === 0 && leadAppointments.length === 0 ? (
              <p className="text-white/30 text-sm">No clients yet — add an event or appointment to see them here.</p>
            ) : (
              <motion.div className="grid gap-3 mb-8" variants={{ show: { transition: { staggerChildren: 0.03 } } }} initial="hidden" animate="show">
                {events.map(ev => {
                  const linkedAppts = appointments.filter(a => a.linkedEventId === ev.id)
                  return (
                    <motion.div key={ev.id} whileHover={{ y: -2 }}
                      variants={{ hidden: { opacity: 0, y: 8 }, show: { opacity: 1, y: 0 } }}
                      className="rounded-xl p-4 transition-colors"
                      style={{ background: "rgb(var(--lumi-fg) / 0.03)", border: "1px solid rgb(var(--lumi-fg) / 0.08)" }}>
                      <div className="flex items-center gap-2 flex-wrap mb-1">
                        <p className="text-white font-medium">{ev.eventName}</p>
                        <span className="text-xs px-2 py-0.5 rounded-full capitalize" style={{ background: `${STATUS_COLOR[ev.status]}22`, color: STATUS_COLOR[ev.status] }}>
                          {ev.status}
                        </span>
                      </div>
                      <p className="text-white/40 text-sm">{ev.date || "No date"} {ev.hallName ? `· ${ev.hallName}` : ""}</p>
                      {linkedAppts.length > 0 && (
                        <div className="mt-3 pl-3 border-l-2 border-white/10 grid gap-1.5">
                          {linkedAppts.map(a => (
                            <p key={a.id} className="text-white/50 text-xs">
                              🗓️ {a.title} — {a.date} {a.status === "completed" ? "(done)" : a.status === "cancelled" ? "(cancelled)" : ""}
                            </p>
                          ))}
                        </div>
                      )}
                    </motion.div>
                  )
                })}
              </motion.div>
            )}

            {leadAppointments.length > 0 && (
              <>
                <h2 className="text-lg text-white/70 mb-4">Leads <span className="text-white/30 text-sm font-normal">(appointments not yet tied to a booked event)</span></h2>
                <div className="grid gap-3">
                  {leadAppointments.map(a => (
                    <div key={a.id} className="rounded-xl p-4"
                      style={{ background: "rgb(var(--lumi-fg) / 0.03)", border: "1px solid rgb(var(--lumi-fg) / 0.08)" }}>
                      <p className="text-white font-medium">{a.clientName || a.title}</p>
                      <p className="text-white/40 text-sm mt-0.5">
                        {a.title} · {a.date || "No date"} {a.clientPhone ? `· ${a.clientPhone}` : ""} {a.clientEmail ? `· ${a.clientEmail}` : ""}
                      </p>
                    </div>
                  ))}
                </div>
              </>
            )}
          </motion.div>
        )}
        </AnimatePresence>
    </DashboardShell>
    {dayOfSheetEvent && <DayOfSheet event={dayOfSheetEvent} onClose={() => setDayOfSheetEvent(null)} />}
    </>
  )
}
