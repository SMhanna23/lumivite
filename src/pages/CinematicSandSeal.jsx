import { useState, useEffect, useRef, useCallback } from "react"
import { motion, AnimatePresence } from "framer-motion"
import ChristmasVibes from "../components/ChristmasVibes"
import AddToCalendarButton from "../components/AddToCalendarButton"
import ScratchReveal from "../components/ScratchReveal"
import TapToLightCandles from "../components/TapToLightCandles"
import { collection, addDoc, serverTimestamp } from "firebase/firestore"
import { db } from "../firebase"
import { useSearchParams } from "react-router-dom"
import { arMonthName, formatArabicDate, toArabicDigits, toArabicTime, personsLabelAr } from "../lib/arabicDate"

const GOLD = "#c4a35a"
const DARK = "#0c0b09"

const DEFAULT_WEDDING = {
  groom: "Christopher", bride: "Joelle",
  groomAr: "كريستوفر", brideAr: "جويل",
  date: "2027-09-20T18:00:00",
  venues: [
    { label: "Wedding Ceremony", labelAr: "مراسم الزواج", time: "6:00 PM", place: "Saint Georges Church", placeAr: "كنيسة مار جرجس", location: "Feytroun, Lebanon", locationAr: "فيترون، لبنان", map: "" },
    { label: "Wedding Party",    labelAr: "حفل الزفاف",   time: "8:30 PM", place: "Bois de Roses",        placeAr: "بوا دو روز",        location: "Feytroun, Lebanon", locationAr: "فيترون، لبنان", map: "" },
  ],
  hideHouses: false,
  houses: {
    groom: { name: "The Abboud Residence", nameAr: "منزل عائلة عبود", map: "" },
    bride: { name: "The Hanna Residence", nameAr: "منزل عائلة حنا", map: "" },
  },
  parents:   ["Fadi & Dania Abboud", "Nicolas & Marleine Hanna"],
  parentsAr: ["فادي ودانيا عبود",   "نيكولا ومرلين حنا"],
  quote:    "We love because he first loved us.",
  quoteAr:  "نحن نحب لأنه هو أحبنا أولاً",
  quoteRef: "1 John 4:19",
  venue:    "Feytroun, Lebanon", venueAr: "فيترون، لبنان",
  message:    "Request the honor of your presence at the wedding of their son and daughter",
  messageAr:  "يطلبون شرف حضوركم حفل زفاف نجلهم وابنتهم",
  dressCode: "Black Tie",
  transport: "Shuttle service available from Jounieh at 6:00 PM",
  accommodation: "Kempinski Summerland Hotel — special rates for guests",
  registry: [
    { name: "Whish Money",    icon: "💳", desc: "Contribute to our honeymoon fund",  descAr: "ساهم في صندوق شهر العسل", link: "https://www.wishmoney.io" },
    { name: "ABC Store",     icon: "🎁", desc: "Browse our gift registry",           descAr: "تصفح قائمة هداياي",        link: "https://www.abc.com.lb" },
    { name: "Bank Transfer", icon: "🏦", desc: "iban: LB62 0099 0000 0001 0019 2000 9123", descAr: "iban: LB62 0099 0000 0001 0019 2000 9123", link: null },
  ],
  video: "/PreWeddingNew.mp4",
  memoriesEnabled: true,
  askEventAttendance: true,
  addToCalendarEnabled: true, // demo page only — real orders are controlled by the Admin toggle
  scratchRevealEnabled: true, // demo page only — real orders are controlled by the Admin toggle
  surpriseMessage: "We can't wait to celebrate with you!",
  surpriseMessageAr: "لا يمكننا الانتظار للاحتفال معكم!",
  candlesEnabled: true, // demo page only — real orders are controlled by the Admin toggle
  slug: "demo4",
  envelopeColor: "white",
}

// ── Detect video URL type ────────────────────────────────────────────────────
const getYouTubeId = url => {
  if (!url) return null
  const m = url.match(/(?:youtube\.com\/(?:watch\?v=|shorts\/)|youtu\.be\/)([^&?/\s]+)/)
  return m ? m[1] : null
}
const getVimeoId = url => {
  if (!url) return null
  const m = url.match(/vimeo\.com\/(\d+)/)
  return m ? m[1] : null
}
const getAnonMp4Id = url => {
  if (!url) return null
  const m = url.match(/anonmp4\.[a-z]+\/(?:v|e)\/([a-zA-Z0-9_-]+)/)
  return m ? m[1] : null
}
const getAnonMp4Domain = url => {
  if (!url) return null
  const m = url.match(/(anonmp4\.[a-z]+)/)
  return m ? m[1] : null
}
const isDirectVideo = url => /\.(mp4|webm|mov|ogg)(\?.*)?$/i.test(url || "")

// ── VIDEO ENVELOPE ────────────────────────────────────────────────────────────
const ENVELOPE_VIDEO = {
  black:  "/BlackEnvelope.mp4",
  white:  "/WhiteEnvelope.mp4",
  creamy: "/CreamyEnvelope.mp4",
}
const ENVELOPE_BG        = { black: "#0c0b09",                white: "#f0ede8",               creamy: "#e8d4a0" }
const ENVELOPE_TEXT_DEAR = { black: "rgba(255,255,255,0.65)", white: "rgba(40,30,20,0.75)",   creamy: "rgba(60,40,10,0.80)" }
const ENVELOPE_TEXT_TAP  = { black: "rgba(255,255,255,0.4)",  white: "rgba(40,30,20,0.4)",    creamy: "rgba(60,40,10,0.4)" }

function EnvelopeScreen({ guestName, onOpen, onVideoEnd, ar, setLang, envelopeColor = "black", accentColor }) {
  const GOLD = accentColor || "#c4a35a"
  const videoRef = useRef(null)
  const [started, setStarted] = useState(false)

  const videoSrc  = ENVELOPE_VIDEO[envelopeColor]     || ENVELOPE_VIDEO.black
  const bgColor   = ENVELOPE_BG[envelopeColor]        || ENVELOPE_BG.black
  const dearColor = ENVELOPE_TEXT_DEAR[envelopeColor] || ENVELOPE_TEXT_DEAR.black
  const tapColor  = ENVELOPE_TEXT_TAP[envelopeColor]  || ENVELOPE_TEXT_TAP.black

  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    // Force first frame to render on mobile by playing then immediately pausing
    v.play().then(() => { v.pause(); v.currentTime = 0 }).catch(() => {})
  }, [])

  const tap = () => {
    if (started) return
    setStarted(true)
    onOpen()
    videoRef.current?.play().catch(() => {})
  }

  return (
    <motion.div
      className="absolute inset-0 cursor-pointer select-none overflow-hidden"
      style={{ background: bgColor }}
      dir={ar ? "rtl" : "ltr"}
      onClick={tap}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 0.8 }}>

      {/* Envelope animation video — first frame shown as poster */}
      <video
        ref={videoRef}
        src={videoSrc}
        className="absolute inset-0 w-full h-full object-cover"
        playsInline
        muted
        preload="auto"
        onEnded={onVideoEnd}
      />

      {/* Guest name — fades when video starts */}
      {guestName && (
        <motion.div
          className="absolute left-0 right-0 flex flex-col items-center text-center px-6 pointer-events-none"
          style={{ bottom: "22%", zIndex: 10 }}
          animate={{ opacity: started ? 0 : 1 }}
          initial={{ opacity: 0 }}
          transition={{ duration: started ? 0.3 : 1.3, delay: started ? 0 : 0.8 }}>
          <p style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: "clamp(1.1rem,4vw,1.6rem)", color: dearColor, fontStyle: "italic" }}>
            <span style={{ color: GOLD }}>{guestName}</span>
          </p>
        </motion.div>
      )}

      {/* Tap to open hint */}
      <motion.div
        className="absolute bottom-10 left-0 right-0 flex flex-col items-center pointer-events-none"
        style={{ zIndex: 10 }}
        animate={started ? { opacity: 0 } : { opacity: [0.3, 1, 0.3] }}
        transition={started ? { duration: 0.25 } : { repeat: Infinity, duration: 2.5 }}>
        <p style={{ fontFamily: "'Jost', sans-serif", fontSize: "0.85rem", letterSpacing: "0.32em", color: tapColor, textTransform: "uppercase", fontWeight: 600 }}>
          {ar ? "انقر لفتح" : "Tap to Open"}
        </p>
        <div className="w-px h-7 mt-2" style={{ background: `linear-gradient(to bottom, ${GOLD}70, transparent)` }} />
      </motion.div>

      {/* Language toggle */}
      <button onClick={e => { e.stopPropagation(); setLang(ar ? "en" : "ar") }}
        className="absolute top-5 right-5 z-30 h-9 px-4 rounded-full text-xs transition"
        style={{ background: `${GOLD}18`, border: `1px solid ${GOLD}55`, color: GOLD, fontFamily: "'Jost', sans-serif", letterSpacing: "0.1em" }}>
        {ar ? "EN" : "عربي"}
      </button>
    </motion.div>
  )
}

