import { useState, useEffect, useRef } from "react"
import { collection, getDocs, getDoc, orderBy, query, updateDoc, doc, deleteDoc, where, addDoc, serverTimestamp } from "firebase/firestore"
import { db, auth as ownerAuth } from "../firebase"
import { signOut } from "firebase/auth"
import { motion, AnimatePresence } from "framer-motion"
import SeatingPanel from "../components/SeatingPanel"
import QRCode from "qrcode"
import DarkSelect from "../components/DarkSelect"
import { fetchRsvpsForWedding } from "../lib/rsvps"

// Shared by every "Invitation is LIVE!" panel's QR buttons (wedding, birthday,
// occasion) — generates a QR PNG for any link and triggers a download, e.g.
// for a planner to print on thank-you cards next to the memory wall link.
async function downloadQrFor(url, filename) {
  const dataUrl = await QRCode.toDataURL(url, { width: 600, margin: 2, color: { dark: "#0c0b09", light: "#ffffff" } })
  const a = document.createElement("a")
  a.href = dataUrl
  a.download = filename
  a.click()
}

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

// Order.jsx's time fields now use <input type="time">, which stores 24h "HH:MM" —
// convert to a 12h "h:mm AM/PM" string for display on the invitation. Older orders
// stored a free-text string like "6:00 PM" directly; those don't match and pass through.
function formatTime12(t) {
  const m = /^(\d{1,2}):(\d{2})$/.exec(t || "")
  if (!m) return t || ""
  let h = parseInt(m[1], 10)
  const ampm = h >= 12 ? "PM" : "AM"
  h = h % 12 || 12
  return `${h}:${m[2]} ${ampm}`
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

function OrderEditSection({ order, onSave }) {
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

function BuildInvitationModal({ order }) {
  const pkg = (order.package || "gold").toLowerCase()
  const tier = pkg.includes("gold") ? "gold" : pkg.includes("silver") ? "silver" : "bronze"

  const [slug, setSlug] = useState(order.slug || `${order.groomName?.toLowerCase()}-${order.brideName?.toLowerCase()}`.replace(/\s/g, ""))
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [photos, setPhotos] = useState([])
  const [uploading, setUploading] = useState(false)
  const [loading, setLoading] = useState(true)
  const [draftSaving, setDraftSaving] = useState(false)
  const [draftSaved,  setDraftSaved]  = useState(false)
  const fileInputRef = useRef(null)
  const savedDocIdRef = useRef(null) // tracks the actual Firestore doc ID (may differ from slug state)
  const [extraData, setExtraData] = useState({
    groomAr: order.groomAr || "", brideAr: order.brideAr || "",
    messageEn: order.messageEn || "Together with their families",
    messageAr: order.messageAr || "معاً مع عائلتيهما",
    venue: order.venue || `${order.ceremonyPlace}, ${order.city}`,
    venueAr: order.venueAr || "",
    parentsEn: order.parentsEn || "", parentsAr: order.parentsAr || "",
    quote: order.quote || "We love because he first loved us.",
    quoteAr: order.quoteAr || "نحن نحب لأنه هو أحبنا أولاً",
    quoteRef: order.quoteRef || "1 John 4:19",
    quoteRefAr: order.quoteRefAr || "",
    hideQuote: false,
    hideQuoteRef: false,
    ceremonyPlaceAr: order.ceremonyPlaceAr || "",
    partyPlaceAr: order.partyPlaceAr || "",
    ceremonyMapUrl: "",
    partyMapUrl: "",
    music: order.music || "",
    musicStart: order.musicStart ? Number(order.musicStart) : null,
    musicEnd: order.musicEnd ? Number(order.musicEnd) : null,
    video: order.video || "",
    videoStart: order.videoStart ? Number(order.videoStart) : null,
    videoEnd: order.videoEnd ? Number(order.videoEnd) : null,
    muteVideo: false,
    rsvpDeadline: order.rsvpDeadline || "",
    registryWishMoneyAcc: order.registryWishMoneyAcc || "",
    registryWishMoneyPhone: order.registryWishMoneyPhone || "",
    registryLink1: order.registryLink1 || "",
    registryLink2: order.registryLink2 || "",
    registryBeneficiary: order.registryBeneficiary || "",
    registryIban: order.registryIban || "",
    registryBic: order.registryBic || "",
    registrySubtitle: order.registrySubtitle || "",
    registryAfterRsvp: false,
    accentColor: order.accentColor || "",
    fontColor: order.fontColor || "",
    bgColor: order.bgColor || "",
    hideHouses: false,
    groomHouseName: "", groomHouseNameAr: "", groomHouseMap: "",
    brideHouseName: "", brideHouseNameAr: "", brideHouseMap: "",
    hideCeremony: false,
    hideTimeline: false,
    askEventAttendance: false,
    tl0: formatTime12(order.tl0) || "5:00 PM",    tl0loc: order.tl0loc || "",    tl0locAr: order.tl0locAr || "",
    tl1: formatTime12(order.tl1) || "7:00 PM",    tl1loc: order.tl1loc || "",    tl1locAr: order.tl1locAr || "",
    tl2: formatTime12(order.tl2) || "9:00 PM",    tl2loc: order.tl2loc || "",    tl2locAr: order.tl2locAr || "",
    tl3: formatTime12(order.tl3) || "11:00 PM",   tl3loc: order.tl3loc || "",    tl3locAr: order.tl3locAr || "",
    dressCode: order.dressCode || "",
    transport: order.transport || "",
    accommodation: order.accommodation || "",
    namesFont: "serif",
    heroSubtextSize: "sm",
    heroSubtextBold: false,
    noteEn: order.noteEn || "",
    noteAr: order.noteAr || "",
    memoriesEnabled: false,
    hideEmojis: false,
    christmasVibes: false,
    hideParentsLabel: false,
    envelopeColor: "black",
    addToCalendarEnabled: false,
    scratchRevealEnabled: false,
    surpriseMessage: order.surpriseMessage || "",
    surpriseMessageAr: order.surpriseMessageAr || "",
    candlesEnabled: false,
  })

  const update = (k, v) => setExtraData(p => ({ ...p, [k]: v }))

  useEffect(() => {
    const loadExisting = async () => {
      try {
        const { getDocs, getDoc, query, collection: col, where, doc: firestoreDoc } = await import("firebase/firestore")

        // Always query by orderId — reliable even if slug was changed
        let d = null, docId = null
        const q = query(col(db, "invitations"), where("orderId", "==", order.id))
        const qSnap = await getDocs(q)
        if (!qSnap.empty) {
          // If a duplicate doc ever exists for this order, always use the most recently saved one
          const freshest = qSnap.docs.slice().sort((a, b) => (b.data().updatedAt?.toMillis?.() || 0) - (a.data().updatedAt?.toMillis?.() || 0))[0]
          docId = freshest.id
          d = freshest.data()
          savedDocIdRef.current = docId
          setSlug(docId) // restore the real slug
        } else {
          // Fallback: try current slug directly (legacy / first-time load)
          const snap = await getDoc(firestoreDoc(db, "invitations", slug))
          if (snap.exists()) { d = snap.data(); docId = slug; savedDocIdRef.current = slug }
        }

        if (d) {
          setExtraData({
            groomAr: d.groomAr || "",
            brideAr: d.brideAr || "",
            messageEn: d.message || "Together with their families",
            messageAr: d.messageAr || "معاً مع عائلتيهما",
            venue: d.venue ?? `${order.ceremonyPlace}, ${order.city}`,
            venueAr: d.venueAr || "",
            parentsEn: (d.parents || []).join("\n"),
            parentsAr: (d.parentsAr || []).join("\n"),
            quote: d.quote || "We love because he first loved us.",
            quoteAr: d.quoteAr || "نحن نحب لأنه هو أحبنا أولاً",
            quoteRef: d.quoteRef ?? "1 John 4:19",
            quoteRefAr: d.quoteRefAr ?? "",
            hideQuote: d.hideQuote ?? false,
            hideQuoteRef: d.hideQuoteRef ?? false,
            ceremonyPlaceAr: d.venues?.[0]?.placeAr || "",
            partyPlaceAr: d.venues?.[1]?.placeAr || "",
            ceremonyMapUrl: d.venues?.[0]?.map || "",
            partyMapUrl: d.venues?.[1]?.map || "",
            music: d.music || "",
            musicStart: d.musicStart ?? null,
            musicEnd: d.musicEnd ?? null,
            video: d.video || "",
            videoStart: d.videoStart ?? null,
            videoEnd: d.videoEnd ?? null,
            muteVideo: d.muteVideo ?? false,
            rsvpDeadline: d.rsvpDeadline || "",
            registryWishMoneyAcc: d.registry?.find(r => r.name === "Wish Money" || r.name === "Whish Money")?.acc || "",
            registryWishMoneyPhone: d.registry?.find(r => r.name === "Wish Money" || r.name === "Whish Money")?.phone || "",
            registryLink1: d.registry?.find(r => r.name === "Wish Money" || r.name === "Whish Money")?.link || "",
            registryLink2: d.registry?.find(r => r.name === "Gift Registry")?.link || "",
            registryBeneficiary: d.registry?.find(r => r.name === "Bank Transfer")?.beneficiary || "",
            registryIban: d.registry?.find(r => r.name === "Bank Transfer")?.iban || d.registry?.find(r => r.name === "Bank Transfer")?.desc?.replace("iban: ", "") || "",
            registryBic: d.registry?.find(r => r.name === "Bank Transfer")?.bic || "",
            registrySubtitle: d.registrySubtitle || "",
            registryAfterRsvp: d.registryAfterRsvp ?? false,
            accentColor: d.accentColor || "",
            fontColor: d.fontColor || "",
            bgColor: d.bgColor || "",
            hideHouses: d.hideHouses ?? false,
            groomHouseName: d.houses?.groom?.name || "", groomHouseNameAr: d.houses?.groom?.nameAr || "", groomHouseMap: d.houses?.groom?.map || "",
            brideHouseName: d.houses?.bride?.name || "", brideHouseNameAr: d.houses?.bride?.nameAr || "", brideHouseMap: d.houses?.bride?.map || "",
            hideCeremony: d.hideCeremony ?? false,
            hideTimeline: d.hideTimeline ?? false,
            askEventAttendance: d.askEventAttendance ?? false,
            tl0: d.timeline?.[0]?.time || "5:00 PM",    tl0loc: d.timeline?.[0]?.location || "",    tl0locAr: d.timeline?.[0]?.locationAr || "",
            tl1: d.timeline?.[1]?.time || "7:00 PM",    tl1loc: d.timeline?.[1]?.location || "",    tl1locAr: d.timeline?.[1]?.locationAr || "",
            tl2: d.timeline?.[2]?.time || "9:00 PM",    tl2loc: d.timeline?.[2]?.location || "",    tl2locAr: d.timeline?.[2]?.locationAr || "",
            tl3: d.timeline?.[3]?.time || "11:00 PM",   tl3loc: d.timeline?.[3]?.location || "",    tl3locAr: d.timeline?.[3]?.locationAr || "",
            dressCode: d.dressCode || "",
            transport: d.transport || "",
            accommodation: d.accommodation || "",
            namesFont: d.namesFont || "serif",
            heroSubtextSize: d.heroSubtextSize || "sm",
            heroSubtextBold: d.heroSubtextBold ?? false,
            noteEn: d.noteEn || "",
            noteAr: d.noteAr || "",
            memoriesEnabled: d.memoriesEnabled ?? false,
            hideEmojis: d.hideEmojis ?? false,
            christmasVibes: d.christmasVibes ?? false,
            hideParentsLabel: d.hideParentsLabel ?? false,
            envelopeColor: d.envelopeColor || "black",
            addToCalendarEnabled: d.addToCalendarEnabled ?? false,
            scratchRevealEnabled: d.scratchRevealEnabled ?? false,
            surpriseMessage: d.surpriseMessage || "",
            surpriseMessageAr: d.surpriseMessageAr || "",
            candlesEnabled: d.candlesEnabled ?? false,
          })
          if (d.photos?.length) setPhotos(d.photos)
          setSaved(true)
        }
      } catch (e) { /* no existing invitation */ }
      setLoading(false)
    }
    loadExisting()
  }, [])

  if (loading) return (
    <div className="border-t border-white/5 p-5">
      <p className="text-white/20 text-xs text-center animate-pulse">Loading...</p>
    </div>
  )

  const handlePhotoUpload = async (files) => {
    if (!files.length) return
    setUploading(true)
    try {
      const apiKey = import.meta.env.VITE_IMGBB_KEY
      const urls = await Promise.all(
        Array.from(files).slice(0, (tier === "bronze" ? 3 : 9) - photos.length).map(async (file) => {
          const formData = new FormData()
          formData.append("image", file)
          const res = await fetch(`https://api.imgbb.com/1/upload?key=${apiKey}`, {
            method: "POST",
            body: formData,
          })
          const data = await res.json()
          if (!data.success) throw new Error(data.error?.message || "Upload failed")
          return data.data.url
        })
      )
      setPhotos(prev => [...prev, ...urls].slice(0, 9))
    } catch (e) {
      alert("Upload error: " + e.message)
    }
    setUploading(false)
  }


  const handleSaveDraft = async () => {
    if (!slug) return alert("Please enter an Invitation URL Slug first")
    setDraftSaving(true)
    try {
      const { setDoc, doc: firestoreDoc } = await import("firebase/firestore")
      const draftData = {
        groom: order.groomName,
        bride: order.brideName,
        groomAr: extraData.groomAr || order.groomName,
        brideAr: extraData.brideAr || order.brideName,
        message: extraData.messageEn,
        messageAr: extraData.messageAr,
        date: order.weddingDate + "T18:00:00",
        template: order.template,
        venue: extraData.venue,
        venueAr: extraData.venueAr || "",
        quote: extraData.quote,
        quoteAr: extraData.quoteAr,
        quoteRef: extraData.quoteRef,
    quoteRefAr: extraData.quoteRefAr,
        quoteRefAr: extraData.quoteRefAr,
        hideQuote: extraData.hideQuote ?? false,
        hideQuoteRef: extraData.hideQuoteRef ?? false,
        music: extraData.music,
        musicStart: extraData.musicStart ?? null,
        musicEnd: extraData.musicEnd ?? null,
        video: extraData.video || "",
        videoStart: extraData.videoStart ?? null,
        videoEnd: extraData.videoEnd ?? null,
        muteVideo: extraData.muteVideo ?? false,
        rsvpDeadline: extraData.rsvpDeadline || "",
        parents: extraData.parentsEn ? extraData.parentsEn.split("\n") : [],
        parentsAr: extraData.parentsAr ? extraData.parentsAr.split("\n") : [],
        venues: [
          { label: "Wedding Ceremony", labelAr: "مراسم الزواج", time: formatTime12(order.ceremonyTime), place: order.ceremonyPlace, placeAr: extraData.ceremonyPlaceAr || "", location: order.city, locationAr: extraData.venueAr || "", map: extraData.ceremonyMapUrl || null },
          { label: "Wedding Party", labelAr: "حفل الزفاف", time: formatTime12(order.partyTime), place: order.partyPlace, placeAr: extraData.partyPlaceAr || "", location: order.city, locationAr: extraData.venueAr || "", map: extraData.partyMapUrl || null },
        ],
        registry: [
          ...(extraData.registryWishMoneyAcc || extraData.registryWishMoneyPhone || extraData.registryLink1 ? [{ name: "Whish Money", icon: "💳", acc: extraData.registryWishMoneyAcc || null, phone: extraData.registryWishMoneyPhone || null, link: extraData.registryLink1 || null, color: "#c9a96e" }] : []),
          ...(extraData.registryLink2 ? [{ name: "Gift Registry", icon: "🎁", desc: "Browse our gift registry", descAr: "تصفح قائمة هداياي", link: extraData.registryLink2, color: "#c9a96e" }] : []),
          ...(extraData.registryIban ? [{ name: "Bank Transfer", icon: "🏦", beneficiary: extraData.registryBeneficiary || null, iban: extraData.registryIban, bic: extraData.registryBic || null, link: null, color: "#c9a96e" }] : []),
        ],
        timeline: [
          { time: extraData.tl0, label: "Ceremony",          labelAr: "مراسم الزواج",     icon: "💒", location: extraData.tl0loc, locationAr: extraData.tl0locAr || extraData.tl0loc, desc: extraData.tl0loc || "Join us as we say our vows" },
          { time: extraData.tl1, label: "Welcome Drink",     labelAr: "مشروب الترحيب",   icon: "🥂", location: extraData.tl1loc, locationAr: extraData.tl1locAr || extraData.tl1loc, desc: extraData.tl1loc || "Celebrate with drinks & canapés" },
          { time: extraData.tl2, label: "Wedding Celebration", labelAr: "احتفال الزفاف", icon: "🎉", location: extraData.tl2loc, locationAr: extraData.tl2locAr || extraData.tl2loc, desc: extraData.tl2loc || "Join us for dinner and celebration" },
          { time: extraData.tl3, label: "After Party",       labelAr: "سهرة راقصة",       icon: "🥳", location: extraData.tl3loc, locationAr: extraData.tl3locAr || extraData.tl3loc, desc: extraData.tl3loc || "Dance the night away with us" },
        ],
        dressCode: extraData.dressCode || "",
        transport: extraData.transport || "",
        accommodation: extraData.accommodation || "",
        namesFont: extraData.namesFont || "serif",
        heroSubtextSize: extraData.heroSubtextSize || "sm",
        heroSubtextBold: extraData.heroSubtextBold ?? false,
        noteEn: extraData.noteEn || "",
        noteAr: extraData.noteAr || "",
        memoriesEnabled: extraData.memoriesEnabled ?? false,
        hideEmojis: extraData.hideEmojis ?? false,
        christmasVibes: extraData.christmasVibes ?? false,
        hideParentsLabel: extraData.hideParentsLabel ?? false,
        envelopeColor: extraData.envelopeColor || "black",
        registrySubtitle: extraData.registrySubtitle || "",
        registryAfterRsvp: extraData.registryAfterRsvp ?? false,
        accentColor: extraData.accentColor || "",
        fontColor: extraData.fontColor || "",
        bgColor: extraData.bgColor || "",
        hideHouses: extraData.hideHouses ?? false,
        houses: {
          groom: { name: extraData.groomHouseName || "", nameAr: extraData.groomHouseNameAr || "", map: extraData.groomHouseMap || "" },
          bride: { name: extraData.brideHouseName || "", nameAr: extraData.brideHouseNameAr || "", map: extraData.brideHouseMap || "" },
        },
        hideCeremony: extraData.hideCeremony ?? false,
        hideTimeline: extraData.hideTimeline ?? false,
        askEventAttendance: extraData.askEventAttendance ?? false,
        addToCalendarEnabled: extraData.addToCalendarEnabled ?? false,
        scratchRevealEnabled: extraData.scratchRevealEnabled ?? false,
        surpriseMessage: extraData.surpriseMessage || "",
        surpriseMessageAr: extraData.surpriseMessageAr || "",
        candlesEnabled: extraData.candlesEnabled ?? false,
        orderId: order.id,
        package: order.package,
        _draft: true,
        updatedAt: new Date(),
        ...(photos.length > 0 && { photos }),
      }
      await setDoc(firestoreDoc(db, "invitations", slug), draftData, { merge: true })
      // If slug changed, delete the old doc so it doesn't shadow the new one on reload
      if (savedDocIdRef.current && savedDocIdRef.current !== slug) {
        const { deleteDoc } = await import("firebase/firestore")
        await deleteDoc(firestoreDoc(db, "invitations", savedDocIdRef.current)).catch(() => {})
      }
      savedDocIdRef.current = slug
      // Persist the slug back to the order so it reloads correctly
      await updateDoc(firestoreDoc(db, "orders", order.id), { slug })
      setDraftSaved(true)
      setTimeout(() => setDraftSaved(false), 3000)
    } catch (e) {
      alert("Save draft error: " + e.message)
    }
    setDraftSaving(false)
  }

  const handleBuild = async () => {
    setSaving(true)
    try {
      const { setDoc, doc } = await import("firebase/firestore")
      const invitationData = {
        groom: order.groomName,
        bride: order.brideName,
        groomAr: extraData.groomAr || order.groomName,
        brideAr: extraData.brideAr || order.brideName,
        message: extraData.messageEn,
        messageAr: extraData.messageAr,
        date: order.weddingDate + "T18:00:00",
        template: order.template,
        venue: extraData.venue,
        venueAr: extraData.venueAr || "",
        quote: extraData.quote,
        quoteAr: extraData.quoteAr,
        quoteRef: extraData.quoteRef,
    quoteRefAr: extraData.quoteRefAr,
        quoteRefAr: extraData.quoteRefAr,
        hideQuote: extraData.hideQuote ?? false,
        hideQuoteRef: extraData.hideQuoteRef ?? false,
        music: extraData.music,
        musicStart: extraData.musicStart ?? null,
        musicEnd: extraData.musicEnd ?? null,
        video: extraData.video || "",
        videoStart: extraData.videoStart ?? null,
        videoEnd: extraData.videoEnd ?? null,
        muteVideo: extraData.muteVideo ?? false,
        rsvpDeadline: extraData.rsvpDeadline || "",
        parents: extraData.parentsEn ? extraData.parentsEn.split("\n") : [],
        parentsAr: extraData.parentsAr ? extraData.parentsAr.split("\n") : [],
        venues: [
          { label: "Wedding Ceremony", labelAr: "مراسم الزواج", time: formatTime12(order.ceremonyTime), place: order.ceremonyPlace, placeAr: extraData.ceremonyPlaceAr || "", location: order.city, locationAr: extraData.venueAr || "", map: extraData.ceremonyMapUrl || null },
          { label: "Wedding Party", labelAr: "حفل الزفاف", time: formatTime12(order.partyTime), place: order.partyPlace, placeAr: extraData.partyPlaceAr || "", location: order.city, locationAr: extraData.venueAr || "", map: extraData.partyMapUrl || null },
        ],
        registry: [
          ...(extraData.registryWishMoneyAcc || extraData.registryWishMoneyPhone || extraData.registryLink1 ? [{ name: "Whish Money", icon: "💳", acc: extraData.registryWishMoneyAcc || null, phone: extraData.registryWishMoneyPhone || null, link: extraData.registryLink1 || null, color: "#c9a96e" }] : []),
          ...(extraData.registryLink2 ? [{ name: "Gift Registry", icon: "🎁", desc: "Browse our gift registry", descAr: "تصفح قائمة هداياي", link: extraData.registryLink2, color: "#c9a96e" }] : []),
          ...(extraData.registryIban ? [{ name: "Bank Transfer", icon: "🏦", beneficiary: extraData.registryBeneficiary || null, iban: extraData.registryIban, bic: extraData.registryBic || null, link: null, color: "#c9a96e" }] : []),
        ],
        timeline: [
          { time: extraData.tl0, label: "Ceremony",          labelAr: "مراسم الزواج",     icon: "💒", location: extraData.tl0loc, locationAr: extraData.tl0locAr || extraData.tl0loc, desc: extraData.tl0loc || "Join us as we say our vows" },
          { time: extraData.tl1, label: "Welcome Drink",     labelAr: "مشروب الترحيب",   icon: "🥂", location: extraData.tl1loc, locationAr: extraData.tl1locAr || extraData.tl1loc, desc: extraData.tl1loc || "Celebrate with drinks & canapés" },
          { time: extraData.tl2, label: "Wedding Celebration", labelAr: "احتفال الزفاف", icon: "🎉", location: extraData.tl2loc, locationAr: extraData.tl2locAr || extraData.tl2loc, desc: extraData.tl2loc || "Join us for dinner and celebration" },
          { time: extraData.tl3, label: "After Party",       labelAr: "سهرة راقصة",       icon: "🥳", location: extraData.tl3loc, locationAr: extraData.tl3locAr || extraData.tl3loc, desc: extraData.tl3loc || "Dance the night away with us" },
        ],
        dressCode: extraData.dressCode || "",
        transport: extraData.transport || "",
        accommodation: extraData.accommodation || "",
        namesFont: extraData.namesFont || "serif",
        heroSubtextSize: extraData.heroSubtextSize || "sm",
        heroSubtextBold: extraData.heroSubtextBold ?? false,
        noteEn: extraData.noteEn || "",
        noteAr: extraData.noteAr || "",
        memoriesEnabled: extraData.memoriesEnabled ?? false,
        hideEmojis: extraData.hideEmojis ?? false,
        christmasVibes: extraData.christmasVibes ?? false,
        hideParentsLabel: extraData.hideParentsLabel ?? false,
        envelopeColor: extraData.envelopeColor || "black",
        registrySubtitle: extraData.registrySubtitle || "",
        registryAfterRsvp: extraData.registryAfterRsvp ?? false,
        accentColor: extraData.accentColor || "",
        fontColor: extraData.fontColor || "",
        bgColor: extraData.bgColor || "",
        hideHouses: extraData.hideHouses ?? false,
        houses: {
          groom: { name: extraData.groomHouseName || "", nameAr: extraData.groomHouseNameAr || "", map: extraData.groomHouseMap || "" },
          bride: { name: extraData.brideHouseName || "", nameAr: extraData.brideHouseNameAr || "", map: extraData.brideHouseMap || "" },
        },
        hideCeremony: extraData.hideCeremony ?? false,
        hideTimeline: extraData.hideTimeline ?? false,
        askEventAttendance: extraData.askEventAttendance ?? false,
        addToCalendarEnabled: extraData.addToCalendarEnabled ?? false,
        scratchRevealEnabled: extraData.scratchRevealEnabled ?? false,
        surpriseMessage: extraData.surpriseMessage || "",
        surpriseMessageAr: extraData.surpriseMessageAr || "",
        candlesEnabled: extraData.candlesEnabled ?? false,
        slug,
        createdAt: new Date(),
        updatedAt: new Date(),
        orderId: order.id,
        package: order.package,
        ...(photos.length > 0 && { photos }),
      }
      await setDoc(doc(db, "invitations", slug), invitationData, { merge: true })
      // If slug changed, delete the old doc so it doesn't shadow the new one on reload
      if (savedDocIdRef.current && savedDocIdRef.current !== slug) {
        const { deleteDoc } = await import("firebase/firestore")
        await deleteDoc(doc(db, "invitations", savedDocIdRef.current)).catch(() => {})
      }
      savedDocIdRef.current = slug
      // Auto-mark order as delivered
      await updateDoc(doc(db, "orders", order.id), { status: "delivered" })
      setSaved(true)
    } catch (e) {
      alert("Error: " + e.message)
    }
    setSaving(false)
  }

  const liveUrl = `https://www.lumivite.net/i/${slug}`
  const previewUrl = `https://www.lumivite.net/api/preview/${slug}`
  const dashboardUrl = `https://www.lumivite.net/dashboard/${slug}`

  return (
    <div className="border-t border-white/5 p-5">
      <div className="flex items-center justify-between mb-4">
        <p className="text-[#c9a96e] text-xs uppercase tracking-widest font-semibold">🛠️ Build Invitation</p>
        <button onClick={handleSaveDraft} disabled={draftSaving}
          className="text-xs px-4 py-1.5 rounded-full font-medium transition disabled:opacity-50"
          style={{ background: draftSaved ? "rgba(74,222,128,0.15)" : "rgba(201,169,110,0.12)", border: `1px solid ${draftSaved ? "rgba(74,222,128,0.4)" : "rgba(201,169,110,0.35)"}`, color: draftSaved ? "#4ade80" : "#c9a96e" }}>
          {draftSaving ? "Saving…" : draftSaved ? "✓ Saved" : "💾 Save Draft"}
        </button>
      </div>

      {saved ? (
        <div className="bg-[#4ade80]/10 border border-[#4ade80]/20 rounded-xl p-4">
          <div className="flex items-center justify-between mb-3">
            <p className="text-[#4ade80] font-medium">✅ Invitation is LIVE!</p>
            <button onClick={() => setSaved(false)}
              className="text-xs px-3 py-1 rounded-lg border border-white/10 text-white/40 hover:text-white hover:border-white/30 transition">
              ✏️ Edit
            </button>
          </div>
          <div className="space-y-2 mb-3">
            <div>
              <p className="text-white/30 text-xs mb-1">💌 Invitation Link (share with guests)</p>
              <a href={liveUrl} target="_blank" rel="noopener noreferrer"
                className="text-[#c9a96e] text-xs underline break-all">{liveUrl}</a>
            </div>
            <div>
              <p className="text-white/30 text-xs mb-1">📊 RSVP Dashboard (for the couple)</p>
              <a href={dashboardUrl} target="_blank" rel="noopener noreferrer"
                className="text-[#c9a96e] text-xs underline break-all">{dashboardUrl}</a>
            </div>
            {extraData.memoriesEnabled && (
              <div>
                <p className="text-white/30 text-xs mb-1">📸 Memory Wall — Upload (QR / share with guests on the day)</p>
                <a href={`https://www.lumivite.net/memories/${slug}`} target="_blank" rel="noopener noreferrer"
                  className="text-[#c9a96e] text-xs underline break-all">https://www.lumivite.net/memories/{slug}</a>
              </div>
            )}
            {extraData.memoriesEnabled && (
              <div>
                <p className="text-white/30 text-xs mb-1">👀 Memory Wall — View (private, send to the couple)</p>
                <a href={`https://www.lumivite.net/memories/${slug}/view`} target="_blank" rel="noopener noreferrer"
                  className="text-[#c9a96e] text-xs underline break-all">https://www.lumivite.net/memories/{slug}/view</a>
              </div>
            )}
            <div>
              <p className="text-white/30 text-xs mb-1">🪑 Seating Link (let the couple or planner build it themselves)</p>
              <a href={`https://www.lumivite.net/seating/${slug}`} target="_blank" rel="noopener noreferrer"
                className="text-[#c9a96e] text-xs underline break-all">https://www.lumivite.net/seating/{slug}</a>
            </div>
          </div>
          <div className="flex gap-2 justify-center flex-wrap">
            <button onClick={() => navigator.clipboard.writeText(liveUrl).then(() => alert("Invitation link copied!"))}
              className="text-xs px-3 py-2 rounded-xl border border-white/10 text-white/50 hover:border-[#c9a96e] hover:text-[#c9a96e] transition">
              📋 Copy Invitation
            </button>
            <button onClick={() => navigator.clipboard.writeText(dashboardUrl).then(() => alert("Dashboard link copied!"))}
              className="text-xs px-3 py-2 rounded-xl border border-white/10 text-white/50 hover:border-[#c9a96e] hover:text-[#c9a96e] transition">
              📊 Copy Dashboard
            </button>
            {extraData.memoriesEnabled && (
              <button onClick={() => navigator.clipboard.writeText(`https://www.lumivite.net/memories/${slug}`).then(() => alert("Memory wall upload link copied!"))}
                className="text-xs px-3 py-2 rounded-xl border border-white/10 text-white/50 hover:border-[#c9a96e] hover:text-[#c9a96e] transition">
                📸 Copy Upload Link
              </button>
            )}
            {extraData.memoriesEnabled && (
              <button onClick={() => downloadQrFor(`https://www.lumivite.net/memories/${slug}`, `memory-wall-qr-${slug}.png`)}
                className="text-xs px-3 py-2 rounded-xl border border-white/10 text-white/50 hover:border-[#c9a96e] hover:text-[#c9a96e] transition">
                📱 Download Memory Wall QR
              </button>
            )}
            {extraData.memoriesEnabled && (
              <button onClick={() => navigator.clipboard.writeText(`https://www.lumivite.net/memories/${slug}/view`).then(() => alert("Memory wall view link (for the couple) copied!"))}
                className="text-xs px-3 py-2 rounded-xl border border-white/10 text-white/50 hover:border-[#c9a96e] hover:text-[#c9a96e] transition">
                👀 Copy View Link
              </button>
            )}
            <button onClick={() => navigator.clipboard.writeText(`https://www.lumivite.net/seating/${slug}`).then(() => alert("Seating link copied!"))}
              className="text-xs px-3 py-2 rounded-xl border border-white/10 text-white/50 hover:border-[#c9a96e] hover:text-[#c9a96e] transition">
              🪑 Copy Seating Link
            </button>
            <a href={`https://wa.me/${order.yourPhone?.replace(/[^0-9]/g,"")}?text=${encodeURIComponent(`Hi ${order.yourName}! 🎉 Your wedding invitation is ready!\n\n💍 ${order.groomName} & ${order.brideName}\n\n📩 Invitation link (share with guests):\n${previewUrl}\n\n📊 Your RSVP dashboard (see who's attending):\n${dashboardUrl}\n\n🤍 Lumivite`)}`}
              target="_blank" rel="noopener noreferrer"
              className="text-xs px-3 py-2 rounded-xl text-black font-medium transition"
              style={{ background: "#25D366" }}>
              💬 Send Both to Client
            </a>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          {/* Package badge */}
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold"
            style={{
              background: tier === "gold" ? "rgba(255,215,0,0.07)" : tier === "silver" ? "rgba(201,169,110,0.07)" : "rgba(205,127,50,0.07)",
              borderColor: tier === "gold" ? "rgba(255,215,0,0.3)" : tier === "silver" ? "rgba(201,169,110,0.3)" : "rgba(205,127,50,0.3)",
              color: tier === "gold" ? "#ffd700" : tier === "silver" ? "#c9a96e" : "#cd7f32",
            }}>
            {tier === "gold" ? "🥇 Gold Package" : tier === "silver" ? "🥈 Silver Package" : "🥉 Bronze Package"}
            <span className="font-normal opacity-60 ml-1">
              {tier === "bronze" ? "· No music · Cover photo only (3 max) · No maps · No registry · No memory wall"
               : tier === "silver" ? "· Music ✓ · Full gallery (9 photos) ✓ · Guest links ✓ · No maps · No registry · No memory wall"
               : "· All features unlocked"}
            </span>
          </div>

          {/* Envelope Color */}
          <div>
            <label className="text-white/30 text-xs mb-1 block">🎬 Envelope Color</label>
            <div className="flex gap-3">
              {[
                { id: "black",  label: "⬛ Black",  desc: "Classic dark" },
                { id: "white",  label: "⬜ White",  desc: "Clean & bright" },
                { id: "creamy", label: "🟡 Creamy", desc: "Warm & elegant" },
                { id: "burgundy", label: "🟥 Burgundy", desc: "Rich & romantic" },
              ].map(opt => (
                <button key={opt.id} type="button"
                  onClick={() => update("envelopeColor", opt.id)}
                  className="flex-1 py-2.5 px-3 rounded-xl border text-xs font-medium transition text-center"
                  style={{
                    borderColor: extraData.envelopeColor === opt.id ? "#c9a96e" : "rgba(255,255,255,0.1)",
                    background: extraData.envelopeColor === opt.id ? "rgba(201,169,110,0.12)" : "rgba(255,255,255,0.03)",
                    color: extraData.envelopeColor === opt.id ? "#c9a96e" : "rgba(255,255,255,0.45)",
                  }}>
                  {opt.label}
                  <span className="block text-white/25 text-xs font-normal mt-0.5">{opt.desc}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Accent Color — overrides the template's default gold/rose/etc. with any color the client wants */}
          <div>
            <label className="text-white/30 text-xs mb-1 block">🎨 Invitation Accent Color (optional — overrides the template default)</label>
            <div className="flex items-center gap-3">
              <input type="color" value={extraData.accentColor || "#c9a96e"} onChange={e => update("accentColor", e.target.value)}
                className="w-10 h-10 rounded-lg border border-white/10 bg-transparent cursor-pointer p-0" />
              <input value={extraData.accentColor} onChange={e => update("accentColor", e.target.value)}
                placeholder="Leave blank for the template's default color"
                className="flex-1 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm font-mono focus:outline-none focus:border-[#c9a96e]" />
              {extraData.accentColor && (
                <button type="button" onClick={() => update("accentColor", "")}
                  className="text-xs px-3 py-2 rounded-lg border border-white/10 text-white/40 hover:text-white/70 hover:border-white/20 transition">
                  Reset
                </button>
              )}
            </div>
            <p className="text-white/25 text-xs mt-1">Pick any color (or paste a hex code) and the whole invitation's accent — headings, borders, buttons, icons — will use it instead of the template's built-in color.</p>
          </div>

          {/* Font Color — a stronger override than Accent Color: recolors literally every piece of text (headings, body copy, RSVP form) to one color */}
          <div>
            <label className="text-white/30 text-xs mb-1 block">✒️ Invitation Font Color (optional — recolors ALL text, including RSVP)</label>
            <div className="flex items-center gap-3">
              <input type="color" value={extraData.fontColor || "#ffffff"} onChange={e => update("fontColor", e.target.value)}
                className="w-10 h-10 rounded-lg border border-white/10 bg-transparent cursor-pointer p-0" />
              <input value={extraData.fontColor} onChange={e => update("fontColor", e.target.value)}
                placeholder="Leave blank for the template's default text color"
                className="flex-1 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm font-mono focus:outline-none focus:border-[#c9a96e]" />
              {extraData.fontColor && (
                <button type="button" onClick={() => update("fontColor", "")}
                  className="text-xs px-3 py-2 rounded-lg border border-white/10 text-white/40 hover:text-white/70 hover:border-white/20 transition">
                  Reset
                </button>
              )}
            </div>
            <p className="text-white/25 text-xs mt-1">Overrides every single text color on the invitation — headings, body text, RSVP labels and buttons — with this one color, including over the Accent Color above. Leave blank unless the client specifically wants a monochrome look.</p>
          </div>

          {/* Background Color — recolors every solid panel/section background (page, cards, RSVP form) to one color */}
          <div>
            <label className="text-white/30 text-xs mb-1 block">🖼️ Invitation Background Color (optional — recolors ALL backgrounds)</label>
            <div className="flex items-center gap-3">
              <input type="color" value={extraData.bgColor || "#0d0a08"} onChange={e => update("bgColor", e.target.value)}
                className="w-10 h-10 rounded-lg border border-white/10 bg-transparent cursor-pointer p-0" />
              <input value={extraData.bgColor} onChange={e => update("bgColor", e.target.value)}
                placeholder="Leave blank for the template's default background"
                className="flex-1 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm font-mono focus:outline-none focus:border-[#c9a96e]" />
              {extraData.bgColor && (
                <button type="button" onClick={() => update("bgColor", "")}
                  className="text-xs px-3 py-2 rounded-lg border border-white/10 text-white/40 hover:text-white/70 hover:border-white/20 transition">
                  Reset
                </button>
              )}
            </div>
            <p className="text-white/25 text-xs mt-1">Overrides every solid background on the invitation — the page, cards, panels, and the RSVP form — with this one color. Pick a Font Color above with good contrast against it, or text can become hard to read.</p>
          </div>

          {/* Slug */}
          <div>
            <label className="text-white/30 text-xs mb-1 block">Invitation URL Slug</label>
            <div className="flex items-center gap-2">
              <span className="text-white/20 text-sm">lumivite.net/i/</span>
              <input value={slug} onChange={e => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, "-"))}
                className="flex-1 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            </div>
          </div>

          {/* Hero Style */}
          <p className="text-white/20 text-xs uppercase tracking-widest pt-1">🎨 Hero Style</p>
          <div>
            <label className="text-white/30 text-xs mb-2 block">Names Font Style</label>
            <div className="flex gap-3">
              {[
                { id: "serif", label: "Elegant Serif", preview: "Cormorant Garamond", desc: "Classic & refined" },
                { id: "script", label: "Italic Script", preview: "Great Vibes", desc: "Romantic cursive" },
                { id: "formal", label: "Formal Script", preview: "Pinyon Script", desc: "Engraved invitation style" },
              ].map(opt => (
                <button key={opt.id} type="button" onClick={() => update("namesFont", opt.id)}
                  className="flex-1 py-3 px-3 rounded-xl border text-center transition"
                  style={{ borderColor: extraData.namesFont === opt.id ? "#c9a96e" : "rgba(255,255,255,0.1)", background: extraData.namesFont === opt.id ? "rgba(201,169,110,0.1)" : "rgba(255,255,255,0.03)" }}>
                  <p className="text-white/80 text-sm" style={{ fontFamily: opt.id === "script" ? "'Great Vibes', cursive" : opt.id === "formal" ? "'Pinyon Script', cursive" : "'Cormorant Garamond', serif", fontSize: opt.id === "serif" ? "1rem" : "1.3rem" }}>{opt.preview}</p>
                  <p className="text-white/30 text-xs mt-1">{opt.desc}</p>
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="text-white/30 text-xs mb-2 block">✒️ Invitation Text Size (resizes ALL text on the invitation)</label>
            <div className="flex gap-2">
              {[{ id: "sm", label: "Default" }, { id: "md", label: "Larger (+10%)" }, { id: "lg", label: "Largest (+22%)" }].map(opt => (
                <button key={opt.id} type="button" onClick={() => update("heroSubtextSize", opt.id)}
                  className="flex-1 py-2 rounded-xl border text-xs font-medium transition"
                  style={{ borderColor: extraData.heroSubtextSize === opt.id ? "#c9a96e" : "rgba(255,255,255,0.1)", background: extraData.heroSubtextSize === opt.id ? "rgba(201,169,110,0.1)" : "rgba(255,255,255,0.03)", color: extraData.heroSubtextSize === opt.id ? "#c9a96e" : "rgba(255,255,255,0.45)" }}>
                  {opt.label}
                </button>
              ))}
            </div>
            <p className="text-white/25 text-xs mt-1">Scales headings, body text, and the RSVP form together, so everything stays proportional — good for older guests or clients who want a bolder, easier-to-read look.</p>
            <label className="flex items-center gap-2 cursor-pointer select-none mt-2">
              <input type="checkbox" checked={extraData.heroSubtextBold ?? false} onChange={e => update("heroSubtextBold", e.target.checked)}
                className="w-4 h-4 rounded accent-[#c9a96e]" />
              <span className="text-white/35 text-xs">Bold the Date & Location line specifically</span>
            </label>
          </div>

          {/* Arabic names */}
          <div className="grid grid-cols-2 gap-3">
            {[["Groom Name (Arabic)", "groomAr", "كريستوفر"], ["Bride Name (Arabic)", "brideAr", "جويل"]].map(([label, key, ph]) => (
              <div key={key}>
                <label className="text-white/30 text-xs mb-1 block">{label}</label>
                <input value={extraData[key]} onChange={e => update(key, e.target.value)}
                  placeholder={ph} dir="rtl"
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
              </div>
            ))}
          </div>

          {/* Sub-heading message */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-white/30 text-xs mb-1 block">Sub-heading (English)</label>
              <input value={extraData.messageEn} onChange={e => update("messageEn", e.target.value)}
                placeholder="Together with their families"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            </div>
            <div>
              <label className="text-white/30 text-xs mb-1 block">Sub-heading (Arabic)</label>
              <input value={extraData.messageAr} onChange={e => update("messageAr", e.target.value)}
                placeholder="معاً مع عائلتيهما" dir="rtl"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            </div>
          </div>

          {/* Parents */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-white/30 text-xs mb-1 block">Parents (English, one per line)</label>
              <textarea value={extraData.parentsEn} onChange={e => update("parentsEn", e.target.value)}
                placeholder={"Fadi & Dania Abboud\nNicolas & Marleine Hanna"} rows={2}
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e] resize-none" />
            </div>
            <div>
              <label className="text-white/30 text-xs mb-1 block">Parents (Arabic, one per line)</label>
              <textarea value={extraData.parentsAr} onChange={e => update("parentsAr", e.target.value)}
                placeholder={"فادي ودانيا عبود\nنيكولا ومرلين حنا"} rows={2} dir="rtl"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e] resize-none" />
            </div>
          </div>
          <div className="border border-white/8 rounded-xl p-4" style={{ background: "rgba(255,255,255,0.02)" }}>
            <label className="flex items-center gap-3 cursor-pointer select-none">
              <input type="checkbox" checked={extraData.hideParentsLabel ?? false} onChange={e => update("hideParentsLabel", e.target.checked)}
                className="w-4 h-4 rounded accent-[#c9a96e]" />
              <div>
                <p className="text-white/60 text-sm">👪 Hide "Mr. & Mrs." label on parent cards</p>
                <p className="text-white/25 text-xs mt-0.5">Keeps the parents' names but removes the "Mr. & Mrs." prefix — useful if a parent has passed away</p>
              </div>
            </label>
          </div>

          {/* Quote */}
          <label className="flex items-center gap-3 cursor-pointer select-none">
            <input type="checkbox" checked={extraData.hideQuote ?? false} onChange={e => update("hideQuote", e.target.checked)}
              className="w-4 h-4 rounded accent-[#c9a96e]" />
            <div>
              <p className="text-white/60 text-sm">🚫 Hide quote/verse section</p>
              <p className="text-white/25 text-xs mt-0.5">Removes the quote, its reference, and the divider around it — for clients who don't want a quote on their invitation</p>
            </div>
          </label>
          <div style={{ opacity: extraData.hideQuote ? 0.3 : 1, pointerEvents: extraData.hideQuote ? "none" : "auto" }}>
            <label className="text-white/30 text-xs mb-1 block">Quote (English)</label>
            <input value={extraData.quote} onChange={e => update("quote", e.target.value)}
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
          </div>
          <div style={{ opacity: extraData.hideQuote ? 0.3 : 1, pointerEvents: extraData.hideQuote ? "none" : "auto" }}>
            <label className="text-white/30 text-xs mb-1 block">Quote (Arabic)</label>
            <input value={extraData.quoteAr} onChange={e => update("quoteAr", e.target.value)}
              dir="rtl"
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
          </div>
          <div style={{ opacity: extraData.hideQuote ? 0.3 : 1, pointerEvents: extraData.hideQuote ? "none" : "auto" }}>
            <label className="text-white/30 text-xs mb-1 block">Quote Author / Reference</label>
            <input value={extraData.quoteRef} onChange={e => update("quoteRef", e.target.value)}
              placeholder="1 John 4:19"
              disabled={extraData.hideQuoteRef}
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e] disabled:opacity-30" />
            <label className="text-white/30 text-xs mb-1 mt-2 block">Quote Author / Reference (Arabic — optional, falls back to the English version)</label>
            <input value={extraData.quoteRefAr} onChange={e => update("quoteRefAr", e.target.value)}
              placeholder="١ يوحنا ٤:١٩" dir="rtl"
              disabled={extraData.hideQuoteRef}
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e] disabled:opacity-30" />
            <label className="flex items-center gap-2 cursor-pointer select-none mt-2">
              <input type="checkbox" checked={extraData.hideQuoteRef ?? false} onChange={e => update("hideQuoteRef", e.target.checked)}
                className="w-4 h-4 rounded accent-[#c9a96e]" />
              <span className="text-white/35 text-xs">Hide author / reference line only (for non-religious quotes)</span>
            </label>
          </div>

          {/* Music — Silver and Gold only */}
          {tier !== "bronze" && <div>
            <label className="text-white/30 text-xs mb-1 block">Music URL (optional)</label>
            <input value={extraData.music} onChange={e => update("music", e.target.value)}
              placeholder="https://... or leave empty for default"
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            <p className="text-white/20 text-xs mt-1">🎵 Music Clip (optional) — start &amp; end in seconds (e.g. 30 → 90 plays only that segment)</p>
            <div className="flex gap-3 mt-2">
              <div className="flex-1">
                <label className="text-white/25 text-xs mb-1 block">Start (seconds)</label>
                <input type="number" min="0" value={extraData.musicStart ?? ""} onChange={e => update("musicStart", e.target.value === "" ? null : Number(e.target.value))}
                  placeholder="0"
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
              </div>
              <div className="flex-1">
                <label className="text-white/25 text-xs mb-1 block">End (seconds)</label>
                <input type="number" min="0" value={extraData.musicEnd ?? ""} onChange={e => update("musicEnd", e.target.value === "" ? null : Number(e.target.value))}
                  placeholder="leave empty to play full track"
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
              </div>
            </div>
          </div>}

          {/* RSVP Deadline */}
          <div>
            <label className="text-white/30 text-xs mb-1 block">RSVP Deadline</label>
            <input type="date" value={extraData.rsvpDeadline} onChange={e => update("rsvpDeadline", e.target.value)}
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
          </div>

          {/* Video + Clip — for Cinematic Sand and Premiere templates */}
          {(order.template === "sand" || order.template === "premiere") && (
            <>
              <div>
                <label className="text-white/30 text-xs mb-1 block">🎬 {order.template === "premiere" ? "Save-the-Date / Pre-Wedding Video URL" : "Wedding Video URL"} <span className="text-white/20">(YouTube, Vimeo, or direct MP4 link)</span></label>
                <input value={extraData.video || ""} onChange={e => update("video", e.target.value)}
                  placeholder="https://youtu.be/... or https://vimeo.com/... or https://example.com/video.mp4"
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
                {order.template === "premiere" && <p className="text-white/20 text-xs mt-1">Plays with sound the moment guests open the envelope — leave empty to skip straight to the photo hero</p>}
              </div>


              {/* Clip start/end */}
              <div>
                <label className="text-white/30 text-xs mb-1 block">✂️ Video Clip (optional) <span className="text-white/20">— start &amp; end in seconds (e.g. 30 → 90 plays only that segment)</span></label>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="text-white/20 text-xs mb-1 block">Start (seconds)</label>
                    <input type="number" min="0" value={extraData.videoStart ?? ""} onChange={e => update("videoStart", e.target.value === "" ? null : Number(e.target.value))}
                      placeholder="e.g. 30"
                      className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
                  </div>
                  <div>
                    <label className="text-white/20 text-xs mb-1 block">End (seconds)</label>
                    <input type="number" min="0" value={extraData.videoEnd ?? ""} onChange={e => update("videoEnd", e.target.value === "" ? null : Number(e.target.value))}
                      placeholder="e.g. 90"
                      className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
                  </div>
                </div>
              </div>

              {/* Mute video checkbox — Cinematic Sand only; Premiere's video always plays with sound by design */}
              {order.template === "sand" && <label className="flex items-center gap-3 cursor-pointer select-none py-1">
                <input type="checkbox" checked={extraData.muteVideo ?? false} onChange={e => update("muteVideo", e.target.checked)}
                  className="w-4 h-4 rounded accent-[#c9a96e]" />
                <div>
                  <p className="text-white/60 text-sm">🔇 Mute video &amp; play background music</p>
                  <p className="text-white/25 text-xs mt-0.5">Check this if the couple wants their chosen music instead of the original video audio</p>
                </div>
              </label>}
            </>
          )}

          {/* Groom & Bride Houses — shown before Ceremony/Party in the invitation */}
          <p className="text-white/20 text-xs uppercase tracking-widest pt-1">🏠 Groom &amp; Bride Houses</p>
          <label className="flex items-center gap-3 cursor-pointer select-none">
            <input type="checkbox" checked={extraData.hideHouses ?? false} onChange={e => update("hideHouses", e.target.checked)}
              className="w-4 h-4 rounded accent-[#c9a96e]" />
            <div>
              <p className="text-white/60 text-sm">🚫 Hide groom &amp; bride house locations</p>
              <p className="text-white/25 text-xs mt-0.5">Leave unchecked to show this section before the Ceremony/Party — leave both house fields blank to skip it automatically</p>
            </div>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-white/30 text-xs mb-1 block">Meet the Groom (English)</label>
              <input value={extraData.groomHouseName} onChange={e => update("groomHouseName", e.target.value)}
                placeholder="The Abboud Residence"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            </div>
            <div>
              <label className="text-white/30 text-xs mb-1 block">Meet the Groom (Arabic)</label>
              <input value={extraData.groomHouseNameAr} onChange={e => update("groomHouseNameAr", e.target.value)}
                placeholder="منزل عائلة عبود" dir="rtl"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            </div>
          </div>
          <div>
            <label className="text-white/30 text-xs mb-1 block">Meet the Groom — Google Maps URL</label>
            <input value={extraData.groomHouseMap} onChange={e => update("groomHouseMap", e.target.value)}
              placeholder="https://maps.google.com/?q=..."
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-white/30 text-xs mb-1 block">Meet the Bride (English)</label>
              <input value={extraData.brideHouseName} onChange={e => update("brideHouseName", e.target.value)}
                placeholder="The Hanna Residence"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            </div>
            <div>
              <label className="text-white/30 text-xs mb-1 block">Meet the Bride (Arabic)</label>
              <input value={extraData.brideHouseNameAr} onChange={e => update("brideHouseNameAr", e.target.value)}
                placeholder="منزل عائلة حنا" dir="rtl"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            </div>
          </div>
          <div>
            <label className="text-white/30 text-xs mb-1 block">Meet the Bride — Google Maps URL</label>
            <input value={extraData.brideHouseMap} onChange={e => update("brideHouseMap", e.target.value)}
              placeholder="https://maps.google.com/?q=..."
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
          </div>

          {/* Venue details */}
          <p className="text-white/20 text-xs uppercase tracking-widest pt-1">📍 Venue Details</p>
          <label className="flex items-center gap-3 cursor-pointer select-none">
            <input type="checkbox" checked={extraData.hideCeremony ?? false} onChange={e => update("hideCeremony", e.target.checked)}
              className="w-4 h-4 rounded accent-[#c9a96e]" />
            <div>
              <p className="text-white/60 text-sm">🚫 Hide ceremony venue card</p>
              <p className="text-white/25 text-xs mt-0.5">For Islamic / civil weddings with no church ceremony</p>
            </div>
          </label>
          <label className={`flex items-center gap-3 select-none ${extraData.hideCeremony ? "opacity-30 cursor-not-allowed" : "cursor-pointer"}`}>
            <input type="checkbox" checked={extraData.askEventAttendance ?? false} disabled={extraData.hideCeremony}
              onChange={e => update("askEventAttendance", e.target.checked)}
              className="w-4 h-4 rounded accent-[#c9a96e]" />
            <div>
              <p className="text-white/60 text-sm">🎉 Ask which events guests are attending</p>
              <p className="text-white/25 text-xs mt-0.5">Keeps the Attending/Decline buttons, but if a guest picks Attending they're then required to say which event(s) they're coming to — both, ceremony only, or party only — using the venue names below. {extraData.hideCeremony ? "Unavailable while the ceremony card is hidden (only one event exists)." : ""}</p>
            </div>
          </label>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-white/30 text-xs mb-1 block">Hero Location Text (English)</label>
              <input value={extraData.venue} onChange={e => update("venue", e.target.value)}
                placeholder="Saint Georges Church, Feytroun, Lebanon"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            </div>
            <div>
              <label className="text-white/30 text-xs mb-1 block">Hero Location Text (Arabic)</label>
              <input value={extraData.venueAr} onChange={e => update("venueAr", e.target.value)}
                placeholder="كنيسة مار جرجس، فيترون، لبنان" dir="rtl"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            </div>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-white/30 text-xs mb-1 block">Ceremony Place (Arabic)</label>
              <input value={extraData.ceremonyPlaceAr} onChange={e => update("ceremonyPlaceAr", e.target.value)}
                placeholder="كنيسة مار جرجس" dir="rtl"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            </div>
            <div>
              <label className="text-white/30 text-xs mb-1 block">Party Place (Arabic)</label>
              <input value={extraData.partyPlaceAr} onChange={e => update("partyPlaceAr", e.target.value)}
                placeholder="بوا دو روز" dir="rtl"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            </div>
          </div>
          {tier === "gold" && <>
          <div>
            <label className="text-white/30 text-xs mb-1 block">Ceremony — Google Maps URL</label>
            <input value={extraData.ceremonyMapUrl} onChange={e => update("ceremonyMapUrl", e.target.value)}
              placeholder="https://maps.google.com/?q=..."
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
          </div>
          <div>
            <label className="text-white/30 text-xs mb-1 block">Party — Google Maps URL</label>
            <input value={extraData.partyMapUrl} onChange={e => update("partyMapUrl", e.target.value)}
              placeholder="https://maps.google.com/?q=..."
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
          </div>
          </>}

          {/* Gift Registry — Gold only */}
          {tier === "gold" && <p className="text-white/20 text-xs uppercase tracking-widest pt-1">🎁 Gift Registry</p>}
          {tier === "gold" && <>
          {/* Registry subtitle */}
          <div>
            <label className="text-white/30 text-xs mb-1 block">Registry Subtitle (optional — leave blank for default, press Enter for a line break)</label>
            <textarea value={extraData.registrySubtitle} onChange={e => update("registrySubtitle", e.target.value)}
              placeholder="Your presence is our greatest gift. If you wish to honor us further:" rows={2}
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e] resize-none" />
          </div>
          {/* Whish Money */}
          <p className="text-white/20 text-xs uppercase tracking-widest">💳 Whish Money</p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-white/30 text-xs mb-1 block">Account ID</label>
              <input value={extraData.registryWishMoneyAcc} onChange={e => update("registryWishMoneyAcc", e.target.value)}
                placeholder="30187123-03"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm font-mono focus:outline-none focus:border-[#c9a96e]" />
            </div>
            <div>
              <label className="text-white/30 text-xs mb-1 block">Phone Number</label>
              <input value={extraData.registryWishMoneyPhone} onChange={e => update("registryWishMoneyPhone", e.target.value)}
                placeholder="+32495757278"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm font-mono focus:outline-none focus:border-[#c9a96e]" />
            </div>
          </div>
          <div>
            <label className="text-white/30 text-xs mb-1 block">Whish Money Link (optional)</label>
            <input value={extraData.registryLink1} onChange={e => update("registryLink1", e.target.value)}
              placeholder="https://www.wishmoney.io/..."
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
          </div>
          {/* Gift store */}
          <div>
            <label className="text-white/30 text-xs mb-1 block">Gift Store Link (optional)</label>
            <input value={extraData.registryLink2} onChange={e => update("registryLink2", e.target.value)}
              placeholder="https://www.abc.com.lb/..."
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
          </div>
          {/* Bank Transfer */}
          <p className="text-white/20 text-xs uppercase tracking-widest">🏦 Bank Transfer</p>
          <div>
            <label className="text-white/30 text-xs mb-1 block">Beneficiary Name</label>
            <input value={extraData.registryBeneficiary} onChange={e => update("registryBeneficiary", e.target.value)}
              placeholder="Maya Rammal"
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-white/30 text-xs mb-1 block">IBAN</label>
              <input value={extraData.registryIban} onChange={e => update("registryIban", e.target.value)}
                placeholder="BE18650397645665"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm font-mono focus:outline-none focus:border-[#c9a96e]" />
            </div>
            <div>
              <label className="text-white/30 text-xs mb-1 block">BIC / Swift Code</label>
              <input value={extraData.registryBic} onChange={e => update("registryBic", e.target.value)}
                placeholder="REVOBEB2"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm font-mono focus:outline-none focus:border-[#c9a96e]" />
            </div>
          </div>
          <label className="flex items-center gap-3 cursor-pointer select-none py-1">
            <input type="checkbox" checked={extraData.registryAfterRsvp ?? false} onChange={e => update("registryAfterRsvp", e.target.checked)}
              className="w-4 h-4 rounded accent-[#c9a96e]" />
            <div>
              <p className="text-white/60 text-sm">📍 Move Gift Registry to the very end</p>
              <p className="text-white/25 text-xs mt-0.5">Shows the registry after the RSVP/attendance section instead of before it — some clients prefer gifts to be the last thing guests see</p>
            </div>
          </label>
          </>}

          {/* Wedding Timeline */}
          <p className="text-white/20 text-xs uppercase tracking-widest pt-1">🕐 Wedding Day Timeline</p>
          <label className="flex items-center gap-3 cursor-pointer select-none">
            <input type="checkbox" checked={extraData.hideTimeline ?? false} onChange={e => update("hideTimeline", e.target.checked)}
              className="w-4 h-4 rounded accent-[#c9a96e]" />
            <div>
              <p className="text-white/60 text-sm">🚫 Hide wedding timeline section</p>
              <p className="text-white/25 text-xs mt-0.5">Remove the timeline from the invitation</p>
            </div>
          </label>
          {[["Ceremony", "tl0"], ["Welcome Drink", "tl1"], ["Wedding Celebration", "tl2"], ["After Party", "tl3"]].map(([label, key]) => (
            <div key={key} className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-white/30 text-xs mb-1 block">{label} — Time</label>
                <input value={extraData[key]} onChange={e => update(key, e.target.value)}
                  placeholder="6:00 PM"
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
              </div>
              <div>
                <label className="text-white/30 text-xs mb-1 block">{label} — Location</label>
                <input value={extraData[key + "loc"]} onChange={e => update(key + "loc", e.target.value)}
                  placeholder="Venue name"
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
              </div>
              <div className="col-span-2">
                <label className="text-white/30 text-xs mb-1 block">{label} — Location (Arabic)</label>
                <input value={extraData[key + "locAr"]} onChange={e => update(key + "locAr", e.target.value)}
                  dir="rtl"
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
              </div>
            </div>
          ))}

          {/* Details slide — only for Cinematic Sand & Seal (invitation4) */}
          {order.template === "sand" && (<>
            <p className="text-white/20 text-xs uppercase tracking-widest pt-1">📋 Details Slide</p>
            <div>
              <label className="text-white/30 text-xs mb-1 block">Dress Code</label>
              <input value={extraData.dressCode} onChange={e => update("dressCode", e.target.value)}
                placeholder="Black Tie"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            </div>
            <div>
              <label className="text-white/30 text-xs mb-1 block">Transportation</label>
              <input value={extraData.transport} onChange={e => update("transport", e.target.value)}
                placeholder="Shuttle from Jounieh at 6:00 PM"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            </div>
            <div>
              <label className="text-white/30 text-xs mb-1 block">Accommodation</label>
              <input value={extraData.accommodation} onChange={e => update("accommodation", e.target.value)}
                placeholder="Kempinski Hotel — special rates"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            </div>
          </>)}

          {/* Additional Note */}
          <p className="text-white/20 text-xs uppercase tracking-widest pt-1">📝 Additional Note (optional)</p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-white/30 text-xs mb-1 block">Note (English)</label>
              <textarea value={extraData.noteEn} onChange={e => update("noteEn", e.target.value)}
                placeholder="e.g. Although we adore your little ones, we have chosen to make our wedding an adults-only celebration."
                rows={3}
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e] resize-none" />
            </div>
            <div>
              <label className="text-white/30 text-xs mb-1 block">Note (Arabic)</label>
              <textarea value={extraData.noteAr} onChange={e => update("noteAr", e.target.value)}
                placeholder="نوما هنيئاً لأطفالكم"
                rows={3} dir="rtl"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e] resize-none" />
            </div>
          </div>

          {/* Memories feature toggle — Gold only */}
          {tier === "gold" && <div className="border border-white/8 rounded-xl p-4" style={{ background: "rgba(196,163,90,0.03)" }}>
            <label className="flex items-center gap-3 cursor-pointer select-none">
              <input type="checkbox" checked={extraData.memoriesEnabled ?? false} onChange={e => update("memoriesEnabled", e.target.checked)}
                className="w-4 h-4 rounded accent-[#c9a96e]" />
              <div>
                <p className="text-white/60 text-sm">📸 Enable Guest Memory Upload</p>
                <p className="text-white/25 text-xs mt-0.5">Guests can upload photos from the wedding to a shared memory wall — visible in the couple's dashboard</p>
              </div>
            </label>
            {extraData.memoriesEnabled && slug && (
              <div className="mt-3 pt-3 border-t border-white/8">
                <p className="text-white/30 text-xs mb-1">Memory Wall Link (share with guests on wedding day)</p>
                <p className="text-[#c4a35a] text-xs font-mono break-all">https://www.lumivite.net/memories/{slug}</p>
              </div>
            )}
          </div>}

          {/* Add to Calendar button toggle — all tiers, off by default */}
          <div className="border border-white/8 rounded-xl p-4" style={{ background: "rgba(255,255,255,0.02)" }}>
            <label className="flex items-center gap-3 cursor-pointer select-none">
              <input type="checkbox" checked={extraData.addToCalendarEnabled ?? false} onChange={e => update("addToCalendarEnabled", e.target.checked)}
                className="w-4 h-4 rounded accent-[#c9a96e]" />
              <div>
                <p className="text-white/60 text-sm">🗓️ Show "Add to Calendar" button</p>
                <p className="text-white/25 text-xs mt-0.5">Lets guests one-tap add the wedding date to their own Google/Apple/Outlook calendar</p>
              </div>
            </label>
          </div>

          {/* Scratch to Reveal toggle — all tiers, off by default */}
          <div className="border border-white/8 rounded-xl p-4" style={{ background: "rgba(255,255,255,0.02)" }}>
            <label className="flex items-center gap-3 cursor-pointer select-none">
              <input type="checkbox" checked={extraData.scratchRevealEnabled ?? false} onChange={e => update("scratchRevealEnabled", e.target.checked)}
                className="w-4 h-4 rounded accent-[#c9a96e]" />
              <div>
                <p className="text-white/60 text-sm">🪙 Add a "Scratch to Reveal" surprise card</p>
                <p className="text-white/25 text-xs mt-0.5">A scratch-off card right after the cover that reveals a short surprise message to guests</p>
              </div>
            </label>
            {extraData.scratchRevealEnabled && (
              <div className="mt-3 pt-3 border-t border-white/8 grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="text-white/30 text-xs mb-1 block">Surprise message (English)</label>
                  <input type="text" value={extraData.surpriseMessage} onChange={e => update("surpriseMessage", e.target.value)}
                    placeholder="We can't wait to celebrate with you!"
                    className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
                </div>
                <div>
                  <label className="text-white/30 text-xs mb-1 block">Surprise message (Arabic)</label>
                  <input type="text" value={extraData.surpriseMessageAr} onChange={e => update("surpriseMessageAr", e.target.value)}
                    placeholder="لا يمكننا الانتظار للاحتفال معكم!"
                    dir="rtl"
                    className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
                </div>
              </div>
            )}
          </div>

          {/* Tap to Light a Candle toggle — all tiers, off by default */}
          <div className="border border-white/8 rounded-xl p-4" style={{ background: "rgba(255,255,255,0.02)" }}>
            <label className="flex items-center gap-3 cursor-pointer select-none">
              <input type="checkbox" checked={extraData.candlesEnabled ?? false} onChange={e => update("candlesEnabled", e.target.checked)}
                className="w-4 h-4 rounded accent-[#c9a96e]" />
              <div>
                <p className="text-white/60 text-sm">🕯️ Add a "Tap to Light a Candle" interaction</p>
                <p className="text-white/25 text-xs mt-0.5">A row of candles guests can tap to light, right before the RSVP section</p>
              </div>
            </label>
          </div>

          {/* Hide decorative emojis toggle — all tiers */}
          <div className="border border-white/8 rounded-xl p-4" style={{ background: "rgba(255,255,255,0.02)" }}>
            <label className="flex items-center gap-3 cursor-pointer select-none">
              <input type="checkbox" checked={extraData.hideEmojis ?? false} onChange={e => update("hideEmojis", e.target.checked)}
                className="w-4 h-4 rounded accent-[#c9a96e]" />
              <div>
                <p className="text-white/60 text-sm">✨ Hide decorative emojis</p>
                <p className="text-white/25 text-xs mt-0.5">Removes floating petals/leaves/roses and section divider icons for a cleaner, minimalist look</p>
              </div>
            </label>
          </div>

          {/* Christmas Vibes toggle — all tiers */}
          <div className="border border-white/8 rounded-xl p-4" style={{ background: "rgba(255,255,255,0.02)" }}>
            <label className="flex items-center gap-3 cursor-pointer select-none">
              <input type="checkbox" checked={extraData.christmasVibes ?? false} onChange={e => update("christmasVibes", e.target.checked)}
                className="w-4 h-4 rounded accent-[#c9a96e]" />
              <div>
                <p className="text-white/60 text-sm">🎄 Christmas Vibes</p>
                <p className="text-white/25 text-xs mt-0.5">Adds gently falling holiday emojis (🎄🎅❄️🎁) across the invitation</p>
              </div>
            </label>
          </div>

          {/* Photo Upload */}
          <div>
            <label className="text-white/30 text-xs mb-1 block">Client Photos — {tier === "bronze" ? `Cover & Venue (${photos.length}/3)` : `Gallery (${photos.length}/9)`} · drag to reorder</label>
            <input ref={fileInputRef} type="file" accept="image/*" multiple className="hidden"
              onChange={e => handlePhotoUpload(e.target.files)} />
            {photos.length > 0 && (
              <div className="grid grid-cols-3 gap-2 mb-2">
                {photos.map((url, i) => (
                  <div key={url} draggable
                    onDragStart={e => e.dataTransfer.setData("text/plain", i)}
                    onDragOver={e => e.preventDefault()}
                    onDrop={e => {
                      e.preventDefault()
                      const from = parseInt(e.dataTransfer.getData("text/plain"))
                      if (from === i) return
                      setPhotos(p => {
                        const arr = [...p]
                        arr.splice(i, 0, arr.splice(from, 1)[0])
                        return arr
                      })
                    }}
                    className="relative aspect-square rounded-lg overflow-hidden group cursor-grab active:cursor-grabbing">
                    <img src={url} alt={`Gallery photo ${i+1}`} className="w-full h-full object-cover object-top pointer-events-none" />
                    <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition" />
                    <div className="absolute top-1 left-1 bg-black/60 text-white/60 text-xs w-5 h-5 rounded-full flex items-center justify-center font-medium">
                      {i + 1}
                    </div>
                    <button onClick={() => setPhotos(p => p.filter((_, j) => j !== i))}
                      className="absolute top-1 right-1 bg-black/70 text-white text-xs w-5 h-5 rounded-full opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                      ×
                    </button>
                  </div>
                ))}
              </div>
            )}
            <button onClick={() => fileInputRef.current?.click()} disabled={uploading || photos.length >= (tier === "bronze" ? 3 : 9)}
              className="w-full py-2 rounded-lg border border-dashed border-white/20 text-white/40 text-sm hover:border-[#c9a96e]/50 hover:text-[#c9a96e]/70 transition disabled:opacity-30">
              {uploading ? "Uploading..." : photos.length >= (tier === "bronze" ? 3 : 9) ? `Max ${tier === "bronze" ? 3 : 9} photos` : "📷 Upload Photos"}
            </button>
          </div>

          <button onClick={handleBuild} disabled={saving}
            className="w-full py-3 rounded-xl font-semibold text-black transition disabled:opacity-50"
            style={{ background: "#c9a96e" }}>
            {saving ? "Building..." : "🚀 Build & Publish Invitation"}
          </button>
        </div>
      )}
    </div>
  )
}

function BuildBirthdayModal({ order }) {
  const pkg = (order.package || "gold").toLowerCase()
  const tier = pkg.includes("gold") ? "gold" : pkg.includes("silver") ? "silver" : "bronze"

  const [slug, setSlug] = useState(order.slug || `${order.groomName?.toLowerCase()}-birthday`.replace(/\s/g, ""))
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [heroPhoto, setHeroPhoto] = useState("")
  const [venuePhoto, setVenuePhoto] = useState("")
  const [uploadingHero, setUploadingHero] = useState(false)
  const [uploadingVenue, setUploadingVenue] = useState(false)
  const [loading, setLoading] = useState(true)
  const [draftSaving, setDraftSaving] = useState(false)
  const [draftSaved, setDraftSaved] = useState(false)
  const heroInputRef = useRef(null)
  const venueInputRef = useRef(null)
  const savedDocIdRef = useRef(null)
  const [extraData, setExtraData] = useState({
    nameAr: order.groomAr || "",
    venuePlaceAr: order.ceremonyPlaceAr || "",
    venueAr: order.venueAr || "",
    venueMapUrl: "",
    dressCodeAr: "",
    quote: order.quote || "Grow old along with me, the best is yet to be.",
    quoteAr: order.quoteAr || "كِبَر معي، فالأجمل لم يأتِ بعد.",
    quoteRef: order.quoteRef || "Robert Browning",
    quoteRefAr: order.quoteRefAr || "",
    hideQuote: false,
    messageEn: order.messageEn || "Please join us for an unforgettable night of celebration",
    messageAr: order.messageAr || "انضموا إلينا لليلة احتفال لا تُنسى",
    noteEn: order.noteEn || "Your presence is the greatest gift of all. Come dressed to celebrate in style.",
    noteAr: order.noteAr || "حضوركم هو أثمن هدية. تعالوا لنحتفل معاً بأناقة.",
    rsvpDeadline: order.rsvpDeadline || "",
    music: order.music || "",
    musicStart: order.musicStart ? Number(order.musicStart) : null,
    musicEnd: order.musicEnd ? Number(order.musicEnd) : null,
    hideTimeline: false,
    tl0: formatTime12(order.tl0) || "8:00 PM", tl0loc: order.tl0loc || "Rooftop Terrace", tl0locAr: order.tl0locAr || "",
    tl1: formatTime12(order.tl1) || "9:00 PM", tl1loc: order.tl1loc || "Grand Ballroom", tl1locAr: order.tl1locAr || "",
    tl2: formatTime12(order.tl2) || "11:00 PM", tl2loc: order.tl2loc || "Grand Ballroom", tl2locAr: order.tl2locAr || "",
    memoriesEnabled: false,
    hideEmojis: false,
    christmasVibes: false,
    envelopeColor: "black",
    accentColor: order.accentColor || "",
    fontColor: order.fontColor || "",
    bgColor: order.bgColor || "",
  })

  const update = (k, v) => setExtraData(p => ({ ...p, [k]: v }))

  useEffect(() => {
    const loadExisting = async () => {
      try {
        const { getDocs, getDoc, query, collection: col, where, doc: firestoreDoc } = await import("firebase/firestore")
        let d = null, docId = null
        const q = query(col(db, "invitations"), where("orderId", "==", order.id))
        const qSnap = await getDocs(q)
        if (!qSnap.empty) {
          // If a duplicate doc ever exists for this order, always use the most recently saved one
          const freshest = qSnap.docs.slice().sort((a, b) => (b.data().updatedAt?.toMillis?.() || 0) - (a.data().updatedAt?.toMillis?.() || 0))[0]
          docId = freshest.id
          d = freshest.data()
          savedDocIdRef.current = docId
          setSlug(docId)
        } else {
          const snap = await getDoc(firestoreDoc(db, "invitations", slug))
          if (snap.exists()) { d = snap.data(); docId = slug; savedDocIdRef.current = slug }
        }

        if (d) {
          setExtraData({
            nameAr: d.nameAr || "",
            venuePlaceAr: d.venue?.placeAr || "",
            venueAr: d.venue?.locationAr || "",
            venueMapUrl: d.venue?.map || "",
            dressCodeAr: d.dressCodeAr || "",
            quote: d.quote || "Grow old along with me, the best is yet to be.",
            quoteAr: d.quoteAr || "كِبَر معي، فالأجمل لم يأتِ بعد.",
            quoteRef: d.quoteRef ?? "Robert Browning",
            quoteRefAr: d.quoteRefAr ?? "",
            hideQuote: d.hideQuote ?? false,
            messageEn: d.message || "Please join us for an unforgettable night of celebration",
            messageAr: d.messageAr || "انضموا إلينا لليلة احتفال لا تُنسى",
            noteEn: d.noteEn || "",
            noteAr: d.noteAr || "",
            rsvpDeadline: d.rsvpDeadline || "",
            music: d.music || "",
            musicStart: d.musicStart ?? null,
            musicEnd: d.musicEnd ?? null,
            hideTimeline: d.hideTimeline ?? false,
            tl0: d.timeline?.[0]?.time || "8:00 PM", tl0loc: d.timeline?.[0]?.location || "", tl0locAr: d.timeline?.[0]?.locationAr || "",
            tl1: d.timeline?.[1]?.time || "9:00 PM", tl1loc: d.timeline?.[1]?.location || "", tl1locAr: d.timeline?.[1]?.locationAr || "",
            tl2: d.timeline?.[2]?.time || "11:00 PM", tl2loc: d.timeline?.[2]?.location || "", tl2locAr: d.timeline?.[2]?.locationAr || "",
            memoriesEnabled: d.memoriesEnabled ?? false,
            hideEmojis: d.hideEmojis ?? false,
            christmasVibes: d.christmasVibes ?? false,
            envelopeColor: d.envelopeColor || "black",
            accentColor: d.accentColor || "",
            fontColor: d.fontColor || "",
            bgColor: d.bgColor || "",
          })
          if (d.photo) setHeroPhoto(d.photo)
          if (d.venue?.photo) setVenuePhoto(d.venue.photo)
          setSaved(true)
        }
      } catch (e) { /* no existing invitation */ }
      setLoading(false)
    }
    loadExisting()
  }, [])

  if (loading) return (
    <div className="border-t border-white/5 p-5">
      <p className="text-white/20 text-xs text-center animate-pulse">Loading...</p>
    </div>
  )

  const uploadOne = async (file, setUploading, setUrl) => {
    setUploading(true)
    try {
      const apiKey = import.meta.env.VITE_IMGBB_KEY
      const formData = new FormData()
      formData.append("image", file)
      const res = await fetch(`https://api.imgbb.com/1/upload?key=${apiKey}`, { method: "POST", body: formData })
      const data = await res.json()
      if (!data.success) throw new Error(data.error?.message || "Upload failed")
      setUrl(data.data.url)
    } catch (e) {
      alert("Upload error: " + e.message)
    }
    setUploading(false)
  }

  const buildInvitationData = () => ({
    name: order.groomName,
    nameAr: extraData.nameAr || order.groomName,
    age: Number(order.age) || 0,
    date: order.weddingDate + "T20:00:00",
    template: "birthday",
    photo: heroPhoto || "",
    venue: {
      label: "The Celebration", labelAr: "الاحتفال",
      time: formatTime12(order.ceremonyTime),
      place: order.ceremonyPlace || "",
      placeAr: extraData.venuePlaceAr || order.ceremonyPlace || "",
      location: order.city || "",
      locationAr: extraData.venueAr || order.city || "",
      map: extraData.venueMapUrl || null,
      photo: venuePhoto || "",
    },
    dressCode: order.dressCode || "",
    dressCodeAr: extraData.dressCodeAr || "",
    quote: extraData.quote,
    quoteAr: extraData.quoteAr,
    quoteRef: extraData.quoteRef,
    quoteRefAr: extraData.quoteRefAr,
    hideQuote: extraData.hideQuote ?? false,
    message: extraData.messageEn,
    messageAr: extraData.messageAr,
    noteEn: extraData.noteEn || "",
    noteAr: extraData.noteAr || "",
    rsvpDeadline: extraData.rsvpDeadline || "",
    music: extraData.music,
    musicStart: extraData.musicStart ?? null,
    musicEnd: extraData.musicEnd ?? null,
    hideTimeline: extraData.hideTimeline ?? false,
    timeline: [
      { time: extraData.tl0, label: "Cocktail Hour", labelAr: "ساعة الكوكتيل", icon: "🥂", location: extraData.tl0loc, locationAr: extraData.tl0locAr || extraData.tl0loc },
      { time: extraData.tl1, label: "Dinner & Toasts", labelAr: "العشاء ونخب", icon: "🍽️", location: extraData.tl1loc, locationAr: extraData.tl1locAr || extraData.tl1loc },
      { time: extraData.tl2, label: "Dancing Till Late", labelAr: "سهرة راقصة", icon: "💃", location: extraData.tl2loc, locationAr: extraData.tl2locAr || extraData.tl2loc },
    ],
    memoriesEnabled: extraData.memoriesEnabled ?? false,
    hideEmojis: extraData.hideEmojis ?? false,
    christmasVibes: extraData.christmasVibes ?? false,
    envelopeColor: extraData.envelopeColor || "black",
    accentColor: extraData.accentColor || "",
    fontColor: extraData.fontColor || "",
    bgColor: extraData.bgColor || "",
    package: order.package,
    orderId: order.id,
    updatedAt: new Date(),
  })

  const handleSaveDraft = async () => {
    if (!slug) return alert("Please enter an Invitation URL Slug first")
    setDraftSaving(true)
    try {
      const { setDoc, doc: firestoreDoc } = await import("firebase/firestore")
      await setDoc(firestoreDoc(db, "invitations", slug), { ...buildInvitationData(), _draft: true }, { merge: true })
      if (savedDocIdRef.current && savedDocIdRef.current !== slug) {
        const { deleteDoc } = await import("firebase/firestore")
        await deleteDoc(firestoreDoc(db, "invitations", savedDocIdRef.current)).catch(() => {})
      }
      savedDocIdRef.current = slug
      await updateDoc(firestoreDoc(db, "orders", order.id), { slug })
      setDraftSaved(true)
      setTimeout(() => setDraftSaved(false), 3000)
    } catch (e) {
      alert("Save draft error: " + e.message)
    }
    setDraftSaving(false)
  }

  const handleBuild = async () => {
    setSaving(true)
    try {
      const { setDoc, doc } = await import("firebase/firestore")
      await setDoc(doc(db, "invitations", slug), { ...buildInvitationData(), slug, createdAt: new Date() }, { merge: true })
      if (savedDocIdRef.current && savedDocIdRef.current !== slug) {
        const { deleteDoc } = await import("firebase/firestore")
        await deleteDoc(doc(db, "invitations", savedDocIdRef.current)).catch(() => {})
      }
      savedDocIdRef.current = slug
      await updateDoc(doc(db, "orders", order.id), { status: "delivered" })
      setSaved(true)
    } catch (e) {
      alert("Error: " + e.message)
    }
    setSaving(false)
  }

  const liveUrl = `https://www.lumivite.net/i/${slug}`
  const previewUrl = `https://www.lumivite.net/api/preview/${slug}`
  const dashboardUrl = `https://www.lumivite.net/dashboard/${slug}`

  return (
    <div className="border-t border-white/5 p-5">
      <div className="flex items-center justify-between mb-4">
        <p className="text-[#c9a96e] text-xs uppercase tracking-widest font-semibold">🎂 Build Birthday Invitation</p>
        <button onClick={handleSaveDraft} disabled={draftSaving}
          className="text-xs px-4 py-1.5 rounded-full font-medium transition disabled:opacity-50"
          style={{ background: draftSaved ? "rgba(74,222,128,0.15)" : "rgba(201,169,110,0.12)", border: `1px solid ${draftSaved ? "rgba(74,222,128,0.4)" : "rgba(201,169,110,0.35)"}`, color: draftSaved ? "#4ade80" : "#c9a96e" }}>
          {draftSaving ? "Saving…" : draftSaved ? "✓ Saved" : "💾 Save Draft"}
        </button>
      </div>

      {saved ? (
        <div className="bg-[#4ade80]/10 border border-[#4ade80]/20 rounded-xl p-4">
          <div className="flex items-center justify-between mb-3">
            <p className="text-[#4ade80] font-medium">✅ Invitation is LIVE!</p>
            <button onClick={() => setSaved(false)}
              className="text-xs px-3 py-1 rounded-lg border border-white/10 text-white/40 hover:text-white hover:border-white/30 transition">
              ✏️ Edit
            </button>
          </div>
          <div className="space-y-2 mb-3">
            <div>
              <p className="text-white/30 text-xs mb-1">💌 Invitation Link (share with guests)</p>
              <a href={liveUrl} target="_blank" rel="noopener noreferrer"
                className="text-[#c9a96e] text-xs underline break-all">{liveUrl}</a>
            </div>
            <div>
              <p className="text-white/30 text-xs mb-1">📊 RSVP Dashboard</p>
              <a href={dashboardUrl} target="_blank" rel="noopener noreferrer"
                className="text-[#c9a96e] text-xs underline break-all">{dashboardUrl}</a>
            </div>
            {extraData.memoriesEnabled && (
              <div>
                <p className="text-white/30 text-xs mb-1">📸 Memory Wall — Upload (QR / share with guests)</p>
                <a href={`https://www.lumivite.net/memories/${slug}`} target="_blank" rel="noopener noreferrer"
                  className="text-[#c9a96e] text-xs underline break-all">https://www.lumivite.net/memories/{slug}</a>
              </div>
            )}
            {extraData.memoriesEnabled && (
              <div>
                <p className="text-white/30 text-xs mb-1">👀 Memory Wall — View (private, send to the client)</p>
                <a href={`https://www.lumivite.net/memories/${slug}/view`} target="_blank" rel="noopener noreferrer"
                  className="text-[#c9a96e] text-xs underline break-all">https://www.lumivite.net/memories/{slug}/view</a>
              </div>
            )}
          </div>
          <div className="flex gap-2 justify-center flex-wrap">
            <button onClick={() => navigator.clipboard.writeText(liveUrl).then(() => alert("Invitation link copied!"))}
              className="text-xs px-3 py-2 rounded-xl border border-white/10 text-white/50 hover:border-[#c9a96e] hover:text-[#c9a96e] transition">
              📋 Copy Invitation
            </button>
            <button onClick={() => navigator.clipboard.writeText(dashboardUrl).then(() => alert("Dashboard link copied!"))}
              className="text-xs px-3 py-2 rounded-xl border border-white/10 text-white/50 hover:border-[#c9a96e] hover:text-[#c9a96e] transition">
              📊 Copy Dashboard
            </button>
            {extraData.memoriesEnabled && (
              <button onClick={() => navigator.clipboard.writeText(`https://www.lumivite.net/memories/${slug}`).then(() => alert("Memory wall upload link copied!"))}
                className="text-xs px-3 py-2 rounded-xl border border-white/10 text-white/50 hover:border-[#c9a96e] hover:text-[#c9a96e] transition">
                📸 Copy Upload Link
              </button>
            )}
            {extraData.memoriesEnabled && (
              <button onClick={() => downloadQrFor(`https://www.lumivite.net/memories/${slug}`, `memory-wall-qr-${slug}.png`)}
                className="text-xs px-3 py-2 rounded-xl border border-white/10 text-white/50 hover:border-[#c9a96e] hover:text-[#c9a96e] transition">
                📱 Download Memory Wall QR
              </button>
            )}
            {extraData.memoriesEnabled && (
              <button onClick={() => navigator.clipboard.writeText(`https://www.lumivite.net/memories/${slug}/view`).then(() => alert("Memory wall view link (for the client) copied!"))}
                className="text-xs px-3 py-2 rounded-xl border border-white/10 text-white/50 hover:border-[#c9a96e] hover:text-[#c9a96e] transition">
                👀 Copy View Link
              </button>
            )}
            <a href={`https://wa.me/${order.yourPhone?.replace(/[^0-9]/g,"")}?text=${encodeURIComponent(`Hi ${order.yourName}! 🎂 ${order.groomName}'s birthday invitation is ready!\n\n📩 Invitation link (share with guests):\n${previewUrl}\n\n📊 Your RSVP dashboard (see who's attending):\n${dashboardUrl}\n\n🤍 Lumivite`)}`}
              target="_blank" rel="noopener noreferrer"
              className="text-xs px-3 py-2 rounded-xl text-black font-medium transition"
              style={{ background: "#25D366" }}>
              💬 Send Both to Client
            </a>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold"
            style={{ background: "rgba(191,161,95,0.07)", borderColor: "rgba(191,161,95,0.3)", color: "#bfa15f" }}>
            ✨ All-Inclusive Package — $80
          </div>

          <div>
            <label className="text-white/30 text-xs mb-1 block">🎬 Envelope Color</label>
            <div className="flex gap-3">
              {[
                { id: "black", label: "⬛ Black", desc: "Classic dark" },
                { id: "white", label: "⬜ White", desc: "Clean & bright" },
                { id: "creamy", label: "🟡 Creamy", desc: "Warm & elegant" },
                { id: "burgundy", label: "🟥 Burgundy", desc: "Rich & romantic" },
              ].map(opt => (
                <button key={opt.id} type="button" onClick={() => update("envelopeColor", opt.id)}
                  className="flex-1 py-2.5 px-3 rounded-xl border text-xs font-medium transition text-center"
                  style={{
                    borderColor: extraData.envelopeColor === opt.id ? "#c9a96e" : "rgba(255,255,255,0.1)",
                    background: extraData.envelopeColor === opt.id ? "rgba(201,169,110,0.12)" : "rgba(255,255,255,0.03)",
                    color: extraData.envelopeColor === opt.id ? "#c9a96e" : "rgba(255,255,255,0.45)",
                  }}>
                  {opt.label}
                  <span className="block text-white/25 text-xs font-normal mt-0.5">{opt.desc}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-white/30 text-xs mb-1 block">🎨 Invitation Accent Color (optional — overrides the template default)</label>
            <div className="flex items-center gap-3">
              <input type="color" value={extraData.accentColor || "#c9a96e"} onChange={e => update("accentColor", e.target.value)}
                className="w-10 h-10 rounded-lg border border-white/10 bg-transparent cursor-pointer p-0" />
              <input value={extraData.accentColor} onChange={e => update("accentColor", e.target.value)}
                placeholder="Leave blank for the template's default color"
                className="flex-1 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm font-mono focus:outline-none focus:border-[#c9a96e]" />
              {extraData.accentColor && (
                <button type="button" onClick={() => update("accentColor", "")}
                  className="text-xs px-3 py-2 rounded-lg border border-white/10 text-white/40 hover:text-white/70 hover:border-white/20 transition">
                  Reset
                </button>
              )}
            </div>
          </div>

          {/* Font Color — a stronger override than Accent Color: recolors literally every piece of text (headings, body copy, RSVP form) to one color */}
          <div>
            <label className="text-white/30 text-xs mb-1 block">✒️ Invitation Font Color (optional — recolors ALL text, including RSVP)</label>
            <div className="flex items-center gap-3">
              <input type="color" value={extraData.fontColor || "#ffffff"} onChange={e => update("fontColor", e.target.value)}
                className="w-10 h-10 rounded-lg border border-white/10 bg-transparent cursor-pointer p-0" />
              <input value={extraData.fontColor} onChange={e => update("fontColor", e.target.value)}
                placeholder="Leave blank for the template's default text color"
                className="flex-1 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm font-mono focus:outline-none focus:border-[#c9a96e]" />
              {extraData.fontColor && (
                <button type="button" onClick={() => update("fontColor", "")}
                  className="text-xs px-3 py-2 rounded-lg border border-white/10 text-white/40 hover:text-white/70 hover:border-white/20 transition">
                  Reset
                </button>
              )}
            </div>
            <p className="text-white/25 text-xs mt-1">Overrides every single text color on the invitation — headings, body text, RSVP labels and buttons — with this one color, including over the Accent Color above. Leave blank unless the client specifically wants a monochrome look.</p>
          </div>

          {/* Background Color — recolors every solid panel/section background (page, cards, RSVP form) to one color */}
          <div>
            <label className="text-white/30 text-xs mb-1 block">🖼️ Invitation Background Color (optional — recolors ALL backgrounds)</label>
            <div className="flex items-center gap-3">
              <input type="color" value={extraData.bgColor || "#0d0a08"} onChange={e => update("bgColor", e.target.value)}
                className="w-10 h-10 rounded-lg border border-white/10 bg-transparent cursor-pointer p-0" />
              <input value={extraData.bgColor} onChange={e => update("bgColor", e.target.value)}
                placeholder="Leave blank for the template's default background"
                className="flex-1 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm font-mono focus:outline-none focus:border-[#c9a96e]" />
              {extraData.bgColor && (
                <button type="button" onClick={() => update("bgColor", "")}
                  className="text-xs px-3 py-2 rounded-lg border border-white/10 text-white/40 hover:text-white/70 hover:border-white/20 transition">
                  Reset
                </button>
              )}
            </div>
            <p className="text-white/25 text-xs mt-1">Overrides every solid background on the invitation — the page, cards, panels, and the RSVP form — with this one color. Pick a Font Color above with good contrast against it, or text can become hard to read.</p>
          </div>

          <div>
            <label className="text-white/30 text-xs mb-1 block">Invitation URL Slug</label>
            <div className="flex items-center gap-2">
              <span className="text-white/20 text-sm">lumivite.net/i/</span>
              <input value={slug} onChange={e => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, "-"))}
                className="flex-1 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-white/30 text-xs mb-1 block">Celebrant Name (Arabic)</label>
              <input value={extraData.nameAr} onChange={e => update("nameAr", e.target.value)}
                placeholder="صوفيا" dir="rtl"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            </div>
            <div>
              <label className="text-white/30 text-xs mb-1 block">Dress Code (Arabic)</label>
              <input value={extraData.dressCodeAr} onChange={e => update("dressCodeAr", e.target.value)}
                placeholder="إلزامية رسمية" dir="rtl"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            </div>
          </div>

          {/* Sub-heading message */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-white/30 text-xs mb-1 block">Sub-heading (English)</label>
              <input value={extraData.messageEn} onChange={e => update("messageEn", e.target.value)}
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            </div>
            <div>
              <label className="text-white/30 text-xs mb-1 block">Sub-heading (Arabic)</label>
              <input value={extraData.messageAr} onChange={e => update("messageAr", e.target.value)}
                dir="rtl"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            </div>
          </div>

          {/* Quote */}
          <label className="flex items-center gap-3 cursor-pointer select-none">
            <input type="checkbox" checked={extraData.hideQuote ?? false} onChange={e => update("hideQuote", e.target.checked)}
              className="w-4 h-4 rounded accent-[#c9a96e]" />
            <p className="text-white/60 text-sm">🚫 Hide quote section</p>
          </label>
          <div style={{ opacity: extraData.hideQuote ? 0.3 : 1, pointerEvents: extraData.hideQuote ? "none" : "auto" }}>
            <label className="text-white/30 text-xs mb-1 block">Quote (English)</label>
            <input value={extraData.quote} onChange={e => update("quote", e.target.value)}
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
          </div>
          <div style={{ opacity: extraData.hideQuote ? 0.3 : 1, pointerEvents: extraData.hideQuote ? "none" : "auto" }}>
            <label className="text-white/30 text-xs mb-1 block">Quote (Arabic)</label>
            <input value={extraData.quoteAr} onChange={e => update("quoteAr", e.target.value)}
              dir="rtl"
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
          </div>
          <div style={{ opacity: extraData.hideQuote ? 0.3 : 1, pointerEvents: extraData.hideQuote ? "none" : "auto" }}>
            <label className="text-white/30 text-xs mb-1 block">Quote Author / Reference</label>
            <input value={extraData.quoteRef} onChange={e => update("quoteRef", e.target.value)}
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            <label className="text-white/30 text-xs mb-1 mt-2 block">Quote Author / Reference (Arabic — optional, falls back to the English version)</label>
            <input value={extraData.quoteRefAr} onChange={e => update("quoteRefAr", e.target.value)}
              dir="rtl"
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
          </div>

          {/* Music — Silver and Gold only */}
          {tier !== "bronze" && <div>
            <label className="text-white/30 text-xs mb-1 block">Music URL (optional)</label>
            <input value={extraData.music} onChange={e => update("music", e.target.value)}
              placeholder="https://... or leave empty for default"
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            <div className="flex gap-3 mt-2">
              <div className="flex-1">
                <label className="text-white/25 text-xs mb-1 block">Start (seconds)</label>
                <input type="number" min="0" value={extraData.musicStart ?? ""} onChange={e => update("musicStart", e.target.value === "" ? null : Number(e.target.value))}
                  placeholder="0"
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
              </div>
              <div className="flex-1">
                <label className="text-white/25 text-xs mb-1 block">End (seconds)</label>
                <input type="number" min="0" value={extraData.musicEnd ?? ""} onChange={e => update("musicEnd", e.target.value === "" ? null : Number(e.target.value))}
                  placeholder="leave empty to play full track"
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
              </div>
            </div>
          </div>}

          {/* RSVP Deadline */}
          <div>
            <label className="text-white/30 text-xs mb-1 block">RSVP Deadline</label>
            <input type="date" value={extraData.rsvpDeadline} onChange={e => update("rsvpDeadline", e.target.value)}
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
          </div>

          {/* Venue details */}
          <p className="text-white/20 text-xs uppercase tracking-widest pt-1">📍 Venue Details</p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-white/30 text-xs mb-1 block">Venue Place (Arabic)</label>
              <input value={extraData.venuePlaceAr} onChange={e => update("venuePlaceAr", e.target.value)}
                dir="rtl"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            </div>
            <div>
              <label className="text-white/30 text-xs mb-1 block">Hero Location Text (Arabic)</label>
              <input value={extraData.venueAr} onChange={e => update("venueAr", e.target.value)}
                dir="rtl"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            </div>
          </div>
          {tier === "gold" && (
            <div>
              <label className="text-white/30 text-xs mb-1 block">Venue — Google Maps URL</label>
              <input value={extraData.venueMapUrl} onChange={e => update("venueMapUrl", e.target.value)}
                placeholder="https://maps.google.com/?q=..."
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            </div>
          )}

          {/* Night's Program */}
          <p className="text-white/20 text-xs uppercase tracking-widest pt-1">🕐 Night's Program</p>
          <label className="flex items-center gap-3 cursor-pointer select-none">
            <input type="checkbox" checked={extraData.hideTimeline ?? false} onChange={e => update("hideTimeline", e.target.checked)}
              className="w-4 h-4 rounded accent-[#c9a96e]" />
            <p className="text-white/60 text-sm">🚫 Hide program section</p>
          </label>
          {[["Cocktail Hour", "tl0"], ["Dinner & Toasts", "tl1"], ["Dancing", "tl2"]].map(([label, key]) => (
            <div key={key} className="grid grid-cols-2 gap-2">
              <div>
                <label className="text-white/30 text-xs mb-1 block">{label} — Time</label>
                <input value={extraData[key]} onChange={e => update(key, e.target.value)}
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
              </div>
              <div>
                <label className="text-white/30 text-xs mb-1 block">{label} — Location</label>
                <input value={extraData[key + "loc"]} onChange={e => update(key + "loc", e.target.value)}
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
              </div>
              <div className="col-span-2">
                <label className="text-white/30 text-xs mb-1 block">{label} — Location (Arabic)</label>
                <input value={extraData[key + "locAr"]} onChange={e => update(key + "locAr", e.target.value)}
                  dir="rtl"
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
              </div>
            </div>
          ))}

          {/* Additional Note */}
          <p className="text-white/20 text-xs uppercase tracking-widest pt-1">📝 Additional Note (optional)</p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-white/30 text-xs mb-1 block">Note (English)</label>
              <textarea value={extraData.noteEn} onChange={e => update("noteEn", e.target.value)}
                rows={3}
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e] resize-none" />
            </div>
            <div>
              <label className="text-white/30 text-xs mb-1 block">Note (Arabic)</label>
              <textarea value={extraData.noteAr} onChange={e => update("noteAr", e.target.value)}
                rows={3} dir="rtl"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e] resize-none" />
            </div>
          </div>

          {/* Memories feature toggle — Gold only */}
          {tier === "gold" && <div className="border border-white/8 rounded-xl p-4" style={{ background: "rgba(196,163,90,0.03)" }}>
            <label className="flex items-center gap-3 cursor-pointer select-none">
              <input type="checkbox" checked={extraData.memoriesEnabled ?? false} onChange={e => update("memoriesEnabled", e.target.checked)}
                className="w-4 h-4 rounded accent-[#c9a96e]" />
              <div>
                <p className="text-white/60 text-sm">📸 Enable Guest Memory Upload</p>
                <p className="text-white/25 text-xs mt-0.5">Guests can upload photos from the party to a shared memory wall</p>
              </div>
            </label>
          </div>}

          {/* Hide decorative emojis toggle */}
          <div className="border border-white/8 rounded-xl p-4" style={{ background: "rgba(255,255,255,0.02)" }}>
            <label className="flex items-center gap-3 cursor-pointer select-none">
              <input type="checkbox" checked={extraData.hideEmojis ?? false} onChange={e => update("hideEmojis", e.target.checked)}
                className="w-4 h-4 rounded accent-[#c9a96e]" />
              <p className="text-white/60 text-sm">✨ Hide decorative sparkles</p>
            </label>
          </div>

          {/* Christmas Vibes toggle */}
          <div className="border border-white/8 rounded-xl p-4" style={{ background: "rgba(255,255,255,0.02)" }}>
            <label className="flex items-center gap-3 cursor-pointer select-none">
              <input type="checkbox" checked={extraData.christmasVibes ?? false} onChange={e => update("christmasVibes", e.target.checked)}
                className="w-4 h-4 rounded accent-[#c9a96e]" />
              <p className="text-white/60 text-sm">🎄 Christmas Vibes (falling holiday emojis)</p>
            </label>
          </div>

          {/* Photo Uploads */}
          <p className="text-white/20 text-xs uppercase tracking-widest pt-1">📷 Photos</p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-white/30 text-xs mb-1 block">Hero Photo (behind the name)</label>
              <input ref={heroInputRef} type="file" accept="image/*" className="hidden"
                onChange={e => e.target.files[0] && uploadOne(e.target.files[0], setUploadingHero, setHeroPhoto)} />
              {heroPhoto && (
                <div className="relative aspect-square rounded-lg overflow-hidden mb-2 group">
                  <img src={heroPhoto} alt="Invitation hero photo" className="w-full h-full object-cover" />
                  <button onClick={() => setHeroPhoto("")}
                    className="absolute top-1 right-1 bg-black/70 text-white text-xs w-5 h-5 rounded-full opacity-0 group-hover:opacity-100 transition flex items-center justify-center">×</button>
                </div>
              )}
              <button onClick={() => heroInputRef.current?.click()} disabled={uploadingHero}
                className="w-full py-2 rounded-lg border border-dashed border-white/20 text-white/40 text-sm hover:border-[#c9a96e]/50 hover:text-[#c9a96e]/70 transition disabled:opacity-30">
                {uploadingHero ? "Uploading..." : heroPhoto ? "🔄 Replace" : "📷 Upload"}
              </button>
            </div>
            <div>
              <label className="text-white/30 text-xs mb-1 block">Venue Photo</label>
              <input ref={venueInputRef} type="file" accept="image/*" className="hidden"
                onChange={e => e.target.files[0] && uploadOne(e.target.files[0], setUploadingVenue, setVenuePhoto)} />
              {venuePhoto && (
                <div className="relative aspect-square rounded-lg overflow-hidden mb-2 group">
                  <img src={venuePhoto} alt="Venue photo" className="w-full h-full object-cover" />
                  <button onClick={() => setVenuePhoto("")}
                    className="absolute top-1 right-1 bg-black/70 text-white text-xs w-5 h-5 rounded-full opacity-0 group-hover:opacity-100 transition flex items-center justify-center">×</button>
                </div>
              )}
              <button onClick={() => venueInputRef.current?.click()} disabled={uploadingVenue}
                className="w-full py-2 rounded-lg border border-dashed border-white/20 text-white/40 text-sm hover:border-[#c9a96e]/50 hover:text-[#c9a96e]/70 transition disabled:opacity-30">
                {uploadingVenue ? "Uploading..." : venuePhoto ? "🔄 Replace" : "📷 Upload"}
              </button>
            </div>
          </div>

          <button onClick={handleBuild} disabled={saving}
            className="w-full py-3 rounded-xl font-semibold text-black transition disabled:opacity-50"
            style={{ background: "#c9a96e" }}>
            {saving ? "Building..." : "🚀 Build & Publish Invitation"}
          </button>
        </div>
      )}
    </div>
  )
}

const OCCASION_ICONS = ["💍", "🥂", "🎓", "✝️", "🎉", "⭐"]

function BuildOccasionModal({ order }) {
  const pkg = (order.package || "gold").toLowerCase()
  const tier = pkg.includes("gold") ? "gold" : pkg.includes("silver") ? "silver" : "bronze"

  const [slug, setSlug] = useState(order.slug || `${order.groomName?.toLowerCase()}-occasion`.replace(/\s/g, ""))
  const [saving, setSaving] = useState(false)
  const [saved, setSaved] = useState(false)
  const [heroPhoto, setHeroPhoto] = useState("")
  const [venuePhoto, setVenuePhoto] = useState("")
  const [uploadingHero, setUploadingHero] = useState(false)
  const [uploadingVenue, setUploadingVenue] = useState(false)
  const [loading, setLoading] = useState(true)
  const [draftSaving, setDraftSaving] = useState(false)
  const [draftSaved, setDraftSaved] = useState(false)
  const heroInputRef = useRef(null)
  const venueInputRef = useRef(null)
  const savedDocIdRef = useRef(null)
  const [extraData, setExtraData] = useState({
    icon: order.eventIcon || "💍",
    titleAr: order.groomAr || "",
    eventTypeAr: order.eventTypeAr || "",
    subtitleAr: order.eventSubtitleAr || "",
    venuePlaceAr: order.ceremonyPlaceAr || "",
    venueAr: order.venueAr || "",
    venueMapUrl: "",
    dressCodeAr: "",
    quote: order.quote || "The best thing to hold onto in life is each other.",
    quoteAr: order.quoteAr || "أفضل ما يمكن التمسك به في الحياة هو بعضنا البعض.",
    quoteRef: order.quoteRef || "Audrey Hepburn",
    quoteRefAr: order.quoteRefAr || "",
    hideQuote: false,
    messageEn: order.messageEn || "Please join us as we celebrate this special moment together",
    messageAr: order.messageAr || "انضموا إلينا للاحتفال بهذه اللحظة المميزة معاً",
    noteEn: order.noteEn || "Your presence means the world to us.",
    noteAr: order.noteAr || "حضوركم يعني لنا الكثير.",
    rsvpDeadline: order.rsvpDeadline || "",
    music: order.music || "",
    musicStart: order.musicStart ? Number(order.musicStart) : null,
    musicEnd: order.musicEnd ? Number(order.musicEnd) : null,
    hideTimeline: false,
    tl0: formatTime12(order.tl0) || "7:00 PM", tl0loc: order.tl0loc || "", tl0locAr: order.tl0locAr || "", tl0label: order.tl0label || "Welcome Reception", tl0labelAr: "",
    tl1: formatTime12(order.tl1) || "8:00 PM", tl1loc: order.tl1loc || "", tl1locAr: order.tl1locAr || "", tl1label: order.tl1label || "Toast & Blessing", tl1labelAr: "",
    tl2: formatTime12(order.tl2) || "9:00 PM", tl2loc: order.tl2loc || "", tl2locAr: order.tl2locAr || "", tl2label: order.tl2label || "Dinner & Dancing", tl2labelAr: "",
    memoriesEnabled: false,
    hideEmojis: false,
    christmasVibes: false,
    envelopeColor: "black",
    accentColor: order.accentColor || "",
    fontColor: order.fontColor || "",
    bgColor: order.bgColor || "",
  })

  const update = (k, v) => setExtraData(p => ({ ...p, [k]: v }))

  useEffect(() => {
    const loadExisting = async () => {
      try {
        const { getDocs, getDoc, query, collection: col, where, doc: firestoreDoc } = await import("firebase/firestore")
        let d = null, docId = null
        const q = query(col(db, "invitations"), where("orderId", "==", order.id))
        const qSnap = await getDocs(q)
        if (!qSnap.empty) {
          // If a duplicate doc ever exists for this order, always use the most recently saved one
          const freshest = qSnap.docs.slice().sort((a, b) => (b.data().updatedAt?.toMillis?.() || 0) - (a.data().updatedAt?.toMillis?.() || 0))[0]
          docId = freshest.id
          d = freshest.data()
          savedDocIdRef.current = docId
          setSlug(docId)
        } else {
          const snap = await getDoc(firestoreDoc(db, "invitations", slug))
          if (snap.exists()) { d = snap.data(); docId = slug; savedDocIdRef.current = slug }
        }

        if (d) {
          setExtraData({
            icon: d.icon || order.eventIcon || "💍",
            titleAr: d.titleAr || "",
            eventTypeAr: d.eventTypeAr || "",
            subtitleAr: d.subtitleAr || "",
            venuePlaceAr: d.venue?.placeAr || "",
            venueAr: d.venue?.locationAr || "",
            venueMapUrl: d.venue?.map || "",
            dressCodeAr: d.dressCodeAr || "",
            quote: d.quote || "The best thing to hold onto in life is each other.",
            quoteAr: d.quoteAr || "أفضل ما يمكن التمسك به في الحياة هو بعضنا البعض.",
            quoteRef: d.quoteRef ?? "Audrey Hepburn",
            quoteRefAr: d.quoteRefAr ?? "",
            hideQuote: d.hideQuote ?? false,
            messageEn: d.message || "Please join us as we celebrate this special moment together",
            messageAr: d.messageAr || "انضموا إلينا للاحتفال بهذه اللحظة المميزة معاً",
            noteEn: d.noteEn || "",
            noteAr: d.noteAr || "",
            rsvpDeadline: d.rsvpDeadline || "",
            music: d.music || "",
            musicStart: d.musicStart ?? null,
            musicEnd: d.musicEnd ?? null,
            hideTimeline: d.hideTimeline ?? false,
            tl0: d.timeline?.[0]?.time || "7:00 PM", tl0loc: d.timeline?.[0]?.location || "", tl0locAr: d.timeline?.[0]?.locationAr || "", tl0label: d.timeline?.[0]?.label || "Welcome Reception", tl0labelAr: d.timeline?.[0]?.labelAr || "",
            tl1: d.timeline?.[1]?.time || "8:00 PM", tl1loc: d.timeline?.[1]?.location || "", tl1locAr: d.timeline?.[1]?.locationAr || "", tl1label: d.timeline?.[1]?.label || "Toast & Blessing", tl1labelAr: d.timeline?.[1]?.labelAr || "",
            tl2: d.timeline?.[2]?.time || "9:00 PM", tl2loc: d.timeline?.[2]?.location || "", tl2locAr: d.timeline?.[2]?.locationAr || "", tl2label: d.timeline?.[2]?.label || "Dinner & Dancing", tl2labelAr: d.timeline?.[2]?.labelAr || "",
            memoriesEnabled: d.memoriesEnabled ?? false,
            hideEmojis: d.hideEmojis ?? false,
            christmasVibes: d.christmasVibes ?? false,
            envelopeColor: d.envelopeColor || "black",
            accentColor: d.accentColor || "",
            fontColor: d.fontColor || "",
            bgColor: d.bgColor || "",
          })
          if (d.photo) setHeroPhoto(d.photo)
          if (d.venue?.photo) setVenuePhoto(d.venue.photo)
          setSaved(true)
        }
      } catch (e) { /* no existing invitation */ }
      setLoading(false)
    }
    loadExisting()
  }, [])

  if (loading) return (
    <div className="border-t border-white/5 p-5">
      <p className="text-white/20 text-xs text-center animate-pulse">Loading...</p>
    </div>
  )

  const uploadOne = async (file, setUploading, setUrl) => {
    setUploading(true)
    try {
      const apiKey = import.meta.env.VITE_IMGBB_KEY
      const formData = new FormData()
      formData.append("image", file)
      const res = await fetch(`https://api.imgbb.com/1/upload?key=${apiKey}`, { method: "POST", body: formData })
      const data = await res.json()
      if (!data.success) throw new Error(data.error?.message || "Upload failed")
      setUrl(data.data.url)
    } catch (e) {
      alert("Upload error: " + e.message)
    }
    setUploading(false)
  }

  const buildInvitationData = () => ({
    icon: extraData.icon || "💍",
    eventType: order.eventType || "",
    eventTypeAr: extraData.eventTypeAr || order.eventType || "",
    title: order.groomName,
    titleAr: extraData.titleAr || order.groomName,
    subtitle: order.eventSubtitle || "",
    subtitleAr: extraData.subtitleAr || order.eventSubtitle || "",
    date: order.weddingDate + "T19:00:00",
    template: "occasion",
    photo: heroPhoto || "",
    venue: {
      label: "The Celebration", labelAr: "الاحتفال",
      time: formatTime12(order.ceremonyTime),
      place: order.ceremonyPlace || "",
      placeAr: extraData.venuePlaceAr || order.ceremonyPlace || "",
      location: order.city || "",
      locationAr: extraData.venueAr || order.city || "",
      map: extraData.venueMapUrl || null,
      photo: venuePhoto || "",
    },
    dressCode: order.dressCode || "",
    dressCodeAr: extraData.dressCodeAr || "",
    quote: extraData.quote,
    quoteAr: extraData.quoteAr,
    quoteRef: extraData.quoteRef,
    quoteRefAr: extraData.quoteRefAr,
    hideQuote: extraData.hideQuote ?? false,
    message: extraData.messageEn,
    messageAr: extraData.messageAr,
    noteEn: extraData.noteEn || "",
    noteAr: extraData.noteAr || "",
    rsvpDeadline: extraData.rsvpDeadline || "",
    music: extraData.music,
    musicStart: extraData.musicStart ?? null,
    musicEnd: extraData.musicEnd ?? null,
    hideTimeline: extraData.hideTimeline ?? false,
    timeline: [
      { time: extraData.tl0, label: extraData.tl0label || "Welcome Reception", labelAr: extraData.tl0labelAr || extraData.tl0label || "", location: extraData.tl0loc, locationAr: extraData.tl0locAr || extraData.tl0loc },
      { time: extraData.tl1, label: extraData.tl1label || "Toast & Blessing", labelAr: extraData.tl1labelAr || extraData.tl1label || "", location: extraData.tl1loc, locationAr: extraData.tl1locAr || extraData.tl1loc },
      { time: extraData.tl2, label: extraData.tl2label || "Dinner & Dancing", labelAr: extraData.tl2labelAr || extraData.tl2label || "", location: extraData.tl2loc, locationAr: extraData.tl2locAr || extraData.tl2loc },
    ],
    memoriesEnabled: extraData.memoriesEnabled ?? false,
    hideEmojis: extraData.hideEmojis ?? false,
    christmasVibes: extraData.christmasVibes ?? false,
    envelopeColor: extraData.envelopeColor || "black",
    accentColor: extraData.accentColor || "",
    fontColor: extraData.fontColor || "",
    bgColor: extraData.bgColor || "",
    package: order.package,
    orderId: order.id,
    updatedAt: new Date(),
  })

  const handleSaveDraft = async () => {
    if (!slug) return alert("Please enter an Invitation URL Slug first")
    setDraftSaving(true)
    try {
      const { setDoc, doc: firestoreDoc } = await import("firebase/firestore")
      await setDoc(firestoreDoc(db, "invitations", slug), { ...buildInvitationData(), _draft: true }, { merge: true })
      if (savedDocIdRef.current && savedDocIdRef.current !== slug) {
        const { deleteDoc } = await import("firebase/firestore")
        await deleteDoc(firestoreDoc(db, "invitations", savedDocIdRef.current)).catch(() => {})
      }
      savedDocIdRef.current = slug
      await updateDoc(firestoreDoc(db, "orders", order.id), { slug })
      setDraftSaved(true)
      setTimeout(() => setDraftSaved(false), 3000)
    } catch (e) {
      alert("Save draft error: " + e.message)
    }
    setDraftSaving(false)
  }

  const handleBuild = async () => {
    setSaving(true)
    try {
      const { setDoc, doc } = await import("firebase/firestore")
      await setDoc(doc(db, "invitations", slug), { ...buildInvitationData(), slug, createdAt: new Date() }, { merge: true })
      if (savedDocIdRef.current && savedDocIdRef.current !== slug) {
        const { deleteDoc } = await import("firebase/firestore")
        await deleteDoc(doc(db, "invitations", savedDocIdRef.current)).catch(() => {})
      }
      savedDocIdRef.current = slug
      await updateDoc(doc(db, "orders", order.id), { status: "delivered" })
      setSaved(true)
    } catch (e) {
      alert("Error: " + e.message)
    }
    setSaving(false)
  }

  const liveUrl = `https://www.lumivite.net/i/${slug}`
  const previewUrl = `https://www.lumivite.net/api/preview/${slug}`
  const dashboardUrl = `https://www.lumivite.net/dashboard/${slug}`

  return (
    <div className="border-t border-white/5 p-5">
      <div className="flex items-center justify-between mb-4">
        <p className="text-[#c9a96e] text-xs uppercase tracking-widest font-semibold">✨ Build Event Invitation</p>
        <button onClick={handleSaveDraft} disabled={draftSaving}
          className="text-xs px-4 py-1.5 rounded-full font-medium transition disabled:opacity-50"
          style={{ background: draftSaved ? "rgba(74,222,128,0.15)" : "rgba(201,169,110,0.12)", border: `1px solid ${draftSaved ? "rgba(74,222,128,0.4)" : "rgba(201,169,110,0.35)"}`, color: draftSaved ? "#4ade80" : "#c9a96e" }}>
          {draftSaving ? "Saving…" : draftSaved ? "✓ Saved" : "💾 Save Draft"}
        </button>
      </div>

      {saved ? (
        <div className="bg-[#4ade80]/10 border border-[#4ade80]/20 rounded-xl p-4">
          <div className="flex items-center justify-between mb-3">
            <p className="text-[#4ade80] font-medium">✅ Invitation is LIVE!</p>
            <button onClick={() => setSaved(false)}
              className="text-xs px-3 py-1 rounded-lg border border-white/10 text-white/40 hover:text-white hover:border-white/30 transition">
              ✏️ Edit
            </button>
          </div>
          <div className="space-y-2 mb-3">
            <div>
              <p className="text-white/30 text-xs mb-1">💌 Invitation Link (share with guests)</p>
              <a href={liveUrl} target="_blank" rel="noopener noreferrer"
                className="text-[#c9a96e] text-xs underline break-all">{liveUrl}</a>
            </div>
            <div>
              <p className="text-white/30 text-xs mb-1">📊 RSVP Dashboard</p>
              <a href={dashboardUrl} target="_blank" rel="noopener noreferrer"
                className="text-[#c9a96e] text-xs underline break-all">{dashboardUrl}</a>
            </div>
            {extraData.memoriesEnabled && (
              <div>
                <p className="text-white/30 text-xs mb-1">📸 Memory Wall — Upload (QR / share with guests)</p>
                <a href={`https://www.lumivite.net/memories/${slug}`} target="_blank" rel="noopener noreferrer"
                  className="text-[#c9a96e] text-xs underline break-all">https://www.lumivite.net/memories/{slug}</a>
              </div>
            )}
            {extraData.memoriesEnabled && (
              <div>
                <p className="text-white/30 text-xs mb-1">👀 Memory Wall — View (private, send to the client)</p>
                <a href={`https://www.lumivite.net/memories/${slug}/view`} target="_blank" rel="noopener noreferrer"
                  className="text-[#c9a96e] text-xs underline break-all">https://www.lumivite.net/memories/{slug}/view</a>
              </div>
            )}
          </div>
          <div className="flex gap-2 justify-center flex-wrap">
            <button onClick={() => navigator.clipboard.writeText(liveUrl).then(() => alert("Invitation link copied!"))}
              className="text-xs px-3 py-2 rounded-xl border border-white/10 text-white/50 hover:border-[#c9a96e] hover:text-[#c9a96e] transition">
              📋 Copy Invitation
            </button>
            <button onClick={() => navigator.clipboard.writeText(dashboardUrl).then(() => alert("Dashboard link copied!"))}
              className="text-xs px-3 py-2 rounded-xl border border-white/10 text-white/50 hover:border-[#c9a96e] hover:text-[#c9a96e] transition">
              📊 Copy Dashboard
            </button>
            {extraData.memoriesEnabled && (
              <button onClick={() => navigator.clipboard.writeText(`https://www.lumivite.net/memories/${slug}`).then(() => alert("Memory wall upload link copied!"))}
                className="text-xs px-3 py-2 rounded-xl border border-white/10 text-white/50 hover:border-[#c9a96e] hover:text-[#c9a96e] transition">
                📸 Copy Upload Link
              </button>
            )}
            {extraData.memoriesEnabled && (
              <button onClick={() => downloadQrFor(`https://www.lumivite.net/memories/${slug}`, `memory-wall-qr-${slug}.png`)}
                className="text-xs px-3 py-2 rounded-xl border border-white/10 text-white/50 hover:border-[#c9a96e] hover:text-[#c9a96e] transition">
                📱 Download Memory Wall QR
              </button>
            )}
            {extraData.memoriesEnabled && (
              <button onClick={() => navigator.clipboard.writeText(`https://www.lumivite.net/memories/${slug}/view`).then(() => alert("Memory wall view link (for the client) copied!"))}
                className="text-xs px-3 py-2 rounded-xl border border-white/10 text-white/50 hover:border-[#c9a96e] hover:text-[#c9a96e] transition">
                👀 Copy View Link
              </button>
            )}
            <a href={`https://wa.me/${order.yourPhone?.replace(/[^0-9]/g,"")}?text=${encodeURIComponent(`Hi ${order.yourName}! ${extraData.icon} Your ${order.eventType || "event"} invitation is ready!\n\n📩 Invitation link (share with guests):\n${previewUrl}\n\n📊 Your RSVP dashboard (see who's attending):\n${dashboardUrl}\n\n🤍 Lumivite`)}`}
              target="_blank" rel="noopener noreferrer"
              className="text-xs px-3 py-2 rounded-xl text-black font-medium transition"
              style={{ background: "#25D366" }}>
              💬 Send Both to Client
            </a>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex items-center gap-2 px-3 py-2 rounded-xl border text-xs font-semibold"
            style={{ background: "rgba(191,161,95,0.07)", borderColor: "rgba(191,161,95,0.3)", color: "#bfa15f" }}>
            ✨ All-Inclusive Package — $80
          </div>

          <div>
            <label className="text-white/30 text-xs mb-1 block">✨ Crest Icon</label>
            <div className="flex gap-2">
              {OCCASION_ICONS.map(icon => (
                <button key={icon} type="button" onClick={() => update("icon", icon)}
                  className="w-11 h-11 rounded-xl border text-lg flex items-center justify-center transition"
                  style={{ borderColor: extraData.icon === icon ? "#c9a96e" : "rgba(255,255,255,0.1)", background: extraData.icon === icon ? "rgba(201,169,110,0.12)" : "rgba(255,255,255,0.03)" }}>
                  {icon}
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-white/30 text-xs mb-1 block">🎬 Envelope Color</label>
            <div className="flex gap-3">
              {[
                { id: "black", label: "⬛ Black", desc: "Classic dark" },
                { id: "white", label: "⬜ White", desc: "Clean & bright" },
                { id: "creamy", label: "🟡 Creamy", desc: "Warm & elegant" },
                { id: "burgundy", label: "🟥 Burgundy", desc: "Rich & romantic" },
              ].map(opt => (
                <button key={opt.id} type="button" onClick={() => update("envelopeColor", opt.id)}
                  className="flex-1 py-2.5 px-3 rounded-xl border text-xs font-medium transition text-center"
                  style={{
                    borderColor: extraData.envelopeColor === opt.id ? "#c9a96e" : "rgba(255,255,255,0.1)",
                    background: extraData.envelopeColor === opt.id ? "rgba(201,169,110,0.12)" : "rgba(255,255,255,0.03)",
                    color: extraData.envelopeColor === opt.id ? "#c9a96e" : "rgba(255,255,255,0.45)",
                  }}>
                  {opt.label}
                  <span className="block text-white/25 text-xs font-normal mt-0.5">{opt.desc}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <label className="text-white/30 text-xs mb-1 block">🎨 Invitation Accent Color (optional — overrides the template default)</label>
            <div className="flex items-center gap-3">
              <input type="color" value={extraData.accentColor || "#c9a96e"} onChange={e => update("accentColor", e.target.value)}
                className="w-10 h-10 rounded-lg border border-white/10 bg-transparent cursor-pointer p-0" />
              <input value={extraData.accentColor} onChange={e => update("accentColor", e.target.value)}
                placeholder="Leave blank for the template's default color"
                className="flex-1 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm font-mono focus:outline-none focus:border-[#c9a96e]" />
              {extraData.accentColor && (
                <button type="button" onClick={() => update("accentColor", "")}
                  className="text-xs px-3 py-2 rounded-lg border border-white/10 text-white/40 hover:text-white/70 hover:border-white/20 transition">
                  Reset
                </button>
              )}
            </div>
          </div>

          {/* Font Color — a stronger override than Accent Color: recolors literally every piece of text (headings, body copy, RSVP form) to one color */}
          <div>
            <label className="text-white/30 text-xs mb-1 block">✒️ Invitation Font Color (optional — recolors ALL text, including RSVP)</label>
            <div className="flex items-center gap-3">
              <input type="color" value={extraData.fontColor || "#ffffff"} onChange={e => update("fontColor", e.target.value)}
                className="w-10 h-10 rounded-lg border border-white/10 bg-transparent cursor-pointer p-0" />
              <input value={extraData.fontColor} onChange={e => update("fontColor", e.target.value)}
                placeholder="Leave blank for the template's default text color"
                className="flex-1 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm font-mono focus:outline-none focus:border-[#c9a96e]" />
              {extraData.fontColor && (
                <button type="button" onClick={() => update("fontColor", "")}
                  className="text-xs px-3 py-2 rounded-lg border border-white/10 text-white/40 hover:text-white/70 hover:border-white/20 transition">
                  Reset
                </button>
              )}
            </div>
            <p className="text-white/25 text-xs mt-1">Overrides every single text color on the invitation — headings, body text, RSVP labels and buttons — with this one color, including over the Accent Color above. Leave blank unless the client specifically wants a monochrome look.</p>
          </div>

          {/* Background Color — recolors every solid panel/section background (page, cards, RSVP form) to one color */}
          <div>
            <label className="text-white/30 text-xs mb-1 block">🖼️ Invitation Background Color (optional — recolors ALL backgrounds)</label>
            <div className="flex items-center gap-3">
              <input type="color" value={extraData.bgColor || "#0d0a08"} onChange={e => update("bgColor", e.target.value)}
                className="w-10 h-10 rounded-lg border border-white/10 bg-transparent cursor-pointer p-0" />
              <input value={extraData.bgColor} onChange={e => update("bgColor", e.target.value)}
                placeholder="Leave blank for the template's default background"
                className="flex-1 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm font-mono focus:outline-none focus:border-[#c9a96e]" />
              {extraData.bgColor && (
                <button type="button" onClick={() => update("bgColor", "")}
                  className="text-xs px-3 py-2 rounded-lg border border-white/10 text-white/40 hover:text-white/70 hover:border-white/20 transition">
                  Reset
                </button>
              )}
            </div>
            <p className="text-white/25 text-xs mt-1">Overrides every solid background on the invitation — the page, cards, panels, and the RSVP form — with this one color. Pick a Font Color above with good contrast against it, or text can become hard to read.</p>
          </div>

          <div>
            <label className="text-white/30 text-xs mb-1 block">Invitation URL Slug</label>
            <div className="flex items-center gap-2">
              <span className="text-white/20 text-sm">lumivite.net/i/</span>
              <input value={slug} onChange={e => setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9_-]/g, "-"))}
                className="flex-1 bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-white/30 text-xs mb-1 block">Title (Arabic)</label>
              <input value={extraData.titleAr} onChange={e => update("titleAr", e.target.value)}
                placeholder="ليا ومارك" dir="rtl"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            </div>
            <div>
              <label className="text-white/30 text-xs mb-1 block">Event Type (Arabic)</label>
              <input value={extraData.eventTypeAr} onChange={e => update("eventTypeAr", e.target.value)}
                placeholder="خطوبة" dir="rtl"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            </div>
          </div>
          <div>
            <label className="text-white/30 text-xs mb-1 block">Tagline (Arabic)</label>
            <input value={extraData.subtitleAr} onChange={e => update("subtitleAr", e.target.value)}
              placeholder="يُعلنان خطوبتهما" dir="rtl"
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
          </div>
          <div>
            <label className="text-white/30 text-xs mb-1 block">Dress Code (Arabic)</label>
            <input value={extraData.dressCodeAr} onChange={e => update("dressCodeAr", e.target.value)}
              placeholder="أنيق راقٍ" dir="rtl"
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
          </div>

          {/* Sub-heading message */}
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-white/30 text-xs mb-1 block">Message (English)</label>
              <input value={extraData.messageEn} onChange={e => update("messageEn", e.target.value)}
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            </div>
            <div>
              <label className="text-white/30 text-xs mb-1 block">Message (Arabic)</label>
              <input value={extraData.messageAr} onChange={e => update("messageAr", e.target.value)}
                dir="rtl"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            </div>
          </div>

          {/* Quote */}
          <label className="flex items-center gap-3 cursor-pointer select-none">
            <input type="checkbox" checked={extraData.hideQuote ?? false} onChange={e => update("hideQuote", e.target.checked)}
              className="w-4 h-4 rounded accent-[#c9a96e]" />
            <p className="text-white/60 text-sm">🚫 Hide quote section</p>
          </label>
          <div style={{ opacity: extraData.hideQuote ? 0.3 : 1, pointerEvents: extraData.hideQuote ? "none" : "auto" }}>
            <label className="text-white/30 text-xs mb-1 block">Quote (English)</label>
            <input value={extraData.quote} onChange={e => update("quote", e.target.value)}
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
          </div>
          <div style={{ opacity: extraData.hideQuote ? 0.3 : 1, pointerEvents: extraData.hideQuote ? "none" : "auto" }}>
            <label className="text-white/30 text-xs mb-1 block">Quote (Arabic)</label>
            <input value={extraData.quoteAr} onChange={e => update("quoteAr", e.target.value)}
              dir="rtl"
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
          </div>
          <div style={{ opacity: extraData.hideQuote ? 0.3 : 1, pointerEvents: extraData.hideQuote ? "none" : "auto" }}>
            <label className="text-white/30 text-xs mb-1 block">Quote Author / Reference</label>
            <input value={extraData.quoteRef} onChange={e => update("quoteRef", e.target.value)}
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            <label className="text-white/30 text-xs mb-1 mt-2 block">Quote Author / Reference (Arabic — optional, falls back to the English version)</label>
            <input value={extraData.quoteRefAr} onChange={e => update("quoteRefAr", e.target.value)}
              dir="rtl"
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
          </div>

          {/* Music — Silver and Gold only */}
          {tier !== "bronze" && <div>
            <label className="text-white/30 text-xs mb-1 block">Music URL (optional)</label>
            <input value={extraData.music} onChange={e => update("music", e.target.value)}
              placeholder="https://... or leave empty for default"
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            <div className="flex gap-3 mt-2">
              <div className="flex-1">
                <label className="text-white/25 text-xs mb-1 block">Start (seconds)</label>
                <input type="number" min="0" value={extraData.musicStart ?? ""} onChange={e => update("musicStart", e.target.value === "" ? null : Number(e.target.value))}
                  placeholder="0"
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
              </div>
              <div className="flex-1">
                <label className="text-white/25 text-xs mb-1 block">End (seconds)</label>
                <input type="number" min="0" value={extraData.musicEnd ?? ""} onChange={e => update("musicEnd", e.target.value === "" ? null : Number(e.target.value))}
                  placeholder="leave empty to play full track"
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
              </div>
            </div>
          </div>}

          {/* RSVP Deadline */}
          <div>
            <label className="text-white/30 text-xs mb-1 block">RSVP Deadline</label>
            <input type="date" value={extraData.rsvpDeadline} onChange={e => update("rsvpDeadline", e.target.value)}
              className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
          </div>

          {/* Venue details */}
          <p className="text-white/20 text-xs uppercase tracking-widest pt-1">📍 Venue Details</p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-white/30 text-xs mb-1 block">Venue Place (Arabic)</label>
              <input value={extraData.venuePlaceAr} onChange={e => update("venuePlaceAr", e.target.value)}
                dir="rtl"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            </div>
            <div>
              <label className="text-white/30 text-xs mb-1 block">Hero Location Text (Arabic)</label>
              <input value={extraData.venueAr} onChange={e => update("venueAr", e.target.value)}
                dir="rtl"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            </div>
          </div>
          {tier === "gold" && (
            <div>
              <label className="text-white/30 text-xs mb-1 block">Venue — Google Maps URL</label>
              <input value={extraData.venueMapUrl} onChange={e => update("venueMapUrl", e.target.value)}
                placeholder="https://maps.google.com/?q=..."
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            </div>
          )}

          {/* Program */}
          <p className="text-white/20 text-xs uppercase tracking-widest pt-1">🕐 Program</p>
          <label className="flex items-center gap-3 cursor-pointer select-none">
            <input type="checkbox" checked={extraData.hideTimeline ?? false} onChange={e => update("hideTimeline", e.target.checked)}
              className="w-4 h-4 rounded accent-[#c9a96e]" />
            <p className="text-white/60 text-sm">🚫 Hide program section</p>
          </label>
          {["tl0", "tl1", "tl2"].map((key, i) => (
            <div key={key} className="border border-white/8 rounded-xl p-3 space-y-2">
              <p className="text-white/30 text-xs">Program Item {i + 1}</p>
              <div className="grid grid-cols-2 gap-2">
                <input value={extraData[key + "label"]} onChange={e => update(key + "label", e.target.value)}
                  placeholder="Label (English)"
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
                <input value={extraData[key + "labelAr"]} onChange={e => update(key + "labelAr", e.target.value)}
                  placeholder="العنوان بالعربية" dir="rtl"
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <input value={extraData[key]} onChange={e => update(key, e.target.value)}
                  placeholder="Time"
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
                <input value={extraData[key + "loc"]} onChange={e => update(key + "loc", e.target.value)}
                  placeholder="Location"
                  className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
              </div>
              <input value={extraData[key + "locAr"]} onChange={e => update(key + "locAr", e.target.value)}
                placeholder="الموقع بالعربية" dir="rtl"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e]" />
            </div>
          ))}

          {/* Additional Note */}
          <p className="text-white/20 text-xs uppercase tracking-widest pt-1">📝 Additional Note (optional)</p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-white/30 text-xs mb-1 block">Note (English)</label>
              <textarea value={extraData.noteEn} onChange={e => update("noteEn", e.target.value)}
                rows={3}
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e] resize-none" />
            </div>
            <div>
              <label className="text-white/30 text-xs mb-1 block">Note (Arabic)</label>
              <textarea value={extraData.noteAr} onChange={e => update("noteAr", e.target.value)}
                rows={3} dir="rtl"
                className="w-full bg-white/5 border border-white/10 rounded-lg px-3 py-2 text-white text-sm focus:outline-none focus:border-[#c9a96e] resize-none" />
            </div>
          </div>

          {/* Memories feature toggle — Gold only */}
          {tier === "gold" && <div className="border border-white/8 rounded-xl p-4" style={{ background: "rgba(196,163,90,0.03)" }}>
            <label className="flex items-center gap-3 cursor-pointer select-none">
              <input type="checkbox" checked={extraData.memoriesEnabled ?? false} onChange={e => update("memoriesEnabled", e.target.checked)}
                className="w-4 h-4 rounded accent-[#c9a96e]" />
              <div>
                <p className="text-white/60 text-sm">📸 Enable Guest Memory Upload</p>
                <p className="text-white/25 text-xs mt-0.5">Guests can upload photos from the event to a shared memory wall</p>
              </div>
            </label>
          </div>}

          {/* Hide decorative emojis toggle */}
          <div className="border border-white/8 rounded-xl p-4" style={{ background: "rgba(255,255,255,0.02)" }}>
            <label className="flex items-center gap-3 cursor-pointer select-none">
              <input type="checkbox" checked={extraData.hideEmojis ?? false} onChange={e => update("hideEmojis", e.target.checked)}
                className="w-4 h-4 rounded accent-[#c9a96e]" />
              <p className="text-white/60 text-sm">✨ Hide decorative sparkles</p>
            </label>
          </div>

          {/* Christmas Vibes toggle */}
          <div className="border border-white/8 rounded-xl p-4" style={{ background: "rgba(255,255,255,0.02)" }}>
            <label className="flex items-center gap-3 cursor-pointer select-none">
              <input type="checkbox" checked={extraData.christmasVibes ?? false} onChange={e => update("christmasVibes", e.target.checked)}
                className="w-4 h-4 rounded accent-[#c9a96e]" />
              <p className="text-white/60 text-sm">🎄 Christmas Vibes (falling holiday emojis)</p>
            </label>
          </div>

          {/* Photo Uploads */}
          <p className="text-white/20 text-xs uppercase tracking-widest pt-1">📷 Photos</p>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="text-white/30 text-xs mb-1 block">Hero Photo (behind the title)</label>
              <input ref={heroInputRef} type="file" accept="image/*" className="hidden"
                onChange={e => e.target.files[0] && uploadOne(e.target.files[0], setUploadingHero, setHeroPhoto)} />
              {heroPhoto && (
                <div className="relative aspect-square rounded-lg overflow-hidden mb-2 group">
                  <img src={heroPhoto} alt="Invitation hero photo" className="w-full h-full object-cover" />
                  <button onClick={() => setHeroPhoto("")}
                    className="absolute top-1 right-1 bg-black/70 text-white text-xs w-5 h-5 rounded-full opacity-0 group-hover:opacity-100 transition flex items-center justify-center">×</button>
                </div>
              )}
              <button onClick={() => heroInputRef.current?.click()} disabled={uploadingHero}
                className="w-full py-2 rounded-lg border border-dashed border-white/20 text-white/40 text-sm hover:border-[#c9a96e]/50 hover:text-[#c9a96e]/70 transition disabled:opacity-30">
                {uploadingHero ? "Uploading..." : heroPhoto ? "🔄 Replace" : "📷 Upload"}
              </button>
            </div>
            <div>
              <label className="text-white/30 text-xs mb-1 block">Venue Photo</label>
              <input ref={venueInputRef} type="file" accept="image/*" className="hidden"
                onChange={e => e.target.files[0] && uploadOne(e.target.files[0], setUploadingVenue, setVenuePhoto)} />
              {venuePhoto && (
                <div className="relative aspect-square rounded-lg overflow-hidden mb-2 group">
                  <img src={venuePhoto} alt="Venue photo" className="w-full h-full object-cover" />
                  <button onClick={() => setVenuePhoto("")}
                    className="absolute top-1 right-1 bg-black/70 text-white text-xs w-5 h-5 rounded-full opacity-0 group-hover:opacity-100 transition flex items-center justify-center">×</button>
                </div>
              )}
              <button onClick={() => venueInputRef.current?.click()} disabled={uploadingVenue}
                className="w-full py-2 rounded-lg border border-dashed border-white/20 text-white/40 text-sm hover:border-[#c9a96e]/50 hover:text-[#c9a96e]/70 transition disabled:opacity-30">
                {uploadingVenue ? "Uploading..." : venuePhoto ? "🔄 Replace" : "📷 Upload"}
              </button>
            </div>
          </div>

          <button onClick={handleBuild} disabled={saving}
            className="w-full py-3 rounded-xl font-semibold text-black transition disabled:opacity-50"
            style={{ background: "#c9a96e" }}>
            {saving ? "Building..." : "🚀 Build & Publish Invitation"}
          </button>
        </div>
      )}
    </div>
  )
}



export default function Admin() {
  const [tab, setTab] = useState("orders")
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
        alert("No saved guest list found for this wedding yet.")
      }
    } catch {
      if (!silent) alert("Couldn't load the saved list — try again.")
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

  const fetchAll = async () => {
    setLoading(true)
    try {
      const [oSnap, rSnap] = await Promise.all([
        getDocs(query(collection(db, "orders"), orderBy("createdAt", "desc"))),
        getDocs(query(collection(db, "rsvps"), orderBy("createdAt", "desc"))),
      ])
      setOrders(oSnap.docs.map(d => ({ id: d.id, ...d.data() })))
      setRsvps(dedupeRsvps(rSnap.docs.map(d => ({ id: d.id, ...d.data() }))))
    } catch (e) { console.error(e) }
    setLoading(false)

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
        fetchAll()
      } else {
        alert(data.error || "Could not create venue")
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
    if (!confirm("Delete this venue account? This also deletes their login.")) return
    try {
      const token = await ownerAuth.currentUser.getIdToken()
      const res = await fetch(`/api/venues?id=${encodeURIComponent(id)}`, {
        method: "DELETE",
        headers: { Authorization: `Bearer ${token}` },
      })
      if (res.ok) setVenues(vs => vs.filter(v => v.id !== id))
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
    if (!confirm("Delete this finance entry?")) return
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
    if (!confirm("Delete this planner link? This can't be undone.")) return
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
    } catch (e) { alert("Error: " + e.message) }
  }

  const handleDeleteOrder = async (orderId) => {
    if (!confirm("Delete this order? This will also delete the invitation and all RSVPs. Cannot be undone.")) return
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
    } catch (e) { alert("Error: " + e.message) }
  }

  const handleDeleteRsvp = async (rsvpId) => {
    if (!confirm("Remove this RSVP?")) return
    try {
      await deleteDoc(doc(db, "rsvps", rsvpId))
      setRsvps(prev => prev.filter(r => r.id !== rsvpId))
    } catch (e) { alert("Error: " + e.message) }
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
      if (!res.ok) { alert("Backup failed — try again."); return }
      const blob = await res.blob()
      const a = document.createElement("a")
      a.href = URL.createObjectURL(blob)
      a.download = `lumivite-backup-${new Date().toISOString().slice(0, 10)}.json`
      a.click()
    } catch (e) {
      alert("Backup failed — try again.")
    }
    setBackingUp(false)
  }

  return (
    <div className="min-h-screen bg-[#0a0806] text-white" style={{ colorScheme: "dark" }}>

      {/* Header */}
      <div className="border-b border-white/5 px-6 py-4 flex items-center justify-between">
        <div>
          <h1 className="font-serif text-2xl text-[#c9a96e]">Lumivite</h1>
          <p className="text-white/30 text-xs">Admin Dashboard</p>
        </div>
        <div className="flex items-center gap-3">
          <button onClick={fetchAll} className="text-white/40 hover:text-white text-sm transition px-3 py-2 rounded-lg hover:bg-white/5">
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
        </div>
      </div>

      <div className="max-w-6xl mx-auto px-6 py-8">

        {/* Stats Row */}
        <div className="grid grid-cols-2 md:grid-cols-4 gap-4 mb-8">
          {[
            { label: "Total Orders", value: orders.length, icon: "📦", color: "#c9a96e" },
            { label: "Total RSVPs", value: rsvps.length, icon: "💌", color: "#c9a96e" },
            { label: "Attending", value: attending, icon: "✅", color: "#4ade80" },
            { label: "Total Guests", value: totalPersons, icon: "👥", color: "#60a5fa" },
          ].map((s, i) => (
            <motion.div key={i} initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }}
              transition={{ delay: i * 0.05 }}
              className="bg-white/3 border border-white/8 rounded-2xl p-5">
              <div className="flex items-center justify-between mb-2">
                <span className="text-2xl">{s.icon}</span>
                <span className="text-3xl font-light" style={{ color: s.color }}>{s.value}</span>
              </div>
              <p className="text-white/40 text-xs uppercase tracking-wider">{s.label}</p>
            </motion.div>
          ))}
        </div>

        {/* Tabs */}
        <div className="flex gap-2 mb-6">
          {[
            { id: "orders", label: `Orders (${orders.length})`, icon: "📦" },
            { id: "rsvps", label: `RSVPs (${rsvps.length})`, icon: "💌" },
            { id: "guests", label: "Guest Links", icon: "🔗" },
            { id: "planner", label: "Planner Orders", icon: "🧑‍💼" },
            { id: "venues", label: "Partners", icon: "🏛️" },
            { id: "finance", label: "Finance", icon: "💰" },
          ].map(t => (
            <button key={t.id} onClick={() => setTab(t.id)}
              className="px-5 py-2.5 rounded-xl text-sm font-medium transition"
              style={{ background: tab === t.id ? "#c9a96e" : "rgba(255,255,255,0.05)", color: tab === t.id ? "black" : "rgba(255,255,255,0.5)" }}>
              {t.icon} {t.label}
            </button>
          ))}
        </div>

        {loading ? (
          <div className="text-center py-20 text-white/30">Loading...</div>
        ) : (

          <>
            {/* ORDERS TAB */}
            {tab === "orders" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <div className="flex justify-between items-center mb-4">
                  <p className="text-white/40 text-sm">{orders.length} orders received</p>
                  <button onClick={exportOrders}
                    className="text-sm px-4 py-2 rounded-xl border border-white/10 text-white/50 hover:border-[#c9a96e] hover:text-[#c9a96e] transition">
                    ⬇ Export CSV
                  </button>
                </div>

                {orders.length === 0 ? (
                  <div className="text-center py-20 text-white/20">No orders yet</div>
                ) : (
                  <div className="grid gap-4">
                    {orders.slice(orderPage * ORDERS_PER_PAGE, (orderPage + 1) * ORDERS_PER_PAGE).map(order => (
                      <motion.div key={order.id} layout
                        className="bg-white/3 border border-white/8 rounded-2xl overflow-hidden hover:border-[#c9a96e]/20 transition cursor-pointer"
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
                                        color: (order.status || "pending_payment") === key ? cfg.color : "rgba(255,255,255,0.3)",
                                        borderColor: (order.status || "pending_payment") === key ? cfg.color : "rgba(255,255,255,0.1)",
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
                                    style={{ background: seatingOrderId === order.id ? "rgba(201,169,110,0.15)" : "rgba(255,255,255,0.05)", color: seatingOrderId === order.id ? "#c9a96e" : "rgba(255,255,255,0.5)", border: "1px solid rgba(201,169,110,0.25)" }}>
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
                {orders.length > ORDERS_PER_PAGE && (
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
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>

                {/* Wedding Selector */}
                {weddings.length > 1 && (
                  <div className="flex gap-2 mb-4 flex-wrap">
                    <button onClick={() => { setRsvpWedding("all"); setRsvpFilter("all") }}
                      className="px-4 py-2 rounded-xl text-xs font-medium transition"
                      style={{ background: rsvpWedding === "all" ? "#c9a96e" : "rgba(255,255,255,0.05)", color: rsvpWedding === "all" ? "black" : "rgba(255,255,255,0.5)" }}>
                      📋 All Events
                    </button>
                    {weddings.map(w => (
                      <button key={w} onClick={() => { setRsvpWedding(w); setRsvpFilter("all") }}
                        className="px-4 py-2 rounded-xl text-xs font-medium transition"
                        style={{ background: rsvpWedding === w ? "#c9a96e" : "rgba(255,255,255,0.05)", color: rsvpWedding === w ? "black" : "rgba(255,255,255,0.5)" }}>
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
                        style={{ background: rsvpFilter === f.id ? "#c9a96e" : "rgba(255,255,255,0.05)", color: rsvpFilter === f.id ? "black" : "rgba(255,255,255,0.5)" }}>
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
                  <div className="grid gap-3">
                    {filteredRsvps.map(rsvp => (
                      <motion.div key={rsvp.id} layout
                        className="bg-white/3 border border-white/8 rounded-xl p-4 flex items-center gap-4 hover:border-white/15 transition">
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
                  </div>
                )}
              </motion.div>
            )}
            {/* GUEST LINKS TAB */}
            {tab === "guests" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <div className="max-w-2xl">
                  <p className="text-white/40 text-sm mb-6">
                    Generate a personalized invitation link per guest — their name will be pre-filled in the RSVP form automatically.
                  </p>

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
                  <div className="mb-6">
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

                  {/* Guest names input */}
                  <div className="mb-6">
                    <div className="flex items-center justify-between mb-2">
                      <label className="text-white/30 text-xs uppercase tracking-widest">
                        Guest List <span className="text-white/20 normal-case font-normal">(one per line — add ", 2" for couples/families, then ", NO" to hide the gift registry from them)</span>
                      </label>
                      <div className="flex items-center gap-2">
                        {guestSlug && (
                          <button type="button" onClick={() => restoreSavedGuestList(guestSlug)} disabled={guestListRestoring}
                            className="text-xs px-3 py-1.5 rounded-lg border transition flex items-center gap-1.5 disabled:opacity-50"
                            style={{ borderColor: "rgba(255,255,255,0.15)", color: "rgba(255,255,255,0.5)" }}>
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
                      <p className="text-xs mt-1" style={{ color: guestListSaveStatus === "error" ? "#f87171" : guestListSaveStatus === "saved" ? "#4ade80" : "rgba(255,255,255,0.25)" }}>
                        {guestListSaveStatus === "saving" && "Saving list..."}
                        {guestListSaveStatus === "saved" && "✓ Saved — the dashboard will now show who hasn't replied yet"}
                        {guestListSaveStatus === "error" && "Couldn't save the list — check the slug is correct"}
                      </p>
                    )}
                  </div>

                  {/* Generated links */}
                  {guestLinks.length > 0 && guestSlug && (
                    <div>
                      <div className="flex items-center justify-between mb-3">
                        <p className="text-[#c9a96e] text-xs uppercase tracking-widest">{guestLinks.length} Personalized Links</p>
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
                              background: sent ? "rgba(248,113,113,0.08)" : "rgba(255,255,255,0.03)",
                              border: `1px solid ${sent ? "rgba(248,113,113,0.35)" : "rgba(255,255,255,0.08)"}`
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
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <div className="max-w-2xl">
                  <p className="text-white/40 text-sm mb-6">
                    Generate a locked order link for a wedding planner or a custom-price deal. The client opens the link, starts straight at Details, and never sees package pricing or a back button — the package, template, and price are already fixed by you.
                  </p>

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
                          style={{ background: plannerForm.eventType === opt.id ? "#c9a96e" : "rgba(255,255,255,0.05)", color: plannerForm.eventType === opt.id ? "black" : "rgba(255,255,255,0.5)" }}>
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
                              style={{ background: plannerForm.package === id ? packageColor[id] : "rgba(255,255,255,0.05)", color: plannerForm.package === id ? "black" : "rgba(255,255,255,0.5)" }}>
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
                                style={{ background: plannerForm.template === id ? "#c9a96e" : "rgba(255,255,255,0.05)", color: plannerForm.template === id ? "black" : "rgba(255,255,255,0.5)" }}>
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

                  {plannerLinks.length > 0 && (
                    <div className="mt-8">
                      <p className="text-[#c9a96e] text-xs uppercase tracking-widest mb-3">{plannerLinks.length} Links Created</p>
                      <div className="grid gap-2">
                        {plannerLinks.map(link => {
                          const url = `https://www.lumivite.net/planner-order/${link.id}`
                          return (
                            <div key={link.id} className="bg-white/3 border border-white/8 rounded-xl p-3 flex items-center gap-3 hover:border-white/15 transition">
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
                            </div>
                          )
                        })}
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
            )}

            {/* VENUES TAB */}
            {tab === "venues" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
                <div className="max-w-2xl">
                  <p className="text-white/40 text-sm mb-6">
                    Create a login for a venue, hotel, or event planner. They get their own Event Partner Portal at lumivite.net/partner/login to manage their event calendar, deposits, and vendor coordination — separate from your admin dashboard.
                  </p>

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
                    <div className="mt-8">
                      <p className="text-[#c9a96e] text-xs uppercase tracking-widest mb-3">{venues.length} Partner{venues.length !== 1 ? "s" : ""}</p>
                      <div className="grid gap-2">
                        {venues.map(v => (
                          <div key={v.id} className="bg-white/3 border border-white/8 rounded-xl p-3 flex items-center gap-3 hover:border-white/15 transition">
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
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              </motion.div>
            )}

            {/* FINANCE TAB */}
            {tab === "finance" && (
              <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }}>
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
                    className="px-6 py-3 rounded-xl font-semibold text-sm text-black disabled:opacity-30 transition mb-8"
                    style={{ background: "#c9a96e" }}>
                    {financeSaving ? "Adding..." : "+ Add Entry"}
                  </button>

                  {financeByMonth.length === 0 ? (
                    <p className="text-white/20 text-sm text-center py-10">No finance entries yet</p>
                  ) : (
                    <div className="space-y-6">
                      {financeByMonth.map(([month, entries]) => {
                        const subtotal = entries.reduce((sum, e) => sum + (e.amount || 0), 0)
                        return (
                          <div key={month}>
                            <div className="flex items-center justify-between mb-2">
                              <p className="text-[#c9a96e] text-xs uppercase tracking-widest">{monthLabel(month)}</p>
                              <p className="text-white/40 text-xs">${subtotal.toLocaleString()}</p>
                            </div>
                            <div className="grid gap-2">
                              {entries.map(entry => (
                                <div key={entry.id} className="bg-white/3 border border-white/8 rounded-xl p-3 flex items-center gap-3 hover:border-white/15 transition">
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
                                </div>
                              ))}
                            </div>
                          </div>
                        )
                      })}
                    </div>
                  )}
                </div>
              </motion.div>
            )}

          </>
        )}
      </div>
    </div>
  )
}