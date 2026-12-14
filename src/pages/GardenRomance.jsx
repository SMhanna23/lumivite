import { useState, useEffect, useRef } from "react"
import EnvelopeScreen from "../components/EnvelopeScreen"
import ChristmasVibes from "../components/ChristmasVibes"
import TimelineIcon from "../components/TimelineIcons"
import AddToCalendarButton from "../components/AddToCalendarButton"
import ScratchReveal from "../components/ScratchReveal"
import TapToLightCandles from "../components/TapToLightCandles"
import { motion, AnimatePresence } from "framer-motion"
import { collection, addDoc, serverTimestamp } from "firebase/firestore"
import { db } from "../firebase"
import { useSearchParams } from "react-router-dom"
import { formatArabicDate, toArabicDigits, toArabicTime, personsLabelAr } from "../lib/arabicDate"

const COUNTDOWN_LABELS_AR = { days: "أيام", hours: "ساعات", mins: "دقائق", secs: "ثواني" }

function hexToRgbChannels(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "")
  if (!m) return "74 124 89"
  const n = parseInt(m[1], 16)
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`
}

const DEFAULT_WEDDING = {
  groom: "Christopher",
  bride: "Joelle",
  groomAr: "كريستوفر",
  brideAr: "جويل",
  date: "2027-09-20T18:00:00",
  venues: [
    { label: "Wedding Ceremony", labelAr: "مراسم الزواج", time: "6:00 PM", place: "Saint Georges Church", placeAr: "كنيسة مار جرجس", location: "Feytroun, Lebanon", locationAr: "فيترون، لبنان", map: "https://maps.google.com/?q=Saint+Georges+Church+Feytroun+Lebanon" },
    { label: "Wedding Party", labelAr: "حفل الزفاف", time: "8:30 PM", place: "Bois de Roses", placeAr: "بوا دو روز", location: "Feytroun, Lebanon", locationAr: "فيترون، لبنان", map: "https://maps.google.com/?q=Bois+de+Roses+Feytroun+Lebanon" },
  ],
  hideHouses: false,
  houses: {
    groom: { name: "The Abboud Residence", nameAr: "منزل عائلة عبود", map: "" },
    bride: { name: "The Hanna Residence", nameAr: "منزل عائلة حنا", map: "" },
  },
  parents: ["Abboud Family", "Hanna Family"],
  parentsAr: ["عائلة عبود", "عائلة حنا"],
  quote: "Where there is love, there is life.",
  quoteAr: "حيث يوجد الحب، توجد الحياة.",
  quoteRef: "Mahatma Gandhi",
  venue: "Feytroun, Lebanon",
  venueAr: "فيترون، لبنان",
  memoriesEnabled: true,
  askEventAttendance: true,
  addToCalendarEnabled: true, // demo page only — real orders are controlled by the Admin toggle
  scratchRevealEnabled: true, // demo page only — real orders are controlled by the Admin toggle
  surpriseMessage: "We can't wait to celebrate with you!",
  surpriseMessageAr: "لا يمكننا الانتظار للاحتفال معكم!",
  candlesEnabled: true, // demo page only — real orders are controlled by the Admin toggle
  slug: "demo2",
  envelopeColor: "white",
  registry: [
    { name: "Whish Money", icon: "💳", desc: "Contribute to our honeymoon fund", descAr: "ساهم في صندوق شهر العسل", link: "https://www.wishmoney.io", color: "#c9a96e" },
    { name: "ABC Store", icon: "🎁", desc: "Browse our gift registry", descAr: "تصفح قائمة هداياي", link: "https://www.abc.com.lb", color: "#c9a96e" },
    { name: "Bank Transfer", icon: "🏦", desc: "iban: LB62 0099 0000 0001 0019 2000 9123", descAr: "iban: LB62 0099 0000 0001 0019 2000 9123", link: null, color: "#c9a96e" },
  ],
}

function Countdown({ targetDate, ar }) {
  const [time, setTime] = useState({})
  useEffect(() => {
    const calc = () => {
      const diff = new Date(targetDate) - new Date()
      if (diff <= 0) return setTime({ days:0, hours:0, mins:0, secs:0 })
      setTime({
        days: Math.floor(diff / 86400000),
        hours: Math.floor((diff % 86400000) / 3600000),
        mins: Math.floor((diff % 3600000) / 60000),
        secs: Math.floor((diff % 60000) / 1000),
      })
    }
    calc()
    const t = setInterval(calc, 1000)
    return () => clearInterval(t)
  }, [targetDate])
  return (
    <div className="flex gap-4 justify-center">
      {Object.entries(time).map(([label, val]) => (
        <div key={label} className="flex flex-col items-center">
          <div className="w-16 h-16 bg-[rgb(var(--accent-rgb)/0.1)] border border-[rgb(var(--accent-rgb)/0.3)] rounded-xl flex items-center justify-center text-2xl font-bold text-[#2d5a3d]">
            {ar ? toArabicDigits(String(val).padStart(2, "0")) : String(val).padStart(2, "0")}
          </div>
          <span className="text-[rgb(var(--accent-rgb)/0.6)] text-xs mt-1 uppercase tracking-widest">{ar ? COUNTDOWN_LABELS_AR[label] : label}</span>
        </div>
      ))}
    </div>
  )
}

function Leaves() {
  return (
    <div className="fixed inset-0 pointer-events-none overflow-hidden z-0">
      {Array.from({ length: 8 }).map((_, i) => (
        <motion.div key={i} className="absolute text-2xl select-none" style={{ left: 0, top: 0 }}
          initial={{ x: `${Math.random() * 100}vw`, y: -40, opacity: 0.6 }}
          animate={{ y: "110vh", rotate: 180 * (Math.random() > 0.5 ? 1 : -1), opacity: [0.6, 0.3, 0] }}
          transition={{ duration: 8 + Math.random() * 8, repeat: Infinity, delay: Math.random() * 12, ease: "linear" }}>
          {["🌿", "🍃", "🌱", "🪴"][Math.floor(Math.random() * 4)]}
        </motion.div>
      ))}
    </div>
  )
}

const timeline = [
  { time: "5:00 PM", label: "Ceremony", icon: "💒", desc: "Join us as we say our vows" },
  { time: "7:00 PM", label: "Welcome Drink", icon: "🥂", desc: "Celebrate with drinks & canapés" },
  { time: "9:00 PM", label: "Wedding Celebration", icon: "🎉", desc: "Join us for dinner and celebration" },
  { time: "11:00 PM", label: "After Party", icon: "🥳", desc: "Dance the night away with us" },
]

function getYouTubeId(url) {
  if (!url) return null
  const m = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/)
  return m ? m[1] : null
}

export default function GardenRomance({ override = null }) {
  const WEDDING = override ? { ...DEFAULT_WEDDING, ...override } : DEFAULT_WEDDING
  const accentRgb = hexToRgbChannels(WEDDING.accentColor || "#4a7c59")
  const tier = (WEDDING.package || "gold").toLowerCase().includes("gold") ? "gold"
             : (WEDDING.package || "").toLowerCase().includes("silver") ? "silver"
             : "bronze"
  // Admin's "Invitation Text Size" field — scales every piece of text on the
  // page proportionally (headings, body, RSVP) by resizing the root font-size,
  // since Tailwind's text-* utilities are all rem-based. "sm"/unset = default.
  useEffect(() => {
    document.documentElement.style.fontSize = WEDDING.heroSubtextSize === "lg" ? "122%" : WEDDING.heroSubtextSize === "md" ? "110%" : "100%"
    return () => { document.documentElement.style.fontSize = "" }
  }, [WEDDING.heroSubtextSize])
  const [started, setStarted] = useState(false)
  const [name, setName] = useState(() => tier !== "bronze" ? (new URLSearchParams(window.location.search).get("gn") || "") : "")
  const [attending, setAttending] = useState(null)
  const [eventChoice, setEventChoice] = useState(null)
  const [wishes, setWishes] = useState("")
  const [persons, setPersons] = useState(() => { if (tier === "bronze") return 1; const np = new URLSearchParams(window.location.search).get("np"); return np ? parseInt(np) : null })
  const [status, setStatus] = useState("idle")
  const [rsvpError, setRsvpError] = useState("")
  const [copiedKey, setCopiedKey] = useState(null)
  const copyToClipboard = (text, key) => { navigator.clipboard.writeText(text); setCopiedKey(key); setTimeout(() => setCopiedKey(null), 1500) }
  const [playing, setPlaying] = useState(false)
  const [lang, setLang] = useState("en")
  const ar = lang === "ar"
  // Per-event attendance choice — asked in addition to Attending/Decline, only when both venues are shown
  const showEventChoice = (WEDDING.askEventAttendance ?? false) && !WEDDING.hideCeremony && (WEDDING.venues?.length ?? 0) >= 2
  const eventOptions = showEventChoice ? [
    { id: "both", label: `I'm coming to the ${WEDDING.venues[0].label} and the ${WEDDING.venues[1].label}`, labelAr: `سآتي إلى ${WEDDING.venues[0].labelAr} و${WEDDING.venues[1].labelAr}` },
    { id: "venue0", label: `Just the ${WEDDING.venues[0].label} for me`, labelAr: `سآتي إلى ${WEDDING.venues[0].labelAr} فقط` },
    { id: "venue1", label: `Just the ${WEDDING.venues[1].label} for me`, labelAr: `سآتي إلى ${WEDDING.venues[1].labelAr} فقط` },
  ] : []
  const photos = WEDDING.photos?.length ? WEDDING.photos : [
    "/photo1.jpg",
    "/photo2.jpg",
    "/photo3.jpg",
    "/photo4.jpg",
    "/photo5.jpg",
    "/photo6.jpg",
    "/photo7.jpg",
    "/photo8.jpg",
    "/photo9.jpg",
  ]
  const [searchParams] = useSearchParams()
  const hideGifts = searchParams.get("hg") === "1"
  const namesFont = WEDDING.namesFont === "script" ? "'Great Vibes', cursive" : WEDDING.namesFont === "formal" ? "'Pinyon Script', cursive" : "'Cormorant Garamond', serif"
  const isScriptName = WEDDING.namesFont === "script" || WEDDING.namesFont === "formal"
  const namesFontSize = isScriptName ? "clamp(2.75rem, 18.4vw, 8rem)" : "clamp(2.25rem, 15.4vw, 6rem)"
  const subtextSize = WEDDING.heroSubtextSize === "lg" ? "1.25rem" : WEDDING.heroSubtextSize === "md" ? "1.125rem" : "1rem"
  const subtextWeight = WEDDING.heroSubtextBold ? 600 : 400
  const audioRef = useRef(null)
  const ytRef = useRef(null)
  const ytId = getYouTubeId(WEDDING.music)
  const musicStart = WEDDING.musicStart ?? 0
  const musicEnd   = WEDDING.musicEnd   ?? null

  const guestName = tier !== "bronze" ? (searchParams.get("gn") || "") : ""

  const startMusic = () => {
    if (tier === "bronze") return
    if (ytId) {
      ytRef.current?.contentWindow?.postMessage('{"event":"command","func":"playVideo","args":""}', '*')
      setPlaying(true)
      return
    }
    const audio = audioRef.current
    if (!audio) return
    audio.currentTime = musicStart
    audio.play()
      .then(() => setPlaying(true))
      .catch(() => setPlaying(false))
  }

  const toggleMusic = () => {
    if (ytId && ytRef.current) {
      const cmd = playing ? "pauseVideo" : "playVideo"
      ytRef.current.contentWindow.postMessage(`{"event":"command","func":"${cmd}","args":""}`, '*')
      setPlaying(!playing)
      return
    }
    const audio = audioRef.current
    if (!audio) return
    if (playing) { audio.pause(); setPlaying(false) }
    else {
      audio.currentTime = musicStart
      audio.play().then(() => setPlaying(true)).catch(() => setPlaying(false))
    }
  }

  // Clean up ?_app=1 that demo-preview.js adds for routing bypass, preserving other params (gn, np)
  useEffect(() => {
    const url = new URL(window.location.href)
    if (url.searchParams.has("_app")) {
      url.searchParams.delete("_app")
      const query = url.searchParams.toString()
      window.history.replaceState(null, "", url.pathname + (query ? `?${query}` : "") + url.hash)
    }
  }, [])

  // Loop audio within start/end segment
  useEffect(() => {
    const audio = audioRef.current
    if (!audio || !musicEnd) return
    const onTimeUpdate = () => { if (audio.currentTime >= musicEnd) audio.currentTime = musicStart }
    audio.addEventListener("timeupdate", onTimeUpdate)
    return () => audio.removeEventListener("timeupdate", onTimeUpdate)
  }, [musicStart, musicEnd])

  const requireEventChoice = showEventChoice && attending === true
  const handleRSVP = async () => {
    if (!name || attending === null || (attending === true && !persons) || (requireEventChoice && eventChoice === null)) { setRsvpError(ar ? "يرجى إدخال اسمك واختيار الحضور وعدد الأشخاص" : "Please enter your name, select attendance, and choose number of guests"); return }
    setRsvpError("")
    setStatus("loading")
    try {
      await addDoc(collection(db, "rsvps"), {
        name, attending, wishes, persons,
        wedding: `${WEDDING.groom} & ${WEDDING.bride}`,
        ...(requireEventChoice ? { eventChoice } : {}),
        createdAt: serverTimestamp()
      })

      // WhatsApp notification
      const emoji = attending ? "✅" : "❌"
      const chosenOption = requireEventChoice ? eventOptions.find(o => o.id === eventChoice) : null
      const msg = `${emoji} New RSVP on Lumivite!\n👤 ${name}\n💒 ${WEDDING.groom} & ${WEDDING.bride}\n${attending ? `✅ Attending (${persons} person${persons > 1 ? "s" : ""})` : "❌ Declined"}${chosenOption ? `\n📍 ${chosenOption.label}` : ""}${wishes ? `\n💬 "${wishes}"` : ""}`
      fetch("/api/notify-whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: msg }),
      }).catch(() => {})

      setStatus("success")
    } catch {
      setStatus("error")
    }
  }

  // Single return — media element stays mounted so it never reloads when started changes
      const registrySection = tier === "gold" && !hideGifts && WEDDING.registry?.length > 0 && <section className="py-24 px-6 max-w-2xl mx-auto relative z-10">
        <motion.div initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }}>
          <p className="text-[rgb(var(--accent-rgb))] tracking-[0.3em] text-sm uppercase text-center mb-2 font-medium">
            {ar ? "بكل محبة" : "With Love"}
          </p>
          <h2 className="font-light text-center mb-4 text-[#2d3a2e]"
            style={{ fontFamily: ar ? "'Cormorant Garamond', serif" : "'Great Vibes', cursive", fontSize: ar ? "2.2rem" : "3rem" }}>
            {ar ? "قائمة الهدايا" : "Gift Registry"}
          </h2>
          <p className={`text-[rgb(var(--accent-rgb)/0.5)] text-sm mb-12 whitespace-pre-line ${ar ? "text-right" : "text-left"}`}>
            {ar ? "وجودكم معنا هو أجمل هدية! لمن يرغب تتوفر قائمة الهدايا :" : (WEDDING.registrySubtitle || "Your presence is our greatest gift. If you wish to honor us further:")}
          </p>
          <div className="grid gap-4">
            {WEDDING.registry.map((item, i) => (
              <motion.div key={i}
                initial={{ opacity: 0, y: 15 }} whileInView={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.1 }} viewport={{ once: true }}>
                {(item.name === "Wish Money" || item.name === "Whish Money") ? (
                  <div className="p-5 rounded-2xl bg-white shadow-sm" style={{ border: "1px solid rgb(var(--accent-rgb)/0.15)" }}>
                    <div className="flex items-center gap-3 mb-3">
                      <div className="w-10 h-10 rounded-xl overflow-hidden flex-shrink-0"><img src="/whish-money-logo.png" alt="Whish Money" className="w-full h-full object-cover scale-125" /></div>
                      <p className="font-medium text-[#2d3a2e]">Whish Money</p>
                    </div>
                    {item.acc && <div className="flex items-center justify-between py-2 border-t border-[rgb(var(--accent-rgb)/0.1)]">
                      <span className="text-[rgb(var(--accent-rgb)/0.6)] text-xs font-mono">Acc# {item.acc}</span>
                      <button onClick={() => copyToClipboard(item.acc, "wish-acc")} className="text-xs rounded-full px-3 py-1 transition" style={{ color: copiedKey === "wish-acc" ? "#4ade80" : "rgb(var(--accent-rgb))", border: copiedKey === "wish-acc" ? "1px solid #4ade80" : "1px solid rgb(var(--accent-rgb)/0.3)" }}>{copiedKey === "wish-acc" ? (ar ? "تم النسخ!" : "Copied!") : (ar ? "نسخ" : "Copy")}</button>
                    </div>}
                    {item.phone && <div className="flex items-center justify-between py-2 border-t border-[rgb(var(--accent-rgb)/0.1)]">
                      <span className="text-[rgb(var(--accent-rgb)/0.6)] text-xs font-mono">{item.phone}</span>
                      <button onClick={() => copyToClipboard(item.phone, "wish-phone")} className="text-xs rounded-full px-3 py-1 transition" style={{ color: copiedKey === "wish-phone" ? "#4ade80" : "rgb(var(--accent-rgb))", border: copiedKey === "wish-phone" ? "1px solid #4ade80" : "1px solid rgb(var(--accent-rgb)/0.3)" }}>{copiedKey === "wish-phone" ? (ar ? "تم النسخ!" : "Copied!") : (ar ? "نسخ" : "Copy")}</button>
                    </div>}
                    {item.link && <a href={item.link} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-xs px-3 py-1 rounded-full" style={{ color: "rgb(var(--accent-rgb))", border: "1px solid rgb(var(--accent-rgb)/0.3)" }}>Visit →</a>}
                  </div>
                ) : item.name === "Bank Transfer" ? (
                  <div className="p-5 rounded-2xl bg-white shadow-sm" style={{ border: "1px solid rgb(var(--accent-rgb)/0.15)" }}>
                    <div className="flex items-center gap-3 mb-3">
                      <div className="w-10 h-10 rounded-xl flex items-center justify-center text-xl flex-shrink-0" style={{ background: "rgb(var(--accent-rgb)/0.08)" }}>🏦</div>
                      <div>
                        <p className="font-medium text-[#2d3a2e]">{ar ? "تحويل بنكي" : "Bank Transfer"}</p>
                        {item.beneficiary && <p className="text-[rgb(var(--accent-rgb)/0.6)] text-xs">{item.beneficiary}</p>}
                      </div>
                    </div>
                    {(item.iban || item.desc) && <div className="flex items-center justify-between py-2 border-t border-[rgb(var(--accent-rgb)/0.1)]">
                      <span className="text-[rgb(var(--accent-rgb)/0.6)] text-xs font-mono">{item.iban || item.desc?.replace("iban: ", "")}</span>
                      <button onClick={() => copyToClipboard(item.iban || item.desc?.replace("iban: ", ""), "bank-iban")} className="text-xs rounded-full px-3 py-1 transition" style={{ color: copiedKey === "bank-iban" ? "#4ade80" : "rgb(var(--accent-rgb))", border: copiedKey === "bank-iban" ? "1px solid #4ade80" : "1px solid rgb(var(--accent-rgb)/0.3)" }}>{copiedKey === "bank-iban" ? (ar ? "تم النسخ!" : "Copied!") : (ar ? "نسخ" : "Copy")}</button>
                    </div>}
                    {item.bic && <div className="flex items-center justify-between py-2 border-t border-[rgb(var(--accent-rgb)/0.1)]">
                      <span className="text-[rgb(var(--accent-rgb)/0.6)] text-xs">BIC/Swift: <span className="font-mono">{item.bic}</span></span>
                      <button onClick={() => copyToClipboard(item.bic, "bank-bic")} className="text-xs rounded-full px-3 py-1 transition" style={{ color: copiedKey === "bank-bic" ? "#4ade80" : "rgb(var(--accent-rgb))", border: copiedKey === "bank-bic" ? "1px solid #4ade80" : "1px solid rgb(var(--accent-rgb)/0.3)" }}>{copiedKey === "bank-bic" ? (ar ? "تم النسخ!" : "Copied!") : (ar ? "نسخ" : "Copy")}</button>
                    </div>}
                  </div>
                ) : item.link ? (
                  <a href={item.link} target="_blank" rel="noopener noreferrer"
                    className="flex items-center gap-5 p-5 rounded-2xl bg-white shadow-sm hover:shadow-md transition group"
                    style={{ border: "1px solid rgb(var(--accent-rgb)/0.15)" }}>
                    <div className="w-12 h-12 rounded-xl flex items-center justify-center text-2xl flex-shrink-0" style={{ background: "rgb(var(--accent-rgb)/0.08)" }}>{item.icon}</div>
                    <div className="flex-1 text-left">
                      <p className="font-medium text-[#2d3a2e]">{item.name}</p>
                      <p className="text-[rgb(var(--accent-rgb)/0.5)] text-sm">{ar ? item.descAr : item.desc}</p>
                    </div>
                    <span className="text-[rgb(var(--accent-rgb))] text-sm opacity-0 group-hover:opacity-100 transition">→</span>
                  </a>
                ) : null}
              </motion.div>
            ))}
          </div>
        </motion.div>
      </section>

  return (
    <div className={`${started ? "min-h-screen text-[#2d3a2e] overflow-x-hidden relative" : "fixed inset-0"}${(started && WEDDING.fontColor) ? " lumi-force-text" : ""}${(started && WEDDING.bgColor) ? " lumi-force-bg" : ""}`}
      dir={ar ? "rtl" : "ltr"}
      style={{ background: "#faf8f3", fontFamily: ar ? "'Noto Naskh Arabic', serif, 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', 'Segoe UI Symbol'" : "inherit", "--accent-rgb": accentRgb, "--force-text-color": WEDDING.fontColor || undefined, "--force-bg-color": WEDDING.bgColor || undefined, "--force-border-color": (WEDDING.accentColor || "#4a7c59") + "80" }}>

      {started && WEDDING.christmasVibes && <ChristmasVibes />}

      {/* Music — Silver and Gold only */}
      {tier !== "bronze" && (ytId ? (
        <iframe ref={ytRef} title="bg-music"
          src={`https://www.youtube.com/embed/${ytId}?enablejsapi=1&loop=1&playlist=${ytId}&controls=0&start=${musicStart}${musicEnd ? `&end=${musicEnd}` : ""}`}
          style={{ position: "fixed", width: 1, height: 1, opacity: 0, pointerEvents: "none", top: 0, left: 0 }}
          allow="autoplay" />
      ) : (
        <audio ref={audioRef} loop src={WEDDING.music || "/music.mp3"} preload="auto" />
      ))}

      {/* Envelope screen overlay */}
      {!started && (
        <EnvelopeScreen
          guestName={guestName}
          onOpen={startMusic}
          onVideoEnd={() => setStarted(true)}
          ar={ar}
          setLang={setLang}
          envelopeColor={WEDDING.envelopeColor || "black"}
        />
      )}

      {/* Main invitation */}
      {started && (<>
      {!WEDDING.hideEmojis && <Leaves />}

      {/* Music button — Silver and Gold only */}
      {tier !== "bronze" && <motion.button onClick={toggleMusic}
        initial={{ opacity: 0, scale: 0 }} animate={{ opacity: 1, scale: 1 }}
        transition={{ delay: 1 }}
        className="fixed bottom-6 right-6 z-50 w-14 h-14 rounded-full flex items-center justify-center shadow-xl text-xl transition"
        style={{ background: "rgb(var(--accent-rgb))", color: "white" }}>
        {playing ? "⏸" : "🎵"}
      </motion.button>}

      {/* Language Toggle */}
      <motion.button onClick={() => setLang(ar ? "en" : "ar")}
        initial={{ opacity: 0, scale: 0 }} animate={{ opacity: 1, scale: 1 }}
        transition={{ delay: 1.2 }}
        className="fixed bottom-6 left-6 z-50 h-10 px-4 rounded-full flex items-center justify-center shadow-xl text-sm font-medium transition"
        style={{ background: "rgb(var(--accent-rgb)/0.15)", border: "1px solid rgb(var(--accent-rgb)/0.4)", color: "rgb(var(--accent-rgb))" }}>
        {ar ? "EN" : "عربي"}
      </motion.button>

      {/* Hero */}
      <section className="relative min-h-screen !min-h-[100dvh] flex flex-col items-center justify-center px-6 text-center z-10">
        {/* Photo background */}
        <div className="absolute inset-0 z-0" style={{
          backgroundImage: `url(${photos[1] || photos[0]})`,
          backgroundSize: "cover", backgroundPosition: "center",
          filter: "brightness(0.7)"
        }} />
        {/* Light botanical overlay — keeps dark text readable */}
        <div className="absolute inset-0 z-0" style={{ background: "linear-gradient(to bottom, rgba(232,242,234,0.78) 0%, rgba(232,242,234,0.55) 30%, rgba(232,242,234,0.55) 65%, rgba(232,242,234,0.85) 100%)" }} />

        <div className="absolute top-0 left-0 right-0 h-2 bg-[rgb(var(--accent-rgb))] z-10 lumi-keep-accent" />

        {/* Corner decorations */}
        {!WEDDING.hideEmojis && <>
          <div className="absolute top-8 left-8 text-4xl opacity-30">🌿</div>
          <div className="absolute top-8 right-8 text-4xl opacity-30 scale-x-[-1]">🌿</div>
          <div className="absolute bottom-24 left-8 text-4xl opacity-20">🍃</div>
          <div className="absolute bottom-24 right-8 text-4xl opacity-20 scale-x-[-1]">🍃</div>
        </>}

        <motion.div className="relative z-10" initial={{ opacity: 0, y: 30 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1.2 }}>
          <p className="text-[rgb(var(--accent-rgb))] tracking-[0.4em] text-sm uppercase mb-8 font-medium">
            {ar ? "نحتفل بزفافنا" : "We're getting married"}
          </p>

          <div className="flex items-center justify-center gap-6 mb-2">
            <div className="h-px w-16 bg-[rgb(var(--accent-rgb)/0.3)]" />
            {!WEDDING.hideEmojis && <div className="text-2xl">🌸</div>}
            <div className="h-px w-16 bg-[rgb(var(--accent-rgb)/0.3)]" />
          </div>

          <h1 style={{ fontFamily: namesFont, fontSize: namesFontSize }}
            className="font-light text-[#2d3a2e] mb-1">
            {ar ? WEDDING.groomAr : WEDDING.groom}
          </h1>
          <p className="text-[rgb(var(--accent-rgb))] text-4xl italic my-1" style={{ fontFamily: namesFont }}>&</p>
          <h1 style={{ fontFamily: namesFont, fontSize: namesFontSize }}
            className="font-light text-[#2d3a2e] mb-8">
            {ar ? WEDDING.brideAr : WEDDING.bride}
          </h1>

          <div className="flex items-center justify-center gap-6 mb-8">
            <div className="h-px w-16 bg-[rgb(var(--accent-rgb)/0.3)]" />
            <p className={`tracking-widest uppercase ${WEDDING.heroSubtextBold ? "text-[rgb(var(--accent-rgb))]" : "text-[rgb(var(--accent-rgb)/0.7)]"}`}
              style={{ fontSize: subtextSize, fontWeight: subtextWeight }}>
              {ar
                ? formatArabicDate(new Date(WEDDING.date))
                : new Date(WEDDING.date).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}
            </p>
            <div className="h-px w-16 bg-[rgb(var(--accent-rgb)/0.3)]" />
          </div>

          <p className={`mb-10 ${WEDDING.heroSubtextBold ? "text-[rgb(var(--accent-rgb)/0.9)]" : "text-[rgb(var(--accent-rgb)/0.55)]"}`}
            style={{ fontSize: subtextSize, fontWeight: subtextWeight }}>
            {ar ? (WEDDING.venueAr || WEDDING.venue) : WEDDING.venue}
          </p>
          <Countdown targetDate={WEDDING.date} ar={ar} />
        </motion.div>

        <motion.div className="absolute bottom-6 left-1/2 flex flex-col items-center gap-2 z-10"
          initial={{ x: "-50%" }} animate={{ x: "-50%", y: [0, 8, 0] }} transition={{ repeat: Infinity, duration: 2 }}>
          <span className="text-[rgb(var(--accent-rgb))] text-sm font-bold tracking-widest">SCROLL</span>
          <div className="w-px h-10 bg-gradient-to-b from-[rgb(var(--accent-rgb)/0.4)] to-transparent" />
        </motion.div>
      </section>

      {/* Scratch to Reveal — a little surprise */}
      {WEDDING.scratchRevealEnabled && (
      <section className="py-16 px-6 max-w-md mx-auto relative z-10 text-center">
        <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}>
          <p className="text-[rgb(var(--accent-rgb))] tracking-[0.3em] text-xs uppercase mb-2 font-medium">{ar ? "مفاجأة صغيرة" : "A Little Surprise"}</p>
          <h2 className="font-light mb-8 text-[#2d3a2e]"
            style={{ fontFamily: ar ? "'Cormorant Garamond', serif" : "'Great Vibes', cursive", fontSize: ar ? "2rem" : "2.6rem" }}>
            {ar ? "اخدشوا لتكشفوا" : "Scratch to Reveal"}
          </h2>
          <ScratchReveal
            scratchColor={WEDDING.accentColor || "#4a7c59"}
            label={ar ? "اخدشوا هنا" : "Scratch Here"}
            icon="💌"
            className="h-48 w-full rounded-2xl border border-[rgb(var(--accent-rgb)/0.25)] bg-white"
          >
            <div className="px-8">
              <p className="text-xl mb-2" style={{ fontFamily: "'Great Vibes', cursive", color: WEDDING.accentColor || "#4a7c59" }}>
                {ar ? `${WEDDING.groomAr} و${WEDDING.brideAr}` : `${WEDDING.groom} & ${WEDDING.bride}`}
              </p>
              <p className="text-[#2d3a2e]/80 text-sm leading-relaxed">
                {ar ? (WEDDING.surpriseMessageAr || "لا يمكننا الانتظار للاحتفال معكم!") : (WEDDING.surpriseMessage || "We can't wait to celebrate with you!")}
              </p>
            </div>
          </ScratchReveal>
        </motion.div>
      </section>
      )}

      {/* Quote + Parents */}
      <section className="py-16 px-6 text-center max-w-2xl mx-auto relative z-10">
        <motion.div initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} transition={{ duration: 1 }} viewport={{ once: true }}>
          {!WEDDING.hideQuote && (<>
            <div className="flex items-center gap-4 justify-center mb-8">
              <div className="h-px w-20 bg-[rgb(var(--accent-rgb)/0.3)]" />
              {!WEDDING.hideEmojis && <span className="text-2xl">🌿</span>}
              <div className="h-px w-20 bg-[rgb(var(--accent-rgb)/0.3)]" />
            </div>
            <p className="text-[#2d3a2e]/80 text-2xl md:text-3xl leading-relaxed"
              style={{ fontFamily: ar ? "'Noto Naskh Arabic', serif" : "'Great Vibes', cursive" }}>
              "{ar ? WEDDING.quoteAr : WEDDING.quote}"
            </p>
            {!WEDDING.hideQuoteRef && WEDDING.quoteRef && <p className={`text-[rgb(var(--accent-rgb))] text-xs mt-3 tracking-widest ${ar ? "text-left" : "text-right"}`}>— {ar ? (WEDDING.quoteRefAr || WEDDING.quoteRef) : WEDDING.quoteRef}</p>}
            <div className="flex items-center gap-4 justify-center mt-8 mb-10">
              <div className="h-px w-20 bg-[rgb(var(--accent-rgb)/0.3)]" />
              {!WEDDING.hideEmojis && <span className="text-2xl">🌸</span>}
              <div className="h-px w-20 bg-[rgb(var(--accent-rgb)/0.3)]" />
            </div>
          </>)}

          {/* Parents cards */}
          <div className="grid grid-cols-2 gap-4 mb-6">
            {(ar ? WEDDING.parentsAr : WEDDING.parents).map((p, i) => (
              <motion.div key={i}
                initial={{ opacity: 0, y: 16 }} whileInView={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.15 }} viewport={{ once: true }}
                className="border border-[rgb(var(--accent-rgb)/0.3)] rounded-xl px-4 py-5 text-center"
                style={{ background: "rgb(var(--accent-rgb)/0.05)" }}>
                {!WEDDING.hideParentsLabel && <p className="text-[rgb(var(--accent-rgb))] text-xs tracking-[0.3em] uppercase mb-2">{ar ? "عائلة" : "Mr. & Mrs."}</p>}
                <p className="text-[#2d3a2e] font-light text-sm leading-relaxed" style={{ fontFamily: ar ? "'Noto Naskh Arabic', serif" : "inherit" }}>{p}</p>
              </motion.div>
            ))}
          </div>
          <p className="text-[rgb(var(--accent-rgb)/0.5)] text-sm italic">{ar ? "يطلبون شرف حضوركم" : "Request the honor of your presence"}</p>
        </motion.div>
      </section>

      {/* Our Story — Photo 1 (Silver and Gold only) */}
      {tier !== "bronze" && <section className="py-12 px-6 max-w-xl mx-auto relative z-10">
        <motion.div className="text-center mb-10"
          initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }}>
          <p className="text-[rgb(var(--accent-rgb))] tracking-[0.3em] text-sm uppercase mb-3 font-medium">{ar ? "قبل الأبد" : "Before Forever"}</p>
          <h2 className="mb-3" style={{ fontFamily: ar ? "'Noto Naskh Arabic', serif" : "'Great Vibes', cursive", fontSize: ar ? "2.5rem" : "3.8rem", color: "#2d3a2e", fontWeight: 400, lineHeight: 1.2 }}>
            {ar ? "لمحة منّا" : "A glimpse of us"}
          </h2>
          <div className="flex items-center justify-center gap-4 mb-10">
            <div className="h-px w-20 bg-gradient-to-r from-transparent to-[rgb(var(--accent-rgb)/0.5)]" />
            {!WEDDING.hideEmojis && <span className="text-[rgb(var(--accent-rgb))]">🌿</span>}
            <div className="h-px w-20 bg-gradient-to-l from-transparent to-[rgb(var(--accent-rgb)/0.5)]" />
          </div>
        </motion.div>
        <motion.div
          initial={{ opacity: 0, y: 30, rotate: -2 }}
          whileInView={{ opacity: 1, y: 0, rotate: -2 }}
          whileHover={{ scale: 1.03, rotate: 0, zIndex: 20 }}
          transition={{ duration: 0.6 }}
          viewport={{ once: true }}
          style={{ cursor: "pointer" }}>
          <div className="bg-white p-3 pb-12" style={{ boxShadow: "0 12px 40px rgb(var(--accent-rgb)/0.3)" }}>
            <img src={photos[0]} alt="moment 1" className="w-full" />
          </div>
        </motion.div>
      </section>}

      {/* Houses — groom & bride home locations, shown before the venues */}
      {!WEDDING.hideHouses && (WEDDING.houses?.groom?.name || WEDDING.houses?.bride?.name) && (
        <section className="py-16 px-6 max-w-2xl mx-auto relative z-10">
          <motion.div initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }}>
            <p className="text-[rgb(var(--accent-rgb))] tracking-[0.3em] text-sm uppercase text-center mb-2 font-medium">
              {ar ? "قبل الزفاف" : "Before We Begin"}
            </p>
            <h2 className="font-light text-center mb-12 text-[#2d3a2e]"
              style={{ fontFamily: ar ? "'Cormorant Garamond', serif" : "'Great Vibes', cursive", fontSize: ar ? "2.2rem" : "3rem" }}>
              {ar ? "منازل العروسين" : "Our Homes"}
            </h2>
            <div className="grid md:grid-cols-2 gap-6">
              {[
                { label: ar ? "مكان العريس" : "Meet the Groom", h: WEDDING.houses?.groom },
                { label: ar ? "مكان العروس" : "Meet the Bride", h: WEDDING.houses?.bride },
              ].filter(x => x.h?.name).map((x, i) => (
                <motion.div key={i} initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }}
                  transition={{ delay: i * 0.2 }} viewport={{ once: true }}
                  className="p-6 text-center border border-[rgb(var(--accent-rgb)/0.2)] rounded-2xl bg-white shadow-sm hover:shadow-md transition">
                  <p className="text-[rgb(var(--accent-rgb))] text-sm tracking-widest uppercase mb-2 font-medium">{x.label}</p>
                  <p className="text-[#2d3a2e] font-medium mb-4">{ar ? (x.h.nameAr || x.h.name) : x.h.name}</p>
                  {tier === "gold" && (
                    <a href={x.h.map || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(x.h.name)}`}
                      target="_blank" rel="noopener noreferrer"
                      className="inline-flex items-center gap-2 text-[rgb(var(--accent-rgb))] text-sm border border-[rgb(var(--accent-rgb)/0.3)] rounded-full px-4 py-2 hover:bg-[rgb(var(--accent-rgb)/0.08)] transition">
                      📍 Open in Google Maps
                    </a>
                  )}
                </motion.div>
              ))}
            </div>
          </motion.div>
        </section>
      )}

      {/* Venues */}
      <section className="py-16 px-6 max-w-2xl mx-auto relative z-10">
        <motion.div initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }}>
          <p className="text-[rgb(var(--accent-rgb))] tracking-[0.3em] text-sm uppercase text-center mb-2 font-medium">
            {ar ? "انضموا إلينا" : "Join Us"}
          </p>
          <h2 className="font-light text-center mb-12 text-[#2d3a2e]"
            style={{ fontFamily: ar ? "'Cormorant Garamond', serif" : "'Great Vibes', cursive", fontSize: ar ? "2.2rem" : "3rem" }}>
            {ar ? "الاحتفال" : "The Celebration"}
          </h2>
          <div className="grid md:grid-cols-2 gap-6">
            {WEDDING.venues.map((v, i) => {
              if (i === 0 && WEDDING.hideCeremony) return null
              return (
              <motion.div key={i} initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }}
                transition={{ delay: i * 0.2 }} viewport={{ once: true }}
                className="border border-[rgb(var(--accent-rgb)/0.2)] rounded-2xl overflow-hidden bg-white shadow-sm hover:shadow-md transition">
                <div className="h-52 w-full overflow-hidden">
                  <img
                    src={photos[i + 2] || photos[0]}
                    alt={v.place}
                    className="w-full h-full object-cover object-center hover:scale-105 transition-transform duration-700"
                  />
                </div>
                <div className="p-6 text-center">
                  <p className="text-[rgb(var(--accent-rgb))] text-sm tracking-widest uppercase mb-2 font-medium">
                    {ar ? v.labelAr : v.label}
                  </p>
                  <p className="text-3xl font-light mb-1 text-[#2d3a2e]"
                    style={{ fontFamily: "'Cormorant Garamond', serif" }}>{ar ? toArabicTime(v.time) : v.time}</p>
                  <p className="text-[#2d3a2e] font-medium mb-1">{ar ? (v.placeAr || v.place) : v.place}</p>
                  <p className="text-[rgb(var(--accent-rgb)/0.6)] text-sm mb-4">{ar ? (v.locationAr || v.location) : v.location}</p>
                  {tier === "gold" && <a href={v.map || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(v.place + " " + v.location)}`}
                    target="_blank" rel="noopener noreferrer"
                    className="inline-flex items-center gap-2 text-[rgb(var(--accent-rgb))] text-sm border border-[rgb(var(--accent-rgb)/0.3)] rounded-full px-4 py-2 hover:bg-[rgb(var(--accent-rgb)/0.1)] transition">
                    📍 {ar ? "افتح في خرائط جوجل" : "Open in Google Maps"}
                  </a>}
                </div>
              </motion.div>
              )
            })}
          </div>
          {WEDDING.addToCalendarEnabled && (
          <div className="mt-10 flex justify-center">
            <AddToCalendarButton
              groom={ar ? (WEDDING.groomAr || WEDDING.groom) : WEDDING.groom}
              bride={ar ? (WEDDING.brideAr || WEDDING.bride) : WEDDING.bride}
              date={WEDDING.date}
              venue={ar ? (WEDDING.venueAr || WEDDING.venue) : WEDDING.venue}
              location={WEDDING.venues?.[0] ? (ar ? (WEDDING.venues[0].placeAr || WEDDING.venues[0].place) : WEDDING.venues[0].place) : ""}
              ar={ar}
              className="inline-flex items-center gap-2 text-[rgb(var(--accent-rgb))] text-sm border border-[rgb(var(--accent-rgb)/0.3)] rounded-full px-5 py-2.5 hover:bg-[rgb(var(--accent-rgb)/0.1)] transition"
            />
          </div>
          )}
        </motion.div>
      </section>

      {/* Photos 2-3 (Silver and Gold only) */}
      {tier !== "bronze" && <section className="py-10 px-6 max-w-4xl mx-auto relative z-10">
        <div className="grid grid-cols-2 gap-4 md:gap-12">
          {[{ src: photos[4], rot: 2.5 }, { src: photos[5], rot: -2 }].filter(item => item.src).map(({ src, rot }, i) => (
            <motion.div key={i}
              initial={{ opacity: 0, y: 30, rotate: rot }}
              whileInView={{ opacity: 1, y: 0, rotate: rot }}
              whileHover={{ scale: 1.04, rotate: 0, zIndex: 20 }}
              transition={{ delay: i * 0.15, duration: 0.5 }}
              viewport={{ once: true }}
              style={{ cursor: "pointer" }}>
              <div className="bg-white p-2 pb-12" style={{ boxShadow: "0 10px 40px rgb(var(--accent-rgb)/0.3)" }}>
                <img src={src} alt={`moment ${i + 2}`} className="w-full" />
              </div>
            </motion.div>
          ))}
        </div>
      </section>}

      {/* Timeline */}
      {!WEDDING.hideTimeline && <section className="py-24 px-6 max-w-lg mx-auto relative z-10">
        <motion.div initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }}>
          <p className="text-[rgb(var(--accent-rgb))] tracking-[0.3em] text-xs uppercase text-center mb-2 font-medium">
            {ar ? "اليوم" : "The Day"}
          </p>
          <h2 className="font-light text-center mb-16 text-[#2d3a2e]"
            style={{ fontFamily: ar ? "'Cormorant Garamond', serif" : "'Great Vibes', cursive", fontSize: ar ? "2.2rem" : "3rem" }}>
            {ar ? "برنامج حفل الزفاف" : "Wedding Timeline"}
          </h2>
          <div className="relative">
            <div className={`absolute ${ar ? "right-[88px]" : "left-[88px]"} top-0 bottom-0 border-l border-[rgb(var(--accent-rgb)/0.2)]`} />
            {(WEDDING.timeline || timeline).map((item, i) => (
              <motion.div key={i} className="mb-10"
                initial={{ opacity: 0, x: -20 }} whileInView={{ opacity: 1, x: 0 }}
                transition={{ delay: i * 0.1 }} viewport={{ once: true }}>
                <div className="flex gap-6 items-center">
                  <div className="text-right w-16">
                    <span className="text-[rgb(var(--accent-rgb)/0.5)] text-xs">{ar ? toArabicTime(item.time) : item.time}</span>
                  </div>
                  <div className="w-12 h-12 rounded-full flex items-center justify-center flex-shrink-0 relative z-10 shadow-sm lumi-keep-accent" style={{ background: "rgb(var(--accent-rgb))" }}>
                    <TimelineIcon icon={item.icon} size={36} />
                  </div>
                  <p className="font-medium text-[#2d3a2e] flex-1">{ar ? (item.labelAr || item.label) : item.label}</p>
                </div>
                {(item.locationAr || item.location || item.desc) && (
                  <div className="flex gap-6 mt-1">
                    <div className="w-16 flex-shrink-0" />
                    <div className="w-12 flex-shrink-0" />
                    <p className="text-[rgb(var(--accent-rgb)/0.6)] text-sm">{ar ? (item.locationAr || item.location || item.desc) : (item.location || item.desc)}</p>
                  </div>
                )}
              </motion.div>
            ))}
          </div>
        </motion.div>
      </section>}

      {/* Photos 4-6 (Silver and Gold only) */}
      {tier !== "bronze" && <section className="py-10 px-6 max-w-5xl mx-auto relative z-10">
        <div className="grid grid-cols-2 md:grid-cols-3 gap-4 md:gap-8">
          {(() => {
            const items = [{ src: photos[6], rot: 3 }, { src: photos[7], rot: -2 }, { src: photos[8], rot: 1.5 }].filter(item => item.src)
            return items.map(({ src, rot }, i) => {
              const isOrphan = items.length % 2 === 1 && i === items.length - 1
              return (
                <motion.div key={i}
                  initial={{ opacity: 0, y: 30, rotate: rot }}
                  whileInView={{ opacity: 1, y: 0, rotate: rot }}
                  whileHover={{ scale: 1.04, rotate: 0, zIndex: 20 }}
                  transition={{ delay: i * 0.12, duration: 0.5 }}
                  viewport={{ once: true }}
                  className={isOrphan ? "col-span-2 md:col-span-1" : ""}
                  style={{ cursor: "pointer" }}>
                  <div className={`bg-white p-2 pb-10 ${isOrphan ? "w-1/2 md:w-full mx-auto" : ""}`} style={{ boxShadow: "0 8px 32px rgb(var(--accent-rgb)/0.25)" }}>
                    <img src={src} alt={`moment ${i + 4}`} className="w-full" />
                  </div>
                </motion.div>
              )
            })
          })()}
        </div>
      </section>}

      {/* Gift Registry (Gold only) -- position controlled by WEDDING.registryAfterRsvp */}
      {!WEDDING.registryAfterRsvp && registrySection}


      {/* Additional Note */}
      {(ar ? WEDDING.noteAr : WEDDING.noteEn) && (
        <section className="py-10 px-6 max-w-lg mx-auto text-center relative z-10">
          <div className="flex items-center justify-center gap-4 mb-6">
            <div className="h-px w-16 bg-gradient-to-r from-transparent to-[rgb(var(--accent-rgb)/0.4)]" />
            <div className="w-1.5 h-1.5 rounded-full bg-[rgb(var(--accent-rgb)/0.4)] lumi-keep-accent" />
            <div className="h-px w-16 bg-gradient-to-l from-transparent to-[rgb(var(--accent-rgb)/0.4)]" />
          </div>
          <p className="text-[#2d3a2e]/80 font-medium leading-relaxed" style={{ fontFamily: ar ? "'Noto Naskh Arabic', serif" : "'Cormorant Garamond', serif", fontSize: ar ? "1.2rem" : "1.1rem", fontStyle: "italic" }}>
            {ar ? WEDDING.noteAr : WEDDING.noteEn}
          </p>
        </section>
      )}

      {/* Tap to Light a Candle */}
      {WEDDING.candlesEnabled && (
        <section className="py-16 px-6 max-w-md mx-auto relative z-10">
          <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} viewport={{ once: true }}>
            <p className="text-[rgb(var(--accent-rgb))] tracking-[0.3em] text-xs uppercase mb-2 text-center font-medium">{ar ? "إضاءة شمعة" : "Light a Candle"}</p>
            <h2 className="font-light mb-8 text-[#2d3a2e] text-center"
              style={{ fontFamily: ar ? "'Cormorant Garamond', serif" : "'Great Vibes', cursive", fontSize: ar ? "2rem" : "2.6rem" }}>
              {ar ? "شاركونا الاحتفال" : "Send Your Light"}
            </h2>
            <TapToLightCandles accentColor={WEDDING.accentColor || "#4a7c59"} ar={ar} />
          </motion.div>
        </section>
      )}

      {/* RSVP */}
      <section className="py-24 px-6 max-w-md mx-auto text-center relative z-10">
        <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }}
          transition={{ duration: 0.8 }} viewport={{ once: true }}>
          <p className="text-[rgb(var(--accent-rgb))] tracking-[0.3em] text-sm uppercase mb-4 font-medium">
            {ar
              ? `يرجى الرد قبل ${WEDDING.rsvpDeadline ? formatArabicDate(new Date(WEDDING.rsvpDeadline + "T12:00:00"), { withYear: false }) : "١ آب"}`
              : `Kindly Reply By ${WEDDING.rsvpDeadline ? new Date(WEDDING.rsvpDeadline + "T12:00:00").toLocaleDateString("en-US", { month: "long", day: "numeric" }) : "August 1st"}`}
          </p>
          <h2 className="mb-10" style={{ fontFamily: ar ? "'Noto Naskh Arabic', serif" : "'Great Vibes', cursive", fontSize: ar ? "2.2rem" : "3.5rem", fontWeight: 400, color: "#2d3a2e", lineHeight: 1.2 }}>
            {ar ? "هل ستنضمون إلينا؟" : "Will you join us?"}
          </h2>
          <AnimatePresence mode="wait">
            {status === "success" ? (
              <motion.div key="success" initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} className="py-16">
                <div className="text-5xl mb-4">💌</div>
                <p className="text-[rgb(var(--accent-rgb))] text-2xl mb-2" style={{ fontFamily: "'Cormorant Garamond', serif" }}>
                  {ar ? `شكراً، ${name}!` : `Thank you, ${name}!`}
                </p>
                <p className="text-[#2d3a2e]/50">
                  {attending
                    ? (ar ? "تم استلام ردك. لا يسعنا الانتظار للاحتفال معك." : "Your RSVP has been received. We can't wait to celebrate with you.")
                    : (ar ? "سنفتقدكم، شكراً لإعلامنا. ستكونون في قلوبنا يوم الاحتفال." : "We'll miss you — thank you for letting us know. You'll be in our hearts on the big day.")}
                </p>
              </motion.div>
            ) : (
              <motion.div key="form" className="space-y-4">
                <input value={name} onChange={e => setName(e.target.value)} type="text"
                  placeholder={ar ? "اسمك الكامل" : "Your Full Name"}
                  disabled={tier !== "bronze" && !!searchParams.get("gn")}
                  className="w-full bg-white border border-[rgb(var(--accent-rgb)/0.2)] rounded-lg px-5 py-4 text-[#2d3a2e] placeholder-[rgb(var(--accent-rgb)/0.3)] focus:outline-none focus:border-[rgb(var(--accent-rgb))] transition shadow-sm disabled:opacity-60 disabled:cursor-not-allowed" />
                <select value={persons ?? ""} onChange={e => setPersons(parseInt(e.target.value))}
                  className="w-full bg-white border border-[rgb(var(--accent-rgb)/0.2)] rounded-lg px-5 py-4 text-[#2d3a2e] focus:outline-none focus:border-[rgb(var(--accent-rgb))] transition shadow-sm">
                  {persons === null && <option value="" disabled hidden>{ar ? "... عدد الأشخاص" : "... Persons"}</option>}
                  {Array.from({ length: (tier !== "bronze" && searchParams.get("np")) ? parseInt(searchParams.get("np")) : 5 }, (_, i) => i + 1).map(n => <option key={n} value={n}>{ar ? personsLabelAr(n) : `${n} ${n === 1 ? "person" : "persons"}`}</option>)}
                </select>
                <div className="flex gap-3">
                  <button onClick={() => setAttending(true)}
                    className={`flex-1 py-4 rounded-lg border transition font-medium tracking-wider lumi-keep-accent ${attending === true ? "text-white border-[rgb(var(--accent-rgb))]" : "border-[rgb(var(--accent-rgb)/0.3)] text-[rgb(var(--accent-rgb)/0.6)] hover:border-[rgb(var(--accent-rgb))]"}`}
                    style={{ background: attending === true ? "rgb(var(--accent-rgb))" : "white" }}>
                    {ar ? "✓ حاضر" : "✓ Attending"}
                  </button>
                  <button onClick={() => { setAttending(false); setEventChoice(null) }}
                    className={`flex-1 py-4 rounded-lg border transition font-medium tracking-wider ${attending === false ? "bg-[#2d3a2e] border-[#2d3a2e] text-white" : "border-[rgb(var(--accent-rgb)/0.3)] text-[rgb(var(--accent-rgb)/0.6)] bg-white"}`}>
                    {ar ? "✗ اعتذار" : "✗ Decline"}
                  </button>
                </div>
                {requireEventChoice && (
                  <div className="space-y-2.5" dir={ar ? "rtl" : "ltr"}>
                    {eventOptions.map(opt => (
                      <button key={opt.id} type="button" onClick={() => setEventChoice(opt.id)}
                        className={`w-full flex items-center gap-3 p-4 rounded-lg border transition shadow-sm ${ar ? "text-right" : "text-left"} ${eventChoice === opt.id ? "border-[rgb(var(--accent-rgb))] bg-[rgb(var(--accent-rgb)/0.1)]" : "border-[rgb(var(--accent-rgb)/0.2)] bg-white hover:border-[rgb(var(--accent-rgb)/0.5)]"}`}>
                        <span className={`w-5 h-5 rounded-full border-2 flex-shrink-0 flex items-center justify-center transition ${eventChoice === opt.id ? "border-[rgb(var(--accent-rgb))]" : "border-[rgb(var(--accent-rgb)/0.3)]"}`}>
                          {eventChoice === opt.id && <span className="w-2.5 h-2.5 rounded-full bg-[rgb(var(--accent-rgb))] lumi-keep-accent" />}
                        </span>
                        <span className={`text-sm leading-snug ${eventChoice === opt.id ? "text-[#2d3a2e]" : "text-[#2d3a2e]/60"}`}>{ar ? opt.labelAr : opt.label}</span>
                      </button>
                    ))}
                  </div>
                )}
                <textarea value={wishes} onChange={e => setWishes(e.target.value)}
                  placeholder={ar ? "شاركنا أمنياتك... (اختياري)" : "Share your wishes... (optional)"}
                  rows={3} maxLength={200}
                  className="w-full bg-white border border-[rgb(var(--accent-rgb)/0.2)] rounded-lg px-5 py-4 text-[#2d3a2e] placeholder-[rgb(var(--accent-rgb)/0.3)] focus:outline-none focus:border-[rgb(var(--accent-rgb))] transition resize-none shadow-sm" />
                <p className="text-[rgb(var(--accent-rgb)/0.3)] text-xs text-right">{wishes.length}/200</p>
                {rsvpError && <p className="text-red-500 text-sm text-center">{rsvpError}</p>}
                <button onClick={handleRSVP} disabled={status === "loading"}
                  className="w-full py-4 font-semibold rounded-lg transition tracking-wider text-white disabled:opacity-50"
                  style={{ background: "rgb(var(--accent-rgb))" }}>
                  {status === "loading" ? (ar ? "جارٍ الإرسال..." : "Sending...") : (ar ? "إرسال التأكيد" : "SEND RSVP")}
                </button>
              </motion.div>
            )}
          </AnimatePresence>
        </motion.div>
      </section>

      {/* Memories */}
      {tier === "gold" && WEDDING.memoriesEnabled && (
        <section className="py-12 px-6 max-w-md mx-auto text-center relative z-10">
          <p className="text-2xl mb-3">📸</p>
          <h3 className="text-2xl font-light mb-2" style={{ fontFamily: "'Cormorant Garamond', serif", color: "#2d3a2e" }}>
            {ar ? "شاركونا ذكرياتكم" : "Share Your Memories"}
          </h3>
          <p className="text-sm mb-6 leading-relaxed" style={{ color: "rgb(var(--accent-rgb)/0.6)" }}>
            {ar
              ? "خلال الحفل أو بعده، شاركوا صوركم ولحظاتكم معنا"
              : "During or after the event, open the link below to share your photos with us"}
          </p>
          <a href={`/memories/${WEDDING.slug || "demo2"}`} target="_blank" rel="noopener noreferrer"
            className="inline-block px-8 py-3 rounded-full text-sm tracking-wider transition"
            style={{ background: "rgb(var(--accent-rgb)/0.08)", border: "1px solid rgb(var(--accent-rgb)/0.3)", color: "rgb(var(--accent-rgb))" }}>
            {ar ? "📸 شارك الذكريات" : "📸 Share Memories"}
          </a>
        </section>
      )}

      {/* Find My Seat — Gold only, when seating is enabled */}
      {tier === "gold" && WEDDING.seating?.enabled && (
        <section className="py-4 px-6 max-w-md mx-auto text-center relative z-10">
          <a href={`/seat/${WEDDING.slug || "demo2"}`} target="_blank" rel="noopener noreferrer"
            className="inline-block px-8 py-3 rounded-full text-sm tracking-wider transition"
            style={{ background: "rgb(var(--accent-rgb)/0.08)", border: "1px solid rgb(var(--accent-rgb)/0.3)", color: "rgb(var(--accent-rgb))" }}>
            {ar ? "🪑 اعثر على مقعدي" : "🪑 Find My Seat"}
          </a>
        </section>
      )}

      {/* Gift Registry shown last, if the client chose that */}
      {WEDDING.registryAfterRsvp && registrySection}

      <footer className="text-center py-10 text-[rgb(var(--accent-rgb)/0.3)] text-sm border-t border-[rgb(var(--accent-rgb)/0.1)] relative z-10">
        {ar ? "صُنع بـ 🌿 بواسطة" : "Made with 🌿 by"} <span className="text-[rgb(var(--accent-rgb))]"> Lumivite</span>
      </footer>
    </>)}
    </div>
  )
}