// ── SHARED CONTENT SECTION OVERLAY (used by VideoPlayer + PhotoFilm) ─────────
const SLIDE_DURATION = 5500
function getContentSections(w) {
  const sections = ["opening"]
  if (!w.hideHouses && (w.houses?.groom?.name || w.houses?.bride?.name)) sections.push("houses")
  sections.push("timeline", "details", "closing")
  return sections
}

function renderSectionOverlay(section, w, ar) {
  const GOLD = w.accentColor || "#c4a35a"
  const J  = { fontFamily: "'Jost', sans-serif" }
  const NF = { fontFamily: w.namesFont === "script" ? "'Great Vibes', cursive" : w.namesFont === "formal" ? "'Pinyon Script', cursive" : "'Cormorant Garamond', serif" }
  const CG = { fontFamily: "'Cormorant Garamond', serif" }
  const GV = { fontFamily: "'Great Vibes', cursive" }
  const isScript = w.namesFont === "script" || w.namesFont === "formal"
  const defaultTimeline = [
    { time: "5:00 PM",  label: "Ceremony",            labelAr: "مراسم الزواج",     location: "Saint Georges Church" },
    { time: "7:00 PM",  label: "Welcome Drink",       labelAr: "مشروب الترحيب",   location: "" },
    { time: "9:00 PM",  label: "Wedding Celebration", labelAr: "احتفال الزفاف",   location: "" },
    { time: "11:00 PM", label: "After Party",         labelAr: "سهرة راقصة",       location: "" },
  ]
  const tl = w.timeline || defaultTimeline

  // Text shadow for text directly on video
  const ts = "0 2px 20px rgba(0,0,0,0.75), 0 1px 6px rgba(0,0,0,0.95)"

  // ── OPENING (Page 3): names on ONE LINE, special date layout ───────────────
  if (section === "opening") {
    const d        = new Date(w.date)
    const month    = d.toLocaleString("en-US", { month: "long" }).toUpperCase()
    const dayName  = d.toLocaleString("en-US", { weekday: "long" }).toUpperCase()
    const day      = d.getDate()
    const year     = d.getFullYear()
    const time     = d.toLocaleString("en-US", { hour: "numeric", minute: "2-digit", hour12: true })
    const monthAr  = arMonthName(d)
    const dayNameAr= d.toLocaleString("ar-EG", { weekday: "long" })
    const timeAr   = d.toLocaleString("ar-EG", { hour: "numeric", minute: "2-digit" })

    return (
      <motion.div className="absolute inset-0 flex flex-col items-center justify-end text-center pointer-events-none"
        style={{ paddingBottom: "clamp(44px,10vh,84px)" }}
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.7, duration: 1.3 }}>

        {/* Together with their families */}
        <p style={{ ...J, fontSize: "0.62rem", letterSpacing: "0.55em", color: "rgba(255,255,255,0.65)",
          marginBottom: 10, textTransform: "uppercase", textShadow: ts }}>
          {ar ? "يسعدنا دعوتكم" : "Together with their families"}
        </p>

        {/* Parents names */}
        {((ar ? w.parentsAr : w.parents) || []).filter(Boolean).length > 0 && (
          <p style={{ ...J, fontSize: "0.55rem", letterSpacing: "0.18em", color: "rgba(255,255,255,0.52)",
            marginBottom: 12, textShadow: ts }}>
            {(ar ? w.parentsAr : w.parents).filter(Boolean).join("  ·  ")}
          </p>
        )}

        {/* Names on ONE LINE: GROOM "and" BRIDE */}
        <div style={{ display: "flex", alignItems: "baseline", gap: "clamp(6px,2vw,12px)",
          flexWrap: "nowrap", justifyContent: "center", maxWidth: "92vw" }}>
          <p style={{ ...NF, fontSize: isScript ? "clamp(2rem,7vw,4rem)" : "clamp(1.5rem,5.8vw,3rem)", color: "white", lineHeight: 1.0,
            fontWeight: 300, letterSpacing: isScript ? "0.02em" : "0.14em", textTransform: isScript ? "none" : "uppercase", textShadow: ts }}>
            {ar ? w.groomAr : w.groom}
          </p>
          <p style={{ ...GV, fontSize: "clamp(1rem,3.2vw,1.7rem)", color: GOLD, textShadow: ts }}>
            {ar ? "و" : "and"}
          </p>
          <p style={{ ...NF, fontSize: isScript ? "clamp(2rem,7vw,4rem)" : "clamp(1.5rem,5.8vw,3rem)", color: "white", lineHeight: 1.0,
            fontWeight: 300, letterSpacing: isScript ? "0.02em" : "0.14em", textTransform: isScript ? "none" : "uppercase", textShadow: ts }}>
            {ar ? w.brideAr : w.bride}
          </p>
        </div>

        {/* Invite message */}
        <p style={{ ...J, fontSize: "0.58rem", letterSpacing: "0.44em", color: "rgba(255,255,255,0.55)",
          marginTop: 14, marginBottom: 20, textTransform: "uppercase", textShadow: ts }}>
          {ar ? (w.messageAr || "يدعوانكم لحضور زفافهما") : (w.message || "Invite you · to their wedding celebration")}
        </p>

        {/* Date block: MONTH / line / WEEKDAY | DAY | AT TIME / line / YEAR */}
        <div style={{ display: "flex", flexDirection: "column", alignItems: "center" }}>
          <p style={{ ...J, fontSize: "0.58rem", letterSpacing: "0.38em", color: "rgba(255,255,255,0.62)",
            textTransform: "uppercase", textShadow: ts, marginBottom: 8 }}>
            {ar ? monthAr : month}
          </p>
          <div style={{ width: "min(200px,56vw)", height: 1, background: "rgba(255,255,255,0.28)" }} />
          <div style={{ display: "flex", alignItems: "center", gap: "clamp(8px,3vw,18px)",
            padding: "8px clamp(8px,3vw,16px)" }}>
            <p style={{ ...J, fontSize: "0.52rem", letterSpacing: "0.2em", color: "rgba(255,255,255,0.58)",
              textTransform: "uppercase", textShadow: ts }}>
              {ar ? dayNameAr : dayName}
            </p>
            <p style={{ ...CG, fontSize: "clamp(2rem,7.5vw,3.8rem)", color: "white", fontWeight: 300,
              lineHeight: 1, textShadow: ts }}>
              {ar ? toArabicDigits(day) : day}
            </p>
            <p style={{ ...J, fontSize: "0.52rem", letterSpacing: "0.2em", color: "rgba(255,255,255,0.58)",
              textTransform: "uppercase", textShadow: ts }}>
              {ar ? `الساعة ${timeAr}` : `AT ${time}`}
            </p>
          </div>
          <div style={{ width: "min(200px,56vw)", height: 1, background: "rgba(255,255,255,0.28)" }} />
          <p style={{ ...J, fontSize: "0.58rem", letterSpacing: "0.38em", color: "rgba(255,255,255,0.62)",
            textTransform: "uppercase", textShadow: ts, marginTop: 8 }}>
            {ar ? toArabicDigits(year) : year}
          </p>
        </div>
      </motion.div>
    )
  }

  // ── HOUSES (optional): groom & bride home locations, before ceremony/party ──
  if (section === "houses") {
    const houseEntries = [
      { label: ar ? "مكان العريس" : "Meet the Groom", h: w.houses?.groom },
      { label: ar ? "مكان العروس" : "Meet the Bride", h: w.houses?.bride },
    ].filter(x => x.h?.name)

    return (
      <motion.div className="absolute inset-0 pointer-events-none"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.4, duration: 1.0 }}>
        <div className="absolute inset-0" style={{ background: "rgba(0,0,0,0.30)" }} />
        <div className="absolute inset-0 flex flex-col items-center justify-center px-6">
          <div style={{ textAlign: "center", marginBottom: 20 }}>
            <p style={{ ...GV, fontSize: "clamp(1.8rem,5.5vw,2.4rem)", color: GOLD, lineHeight: 0.85 }}>
              {ar ? "" : "Before We"}
            </p>
            <p style={{ ...CG, fontSize: "clamp(1.15rem,3.8vw,1.55rem)", fontWeight: 400, color: "white",
              letterSpacing: "0.38em", textTransform: "uppercase", lineHeight: 1.1, marginTop: 2 }}>
              {ar ? "منازل العروسين" : "Begin"}
            </p>
          </div>
          <div style={{ width: "100%", maxWidth: 320 }}>
            {houseEntries.map((x, i) => (
              <motion.div key={i}
                initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}
                transition={{ delay: 0.5 + i * 0.15 }}
                style={{ textAlign: "center", marginBottom: 22 }}>
                <p style={{ ...J, fontSize: "0.52rem", letterSpacing: "0.4em", color: GOLD,
                  textTransform: "uppercase", marginBottom: 4, textShadow: ts }}>{x.label}</p>
                <p style={{ ...CG, fontSize: "clamp(1rem,3.3vw,1.2rem)", color: "white",
                  fontWeight: 300, lineHeight: 1.3, textShadow: ts }}>{ar ? (x.h.nameAr || x.h.name) : x.h.name}</p>
              </motion.div>
            ))}
          </div>
        </div>
      </motion.div>
    )
  }

  // ── TIMELINE (Page 4): "The PROGRAM" — SVG icons, light wash ───────────────
  if (section === "timeline") {
    const svgIcons = [
      // Ceremony — rings
      <svg key="rings" viewBox="0 0 48 24" width="38" height="18" fill="none">
        <circle cx="16" cy="12" r="9" stroke={GOLD} strokeWidth="1.5"/>
        <circle cx="32" cy="12" r="9" stroke={GOLD} strokeWidth="1.5"/>
        <path d="M24 5 L27 1 L24 3 L21 1 Z" fill={GOLD} opacity="0.85"/>
      </svg>,
      // Welcome Drink — martini
      <svg key="cocktail" viewBox="0 0 30 38" width="22" height="30" fill="none">
        <path d="M2 4 L28 4 L16 22 Z" stroke={GOLD} strokeWidth="1.5" strokeLinejoin="round"/>
        <line x1="16" y1="22" x2="16" y2="34" stroke={GOLD} strokeWidth="1.5"/>
        <line x1="9" y1="34" x2="23" y2="34" stroke={GOLD} strokeWidth="1.5"/>
        <circle cx="22" cy="8" r="2" stroke={GOLD} strokeWidth="1"/>
      </svg>,
      // Wedding Celebration — speaker
      <svg key="party" viewBox="0 0 36 36" width="28" height="28" fill="none">
        <rect x="2" y="11" width="12" height="14" rx="2" stroke={GOLD} strokeWidth="1.5"/>
        <path d="M14 11 L26 4 L26 32 L14 25" stroke={GOLD} strokeWidth="1.5" strokeLinejoin="round"/>
        <path d="M30 13 Q36 18 30 23" stroke={GOLD} strokeWidth="1.5" fill="none"/>
      </svg>,
      // After Party — moon & stars
      <svg key="afterparty" viewBox="0 0 36 36" width="28" height="28" fill="none">
        <path d="M22 4 A13 13 0 1 0 22 32 A10 10 0 0 1 22 4 Z" stroke={GOLD} strokeWidth="1.5" strokeLinejoin="round"/>
        <path d="M30 6 L31 9 L34 10 L31 11 L30 14 L29 11 L26 10 L29 9 Z" fill={GOLD} opacity="0.85"/>
      </svg>,
    ]

    return (
      <motion.div className="absolute inset-0 pointer-events-none"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.4, duration: 1.0 }}>
        {/* Very light wash — video still visible */}
        <div className="absolute inset-0" style={{ background: "rgba(0,0,0,0.28)" }} />
        <div className="absolute inset-0 flex flex-col items-center justify-center px-4">
          {/* Header */}
          <div style={{ textAlign: "center", marginBottom: 16 }}>
            <p style={{ ...GV, fontSize: "clamp(1.8rem,5.5vw,2.4rem)", color: GOLD, lineHeight: 0.85 }}>
              {ar ? "" : "The"}
            </p>
            <p style={{ ...CG, fontSize: "clamp(1.15rem,3.8vw,1.55rem)", fontWeight: 400, color: "white",
              letterSpacing: "0.38em", textTransform: "uppercase", lineHeight: 1.1, marginTop: 2 }}>
              {ar ? "البرنامج" : "Program"}
            </p>
          </div>

          {/* Center-line alternating layout */}
          <div style={{ width: "100%", maxWidth: 340, position: "relative" }}>
            <div style={{ position: "absolute", left: "50%", top: 0, bottom: 0, width: 1,
              background: `${GOLD}50`, transform: "translateX(-50%)" }} />

            {tl.slice(0, 4).map((item, i) => (
              <motion.div key={i}
                initial={{ opacity: 0, y: 5 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.45 + i * 0.08 }}
                style={{ display: "flex", alignItems: "center", padding: "7px 0", position: "relative" }}>
                {i % 2 === 0 ? (
                  <>
                    {/* Text LEFT, icon RIGHT */}
                    <div style={{ flex: 1, textAlign: "right", paddingRight: 16 }}>
                      <p style={{ ...J, fontSize: "0.55rem", letterSpacing: "0.28em", color: GOLD,
                        textTransform: "uppercase" }}>{ar ? toArabicTime(item.time) : item.time}</p>
                      <p style={{ ...CG, fontSize: "clamp(0.95rem,3.2vw,1.15rem)", color: "white",
                        fontWeight: 400, lineHeight: 1.15, marginTop: 1 }}>
                        {ar ? (item.labelAr || item.label) : item.label}
                      </p>
                      {item.location && <p style={{ ...J, fontSize: "0.46rem", letterSpacing: "0.1em",
                        color: "rgba(255,255,255,0.42)", marginTop: 2 }}>{ar ? (item.locationAr || item.location) : item.location}</p>}
                    </div>
                    <div style={{ width: 7, height: 7, borderRadius: "50%", background: GOLD,
                      flexShrink: 0, position: "relative", zIndex: 1 }} />
                    <div style={{ flex: 1, paddingLeft: 14, display: "flex", justifyContent: "flex-start",
                      alignItems: "center" }}>
                      {svgIcons[i]}
                    </div>
                  </>
                ) : (
                  <>
                    {/* Icon LEFT, text RIGHT */}
                    <div style={{ flex: 1, paddingRight: 14, display: "flex", justifyContent: "flex-end",
                      alignItems: "center" }}>
                      {svgIcons[i]}
                    </div>
                    <div style={{ width: 7, height: 7, borderRadius: "50%", background: GOLD,
                      flexShrink: 0, position: "relative", zIndex: 1 }} />
                    <div style={{ flex: 1, textAlign: "left", paddingLeft: 16 }}>
                      <p style={{ ...J, fontSize: "0.55rem", letterSpacing: "0.28em", color: GOLD,
                        textTransform: "uppercase" }}>{ar ? toArabicTime(item.time) : item.time}</p>
                      <p style={{ ...CG, fontSize: "clamp(0.95rem,3.2vw,1.15rem)", color: "white",
                        fontWeight: 400, lineHeight: 1.15, marginTop: 1 }}>
                        {ar ? (item.labelAr || item.label) : item.label}
                      </p>
                      {item.location && <p style={{ ...J, fontSize: "0.46rem", letterSpacing: "0.1em",
                        color: "rgba(255,255,255,0.42)", marginTop: 2 }}>{ar ? (item.locationAr || item.location) : item.location}</p>}
                    </div>
                  </>
                )}
              </motion.div>
            ))}
          </div>
        </div>
      </motion.div>
    )
  }

  // ── DETAILS (Page 5): "The DETAILS" — right-side vertical line + dots ───────
  if (section === "details") {
    const detailSections = [
      { label: ar ? "اللباس" : "Dress Code",       value: w.dressCode     || (ar ? "أنيق رسمي" : "Black Tie") },
      { label: ar ? "المواصلات" : "Transportation", value: w.transport     || (ar ? "تواصل معنا" : "Details to be announced") },
      { label: ar ? "الإقامة" : "Accommodation",   value: w.accommodation || (ar ? "تواصل معنا" : "Details to be announced") },
    ]

    return (
      <motion.div className="absolute inset-0 pointer-events-none"
        initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5, duration: 1.0 }}>
        <div className="absolute inset-0" style={{ background: "rgba(0,0,0,0.30)" }} />
        <div className="absolute inset-0 flex items-center justify-center px-6">
          <div style={{ display: "flex", width: "100%", maxWidth: 360, alignItems: "stretch" }}>
            {/* Main content */}
            <div style={{ flex: 1, paddingRight: 24 }}>
              {/* Header */}
              <div style={{ marginBottom: 20 }}>
                <p style={{ ...GV, fontSize: "clamp(1.8rem,5.5vw,2.4rem)", color: GOLD, lineHeight: 0.85 }}>
                  {ar ? "" : "The"}
                </p>
                <p style={{ ...CG, fontSize: "clamp(1.15rem,3.8vw,1.55rem)", fontWeight: 400, color: "white",
                  letterSpacing: "0.38em", textTransform: "uppercase", lineHeight: 1.1, marginTop: 2 }}>
                  {ar ? "التفاصيل" : "Details"}
                </p>
              </div>
              {/* 3 sections */}
              {detailSections.map((sec, i) => (
                <motion.div key={i}
                  initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }}
                  transition={{ delay: 0.5 + i * 0.12 }}
                  style={{ marginBottom: 18 }}>
                  <p style={{ ...J, fontSize: "0.52rem", letterSpacing: "0.4em", color: GOLD,
                    textTransform: "uppercase", marginBottom: 4 }}>{sec.label}</p>
                  <p style={{ ...CG, fontSize: "clamp(1rem,3.3vw,1.2rem)", color: "white",
                    fontWeight: 300, lineHeight: 1.45 }}>{sec.value}</p>
                </motion.div>
              ))}
            </div>
            {/* Right vertical line with dots */}
            <div style={{ width: 20, flexShrink: 0, position: "relative" }}>
              <div style={{ position: "absolute", top: 0, bottom: 0, left: "50%", width: 1,
                background: `${GOLD}50`, transform: "translateX(-50%)" }} />
              {[22, 50, 78].map((pct, i) => (
                <div key={i} style={{ position: "absolute", top: `${pct}%`, left: "50%",
                  transform: "translate(-50%, -50%)",
                  width: 7, height: 7, borderRadius: "50%", background: `${GOLD}55`,
                  border: `1.5px solid ${GOLD}`, zIndex: 1 }} />
              ))}
            </div>
          </div>
        </div>
      </motion.div>
    )
  }

  // ── CLOSING (Page 6): large date directly on video, no dividers, lower ───────
  const d    = new Date(w.date)
  const mm   = String(d.getMonth() + 1).padStart(2, "0")
  const dd   = String(d.getDate()).padStart(2, "0")
  const yyyy = d.getFullYear()
  return (
    <motion.div className="absolute inset-0 flex flex-col items-center justify-end text-center pointer-events-none"
      style={{ paddingBottom: "clamp(60px,14vh,120px)" }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.5, duration: 1.3 }}>
      <p style={{ ...CG, fontSize: "clamp(4rem,16vw,7rem)", color: "white", fontWeight: 300,
        lineHeight: 0.9, textShadow: ts, letterSpacing: "0.04em" }}>
        {ar ? `${dd}.${mm}` : `${mm}.${dd}`}
      </p>
      <p style={{ ...CG, fontSize: "clamp(2.4rem,9.5vw,4.2rem)", color: "white", fontWeight: 300,
        lineHeight: 1, textShadow: ts, marginTop: 10 }}>
        {yyyy}
      </p>
      <p style={{ ...GV, fontSize: "clamp(1.8rem,6vw,2.8rem)", color: "white", textShadow: ts, marginTop: 12 }}>
        {ar ? `${w.groomAr} & ${w.brideAr}` : `${w.groom} & ${w.bride}`}
      </p>

      {/* Quote */}
      {!w.hideQuote && (ar ? w.quoteAr : w.quote) && (
        <p style={{ ...GV, fontSize: "clamp(1rem,3.2vw,1.3rem)", color: GOLD,
          textShadow: ts, marginTop: 18, fontStyle: "italic",
          maxWidth: "72vw", lineHeight: 1.5 }}>
          "{ar ? (w.quoteAr || w.quote) : (w.quote || w.quoteAr)}"
        </p>
      )}
      {!w.hideQuote && !w.hideQuoteRef && w.quoteRef && (
        <p style={{ ...J, fontSize: "0.52rem", letterSpacing: "0.32em", color: "rgba(255,255,255,0.42)",
          textShadow: ts, marginTop: 14 }}>
          — {ar ? (w.quoteRefAr || w.quoteRef) : w.quoteRef}
        </p>
      )}
    </motion.div>
  )
}

