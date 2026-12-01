import { useState, useEffect, useRef, useCallback } from "react"
import { motion } from "framer-motion"
import { doc, getDoc, getDocs, query, collection, where } from "firebase/firestore"
import { db } from "../firebase"
import QRCode from "qrcode"

const GOLD = "#c9a96e"
const SIDE_COLOR = { groom: "#5b8def", bride: "#e8799e", mixed: GOLD }
const SIDE_LABEL = { groom: "Groom", bride: "Bride", mixed: "Either" }
const SIDE_CYCLE = { groom: "bride", bride: "mixed", mixed: "groom" }

export const ELEMENT_TYPES = {
  dancefloor:      { icon: "🪩", label: "Dance Floor",       color: "#c084fc", w: 170, h: 170 },
  dancefloor_round:{ icon: "🪩", label: "Round Dance Floor", color: "#c084fc", w: 170, h: 170, round: true },
  dj:              { icon: "🎧", label: "DJ Booth",          color: "#a78bfa", w: 120, h: 90 },
  bar:             { icon: "🍸", label: "Bar",                color: "#fbbf24", w: 150, h: 80 },
  stage:           { icon: "🎤", label: "Stage",              color: "#f87171", w: 190, h: 90 },
  cake:            { icon: "🎂", label: "Cake Table",         color: "#f472b6", w: 100, h: 80 },
  gifts:           { icon: "🎁", label: "Gift Table",         color: GOLD,      w: 100, h: 80 },
  buffet:          { icon: "🍽️", label: "Buffet",             color: "#fb923c", w: 170, h: 80 },
  photobooth:      { icon: "📸", label: "Photo Booth",        color: "#60a5fa", w: 110, h: 100 },
  entrance:        { icon: "🚪", label: "Entrance",           color: "#4ade80", w: 100, h: 60 },
  restroom:        { icon: "🚻", label: "Restrooms",          color: "#94a3b8", w: 90, h: 60 },
}

const uid = () => Math.random().toString(36).slice(2, 10)
export const emptySeating = () => ({ enabled: false, tables: [], guests: [], elements: [] })

function tableFill(table, guests) {
  return guests.filter(g => g.tableId === table.id).reduce((sum, g) => sum + (g.persons || 1), 0)
}

// ── Table shape geometry ─────────────────────────────────────────────────
const SEAT = 26
const RING = 14
const OUTER_PAD = RING + SEAT / 2 + 6

function tableDims(table) {
  const cap = Math.max(1, table.capacity || 1)
  if (table.shape === "rectangle") {
    return { w: Math.min(420, Math.max(200, 90 + cap * 14)), h: 90 }
  }
  if (table.shape === "square") {
    const s = Math.min(230, Math.max(130, 100 + cap * 7))
    return { w: s, h: s }
  }
  const d = Math.min(220, Math.max(130, 110 + cap * 6)) // round (default)
  return { w: d, h: d }
}

function pointOnRectPerimeter(dist, w, h) {
  let d = dist
  if (d <= w) return { x: d, y: -RING }
  d -= w
  if (d <= h) return { x: w + RING, y: d }
  d -= h
  if (d <= w) return { x: w - d, y: h + RING }
  d -= w
  return { x: -RING, y: h - d }
}

// Seat center positions relative to the shape's own (0,0)-(w,h) box.
// slotCount can exceed table.capacity (an overbooked table) so every assigned guest still gets a visible seat.
function seatLocalPositions(table, dims, slotCount) {
  const { w, h } = dims
  const cap = Math.max(0, slotCount)
  const pts = []
  if (cap === 0) return pts
  if (table.shape === "rectangle") {
    const topN = Math.ceil(cap / 2), botN = cap - topN
    const row = (n, y) => { for (let i = 0; i < n; i++) pts.push({ x: (w / (n + 1)) * (i + 1), y }) }
    row(topN, -RING)
    row(botN, h + RING)
    return pts
  }
  if (table.shape === "square") {
    const perim = 2 * (w + h)
    for (let i = 0; i < cap; i++) pts.push(pointOnRectPerimeter((i / cap) * perim, w, h))
    return pts
  }
  // round (default)
  const r = w / 2 + RING
  const cx = w / 2, cy = h / 2
  for (let i = 0; i < cap; i++) {
    const a = (i / cap) * Math.PI * 2 - Math.PI / 2
    pts.push({ x: cx + r * Math.cos(a), y: cy + r * Math.sin(a) })
  }
  return pts
}