// ── VIDEO PLAYER ─────────────────────────────────────────────────────────────
function VideoPlayer({ videoUrl, photos, w, onEnded, ar }) {
  const GOLD = w.accentColor || "#c4a35a"
  const videoRef = useRef(null)
  const [sectionIdx, setSectionIdx] = useState(0)
  const [startupCover, setStartupCover] = useState(true)

  const ytId      = getYouTubeId(videoUrl)
  const vimeoId   = getVimeoId(videoUrl)
  const anonMp4Id = getAnonMp4Id(videoUrl)
  const anonMp4Domain = getAnonMp4Domain(videoUrl)
  const isDirect  = isDirectVideo(videoUrl)
  const hasVideo  = !!(ytId || vimeoId || anonMp4Id || isDirect)

  // Detect mobile — YouTube needs mute=1 to autoplay on mobile
  const isMobile = /iPhone|iPad|iPod|Android/i.test(navigator.userAgent)
  // Mute the video if admin checked muteVideo, OR if mobile + iframe (autoplay requirement)
  const videoMuted = !!(w.muteVideo || (isMobile && (ytId || vimeoId || anonMp4Id)))

  // Cycle content sections for ALL video types
  const contentSections = getContentSections(w)
  useEffect(() => {
    if (!hasVideo) return
    const clipDur = (w.videoEnd != null && w.videoStart != null) ? (w.videoEnd - w.videoStart) : null
    const interval = clipDur ? Math.max(8000, Math.floor((clipDur / contentSections.length) * 1000)) : 20000
    const timer = setInterval(() => setSectionIdx(i => Math.min(i + 1, contentSections.length - 1)), interval)
    return () => clearInterval(timer)
  }, [hasVideo])

  // Startup cover: hide YouTube/Vimeo branding flash (title top-left, logo bottom-right)
  useEffect(() => {
    if (isDirect) { setStartupCover(false); return }
    const t = setTimeout(() => setStartupCover(false), 3800)
    return () => clearTimeout(t)
  }, [isDirect])

  // Direct video: seek to start, apply mute from admin setting
  useEffect(() => {
    if (!videoRef.current || !isDirect) return
    if (w.videoStart != null) videoRef.current.currentTime = w.videoStart
    videoRef.current.muted = !!(w.muteVideo)
  }, [isDirect])


  if (!hasVideo) return <PhotoFilm photos={photos} w={w} onEnded={onEnded} ar={ar} />

  // Build iframe URL — strip ALL YouTube/Vimeo UI
  const ytParts = [
    "autoplay=1", "rel=0", "controls=0", "modestbranding=1",
    "showinfo=0", "iv_load_policy=3", "disablekb=1", "fs=0", "playsinline=1",
    videoMuted ? "mute=1" : null,
    w.videoStart != null ? `start=${Math.floor(w.videoStart)}` : null,
    w.videoEnd   != null ? `end=${Math.floor(w.videoEnd)}`   : null,
  ].filter(Boolean).join("&")
  const vimeoParts = [
    "autoplay=1", "color=c4a35a", "controls=0", "title=0", "byline=0", "portrait=0", "playsinline=1",
    videoMuted ? "muted=1" : null,
  ].filter(Boolean).join("&")
  const iframeSrc = ytId
    ? `https://www.youtube-nocookie.com/embed/${ytId}?${ytParts}`
    : anonMp4Id
    ? `https://${anonMp4Domain}/embed/${anonMp4Id}`
    : `https://player.vimeo.com/video/${vimeoId}?${vimeoParts}`

  const section = contentSections[sectionIdx]

  return (
    <div className="fixed inset-0 z-10" style={{ background: DARK }}>
      {/* Video */}
      {isDirect ? (
        <video ref={videoRef} autoPlay playsInline muted={videoMuted}
          className="absolute inset-0 w-full h-full object-cover"
          style={{ background: DARK }}
          onLoadedMetadata={e => {
            if (w.videoStart != null) e.target.currentTime = w.videoStart
          }}
          onTimeUpdate={e => {
            if (w.videoEnd != null && e.target.currentTime >= w.videoEnd) onEnded()
          }}
          onEnded={onEnded}>
          <source src={videoUrl} />
        </video>
      ) : (
        <iframe
          className="absolute inset-0 w-full h-full"
          src={iframeSrc}
          allow="autoplay; fullscreen; picture-in-picture"
          title="Wedding Video"
          style={{ border: "none" }}
        />
      )}

      {/* Transparent blocker — prevents clicking YouTube/Vimeo UI */}
      {(ytId || vimeoId) && <div className="absolute inset-0 z-[5]" />}

      {/* Startup cover — hides YouTube title & logo flash for first ~3.8s */}
      <AnimatePresence>
        {startupCover && (
          <motion.div className="absolute inset-0 z-[9] flex items-center justify-center"
            style={{ background: DARK }}
            exit={{ opacity: 0 }} transition={{ duration: 1.0 }}>
            {!w.hideEmojis && (
              <motion.div animate={{ opacity: [0.3, 1, 0.3] }} transition={{ repeat: Infinity, duration: 1.8 }}>
                <span style={{ color: GOLD, fontSize: "1.6rem" }}>✦</span>
              </motion.div>
            )}
          </motion.div>
        )}
      </AnimatePresence>

      {/* Cinematic vignette + corner watermark cover */}
      <div className="absolute inset-0 pointer-events-none z-[6]"
        style={{ background: "linear-gradient(to bottom,rgba(0,0,0,0.82) 0%,transparent 28%,transparent 62%,rgba(0,0,0,0.85) 100%)" }} />
      <div className="absolute inset-0 pointer-events-none z-[6]"
        style={{ background: "radial-gradient(ellipse at 50% 50%,transparent 35%,rgba(0,0,0,0.58) 100%)" }} />
      {/* Top-right corner — covers Instagram/watermark logos */}
      <div className="absolute inset-0 pointer-events-none z-[6]"
        style={{ background: "radial-gradient(ellipse at 100% 0%,rgba(0,0,0,0.90) 0%,transparent 32%)" }} />
      {/* Top-left corner */}
      <div className="absolute inset-0 pointer-events-none z-[6]"
        style={{ background: "radial-gradient(ellipse at 0% 0%,rgba(0,0,0,0.90) 0%,transparent 32%)" }} />

      {/* Content section overlay — cycles */}
      <AnimatePresence mode="wait">
        <motion.div key={`vsec-${sectionIdx}`} className="absolute inset-0 z-[7] pointer-events-none"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 1.0 }}>
          {renderSectionOverlay(section, w, ar)}
        </motion.div>
      </AnimatePresence>


      {/* Skip to RSVP */}
      <button onClick={onEnded}
        className="absolute top-5 right-5 z-30 text-xs tracking-widest uppercase px-5 py-2.5 rounded-full transition"
        style={{ background: "rgba(255,255,255,0.1)", border: "1px solid rgba(255,255,255,0.15)", color: "rgba(255,255,255,0.6)", fontFamily: "'Jost', sans-serif", backdropFilter: "blur(8px)" }}>
        {ar ? "تخطي ←" : "Skip →"}
      </button>
    </div>
  )
}

// ── PHOTO FILM FALLBACK (when no video URL is set) ───────────────────────────
// Cinematic slideshow: one photo per slide, each showing a different invitation section

function PhotoFilm({ photos, w, onEnded, ar }) {
  const GOLD = w.accentColor || "#c4a35a"
  const [slide, setSlide] = useState(0)
  const [prog,  setProg]  = useState(0)
  const rafRef = useRef(null)
  const totalSlides = photos.length

  useEffect(() => {
    cancelAnimationFrame(rafRef.current)
    const start = performance.now()
    const tick  = (now) => {
      const pct = Math.min(((now - start) / SLIDE_DURATION) * 100, 100)
      setProg(pct)
      if (pct < 100) { rafRef.current = requestAnimationFrame(tick) }
      else if (slide < totalSlides - 1) { setSlide(s => s + 1); setProg(0) }
      else { onEnded() }
    }
    rafRef.current = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(rafRef.current)
  }, [slide, totalSlides])

  const photoSrc = photos[slide] || photos[0]

  const contentSections = getContentSections(w)
  const getSection = (idx, total) => {
    if (total <= contentSections.length) return contentSections[Math.min(idx, contentSections.length - 1)]
    return contentSections[Math.min(Math.floor((idx / total) * contentSections.length), contentSections.length - 1)]
  }
  const section = getSection(slide, totalSlides)

  return (
    <div className="fixed inset-0 overflow-hidden" style={{ background: DARK }}>
      {/* Gold progress bar */}
      <div className="fixed top-0 left-0 right-0 h-[2px] z-50" style={{ background: "rgba(255,255,255,0.08)" }}>
        <div className="h-full" style={{ width: `${prog}%`, background: GOLD, transition: "none" }} />
      </div>

      {/* Skip */}
      <button onClick={onEnded}
        className="fixed top-5 right-5 z-50 text-xs tracking-widest uppercase px-5 py-2.5 rounded-full transition"
        style={{ background: "rgba(255,255,255,0.1)", border: "1px solid rgba(255,255,255,0.15)", color: "rgba(255,255,255,0.55)", fontFamily: "'Jost', sans-serif", backdropFilter: "blur(8px)" }}>
        {ar ? "تخطي ←" : "Skip →"}
      </button>

      {/* Ken Burns photo */}
      <AnimatePresence mode="wait">
        <motion.div key={slide}
          className="absolute inset-0"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          transition={{ duration: 1.0 }}>
          <motion.div className="absolute inset-0"
            initial={{ scale: 1.08 }} animate={{ scale: 1.0 }}
            transition={{ duration: SLIDE_DURATION / 1000, ease: "linear" }}
            style={{ backgroundImage: `url(${photoSrc})`, backgroundSize: "cover", backgroundPosition: "center", filter: "brightness(0.48)" }}
          />
        </motion.div>
      </AnimatePresence>

      {/* Cinematic vignette */}
      <div className="fixed inset-0 pointer-events-none z-[5]"
        style={{ background: "linear-gradient(to bottom, rgba(0,0,0,0.65) 0%, transparent 22%, transparent 68%, rgba(0,0,0,0.80) 100%)" }} />
      <div className="fixed inset-0 pointer-events-none z-[5]"
        style={{ background: "radial-gradient(ellipse at 50% 50%, transparent 42%, rgba(0,0,0,0.52) 100%)" }} />

      {/* Content overlay — changes per slide */}
      <AnimatePresence mode="wait">
        <motion.div key={`content-${slide}`} className="absolute inset-0 z-10"
          initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
          transition={{ duration: 0.7 }}>
          {renderSectionOverlay(section, w, ar)}
        </motion.div>
      </AnimatePresence>

      {/* Slide dots */}
      <div className="fixed bottom-5 left-1/2 -translate-x-1/2 flex gap-1.5 z-20">
        {photos.map((_, i) => (
          <div key={i} className="rounded-full transition-all duration-500"
            style={{ width: i === slide ? 18 : 5, height: 5,
              background: i === slide ? GOLD : "rgba(255,255,255,0.2)" }} />
        ))}
      </div>
    </div>
  )
}