export default function SeatingEditor({ docId, initialSeating, onSave, onClose, title = "🪑 Seating Arrangement", allowRsvpSync = true, seatUrl, checkInUrl }) {
  const [seating, setSeating] = useState(initialSeating)
  const [search, setSearch] = useState("")
  const [hoverTableId, setHoverTableId] = useState(null)
  const [highlightTableId, setHighlightTableId] = useState(null)
  const [editingTableId, setEditingTableId] = useState(null)
  const [editingGuestId, setEditingGuestId] = useState(null)
  const [addingGuest, setAddingGuest] = useState(false)
  const [newGuest, setNewGuest] = useState({ name: "", persons: 1, side: "mixed" })
  const [syncing, setSyncing] = useState(false)
  const [syncMsg, setSyncMsg] = useState("")
  const [arranging, setArranging] = useState(false)
  const [fullscreen, setFullscreen] = useState(false)
  const [showElementPicker, setShowElementPicker] = useState(false)
  const [editingElementId, setEditingElementId] = useState(null)
  const [showNames, setShowNames] = useState(false)
  const [zoom, setZoom] = useState(1)

  const floorRef = useRef(null)
  const tableRefs = useRef({})

  // ── Undo / Redo history ──────────────────────────────────────────────────
  const historyRef = useRef([initialSeating])
  const histIndexRef = useRef(0)
  const isRestoring = useRef(false)
  const [, forceHistTick] = useState(0)

  useEffect(() => {
    if (!fullscreen) return
    const onKey = e => { if (e.key === "Escape") setFullscreen(false) }
    window.addEventListener("keydown", onKey)
    return () => window.removeEventListener("keydown", onKey)
  }, [fullscreen])

  const persist = useCallback((next) => {
    setSeating(next)
    if (!isRestoring.current) {
      const h = historyRef.current.slice(0, histIndexRef.current + 1)
      h.push(next)
      if (h.length > 50) h.shift()
      historyRef.current = h
      histIndexRef.current = h.length - 1
      forceHistTick(t => t + 1)
    }
    Promise.resolve(onSave(next)).catch(() => { /* silent — next edit will retry on next persist call */ })
  }, [onSave])

  const undo = () => {
    if (histIndexRef.current <= 0) return
    histIndexRef.current -= 1
    isRestoring.current = true
    persist(historyRef.current[histIndexRef.current])
    isRestoring.current = false
    forceHistTick(t => t + 1)
  }
  const redo = () => {
    if (histIndexRef.current >= historyRef.current.length - 1) return
    histIndexRef.current += 1
    isRestoring.current = true
    persist(historyRef.current[histIndexRef.current])
    isRestoring.current = false
    forceHistTick(t => t + 1)
  }
  const canUndo = histIndexRef.current > 0
  const canRedo = histIndexRef.current < historyRef.current.length - 1

  const unassigned = seating.guests.filter(g => !g.tableId)
  const filteredUnassigned = search.trim()
    ? unassigned.filter(g => g.name.toLowerCase().includes(search.trim().toLowerCase()))
    : unassigned
  const seatedMatches = search.trim().length >= 2
    ? seating.guests.filter(g => g.tableId && g.name.toLowerCase().includes(search.trim().toLowerCase())).slice(0, 5)
    : []

  // ── Table CRUD ──────────────────────────────────────────────────────────
  const addTable = (shape = "round") => {
    const n = seating.tables.length
    const col = n % 4, row = Math.floor(n / 4)
    const table = { id: uid(), label: `Table ${n + 1}`, capacity: 10, shape, side: "mixed", x: 40 + col * 260, y: 40 + row * 260 }
    persist({ ...seating, tables: [...seating.tables, table] })
  }
  const updateTable = (id, patch) => {
    persist({ ...seating, tables: seating.tables.map(t => t.id === id ? { ...t, ...patch } : t) })
  }
  const deleteTable = (id) => {
    persist({
      ...seating,
      tables: seating.tables.filter(t => t.id !== id),
      guests: seating.guests.map(g => g.tableId === id ? { ...g, tableId: null } : g),
    })
    setEditingTableId(null)
  }
  const onTableDragEnd = (table, info) => {
    const newX = Math.max(0, table.x + info.offset.x)
    const newY = Math.max(0, table.y + info.offset.y)
    updateTable(table.id, { x: newX, y: newY })
  }

  // ── Venue element CRUD (dance floor, DJ, bar, etc.) ───────────────────────
  const addElement = (type) => {
    const n = seating.elements.length
    const element = { id: uid(), type, label: ELEMENT_TYPES[type].label, x: 40 + (n % 3) * 190, y: 700 + Math.floor(n / 3) * 190 }
    persist({ ...seating, elements: [...seating.elements, element] })
    setShowElementPicker(false)
  }
  const updateElement = (id, patch) => {
    persist({ ...seating, elements: seating.elements.map(el => el.id === id ? { ...el, ...patch } : el) })
  }
  const deleteElement = (id) => {
    persist({ ...seating, elements: seating.elements.filter(el => el.id !== id) })
    setEditingElementId(null)
  }
  const onElementDragEnd = (element, info) => {
    const newX = Math.max(0, element.x + info.offset.x)
    const newY = Math.max(0, element.y + info.offset.y)
    updateElement(element.id, { x: newX, y: newY })
  }

  // ── Guest CRUD ──────────────────────────────────────────────────────────
  const addGuestManually = () => {
    if (!newGuest.name.trim()) return
    const g = { id: uid(), name: newGuest.name.trim(), persons: Math.max(1, Number(newGuest.persons) || 1), side: newGuest.side, tableId: null, source: "manual", rsvpId: null }
    persist({ ...seating, guests: [...seating.guests, g] })
    setNewGuest({ name: "", persons: 1, side: "mixed" })
    setAddingGuest(false)
  }
  const removeGuest = (id) => {
    persist({ ...seating, guests: seating.guests.filter(g => g.id !== id) })
  }
  const cycleSide = (id) => {
    persist({ ...seating, guests: seating.guests.map(g => g.id === id ? { ...g, side: SIDE_CYCLE[g.side] || "mixed" } : g) })
  }
  const assignGuest = (guestId, tableId) => {
    persist({ ...seating, guests: seating.guests.map(g => g.id === guestId ? { ...g, tableId } : g) })
  }

  const hitTestTable = (point) => {
    for (const [id, el] of Object.entries(tableRefs.current)) {
      if (!el) continue
      const r = el.getBoundingClientRect()
      if (point.x >= r.left && point.x <= r.right && point.y >= r.top && point.y <= r.bottom) return id
    }
    return null
  }

  // ── Sync confirmed RSVPs ───────────────────────────────────────────────
  const syncRsvps = async () => {
    setSyncing(true)
    setSyncMsg("")
    try {
      const invSnap = await getDoc(doc(db, "invitations", docId))
      const inv = invSnap.data()
      const weddingName = inv.template === "birthday" ? `${inv.name}'s ${inv.age}th Birthday`
        : inv.template === "occasion" ? `${inv.title} — ${inv.eventType}`
        : `${inv.groom} & ${inv.bride}`
      const rSnap = await getDocs(query(collection(db, "rsvps"), where("wedding", "==", weddingName)))
      const confirmed = rSnap.docs.map(d => ({ id: d.id, ...d.data() })).filter(r => r.attending)
      const existingNames = new Set(seating.guests.map(g => g.name.trim().toLowerCase()))
      const toAdd = confirmed
        .filter(r => !existingNames.has(r.name.trim().toLowerCase()))
        .map(r => ({ id: uid(), name: r.name, persons: r.persons || 1, side: "mixed", tableId: null, source: "rsvp", rsvpId: r.id }))
      if (toAdd.length > 0) {
        persist({ ...seating, guests: [...seating.guests, ...toAdd] })
        setSyncMsg(`✓ Added ${toAdd.length} new confirmed guest${toAdd.length > 1 ? "s" : ""}`)
      } else {
        setSyncMsg("✓ Already up to date")
      }
    } catch (e) {
      setSyncMsg("Sync failed")
    }
    setSyncing(false)
    setTimeout(() => setSyncMsg(""), 4000)
  }

  // ── Genius auto-arrange ─────────────────────────────────────────────────
  const autoArrange = () => {
    setArranging(true)
    const tables = seating.tables.map(t => ({ ...t, fill: tableFill(t, seating.guests) }))
    const toPlace = seating.guests.filter(g => !g.tableId).slice().sort((a, b) => (b.persons || 1) - (a.persons || 1))
    const guestPatch = {}
    for (const g of toPlace) {
      const need = g.persons || 1
      const candidates = tables
        .filter(t => t.capacity - t.fill >= need)
        .sort((a, b) => {
          const aSide = a.fill > 0 && seating.guests.some(x => x.tableId === a.id && x.side === g.side)
          const bSide = b.fill > 0 && seating.guests.some(x => x.tableId === b.id && x.side === g.side)
          if (aSide !== bSide) return aSide ? -1 : 1
          return (a.capacity - a.fill) - (b.capacity - b.fill) // best fit: least remaining space first
        })
      const chosen = candidates[0]
      if (chosen) {
        guestPatch[g.id] = chosen.id
        chosen.fill += need
      }
    }
    const nextGuests = seating.guests.map(g => guestPatch[g.id] ? { ...g, tableId: guestPatch[g.id] } : g)
    persist({ ...seating, guests: nextGuests })
    setArranging(false)
  }

  // ── Zoom / Fit All ──────────────────────────────────────────────────────
  const BASE_W = fullscreen ? 2200 : 1200
  const BASE_H = fullscreen ? 1400 : 900
  const zoomIn = () => setZoom(z => Math.min(2, +(z + 0.1).toFixed(2)))
  const zoomOut = () => setZoom(z => Math.max(0.4, +(z - 0.1).toFixed(2)))
  const fitAll = () => {
    if (seating.tables.length === 0 && seating.elements.length === 0) { setZoom(1); return }
    const rightsT = seating.tables.map(t => t.x + tableDims(t).w + OUTER_PAD * 2)
    const bottomsT = seating.tables.map(t => t.y + tableDims(t).h + OUTER_PAD * 2)
    const rightsE = seating.elements.map(e => e.x + (ELEMENT_TYPES[e.type]?.w || 150))
    const bottomsE = seating.elements.map(e => e.y + (ELEMENT_TYPES[e.type]?.h || 150))
    const maxX = Math.max(0, ...rightsT, ...rightsE)
    const maxY = Math.max(0, ...bottomsT, ...bottomsE)
    const viewW = floorRef.current?.clientWidth || BASE_W
    const viewH = floorRef.current?.clientHeight || BASE_H
    const z = Math.max(0.4, Math.min(2, Math.min(viewW / (maxX + 40), viewH / (maxY + 40))))
    setZoom(+z.toFixed(2))
    requestAnimationFrame(() => floorRef.current?.scrollTo({ left: 0, top: 0, behavior: "smooth" }))
  }

  // ── Find a seated guest ──────────────────────────────────────────────────
  const goToTable = (tableId) => {
    const t = seating.tables.find(x => x.id === tableId)
    if (!t || !floorRef.current) return
    setHighlightTableId(tableId)
    const dims = tableDims(t)
    const left = Math.max(0, (t.x + dims.w / 2 + OUTER_PAD) * zoom - floorRef.current.clientWidth / 2)
    const top = Math.max(0, (t.y + dims.h / 2 + OUTER_PAD) * zoom - floorRef.current.clientHeight / 2)
    floorRef.current.scrollTo({ left, top, behavior: "smooth" })
    setTimeout(() => setHighlightTableId(id => id === tableId ? null : id), 2200)
  }

  // ── QR code ─────────────────────────────────────────────────────────────
  const downloadQr = async () => {
    const url = seatUrl || `https://www.lumivite.net/seat/${docId}`
    const dataUrl = await QRCode.toDataURL(url, { width: 600, margin: 2, color: { dark: "#0c0b09", light: "#ffffff" } })
    const a = document.createElement("a")
    a.href = dataUrl
    a.download = `seating-qr-${docId}.png`
    a.click()
  }

  const downloadCheckInQr = async () => {
    const dataUrl = await QRCode.toDataURL(checkInUrl, { width: 600, margin: 2, color: { dark: "#0c0b09", light: "#ffffff" } })
    const a = document.createElement("a")
    a.href = dataUrl
    a.download = `checkin-qr-${docId}.png`
    a.click()
  }

  // ── CSV export ──────────────────────────────────────────────────────────
  const exportCsv = () => {
    const rows = [["Table", "Guest", "Persons", "Side"]]
    const sorted = seating.tables.slice().sort((a, b) => a.label.localeCompare(b.label))
    for (const t of sorted) {
      const guestsHere = seating.guests.filter(g => g.tableId === t.id)
      if (guestsHere.length === 0) { rows.push([t.label, "(empty)", "", ""]); continue }
      for (const g of guestsHere) rows.push([t.label, g.name, g.persons, SIDE_LABEL[g.side] || ""])
    }
    const unseated = seating.guests.filter(g => !g.tableId)
    for (const g of unseated) rows.push(["(Unassigned)", g.name, g.persons, SIDE_LABEL[g.side] || ""])
    const csv = rows.map(r => r.map(c => `"${String(c).replace(/"/g, '""')}"`).join(",")).join("\n")
    const blob = new Blob([csv], { type: "text/csv" })
    const a = document.createElement("a")
    a.href = URL.createObjectURL(blob)
    a.download = `seating-${docId}.csv`
    a.click()
  }

  return (
    <div className="p-5 print:hidden">
      <div className="flex items-center justify-between mb-4">
        <p className="text-[#c9a96e] text-xs uppercase tracking-widest font-semibold">{title}</p>
        <label className="flex items-center gap-2 cursor-pointer select-none">
          <input type="checkbox" checked={seating.enabled} onChange={e => persist({ ...seating, enabled: e.target.checked })}
            className="w-4 h-4 rounded accent-[#c9a96e]" />
          <span className="text-white/50 text-xs">Enabled for guests (Gold only)</span>
        </label>
      </div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-2 mb-4">
        <button onClick={() => addTable("round")} className="text-xs px-3 py-1.5 rounded-full font-medium transition"
          style={{ background: "rgba(201,169,110,0.12)", border: "1px solid rgba(201,169,110,0.35)", color: GOLD }}>
          ⚪ Round Table
        </button>
        <button onClick={() => addTable("rectangle")} className="text-xs px-3 py-1.5 rounded-full font-medium transition"
          style={{ background: "rgba(201,169,110,0.12)", border: "1px solid rgba(201,169,110,0.35)", color: GOLD }}>
          ▭ Rectangle Table
        </button>
        <button onClick={() => addTable("square")} className="text-xs px-3 py-1.5 rounded-full font-medium transition"
          style={{ background: "rgba(201,169,110,0.12)", border: "1px solid rgba(201,169,110,0.35)", color: GOLD }}>
          ⬜ Square Table
        </button>
        <div className="relative">
          <button onClick={() => setShowElementPicker(p => !p)} className="text-xs px-3 py-1.5 rounded-full font-medium transition"
            style={{ background: "rgba(192,132,252,0.12)", border: "1px solid rgba(192,132,252,0.35)", color: "#c084fc" }}>
            + Add Venue Element
          </button>
          {showElementPicker && (
            <>
              <div className="fixed inset-0 z-40" onClick={() => setShowElementPicker(false)} />
              <div className="absolute z-50 top-full mt-2 left-0 w-64 rounded-xl p-2 grid grid-cols-2 gap-1.5"
                style={{ background: "#1a1510", border: "1px solid rgba(192,132,252,0.3)" }}>
                {Object.entries(ELEMENT_TYPES).map(([type, cfg]) => (
                  <button key={type} onClick={() => addElement(type)}
                    className="flex items-center gap-2 text-left px-2 py-2 rounded-lg transition hover:bg-white/5">
                    <span className="text-lg">{cfg.icon}</span>
                    <span className="text-white/70 text-xs">{cfg.label}</span>
                  </button>
                ))}
              </div>
            </>
          )}
        </div>
        <div className="flex items-center gap-1">
          <button onClick={undo} disabled={!canUndo} title="Undo"
            className="text-xs w-8 h-8 rounded-full font-medium transition disabled:opacity-30 text-white/50 border border-white/10 hover:border-white/20">↶</button>
          <button onClick={redo} disabled={!canRedo} title="Redo"
            className="text-xs w-8 h-8 rounded-full font-medium transition disabled:opacity-30 text-white/50 border border-white/10 hover:border-white/20">↷</button>
        </div>
        <button onClick={autoArrange} disabled={arranging || unassigned.length === 0}
          className="text-xs px-3 py-1.5 rounded-full font-medium transition disabled:opacity-40"
          style={{ background: "rgba(74,222,128,0.1)", border: "1px solid rgba(74,222,128,0.3)", color: "#4ade80" }}>
          ✨ Genius Auto-Arrange
        </button>
        {allowRsvpSync && (
          <button onClick={syncRsvps} disabled={syncing}
            className="text-xs px-3 py-1.5 rounded-full font-medium transition disabled:opacity-50 text-white/50 border border-white/10 hover:border-white/20">
            {syncing ? "Syncing…" : "🔄 Sync RSVPs"}
          </button>
        )}
        <button onClick={() => setShowNames(s => !s)} className="text-xs px-3 py-1.5 rounded-full font-medium transition text-white/50 border border-white/10 hover:border-white/20">
          {showNames ? "🙈 Hide Names" : "👁 Show Names"}
        </button>
        <div className="flex items-center gap-1">
          <button onClick={zoomOut} title="Zoom out" className="text-xs w-8 h-8 rounded-full font-medium transition text-white/50 border border-white/10 hover:border-white/20">−</button>
          <span className="text-white/30 text-[10px] w-10 text-center flex-shrink-0">{Math.round(zoom * 100)}%</span>
          <button onClick={zoomIn} title="Zoom in" className="text-xs w-8 h-8 rounded-full font-medium transition text-white/50 border border-white/10 hover:border-white/20">+</button>
        </div>
        <button onClick={fitAll} className="text-xs px-3 py-1.5 rounded-full font-medium transition text-white/50 border border-white/10 hover:border-white/20">
          ⊡ Fit All
        </button>
        <button onClick={downloadQr} className="text-xs px-3 py-1.5 rounded-full font-medium transition text-white/50 border border-white/10 hover:border-white/20">
          📱 Download QR
        </button>
        {checkInUrl && (
          <button onClick={downloadCheckInQr} className="text-xs px-3 py-1.5 rounded-full font-medium transition text-white/50 border border-white/10 hover:border-white/20">
            🚪 Download Check-In QR
          </button>
        )}
        <button onClick={exportCsv} className="text-xs px-3 py-1.5 rounded-full font-medium transition text-white/50 border border-white/10 hover:border-white/20">
          ⬇ Export CSV
        </button>
        <button onClick={() => setFullscreen(true)} className="text-xs px-3 py-1.5 rounded-full font-medium transition text-white/50 border border-white/10 hover:border-white/20">
          ⛶ Fullscreen
        </button>
        {syncMsg && <span className="text-xs text-white/40">{syncMsg}</span>}
      </div>

      <div className={fullscreen
        ? "fixed inset-0 z-[100] bg-[#0c0b09] p-4 flex flex-col"
        : "flex gap-4 flex-col lg:flex-row"}>
        {fullscreen && (
          <div className="flex items-center justify-between mb-3 flex-shrink-0">
            <p className="text-[#c9a96e] text-sm font-semibold">{title} — Fullscreen</p>
            <button onClick={() => setFullscreen(false)}
              className="text-xs px-4 py-2 rounded-full font-medium text-white/60 border border-white/15 hover:border-white/30 transition">
              ✕ Exit Fullscreen (Esc)
            </button>
          </div>
        )}
        <div className={fullscreen ? "flex gap-4 flex-1 min-h-0" : "flex gap-4 flex-col lg:flex-row w-full"}>
        {/* Floor plan */}
        <div ref={floorRef} className="relative flex-1 rounded-xl overflow-auto"
          style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.06)", height: fullscreen ? "100%" : 560 }}>
          <div style={{ position: "relative", width: BASE_W * zoom, height: BASE_H * zoom }}>
          <div style={{ position: "relative", width: BASE_W, height: BASE_H, transform: `scale(${zoom})`, transformOrigin: "0 0" }}>
            {seating.tables.length === 0 && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 text-center px-6">
                <p className="text-white/30 text-base">No tables yet</p>
                <button onClick={() => addTable("round")} className="text-sm px-5 py-2.5 rounded-full font-medium transition"
                  style={{ background: "rgba(201,169,110,0.12)", border: "1px solid rgba(201,169,110,0.35)", color: GOLD }}>
                  + Add Your First Table
                </button>
              </div>
            )}
            {seating.elements.map(element => {
              const cfg = ELEMENT_TYPES[element.type] || ELEMENT_TYPES.dancefloor
              return (
                <motion.div
                  key={`${element.id}-${element.x}-${element.y}`}
                  drag dragMomentum={false}
                  onDragEnd={(e, info) => onElementDragEnd(element, info)}
                  style={{ position: "absolute", left: element.x, top: element.y, width: cfg.w, height: cfg.h, cursor: "grab" }}
                  whileDrag={{ zIndex: 40, cursor: "grabbing" }}
                  className={`select-none flex flex-col items-center justify-center gap-1 ${cfg.round ? "rounded-full" : "rounded-2xl"}`}
                  onTap={() => setEditingElementId(editingElementId === element.id ? null : element.id)}>
                  <div className={`w-full h-full flex flex-col items-center justify-center gap-1 pointer-events-none ${cfg.round ? "rounded-full" : "rounded-2xl"}`}
                    style={{ background: `${cfg.color}1a`, border: `1.5px dashed ${cfg.color}66` }}>
                    <span style={{ fontSize: Math.min(cfg.w, cfg.h) * 0.3 }}>{cfg.icon}</span>
                    <span className="text-[10px] font-medium text-center px-1" style={{ color: cfg.color }}>{element.label}</span>
                  </div>

                  {editingElementId === element.id && (
                    <div className="absolute z-50 top-full mt-2 left-0 w-52 rounded-xl p-3 space-y-2"
                      style={{ background: "#1a1510", border: `1px solid ${cfg.color}55` }}
                      onPointerDown={e => e.stopPropagation()}>
                      <input value={element.label} onChange={e => updateElement(element.id, { label: e.target.value })}
                        className="w-full bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-white text-xs focus:outline-none" />
                      <button onClick={() => deleteElement(element.id)}
                        className="w-full text-[10px] py-1.5 rounded-lg text-red-400 border border-red-400/30 hover:bg-red-400/10 transition">
                        Remove
                      </button>
                    </div>
                  )}
                </motion.div>
              )
            })}
            {seating.tables.map(table => {
              const dims = tableDims(table)
              const guestsHere = seating.guests.filter(g => g.tableId === table.id)
              const fill = tableFill(table, seating.guests)
              const slotCount = Math.max(table.capacity || 0, guestsHere.length)
              const seatPts = seatLocalPositions(table, dims, slotCount)
              const pct = table.capacity > 0 ? fill / table.capacity : 0
              const color = pct > 1 ? "#f87171" : pct >= 0.8 ? "#fbbf24" : "#4ade80"
              const isHover = hoverTableId === table.id
              const isHighlight = highlightTableId === table.id
              const outerW = dims.w + OUTER_PAD * 2
              const outerH = dims.h + OUTER_PAD * 2
              const shapeClass = (!table.shape || table.shape === "round") ? "rounded-full" : table.shape === "square" ? "rounded-xl" : "rounded-2xl"
              return (
                <motion.div
                  key={`${table.id}-${table.x}-${table.y}`}
                  ref={el => { tableRefs.current[table.id] = el }}
                  drag dragMomentum={false}
                  onDragEnd={(e, info) => onTableDragEnd(table, info)}
                  style={{ position: "absolute", left: table.x, top: table.y, width: outerW, height: outerH, cursor: "grab" }}
                  whileDrag={{ zIndex: 50, cursor: "grabbing" }}
                  className="select-none"
                  initial={false}
                  animate={{ filter: (isHover || isHighlight) ? `drop-shadow(0 0 10px ${GOLD})` : "drop-shadow(0 0 0px transparent)" }}>

                  <div onClick={() => setEditingTableId(editingTableId === table.id ? null : table.id)}
                    className={`absolute flex flex-col items-center justify-center cursor-pointer ${shapeClass}`}
                    style={{ left: OUTER_PAD, top: OUTER_PAD, width: dims.w, height: dims.h, background: "rgba(255,255,255,0.04)", border: `2px solid ${color}88` }}>
                    <span className="text-white text-xs font-medium px-2 truncate max-w-full">{table.label}</span>
                    <span className="text-[10px] font-mono px-1.5 py-0.5 rounded-full mt-1" style={{ color, background: `${color}22` }}>
                      {fill}/{table.capacity}
                    </span>
                  </div>

                  {seatPts.map((pt, i) => (
                    <SeatDot key={guestsHere[i]?.id || `empty-${table.id}-${i}`}
                      guest={guestsHere[i]}
                      x={OUTER_PAD + pt.x - SEAT / 2}
                      y={OUTER_PAD + pt.y - SEAT / 2}
                      showNames={showNames}
                      isOpen={!!guestsHere[i] && editingGuestId === guestsHere[i].id}
                      onToggle={() => guestsHere[i] && setEditingGuestId(editingGuestId === guestsHere[i].id ? null : guestsHere[i].id)}
                      onRemove={() => guestsHere[i] && assignGuest(guestsHere[i].id, null)}
                      onCycleSide={() => guestsHere[i] && cycleSide(guestsHere[i].id)}
                      onDragEnd={(point) => {
                        if (!guestsHere[i]) return
                        assignGuest(guestsHere[i].id, hitTestTable(point))
                        setHoverTableId(null)
                      }}
                      onDragMove={(point) => guestsHere[i] && setHoverTableId(hitTestTable(point))}
                    />
                  ))}

                  {editingTableId === table.id && (
                    <div className="absolute z-50 rounded-xl p-3 space-y-2"
                      style={{ background: "#1a1510", border: "1px solid rgba(201,169,110,0.3)", left: OUTER_PAD, top: outerH, marginTop: 8, width: 220 }}
                      onPointerDown={e => e.stopPropagation()}>
                      <input value={table.label} onChange={e => updateTable(table.id, { label: e.target.value })}
                        className="w-full bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-white text-xs focus:outline-none focus:border-[#c9a96e]" />
                      <div className="flex items-center gap-2">
                        <label className="text-white/30 text-[10px]">Capacity</label>
                        <input type="number" min={1} value={table.capacity}
                          onChange={e => updateTable(table.id, { capacity: Math.max(1, Number(e.target.value) || 1) })}
                          className="w-16 bg-white/5 border border-white/10 rounded-lg px-2 py-1 text-white text-xs focus:outline-none focus:border-[#c9a96e]" />
                      </div>
                      <div className="flex gap-1">
                        {["round", "rectangle", "square"].map(s => (
                          <button key={s} onClick={() => updateTable(table.id, { shape: s })}
                            className="flex-1 text-[9px] py-1 rounded-full transition"
                            style={{ background: (table.shape || "round") === s ? "rgba(201,169,110,0.25)" : "rgba(255,255,255,0.04)", color: (table.shape || "round") === s ? GOLD : "rgba(255,255,255,0.4)" }}>
                            {s === "round" ? "Round" : s === "rectangle" ? "Rect" : "Square"}
                          </button>
                        ))}
                      </div>
                      <div className="flex gap-1">
                        {["groom", "bride", "mixed"].map(s => (
                          <button key={s} onClick={() => updateTable(table.id, { side: s })}
                            className="flex-1 text-[10px] py-1 rounded-full transition"
                            style={{ background: table.side === s ? `${SIDE_COLOR[s]}33` : "rgba(255,255,255,0.04)", color: table.side === s ? SIDE_COLOR[s] : "rgba(255,255,255,0.4)" }}>
                            {SIDE_LABEL[s]}
                          </button>
                        ))}
                      </div>
                      <button onClick={() => deleteTable(table.id)}
                        className="w-full text-[10px] py-1.5 rounded-lg text-red-400 border border-red-400/30 hover:bg-red-400/10 transition">
                        Delete table
                      </button>
                    </div>
                  )}
                </motion.div>
              )
            })}
          </div>
          </div>
        </div>

        {/* Guest pool */}
        <div className="w-full lg:w-72 flex-shrink-0 rounded-xl p-3 flex flex-col"
          style={{ background: "rgba(255,255,255,0.02)", border: "1px solid rgba(255,255,255,0.06)", height: fullscreen ? "100%" : 560 }}>
          <input value={search} onChange={e => setSearch(e.target.value)} placeholder="Search guests..."
            className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-xs mb-2 focus:outline-none focus:border-[#c9a96e]" />

          {seatedMatches.length > 0 && (
            <div className="mb-3 space-y-1">
              <p className="text-white/25 text-[10px] uppercase tracking-widest">Seated</p>
              {seatedMatches.map(g => {
                const t = seating.tables.find(x => x.id === g.tableId)
                return (
                  <button key={g.id} onClick={() => goToTable(g.tableId)}
                    className="w-full flex items-center justify-between gap-2 px-2 py-1.5 rounded-lg text-left transition hover:bg-white/5"
                    style={{ border: "1px solid rgba(201,169,110,0.2)" }}>
                    <span className="text-white/70 text-xs truncate">{g.name}</span>
                    <span className="text-[#c9a96e] text-[10px] flex-shrink-0">📍 {t?.label || "?"} →</span>
                  </button>
                )
              })}
            </div>
          )}

          <p className="text-white/25 text-[10px] uppercase tracking-widest mb-2">
            Unassigned ({filteredUnassigned.length})
          </p>
          <div className="flex-1 overflow-y-auto space-y-1.5 pr-1" onPointerUp={() => setHoverTableId(null)}>
            {filteredUnassigned.map(g => (
              <GuestChip key={g.id} guest={g} onRemove={() => removeGuest(g.id)} onCycleSide={() => cycleSide(g.id)}
                onDragEnd={(point) => {
                  const target = hitTestTable(point)
                  if (target) assignGuest(g.id, target)
                  setHoverTableId(null)
                }}
                onDragMove={(point) => setHoverTableId(hitTestTable(point))}
                showRemove />
            ))}
            {filteredUnassigned.length === 0 && <p className="text-white/15 text-xs text-center py-4">No unassigned guests</p>}
          </div>

          {addingGuest ? (
            <div className="mt-2 pt-2 border-t border-white/5 space-y-1.5">
              <input value={newGuest.name} onChange={e => setNewGuest(p => ({ ...p, name: e.target.value }))}
                placeholder="Guest name" autoFocus
                className="w-full bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-white text-xs focus:outline-none focus:border-[#c9a96e]" />
              <div className="flex gap-1.5">
                <input type="number" min={1} value={newGuest.persons}
                  onChange={e => setNewGuest(p => ({ ...p, persons: e.target.value }))}
                  className="w-16 bg-white/5 border border-white/10 rounded-lg px-2 py-1.5 text-white text-xs focus:outline-none focus:border-[#c9a96e]" />
                <button onClick={addGuestManually} className="flex-1 text-xs rounded-lg" style={{ background: "rgba(201,169,110,0.15)", color: GOLD }}>Add</button>
                <button onClick={() => setAddingGuest(false)} className="px-2 text-xs text-white/30">✕</button>
              </div>
            </div>
          ) : (
            <button onClick={() => setAddingGuest(true)}
              className="mt-2 text-xs py-2 rounded-lg border border-white/10 text-white/50 hover:border-white/20 transition">
              + Add Guest Manually
            </button>
          )}
        </div>
        </div>
      </div>

      {onClose && (
        <div className="flex justify-end mt-4">
          <button onClick={onClose} className="text-xs text-white/30 hover:text-white/60 transition">Close</button>
        </div>
      )}

      {/* Print-only view */}
      <div className="hidden print:block">
        <h1 className="text-xl font-bold mb-4">{title}</h1>
        {seating.tables.map(t => (
          <div key={t.id} className="mb-3">
            <p className="font-semibold">{t.label} ({tableFill(t, seating.guests)}/{t.capacity})</p>
            <ul className="text-sm pl-4 list-disc">
              {seating.guests.filter(g => g.tableId === t.id).map(g => <li key={g.id}>{g.name} ({g.persons})</li>)}
            </ul>
          </div>
        ))}
      </div>
    </div>
  )
}