// ── RSVP SCREEN ──────────────────────────────────────────────────────────────
function RSVPScreen({ w, ar, setLang, onReplay }) {
  const GOLD = w.accentColor || "#c4a35a"
  const tier = (w.package || "gold").toLowerCase().includes("gold") ? "gold"
             : (w.package || "").toLowerCase().includes("silver") ? "silver"
             : "bronze"
  const [name,      setName]      = useState(() => tier !== "bronze" ? (new URLSearchParams(window.location.search).get("gn") || "") : "")
  const [attending, setAttending] = useState(null)
  const [eventChoice, setEventChoice] = useState(null)
  const [wishes,    setWishes]    = useState("")
  const [persons,   setPersons]   = useState(() => { if (tier === "bronze") return 1; const np = new URLSearchParams(window.location.search).get("np"); return np ? parseInt(np) : null })
  const [status,    setStatus]    = useState("idle")
  const [rsvpError, setRsvpError] = useState("")
  const [copiedKey, setCopiedKey] = useState(null)
  const copyToClipboard = (text, key) => { navigator.clipboard.writeText(text); setCopiedKey(key); setTimeout(() => setCopiedKey(null), 1500) }
  const [searchParams] = useSearchParams()
  const hideGifts = searchParams.get("hg") === "1"

  // Per-event attendance choice — asked in addition to Attending/Decline, only when both venues are shown
  const showEventChoice = (w.askEventAttendance ?? false) && !w.hideCeremony && (w.venues?.length ?? 0) >= 2
  const eventOptions = showEventChoice ? [
    { id: "both", label: `I'm coming to the ${w.venues[0].label} and the ${w.venues[1].label}`, labelAr: `سآتي إلى ${w.venues[0].labelAr} و${w.venues[1].labelAr}` },
    { id: "venue0", label: `Just the ${w.venues[0].label} for me`, labelAr: `سآتي إلى ${w.venues[0].labelAr} فقط` },
    { id: "venue1", label: `Just the ${w.venues[1].label} for me`, labelAr: `سآتي إلى ${w.venues[1].labelAr} فقط` },
  ] : []

  const requireEventChoice = showEventChoice && attending === true
  const handleRSVP = async () => {
    if (!name || attending === null || (attending === true && !persons) || (requireEventChoice && eventChoice === null)) { setRsvpError(ar ? "يرجى إدخال اسمك واختيار الحضور وعدد الأشخاص" : "Please enter your name, select attendance, and choose number of guests"); return }
    setRsvpError("")
    setStatus("loading")
    try {
      await addDoc(collection(db, "rsvps"), {
        name, attending, wishes, persons,
        wedding: `${w.groom} & ${w.bride}`,
        ...(requireEventChoice ? { eventChoice } : {}),
        createdAt: serverTimestamp()
      })
      const emoji = attending ? "✅" : "❌"
      const chosenOption = requireEventChoice ? eventOptions.find(o => o.id === eventChoice) : null
      const msg = `${emoji} New RSVP on Lumivite!\n👤 ${name}\n💒 ${w.groom} & ${w.bride}\n${attending ? `✅ Attending (${persons} person${persons > 1 ? "s" : ""})` : "❌ Declined"}${chosenOption ? `\n📍 ${chosenOption.label}` : ""}${wishes ? `\n💬 "${wishes}"` : ""}`
      fetch("/api/notify-whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: msg }),
      }).catch(() => {})
      setStatus("success")
    } catch { setStatus("error") }
  }

  const registrySection = tier === "gold" && !hideGifts && w.registry?.length > 0 && (
    <div className="pt-4 space-y-2">
      <p className="text-center mb-3" style={{ color: "rgba(255,255,255,0.6)", fontFamily: ar ? "'Cormorant Garamond', serif" : "'Great Vibes', cursive", fontSize: ar ? "1.2rem" : "1.8rem" }}>
        {ar ? "قائمة الهدايا" : "Gift Registry"}
      </p>
      {w.registry.map((item, i) => (
        (item.name === "Wish Money" || item.name === "Whish Money") ? (
          <div key={i} className="px-4 py-3 rounded-xl space-y-2" style={{ background: "rgba(196,163,90,0.06)", border: `1px solid ${GOLD}25` }}>
            <div className="flex items-center gap-2"><div className="w-6 h-6 rounded-md overflow-hidden flex-shrink-0"><img src="/whish-money-logo.png" alt="Whish Money" className="w-full h-full object-cover scale-125" /></div><p className="text-sm" style={{ color: "rgba(255,255,255,0.7)", fontFamily: "'Jost', sans-serif" }}>Whish Money</p></div>
            {item.acc && <div className="flex items-center justify-between"><span className="text-xs font-mono" style={{ color: "rgba(255,255,255,0.45)" }}>Acc# {item.acc}</span><button onClick={() => copyToClipboard(item.acc, "wish-acc")} className="text-xs px-2 py-1 rounded-full transition" style={{ color: copiedKey === "wish-acc" ? "#4ade80" : GOLD, border: copiedKey === "wish-acc" ? "1px solid #4ade80" : `1px solid ${GOLD}40` }}>{copiedKey === "wish-acc" ? "Copied!" : "Copy"}</button></div>}
            {item.phone && <div className="flex items-center justify-between"><span className="text-xs font-mono" style={{ color: "rgba(255,255,255,0.45)" }}>{item.phone}</span><button onClick={() => copyToClipboard(item.phone, "wish-phone")} className="text-xs px-2 py-1 rounded-full transition" style={{ color: copiedKey === "wish-phone" ? "#4ade80" : GOLD, border: copiedKey === "wish-phone" ? "1px solid #4ade80" : `1px solid ${GOLD}40` }}>{copiedKey === "wish-phone" ? "Copied!" : "Copy"}</button></div>}
            {item.link && <a href={item.link} target="_blank" rel="noopener noreferrer" className="text-xs px-2 py-1 rounded-full inline-block mt-1" style={{ color: GOLD, border: `1px solid ${GOLD}40` }}>Visit →</a>}
          </div>
        ) : item.name === "Bank Transfer" ? (
          <div key={i} className="px-4 py-3 rounded-xl space-y-2" style={{ background: "rgba(196,163,90,0.06)", border: `1px solid ${GOLD}25` }}>
            <p className="text-sm" style={{ color: "rgba(255,255,255,0.7)", fontFamily: "'Jost', sans-serif" }}>🏦 {ar ? "تحويل بنكي" : "Bank Transfer"}{item.beneficiary && <span className="text-xs ml-2" style={{ color: "rgba(255,255,255,0.4)" }}>{item.beneficiary}</span>}</p>
            {(item.iban || item.desc) && <div className="flex items-center justify-between"><span className="text-xs font-mono" style={{ color: "rgba(255,255,255,0.45)" }}>{item.iban || item.desc?.replace("iban: ", "")}</span><button onClick={() => copyToClipboard(item.iban || item.desc?.replace("iban: ", ""), "bank-iban")} className="text-xs px-2 py-1 rounded-full transition" style={{ color: copiedKey === "bank-iban" ? "#4ade80" : GOLD, border: copiedKey === "bank-iban" ? "1px solid #4ade80" : `1px solid ${GOLD}40` }}>{copiedKey === "bank-iban" ? "Copied!" : "Copy"}</button></div>}
            {item.bic && <div className="flex items-center justify-between"><span className="text-xs" style={{ color: "rgba(255,255,255,0.35)" }}>BIC/Swift: <span className="font-mono">{item.bic}</span></span><button onClick={() => copyToClipboard(item.bic, "bank-bic")} className="text-xs px-2 py-1 rounded-full transition" style={{ color: copiedKey === "bank-bic" ? "#4ade80" : GOLD, border: copiedKey === "bank-bic" ? "1px solid #4ade80" : `1px solid ${GOLD}40` }}>{copiedKey === "bank-bic" ? "Copied!" : "Copy"}</button></div>}
          </div>
        ) : item.link ? (
          <a key={i} href={item.link} target="_blank" rel="noopener noreferrer"
            className="flex items-center gap-3 px-4 py-3 rounded-xl transition"
            style={{ background: "rgba(196,163,90,0.06)", border: `1px solid ${GOLD}25` }}>
            <span>{item.icon}</span>
            <span className="flex-1 text-sm" style={{ color: "rgba(255,255,255,0.7)", fontFamily: "'Jost', sans-serif" }}>{item.name}</span>
            <span style={{ color: GOLD, fontSize: 12 }}>→</span>
          </a>
        ) : null
      ))}
    </div>
  )

  return (
    <motion.div className={`min-h-screen flex flex-col relative overflow-hidden${w.fontColor ? " lumi-force-text" : ""}${w.bgColor ? " lumi-force-bg" : ""}`}
      dir={ar ? "rtl" : "ltr"}
      style={{ background: DARK, "--force-text-color": w.fontColor || undefined, "--force-bg-color": w.bgColor || undefined, "--force-border-color": GOLD + "80" }}
      initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ duration: 1.2 }}>

      {w.christmasVibes && <ChristmasVibes />}

      {/* Glow */}
      <div className="absolute inset-0 pointer-events-none"
        style={{ background: `radial-gradient(ellipse at 50% 0%, ${GOLD}0e 0%, transparent 60%)` }} />

      {/* Top bar */}
      <div className="flex items-center justify-between px-5 pt-5 relative z-10">
        <button onClick={onReplay}
          className="text-xs tracking-widest uppercase px-4 py-2 rounded-full transition"
          style={{ color: "rgba(255,255,255,0.3)", border: "1px solid rgba(255,255,255,0.1)", fontFamily: "'Jost', sans-serif" }}>
          ← {ar ? "إعادة" : "Replay"}
        </button>
        <button onClick={() => setLang(ar ? "en" : "ar")}
          className="h-9 px-4 rounded-full text-xs transition"
          style={{ background: `${GOLD}18`, border: `1px solid ${GOLD}45`, color: GOLD, fontFamily: "'Jost', sans-serif" }}>
          {ar ? "EN" : "عربي"}
        </button>
      </div>

      {/* Additional Note */}
      {(ar ? w.noteAr : w.noteEn) && (
        <div className="text-center px-6 pt-6 pb-2">
          <div className="flex items-center justify-center gap-4 mb-4">
            <div className="h-px w-12" style={{ background: `linear-gradient(to right, transparent, ${GOLD}40)` }} />
            <div className="w-1.5 h-1.5 rounded-full" style={{ background: `${GOLD}60` }} />
            <div className="h-px w-12" style={{ background: `linear-gradient(to left, transparent, ${GOLD}40)` }} />
          </div>
          <p className="font-medium leading-relaxed" style={{ color: "rgba(255,255,255,0.85)", fontFamily: ar ? "'Noto Naskh Arabic', serif" : "'Cormorant Garamond', serif", fontSize: ar ? "1.2rem" : "1.1rem", fontStyle: "italic" }}>
            {ar ? w.noteAr : w.noteEn}
          </p>
        </div>
      )}

      {/* Content */}
      <div className="flex-1 flex flex-col items-center justify-center px-6 py-10">
        <div className="w-full max-w-sm">
          {/* Heading */}
          <div className="text-center mb-9">
            <p style={{ fontFamily: "'Great Vibes', cursive", fontSize: "1.6rem", color: GOLD, lineHeight: 1 }}>
              {ar ? "من فضلكم" : "please"}
            </p>
            <h2 className="mt-1" style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: "clamp(2.8rem,10vw,4.2rem)", fontWeight: 300, color: "white", lineHeight: 1, letterSpacing: "0.06em" }}>
              {ar ? "ردّوا علينا" : "R S V P"}
            </h2>
            <p className="mt-3 text-sm tracking-[0.35em] uppercase" style={{ color: "rgba(255,255,255,0.28)", fontFamily: "'Jost', sans-serif" }}>
              {ar
                ? `يرجى الرد قبل ${w.rsvpDeadline ? formatArabicDate(new Date(w.rsvpDeadline + "T12:00:00"), { withYear: false }) : "١ آب"}`
                : `Kindly Reply By ${w.rsvpDeadline ? new Date(w.rsvpDeadline + "T12:00:00").toLocaleDateString("en-US", { month: "long", day: "numeric" }) : "August 1st"}`}
            </p>
            <p className="mt-1 text-sm italic" style={{ color: GOLD, fontFamily: "'Cormorant Garamond', serif" }}>
              {ar ? `${w.groomAr} & ${w.brideAr}` : `${w.groom} & ${w.bride}`}
            </p>

            {/* Venues summary */}
            <div className="flex gap-3 justify-center mt-4">
              {w.venues.map((v, i) => {
                if (i === 0 && w.hideCeremony) return null
                return tier === "gold" ? (
                  <a key={i}
                    href={v.map || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(v.place + " " + v.location)}`}
                    target="_blank" rel="noopener noreferrer"
                    className="text-xs px-3 py-1.5 rounded-full transition"
                    style={{ border: `1px solid ${GOLD}35`, color: GOLD, fontFamily: "'Jost', sans-serif" }}>
                    📍 {ar ? (v.placeAr || v.place) : v.place} · {ar ? toArabicTime(v.time) : v.time}
                  </a>
                ) : (
                  <span key={i} className="text-xs px-3 py-1.5 rounded-full"
                    style={{ border: `1px solid ${GOLD}35`, color: GOLD, fontFamily: "'Jost', sans-serif" }}>
                    📍 {ar ? (v.placeAr || v.place) : v.place} · {ar ? toArabicTime(v.time) : v.time}
                  </span>
                )
              })}
            </div>
            {w.addToCalendarEnabled && (
            <div className="flex justify-center mt-4">
              <AddToCalendarButton
                groom={ar ? (w.groomAr || w.groom) : w.groom}
                bride={ar ? (w.brideAr || w.bride) : w.bride}
                date={w.date}
                venue={ar ? (w.venueAr || w.venue) : w.venue}
                location={w.venues?.[0] ? (ar ? (w.venues[0].placeAr || w.venues[0].place) : w.venues[0].place) : ""}
                ar={ar}
                className="text-xs px-3 py-1.5 rounded-full transition"
                style={{ border: `1px solid ${GOLD}35`, color: GOLD, fontFamily: "'Jost', sans-serif" }}
              />
            </div>
            )}
          </div>

          {/* Scratch to Reveal — a little surprise */}
          {w.scratchRevealEnabled && (
          <div className="mb-6 text-center">
            <p className="text-xs tracking-widest uppercase mb-3" style={{ color: GOLD, fontFamily: "'Jost', sans-serif" }}>
              {ar ? "مفاجأة صغيرة" : "A Little Surprise"}
            </p>
            <ScratchReveal
              scratchColor={GOLD}
              label={ar ? "اخدشوا هنا" : "Scratch Here"}
              icon="💌"
              className="h-40 w-full rounded-2xl"
              style={{ border: `1px solid ${GOLD}35`, background: "rgba(255,255,255,0.04)" }}
            >
              <div className="px-8">
                <p className="text-xl mb-2" style={{ fontFamily: "'Great Vibes', cursive", color: GOLD }}>
                  {ar ? `${w.groomAr} و${w.brideAr}` : `${w.groom} & ${w.bride}`}
                </p>
                <p className="text-sm leading-relaxed" style={{ color: "rgba(255,255,255,0.75)", fontFamily: "'Jost', sans-serif" }}>
                  {ar ? (w.surpriseMessageAr || "لا يمكننا الانتظار للاحتفال معكم!") : (w.surpriseMessage || "We can't wait to celebrate with you!")}
                </p>
              </div>
            </ScratchReveal>
          </div>
          )}

          {/* Tap to Light a Candle */}
          {w.candlesEnabled && (
          <div className="mb-6">
            <p className="text-xs tracking-widest uppercase mb-3 text-center" style={{ color: GOLD, fontFamily: "'Jost', sans-serif" }}>
              {ar ? "إضاءة شمعة" : "Light a Candle"}
            </p>
            <TapToLightCandles accentColor={GOLD} ar={ar} />
          </div>
          )}

          {/* Form */}
          <AnimatePresence mode="wait">
            {status === "success" ? (
              <motion.div key="ok" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="text-center py-10">
                <div className="text-5xl mb-5">💌</div>
                <p style={{ color: GOLD, fontFamily: "'Cormorant Garamond', serif", fontSize: "1.7rem" }}>
                  {ar ? `شكراً، ${name}!` : `Thank you, ${name}!`}
                </p>
                <p className="mt-2 text-sm" style={{ color: "rgba(255,255,255,0.4)", fontFamily: "'Jost', sans-serif" }}>
                  {attending
                    ? (ar ? "تم استلام ردك بنجاح." : "Your RSVP has been received.")
                    : (ar ? "سنفتقدكم، شكراً لإعلامنا. ستكونون في قلوبنا يوم الاحتفال." : "We'll miss you — thank you for letting us know. You'll be in our hearts on the big day.")}
                </p>
              </motion.div>
            ) : (
              <motion.div key="form" className="space-y-3">
                <input type="text" value={name} onChange={e => setName(e.target.value)} placeholder={ar ? "اسمك الكامل" : "Your Full Name"}
                  disabled={tier !== "bronze" && !!searchParams.get("gn")}
                  className="w-full rounded-xl px-5 py-4 text-white placeholder-white/20 focus:outline-none disabled:opacity-60 disabled:cursor-not-allowed"
                  style={{ background: "rgba(255,255,255,0.055)", border: "1px solid rgba(255,255,255,0.09)", fontFamily: "'Jost', sans-serif" }} />
                <select value={persons ?? ""} onChange={e => setPersons(parseInt(e.target.value))}
                  className="w-full rounded-xl px-5 py-4 text-white focus:outline-none"
                  style={{ background: "rgba(255,255,255,0.055)", border: "1px solid rgba(255,255,255,0.09)", fontFamily: "'Jost', sans-serif" }}>
                  {persons === null && <option value="" disabled hidden style={{ background: "#1a1510" }}>{ar ? "... عدد الأشخاص" : "... Persons"}</option>}
                  {Array.from({ length: (tier !== "bronze" && searchParams.get("np")) ? parseInt(searchParams.get("np")) : 5 }, (_, i) => i + 1).map(n => <option key={n} value={n} style={{ background: "#1a1510" }}>{ar ? personsLabelAr(n) : `${n} ${n === 1 ? "person" : "persons"}`}</option>)}
                </select>
                <div className="flex gap-3">
                  {[
                    { val: true,  label: ar ? "✓ حاضر"   : "✓ Attending" },
                    { val: false, label: ar ? "✗ اعتذار" : "✗ Decline"  },
                  ].map(({ val, label }) => (
                    <button key={String(val)} onClick={() => { setAttending(val); if (!val) setEventChoice(null) }}
                      className="flex-1 py-4 rounded-xl font-medium tracking-wider transition"
                      style={{ fontFamily: "'Jost', sans-serif", fontSize: "0.8rem",
                        background: attending === val ? (val ? GOLD : "rgba(255,255,255,0.14)") : "transparent",
                        border: `1px solid ${attending === val ? (val ? GOLD : "rgba(255,255,255,0.4)") : "rgba(255,255,255,0.1)"}`,
                        color: attending === val ? "white" : "rgba(255,255,255,0.38)" }}>
                      {label}
                    </button>
                  ))}
                </div>
                {requireEventChoice && (
                  <div className="space-y-2.5" dir={ar ? "rtl" : "ltr"}>
                    {eventOptions.map(opt => (
                      <button key={opt.id} type="button" onClick={() => setEventChoice(opt.id)}
                        className={`w-full flex items-center gap-3 p-4 rounded-xl transition ${ar ? "text-right" : "text-left"}`}
                        style={{ fontFamily: "'Jost', sans-serif",
                          background: eventChoice === opt.id ? `${GOLD}18` : "rgba(255,255,255,0.055)",
                          border: `1px solid ${eventChoice === opt.id ? GOLD : "rgba(255,255,255,0.09)"}` }}>
                        <span className="w-5 h-5 rounded-full flex-shrink-0 flex items-center justify-center transition"
                          style={{ border: `2px solid ${eventChoice === opt.id ? GOLD : "rgba(255,255,255,0.25)"}` }}>
                          {eventChoice === opt.id && <span className="w-2.5 h-2.5 rounded-full" style={{ background: GOLD }} />}
                        </span>
                        <span className="text-sm leading-snug" style={{ color: eventChoice === opt.id ? "white" : "rgba(255,255,255,0.55)" }}>{ar ? opt.labelAr : opt.label}</span>
                      </button>
                    ))}
                  </div>
                )}
                <textarea value={wishes} onChange={e => setWishes(e.target.value)}
                  placeholder={ar ? "شاركنا أمنياتك... (اختياري)" : "Share your wishes... (optional)"}
                  rows={3} maxLength={200} className="w-full rounded-xl px-5 py-4 text-white placeholder-white/20 focus:outline-none resize-none"
                  style={{ background: "rgba(255,255,255,0.055)", border: "1px solid rgba(255,255,255,0.09)", fontFamily: "'Jost', sans-serif" }} />
                <p className="text-xs text-right" style={{ color: "rgba(255,255,255,0.18)" }}>{wishes.length}/200</p>
                {rsvpError && <p className="text-red-400 text-sm text-center">{rsvpError}</p>}
                <button onClick={handleRSVP} disabled={status === "loading"}
                  className="w-full py-4 rounded-xl font-semibold tracking-widest uppercase transition disabled:opacity-50"
                  style={{ background: GOLD, color: "white", fontFamily: "'Jost', sans-serif", fontSize: "0.82rem" }}>
                  {status === "loading" ? (ar ? "جارٍ الإرسال..." : "Sending...") : (ar ? "إرسال التأكيد" : "Send RSVP")}
                </button>

                {/* Registry — Gold only, unless the client moved it to the very end */}
                {!w.registryAfterRsvp && registrySection}
              </motion.div>
            )}
          </AnimatePresence>
        </div>
      </div>

      {/* Memories — Gold only */}
      {tier === "gold" && w.memoriesEnabled && (
        <div className="text-center px-6 pb-10 relative z-10">
          <p className="text-2xl mb-3">📸</p>
          <p className="font-serif text-xl font-light text-white mb-2">
            {ar ? "شاركونا ذكرياتكم" : "Share Your Memories"}
          </p>
          <p className="text-sm mb-5 leading-relaxed" style={{ color: "rgba(255,255,255,0.35)", fontFamily: "'Jost', sans-serif" }}>
            {ar
              ? "خلال الحفل أو بعده، شاركوا صوركم ولحظاتكم معنا"
              : "During or after the event, open the link to share your photos with us"}
          </p>
          <a href={`/memories/${w.slug || "demo4"}`} target="_blank" rel="noopener noreferrer"
            className="inline-block px-8 py-3 rounded-full text-sm tracking-wider transition"
            style={{ background: `rgba(196,163,90,0.1)`, border: `1px solid rgba(196,163,90,0.35)`, color: GOLD, fontFamily: "'Jost', sans-serif" }}>
            {ar ? "📸 شارك الذكريات" : "📸 Share Memories"}
          </a>
        </div>
      )}

      {/* Find My Seat — Gold only, when seating is enabled */}
      {tier === "gold" && w.seating?.enabled && (
        <div className="text-center px-6 pb-6 relative z-10">
          <a href={`/seat/${w.slug || "demo4"}`} target="_blank" rel="noopener noreferrer"
            className="inline-block px-8 py-3 rounded-full text-sm tracking-wider transition"
            style={{ background: `rgba(196,163,90,0.1)`, border: `1px solid rgba(196,163,90,0.35)`, color: GOLD, fontFamily: "'Jost', sans-serif" }}>
            {ar ? "🪑 اعثر على مقعدي" : "🪑 Find My Seat"}
          </a>
        </div>
      )}

      {/* Gift Registry shown last, if the client chose that */}
      {w.registryAfterRsvp && registrySection && (
        <div className="px-6 pb-6 max-w-sm mx-auto w-full relative z-10">{registrySection}</div>
      )}

      <p className="text-center pb-6 text-xs relative z-10" style={{ color: "rgba(255,255,255,0.15)", fontFamily: "'Jost', sans-serif" }}>
        {ar ? "صُنع بـ ✦ بواسطة" : "Made with ✦ by"} <span style={{ color: GOLD }}>Lumivite</span>
      </p>
    </motion.div>
  )
}

// ── MAIN ─────────────────────────────────────────────────────────────────────
export default function CinematicSandSeal({ override = null }) {
  const W = override ? { ...DEFAULT_WEDDING, ...override } : DEFAULT_WEDDING
  const tier = (W.package || "gold").toLowerCase().includes("gold") ? "gold"
             : (W.package || "").toLowerCase().includes("silver") ? "silver"
             : "bronze"
  // Admin's "Invitation Text Size" field — scales every piece of text on the
  // page proportionally (headings, body, RSVP) by resizing the root font-size,
  // since Tailwind's text-* utilities are all rem-based. "sm"/unset = default.
  useEffect(() => {
    document.documentElement.style.fontSize = W.heroSubtextSize === "lg" ? "122%" : W.heroSubtextSize === "md" ? "110%" : "100%"
    return () => { document.documentElement.style.fontSize = "" }
  }, [W.heroSubtextSize])
  const [phase,   setPhase] = useState("envelope") // envelope | video | rsvp
  const [lang,    setLang]  = useState("en")
  const ar = lang === "ar"
  const audioRef = useRef(null)
  const [searchParams] = useSearchParams()
  const guestName = tier !== "bronze" ? (searchParams.get("gn") || "") : ""

  // Clean up ?_app=1 that demo-preview.js adds for routing bypass, preserving other params (gn, np)
  useEffect(() => {
    const url = new URL(window.location.href)
    if (url.searchParams.has("_app")) {
      url.searchParams.delete("_app")
      const query = url.searchParams.toString()
      window.history.replaceState(null, "", url.pathname + (query ? `?${query}` : "") + url.hash)
    }
  }, [])

  const photos = W.photos?.length ? W.photos : [
    "https://images.unsplash.com/photo-1519225421980-715cb0215aed?w=800",
    "https://images.unsplash.com/photo-1606800052052-a08af7148866?w=1200",
    "https://images.unsplash.com/photo-1591604021695-0c69b7c05981?w=800",
    "https://images.unsplash.com/photo-1583939003579-730e3918a45a?w=800",
    "https://images.unsplash.com/photo-1529636798458-92182e662485?w=800",
    "https://images.unsplash.com/photo-1518621736915-f3b1c41bfd00?w=800",
    "https://images.unsplash.com/photo-1511285560929-80b456fea0bc?w=800",
    "https://images.unsplash.com/photo-1465495976277-4387d4b0b4c6?w=800",
    "https://images.unsplash.com/photo-1520854221256-17451cc331bf?w=800",
  ]

  const startMusic = () => { if (tier !== "bronze" && audioRef.current) { audioRef.current.play().catch(() => {}) } }

  const openEnvelope = () => {
    setPhase("opening") // pre-loads wedding video in background
    if (W.muteVideo) startMusic()
  }
  const onEnvelopeVideoEnd = useCallback(() => setPhase("video"), [])
  const onVideoEnded = useCallback(() => setPhase("rsvp"), [])
  const onReplay = useCallback(() => setPhase("video"), [])

  return (
    <div className="fixed inset-0" style={{ background: DARK }}>
      {/* Background music — Silver and Gold only */}
      {tier !== "bronze" && <audio ref={audioRef} loop src={W.music || "/music.mp3"} preload="auto"
        style={{ display: "none" }}
      />}

      {/* Video — pre-rendered behind envelope during opening, full-screen after */}
      <AnimatePresence>
        {(phase === "opening" || phase === "video") && (
          <motion.div key="vid" className="fixed inset-0 z-0"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}
            transition={{ duration: 0.6 }}>
            <VideoPlayer videoUrl={W.video} photos={photos} w={W} onEnded={onVideoEnded} ar={ar} />
          </motion.div>
        )}
      </AnimatePresence>

      {/* Envelope — stays on top during opening, fades away as video shows through */}
      <AnimatePresence>
        {(phase === "envelope" || phase === "opening") && (
          <motion.div key="env" className="fixed inset-0 z-10"
            exit={{ opacity: 0 }} transition={{ duration: 0.5 }}>
            <EnvelopeScreen guestName={guestName} onOpen={openEnvelope} onVideoEnd={onEnvelopeVideoEnd} ar={ar} setLang={setLang} envelopeColor={W.envelopeColor || "black"} accentColor={W.accentColor} />
          </motion.div>
        )}
      </AnimatePresence>

      {/* RSVP */}
      <AnimatePresence>
        {phase === "rsvp" && (
          <motion.div key="rsvp" className="fixed inset-0 z-20 overflow-y-auto"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }}
            transition={{ duration: 0.9 }}>
            <RSVPScreen w={W} ar={ar} setLang={setLang} onReplay={onReplay} />
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