// framer-motion's PanInfo.point is page-relative (event.pageX/pageY), but table hit-testing
// uses getBoundingClientRect() which is viewport-relative — read the raw event's clientX/clientY
// instead so dragging still works correctly when the page itself is scrolled.
function clientPoint(e) {
  if (e.touches?.length) return { x: e.touches[0].clientX, y: e.touches[0].clientY }
  if (e.changedTouches?.length) return { x: e.changedTouches[0].clientX, y: e.changedTouches[0].clientY }
  return { x: e.clientX, y: e.clientY }
}

function GuestChip({ guest, onRemove, onCycleSide, onDragEnd, onDragMove, small, showRemove }) {
  return (
    <motion.div
      drag dragSnapToOrigin dragMomentum={false}
      onDrag={(e) => onDragMove?.(clientPoint(e))}
      onDragEnd={(e) => onDragEnd?.(clientPoint(e))}
      whileDrag={{ zIndex: 60, scale: 1.05 }}
      className="flex items-center gap-1.5 rounded-full select-none cursor-grab active:cursor-grabbing"
      style={{
        background: "rgba(255,255,255,0.05)",
        border: `1px solid ${SIDE_COLOR[guest.side] || GOLD}55`,
        padding: small ? "2px 8px" : "6px 10px",
        fontSize: small ? "10px" : "12px",
      }}>
      <button onClick={(e) => { e.stopPropagation(); onCycleSide?.() }}
        className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: SIDE_COLOR[guest.side] || GOLD }} title="Click to change side" />
      <span className="text-white/80 truncate" style={{ maxWidth: small ? 90 : 140 }}>{guest.name}</span>
      {guest.persons > 1 && <span className="text-white/30 flex-shrink-0">×{guest.persons}</span>}
      {showRemove && (
        <button onClick={(e) => { e.stopPropagation(); onRemove?.() }} className="text-white/20 hover:text-red-400 flex-shrink-0 ml-0.5">✕</button>
      )}
    </motion.div>
  )
}

// ── Seat dot (a single chair around a table's perimeter) ───────────────────
function SeatDot({ guest, x, y, showNames, isOpen, onToggle, onRemove, onCycleSide, onDragEnd, onDragMove }) {
  if (!guest) {
    return (
      <div className="absolute rounded-full border border-dashed border-white/15 pointer-events-none"
        style={{ left: x, top: y, width: SEAT, height: SEAT }} />
    )
  }
  const color = SIDE_COLOR[guest.side] || GOLD
  const initials = guest.name.trim().split(/\s+/).filter(Boolean).map(p => p[0]).slice(0, 2).join("").toUpperCase() || "?"
  return (
    <motion.div
      drag dragSnapToOrigin dragMomentum={false}
      onDrag={(e) => onDragMove?.(clientPoint(e))}
      onDragEnd={(e) => onDragEnd?.(clientPoint(e))}
      whileDrag={{ zIndex: 60, scale: 1.3 }}
      onTap={(e) => { e.stopPropagation(); onToggle?.() }}
      className="absolute rounded-full flex items-center justify-center cursor-grab active:cursor-grabbing select-none"
      style={{ left: x, top: y, width: SEAT, height: SEAT, background: `${color}33`, border: `1.5px solid ${color}` }}
      title={guest.name}>
      <span style={{ fontSize: 9, color }} className="font-semibold">{initials}</span>
      {guest.persons > 1 && (
        <span className="absolute -top-1.5 -right-1.5 text-[8px] leading-none rounded-full px-1 py-0.5 bg-black/70 text-white/70">+{guest.persons - 1}</span>
      )}
      {showNames && (
        <span className="absolute top-full mt-1 left-1/2 -translate-x-1/2 text-[9px] text-white/50 whitespace-nowrap">{guest.name.split(" ")[0]}</span>
      )}
      {isOpen && (
        <div className="absolute z-50 top-full mt-5 left-1/2 -translate-x-1/2 w-40 rounded-xl p-2 space-y-1.5"
          style={{ background: "#1a1510", border: `1px solid ${color}55` }}
          onPointerDown={e => e.stopPropagation()}>
          <p className="text-white text-xs truncate px-0.5">{guest.name}</p>
          <p className="text-white/30 text-[10px] px-0.5">{guest.persons} {guest.persons > 1 ? "people" : "person"}</p>
          <div className="flex gap-1">
            <button onClick={(e) => { e.stopPropagation(); onCycleSide?.() }}
              className="flex-1 text-[10px] py-1 rounded-lg" style={{ background: `${color}22`, color }}>
              {SIDE_LABEL[guest.side] || "Mixed"}
            </button>
            <button onClick={(e) => { e.stopPropagation(); onRemove?.() }}
              className="flex-1 text-[10px] py-1 rounded-lg text-red-400 border border-red-400/30">
              Remove
            </button>
          </div>
        </div>
      )}
    </motion.div>
  )
}
