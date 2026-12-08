import { useState, useEffect, useRef } from "react"
import EnvelopeScreen from "../components/EnvelopeScreen"
import ChristmasVibes from "../components/ChristmasVibes"
import { motion, AnimatePresence } from "framer-motion"
import { collection, addDoc, serverTimestamp } from "firebase/firestore"
import { db } from "../firebase"
import { useSearchParams } from "react-router-dom"
import { formatArabicDate, toArabicDigits, toArabicTime, personsLabelAr } from "../lib/arabicDate"

const COUNTDOWN_LABELS_AR = { days: "أيام", hours: "ساعات", mins: "دقائق", secs: "ثواني" }
const GOLD = "#b9985f"
const SAGE = "#8a9574"

function hexToRgbChannels(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "")
  if (!m) return "185 152 95"
  const n = parseInt(m[1], 16)
  return `${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255}`
}

// ── Hand-drawn botanical & heraldic motifs, matching the envelope's florals + wax seal ──

function Blossom({ cx, cy, r = 6, color = "#fff" }) {
  const petals = Array.from({ length: 5 })
  return (
    <g>
      {petals.map((_, i) => {
        const angle = (i * 72 * Math.PI) / 180
        const px = cx + Math.cos(angle) * r * 0.65
        const py = cy + Math.sin(angle) * r * 0.65
        return <ellipse key={i} cx={px} cy={py} rx={r * 0.55} ry={r * 0.8} fill={color} opacity="0.95"
          transform={`rotate(${i * 72} ${px} ${py})`} />
      })}
      <circle cx={cx} cy={cy} r={r * 0.3} fill={GOLD} />
    </g>
  )
}

function FloralSprig({ flip = false, width = 90, height = 110, opacity = 0.9 }) {
  return (
    <svg width={width} height={height} viewBox="0 0 90 110" fill="none"
      style={{ transform: flip ? "scaleX(-1)" : "none", opacity }}>
      <path d="M10,105 C 20,80 14,55 30,35 C 42,20 38,10 50,2" stroke={SAGE} strokeWidth="1.4" fill="none" strokeLinecap="round" />
      <path d="M18,85 C 28,80 32,72 30,62" stroke={SAGE} strokeWidth="1.2" fill="none" strokeLinecap="round" />
      <path d="M26,52 C 34,48 38,42 36,34" stroke={SAGE} strokeWidth="1.2" fill="none" strokeLinecap="round" />
      <ellipse cx="22" cy="90" rx="7" ry="3.2" fill={SAGE} opacity="0.7" transform="rotate(-30 22 90)" />
      <ellipse cx="33" cy="58" rx="6" ry="2.8" fill={SAGE} opacity="0.7" transform="rotate(-20 33 58)" />
      <Blossom cx={16} cy={100} r={7} color="#fff" />
      <Blossom cx={30} cy={64} r={6} color="#fff" />
      <Blossom cx={38} cy={32} r={6.5} color="#fff" />
      <Blossom cx={49} cy={10} r={5.5} color="#fff" />
    </svg>
  )
}

function WaxSeal({ size = 64, ringColor = GOLD }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" fill="none">
      <circle cx="32" cy="32" r="30" fill="none" stroke={ringColor} strokeWidth="1" opacity="0.5" />
      <circle cx="32" cy="32" r="25" fill={`${ringColor}14`} stroke={ringColor} strokeWidth="1.3" />
      <circle cx="26" cy="32" r="8" fill="none" stroke={ringColor} strokeWidth="1.5" />
      <circle cx="37" cy="32" r="8" fill="none" stroke={ringColor} strokeWidth="1.5" />
    </svg>
  )
}

function ScallopDivider({ color = GOLD, opacity = 0.45 }) {
  return (
    <svg className="w-full block" height="18" viewBox="0 0 200 18" preserveAspectRatio="none" style={{ opacity }}>
      <defs>
        <pattern id="lumi-scallop" width="20" height="18" patternUnits="userSpaceOnUse">
          <path d="M0,0 A10,10 0 0 0 20,0" fill="none" stroke={color} strokeWidth="1" />
          <circle cx="10" cy="13" r="1.1" fill={color} />
        </pattern>
      </defs>
      <rect width="100%" height="18" fill="url(#lumi-scallop)" />
    </svg>
  )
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
  parents: ["Fadi & Dania Abboud", "Nicolas & Marleine Hanna"],
  parentsAr: ["فادي ودانيا عبود", "نيكولا ومرلين حنا"],
  quote: "We love because he first loved us.",
  quoteAr: "نحن نحب لأنه هو أحبنا أولاً",
  quoteRef: "1 John 4:19",
  venue: "Feytroun, Lebanon",
  venueAr: "فيترون، لبنان",
  message: "Request the honor of your presence at the wedding of their son and daughter",
  messageAr: "يطلبون شرف حضوركم حفل زفاف نجلهم وابنتهم",
  memoriesEnabled: true,
  askEventAttendance: true,
  slug: "demo6",
  envelopeColor: "blossom",
  registry: [
    { name: "Whish Money", icon: "💳", desc: "Contribute to our honeymoon fund", descAr: "ساهم في صندوق شهر العسل", link: "https://www.wishmoney.io", color: GOLD },
    { name: "ABC Store", icon: "🎁", desc: "Browse our gift registry", descAr: "تصفح قائمة هداياي", link: "https://www.abc.com.lb", color: GOLD },
    { name: "Bank Transfer", icon: "🏦", desc: "iban: LB62 0099 0000 0001 0019 2000 9123", descAr: "iban: LB62 0099 0000 0001 0019 2000 9123", link: null, color: GOLD },
  ],
}

function Countdown({ targetDate, ar }) {
  const [time, setTime] = useState({})
  useEffect(() => {
    const calc = () => {
      const diff = new Date(targetDate) - new Date()
      if (diff <= 0) return setTime({ days: 0, hours: 0, mins: 0, secs: 0 })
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
          <div className="w-14 h-14 rounded-full border flex items-center justify-center text-lg font-light"
            style={{ borderColor: `${GOLD}60`, background: `${GOLD}0d`, color: "#4a4030" }}>
            {ar ? toArabicDigits(String(val).padStart(2, "0")) : String(val).padStart(2, "0")}
          </div>
          <span className="text-[10px] mt-2 uppercase tracking-[0.25em]" style={{ color: "#4a403080" }}>{ar ? COUNTDOWN_LABELS_AR[label] : label}</span>
        </div>
      ))}
    </div>
  )
}

const timeline = [
  { time: "5:00 PM", label: "Ceremony", desc: "Join us as we say our vows" },
  { time: "7:00 PM", label: "Welcome Drink", desc: "Celebrate with drinks & canapés" },
  { time: "9:00 PM", label: "Wedding Celebration", desc: "Join us for dinner and celebration" },
  { time: "11:00 PM", label: "After Party", desc: "Dance the night away with us" },
]

function getYouTubeId(url) {
  if (!url) return null
  const m = url.match(/(?:youtube\.com\/(?:watch\?v=|embed\/)|youtu\.be\/)([a-zA-Z0-9_-]{11})/)
  return m ? m[1] : null
}

export default function BlossomSeal({ override = null }) {
  const WEDDING = override ? { ...DEFAULT_WEDDING, ...override } : DEFAULT_WEDDING
  const accentRgb = hexToRgbChannels(WEDDING.accentColor || GOLD)
  const tier = (WEDDING.package || "gold").toLowerCase().includes("gold") ? "gold"
             : (WEDDING.package || "").toLowerCase().includes("silver") ? "silver"
             : "bronze"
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
  const [searchParams] = useSearchParams()
  const hideGifts = searchParams.get("hg") === "1"
  const [lang, setLang] = useState("en")
  const ar = lang === "ar"
  const guestName = tier !== "bronze" ? (searchParams.get("gn") || "") : ""
  const showEventChoice = (WEDDING.askEventAttendance ?? false) && !WEDDING.hideCeremony && (WEDDING.venues?.length ?? 0) >= 2
  const eventOptions = showEventChoice ? [
    { id: "both", label: `I'm coming to the ${WEDDING.venues[0].label} and the ${WEDDING.venues[1].label}`, labelAr: `سآتي إلى ${WEDDING.venues[0].labelAr} و${WEDDING.venues[1].labelAr}` },
    { id: "venue0", label: `Just the ${WEDDING.venues[0].label} for me`, labelAr: `سآتي إلى ${WEDDING.venues[0].labelAr} فقط` },
    { id: "venue1", label: `Just the ${WEDDING.venues[1].label} for me`, labelAr: `سآتي إلى ${WEDDING.venues[1].labelAr} فقط` },
  ] : []
  const photos = WEDDING.photos?.length ? WEDDING.photos : [
    "/photo1.jpg", "/photo2.jpg", "/photo3.jpg", "/photo4.jpg", "/photo5.jpg",
    "/photo6.jpg", "/photo7.jpg", "/photo8.jpg", "/photo9.jpg",
  ]
  const namesFont = WEDDING.namesFont === "script" ? "'Great Vibes', cursive" : WEDDING.namesFont === "formal" ? "'Pinyon Script', cursive" : "'Cormorant Garamond', serif"
  const isScriptName = WEDDING.namesFont === "script" || WEDDING.namesFont === "formal"
  const namesFontSize = isScriptName ? "clamp(2.75rem, 17vw, 7.5rem)" : "clamp(2.5rem, 14vw, 5.6rem)"
  const subtextSize = WEDDING.heroSubtextSize === "lg" ? "1.25rem" : WEDDING.heroSubtextSize === "md" ? "1.125rem" : "1rem"
  const subtextWeight = WEDDING.heroSubtextBold ? 600 : 400
  const audioRef = useRef(null)
  const ytRef = useRef(null)
  const ytId = getYouTubeId(WEDDING.music)
  const musicStart = WEDDING.musicStart ?? 0
  const musicEnd = WEDDING.musicEnd ?? null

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
    audio.play().then(() => setPlaying(true)).catch(() => setPlaying(false))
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

  useEffect(() => {
    const url = new URL(window.location.href)
    if (url.searchParams.has("_app")) {
      url.searchParams.delete("_app")
      const query = url.searchParams.toString()
      window.history.replaceState(null, "", url.pathname + (query ? `?${query}` : "") + url.hash)
    }
  }, [])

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

  const ink = "#4a4030"

  const registrySection = tier === "gold" && !hideGifts && WEDDING.registry?.length > 0 && <section className="py-20 px-6 max-w-2xl mx-auto relative z-10">
    <ScallopDivider />
    <motion.div initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }} className="pt-10">
      <p className="tracking-[0.35em] text-xs uppercase text-center mb-3" style={{ color: GOLD }}>{ar ? "بكل محبة" : "With Love"}</p>
      <h2 className="font-light text-center mb-4" style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: ar ? "2rem" : "2.4rem", color: ink }}>
        {ar ? "قائمة الهدايا" : "Gift Registry"}
      </h2>
      <p className={`text-sm mb-12 whitespace-pre-line ${ar ? "text-right" : "text-left"}`} style={{ color: `${ink}70` }}>{ar ? "وجودكم معنا هو أجمل هدية! لمن يرغب تتوفر قائمة الهدايا :" : (WEDDING.registrySubtitle || "Your presence is our greatest gift. If you wish to honor us further:")}</p>
      <div className="grid gap-3">
        {WEDDING.registry.map((item, i) => (
          <motion.div key={i} initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.1 }} viewport={{ once: true }}>
            {(item.name === "Wish Money" || item.name === "Whish Money") ? (
              <div className="p-5 rounded-2xl border" style={{ borderColor: `${GOLD}35`, background: `${GOLD}08` }}>
                <div className="flex items-center gap-3 mb-3"><div className="w-10 h-10 rounded-xl overflow-hidden flex-shrink-0"><img src="/whish-money-logo.png" alt="Whish Money" className="w-full h-full object-cover scale-125" /></div><p className="font-medium" style={{ color: ink }}>Whish Money</p></div>
                {item.acc && <div className="flex items-center justify-between py-2 border-t" style={{ borderColor: `${GOLD}25` }}><span className="text-xs font-mono" style={{ color: `${ink}70` }}>Acc# {item.acc}</span><button onClick={() => copyToClipboard(item.acc, "wish-acc")} className="text-xs rounded-full px-3 py-1 border transition" style={{ color: GOLD, borderColor: `${GOLD}50` }}>{copiedKey === "wish-acc" ? (ar ? "تم النسخ!" : "Copied!") : (ar ? "نسخ" : "Copy")}</button></div>}
                {item.phone && <div className="flex items-center justify-between py-2 border-t" style={{ borderColor: `${GOLD}25` }}><span className="text-xs font-mono" style={{ color: `${ink}70` }}>{item.phone}</span><button onClick={() => copyToClipboard(item.phone, "wish-phone")} className="text-xs rounded-full px-3 py-1 border transition" style={{ color: GOLD, borderColor: `${GOLD}50` }}>{copiedKey === "wish-phone" ? (ar ? "تم النسخ!" : "Copied!") : (ar ? "نسخ" : "Copy")}</button></div>}
                {item.link && <a href={item.link} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-xs px-3 py-1 rounded-full border" style={{ color: GOLD, borderColor: `${GOLD}50` }}>Visit →</a>}
              </div>
            ) : item.name === "Bank Transfer" ? (
              <div className="p-5 rounded-2xl border" style={{ borderColor: `${GOLD}35`, background: `${GOLD}08` }}>
                <div className="flex items-center gap-3 mb-3"><div className="w-10 h-10 rounded-xl flex items-center justify-center text-xl flex-shrink-0" style={{ background: `${GOLD}1a` }}>🏦</div><div><p className="font-medium" style={{ color: ink }}>{ar ? "تحويل بنكي" : "Bank Transfer"}</p>{item.beneficiary && <p className="text-xs" style={{ color: `${ink}60` }}>{item.beneficiary}</p>}</div></div>
                {(item.iban || item.desc) && <div className="flex items-center justify-between py-2 border-t" style={{ borderColor: `${GOLD}25` }}><span className="text-xs font-mono" style={{ color: `${ink}70` }}>{item.iban || item.desc?.replace("iban: ", "")}</span><button onClick={() => copyToClipboard(item.iban || item.desc?.replace("iban: ", ""), "bank-iban")} className="text-xs rounded-full px-3 py-1 border transition" style={{ color: GOLD, borderColor: `${GOLD}50` }}>{copiedKey === "bank-iban" ? (ar ? "تم النسخ!" : "Copied!") : (ar ? "نسخ" : "Copy")}</button></div>}
                {item.bic && <div className="flex items-center justify-between py-2 border-t" style={{ borderColor: `${GOLD}25` }}><span className="text-xs" style={{ color: `${ink}70` }}>BIC/Swift: <span className="font-mono">{item.bic}</span></span><button onClick={() => copyToClipboard(item.bic, "bank-bic")} className="text-xs rounded-full px-3 py-1 border transition" style={{ color: GOLD, borderColor: `${GOLD}50` }}>{copiedKey === "bank-bic" ? (ar ? "تم النسخ!" : "Copied!") : (ar ? "نسخ" : "Copy")}</button></div>}
              </div>
            ) : item.link ? (
              <a href={item.link} target="_blank" rel="noopener noreferrer" className="flex items-center gap-5 p-5 rounded-2xl border hover:bg-[#b9985f0d] transition group" style={{ borderColor: `${GOLD}35` }}>
                <div className="w-12 h-12 rounded-xl flex items-center justify-center text-2xl flex-shrink-0" style={{ background: `${GOLD}1a` }}>{item.icon}</div>
                <div className="flex-1 text-left"><p className="font-medium" style={{ color: ink }}>{item.name}</p><p className="text-sm" style={{ color: `${ink}70` }}>{ar ? item.descAr : item.desc}</p></div>
                <span className="text-sm opacity-0 group-hover:opacity-100 transition" style={{ color: GOLD }}>→</span>
              </a>
            ) : null}
          </motion.div>
        ))}
      </div>
    </motion.div>
  </section>

  return (
    <div className={`${started ? "min-h-screen bg-[#f6efe0] overflow-x-hidden relative" : "fixed inset-0"}${(started && WEDDING.fontColor) ? " lumi-force-text" : ""}${(started && WEDDING.bgColor) ? " lumi-force-bg" : ""}`}
      dir={ar ? "rtl" : "ltr"}
      style={{ color: ink, fontFamily: ar ? "'Noto Naskh Arabic', serif, 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', 'Segoe UI Symbol'" : "inherit", "--accent-rgb": accentRgb, "--force-text-color": WEDDING.fontColor || undefined, "--force-bg-color": WEDDING.bgColor || undefined, "--force-border-color": (WEDDING.accentColor || GOLD) + "80" }}>

      {started && WEDDING.christmasVibes && <ChristmasVibes />}

      {tier !== "bronze" && (ytId ? (
        <iframe ref={ytRef} title="bg-music"
          src={`https://www.youtube.com/embed/${ytId}?enablejsapi=1&loop=1&playlist=${ytId}&controls=0&start=${musicStart}${musicEnd ? `&end=${musicEnd}` : ""}`}
          style={{ position: "fixed", width: 1, height: 1, opacity: 0, pointerEvents: "none", top: 0, left: 0 }}
          allow="autoplay" />
      ) : (
        <audio ref={audioRef} loop src={WEDDING.music || "/music.mp3"} preload="auto" />
      ))}

      {!started && (
        <EnvelopeScreen
          guestName={guestName}
          onOpen={startMusic}
          onVideoEnd={() => setStarted(true)}
          ar={ar}
          setLang={setLang}
          envelopeColor={WEDDING.envelopeColor || "blossom"}
        />
      )}

      {started && (<>
        {tier !== "bronze" && (
          <motion.button onClick={toggleMusic}
            initial={{ opacity: 0, scale: 0 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 1 }}
            className="fixed bottom-6 right-6 z-50 w-14 h-14 rounded-full flex items-center justify-center shadow-xl text-xl transition"
            style={{ background: "#fffaf0", border: `1px solid ${GOLD}50`, color: ink }}>
            {playing ? "⏸" : "🎵"}
          </motion.button>
        )}

        <motion.button onClick={() => setLang(ar ? "en" : "ar")}
          initial={{ opacity: 0, scale: 0 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 1.2 }}
          className="fixed bottom-6 left-6 z-50 h-10 px-4 rounded-full flex items-center justify-center shadow-xl text-sm font-medium transition"
          style={{ background: `${GOLD}18`, border: `1px solid ${GOLD}50`, color: GOLD }}>
          {ar ? "EN" : "عربي"}
        </motion.button>

        {/* Hero — wax seal medallion + ribbon flourish, floral corner sprigs */}
        <section className="relative min-h-screen !min-h-[100dvh] flex flex-col items-center justify-center px-6 text-center z-10 overflow-hidden">
          <div className="absolute top-0 left-0 pointer-events-none"><FloralSprig /></div>
          <div className="absolute top-0 right-0 pointer-events-none"><FloralSprig flip /></div>
          <motion.div className="relative z-10 max-w-lg" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1.1 }}>
            <div className="flex justify-center mb-6"><WaxSeal size={60} /></div>
            <p className="tracking-[0.4em] text-xs uppercase mb-6" style={{ color: GOLD }}>{ar ? "نحتفل بزفافنا" : "We're Getting Married"}</p>
            <h1 className="mb-1" style={{ fontFamily: namesFont, fontSize: namesFontSize, fontWeight: 400, color: ink }}>{ar ? WEDDING.groomAr : WEDDING.groom}</h1>
            <p className="text-2xl mb-1" style={{ fontFamily: "'Cormorant Garamond', serif", color: GOLD }}>&</p>
            <h1 className="mb-8" style={{ fontFamily: namesFont, fontSize: namesFontSize, fontWeight: 400, color: ink }}>{ar ? WEDDING.brideAr : WEDDING.bride}</h1>
            <p className="tracking-[0.2em] uppercase mb-2" style={{ fontSize: subtextSize, fontWeight: subtextWeight, color: `${ink}90` }}>
              {ar ? formatArabicDate(new Date(WEDDING.date)) : new Date(WEDDING.date).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}
            </p>
            <p className="mb-10" style={{ fontSize: subtextSize, fontWeight: subtextWeight, color: `${ink}70` }}>
              {ar ? (WEDDING.venueAr || WEDDING.venue) : WEDDING.venue}
            </p>
            <Countdown targetDate={WEDDING.date} ar={ar} />
          </motion.div>
          <motion.div className="absolute bottom-6 left-1/2 flex flex-col items-center gap-2 z-10"
            initial={{ x: "-50%" }} animate={{ x: "-50%", y: [0, 8, 0] }} transition={{ repeat: Infinity, duration: 2 }}>
            <span className="text-xs font-medium tracking-[0.3em]" style={{ color: `${ink}60` }}>SCROLL</span>
            <div className="w-px h-10" style={{ background: `linear-gradient(to bottom, ${GOLD}70, transparent)` }} />
          </motion.div>
        </section>

        <ScallopDivider />

        {/* Quote + Parents */}
        <section className="py-16 px-6 text-center max-w-2xl mx-auto relative z-10">
          <motion.div initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} transition={{ duration: 1 }} viewport={{ once: true }}>
            {!WEDDING.hideQuote && (
              <div className="mb-10">
                <p className="text-xl md:text-2xl leading-relaxed" style={{ fontFamily: ar ? "'Noto Naskh Arabic', serif" : "'Cormorant Garamond', serif", fontStyle: "italic", color: `${ink}d0` }}>"{ar ? WEDDING.quoteAr : WEDDING.quote}"</p>
                {!WEDDING.hideQuoteRef && WEDDING.quoteRef && <p className={`text-xs mt-3 tracking-widest ${ar ? "text-left" : "text-right"}`} style={{ color: GOLD }}>— {ar ? (WEDDING.quoteRefAr || WEDDING.quoteRef) : WEDDING.quoteRef}</p>}
              </div>
            )}
            <div className="grid grid-cols-2 gap-4 mb-6">
              {(ar ? WEDDING.parentsAr : WEDDING.parents).map((p, i) => (
                <motion.div key={i} initial={{ opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.15 }} viewport={{ once: true }}
                  className="rounded-2xl px-4 py-6 text-center border" style={{ borderColor: `${GOLD}30`, background: `${GOLD}08` }}>
                  {!WEDDING.hideParentsLabel && <p className="text-[10px] tracking-[0.3em] uppercase mb-2" style={{ color: GOLD }}>{ar ? "عائلة" : "Mr. & Mrs."}</p>}
                  <p className="font-light text-sm leading-relaxed" style={{ fontFamily: ar ? "'Noto Naskh Arabic', serif" : "inherit", color: ink }}>{p}</p>
                </motion.div>
              ))}
            </div>
            <p className="text-sm italic" style={{ color: `${ink}60` }}>{ar ? WEDDING.messageAr : WEDDING.message}</p>
          </motion.div>
        </section>

        {/* Our Story — oval-framed photo */}
        {tier !== "bronze" && <section className="py-10 px-6 max-w-xl mx-auto relative z-10 text-center">
          <motion.div className="mb-8" initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }}>
            <p className="tracking-[0.35em] text-xs uppercase mb-3" style={{ color: GOLD }}>{ar ? "قبل الأبد" : "Before Forever"}</p>
            <h2 style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: ar ? "2rem" : "2.4rem", fontWeight: 400, color: ink }}>
              {ar ? "لمحة منّا" : "A Glimpse of Us"}
            </h2>
          </motion.div>
          <motion.div initial={{ opacity: 0, scale: 0.95 }} whileInView={{ opacity: 1, scale: 1 }} transition={{ duration: 0.6 }} viewport={{ once: true }}
            className="relative mx-auto" style={{ width: "min(85%, 340px)" }}>
            <div className="overflow-hidden" style={{ clipPath: "ellipse(50% 50% at 50% 50%)", aspectRatio: "0.8", border: `3px solid ${GOLD}70`, boxShadow: `0 0 0 6px #f6efe0, 0 0 0 7px ${GOLD}30` }}>
              <img src={photos[0]} alt="moment 1" className="w-full h-full object-cover" />
            </div>
          </motion.div>
        </section>}

        <ScallopDivider />

        {/* Houses */}
        {!WEDDING.hideHouses && (WEDDING.houses?.groom?.name || WEDDING.houses?.bride?.name) && (
          <section className="py-16 px-6 max-w-2xl mx-auto relative z-10">
            <motion.div initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }}>
              <p className="tracking-[0.35em] text-xs uppercase text-center mb-3" style={{ color: GOLD }}>{ar ? "قبل الزفاف" : "Before We Begin"}</p>
              <h2 className="text-center mb-10" style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: ar ? "2rem" : "2.4rem", fontWeight: 400, color: ink }}>
                {ar ? "منازل العروسين" : "Our Homes"}
              </h2>
              <div className="grid md:grid-cols-2 gap-6">
                {[
                  { label: ar ? "مكان العريس" : "Meet the Groom", h: WEDDING.houses?.groom },
                  { label: ar ? "مكان العروس" : "Meet the Bride", h: WEDDING.houses?.bride },
                ].filter(x => x.h?.name).map((x, i) => (
                  <motion.div key={i} initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.2 }} viewport={{ once: true }}
                    className="p-6 text-center rounded-2xl border" style={{ borderColor: `${GOLD}30`, background: `${GOLD}08` }}>
                    <p className="text-xs tracking-widest uppercase mb-2" style={{ color: GOLD }}>{x.label}</p>
                    <p className="font-medium mb-4" style={{ color: ink }}>{ar ? (x.h.nameAr || x.h.name) : x.h.name}</p>
                    {tier === "gold" && (
                      <a href={x.h.map || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(x.h.name)}`} target="_blank" rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 text-sm rounded-full px-4 py-2 border transition" style={{ color: GOLD, borderColor: `${GOLD}50` }}>
                        📍 {ar ? "فتح في خرائط جوجل" : "Open in Google Maps"}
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
            <p className="tracking-[0.35em] text-xs uppercase text-center mb-3" style={{ color: GOLD }}>{ar ? "انضموا إلينا" : "Join Us"}</p>
            <h2 className="text-center mb-10" style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: ar ? "2rem" : "2.4rem", fontWeight: 400, color: ink }}>
              {ar ? "الاحتفال" : "The Celebration"}
            </h2>
            <div className="grid md:grid-cols-2 gap-6">
              {WEDDING.venues.map((v, i) => {
                if (i === 0 && WEDDING.hideCeremony) return null
                return (
                  <motion.div key={i} initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.2 }} viewport={{ once: true }}
                    className="rounded-2xl overflow-hidden border" style={{ borderColor: `${GOLD}30` }}>
                    <div className="h-48 w-full overflow-hidden">
                      <img src={photos[i + 2] || photos[0]} alt={v.place} className="w-full h-full object-cover object-center" />
                    </div>
                    <div className="p-6 text-center">
                      <p className="text-xs tracking-widest uppercase mb-2" style={{ color: GOLD }}>{ar ? v.labelAr : v.label}</p>
                      <p style={{ fontFamily: "'Cormorant Garamond', serif" }} className="text-xl font-light mb-1">{ar ? toArabicTime(v.time) : v.time}</p>
                      <p className="font-medium mb-1" style={{ color: ink }}>{ar ? (v.placeAr || v.place) : v.place}</p>
                      <p className="text-sm mb-4" style={{ color: `${ink}70` }}>{ar ? (v.locationAr || v.location) : v.location}</p>
                      {tier === "gold" && (
                        <a href={v.map || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(v.place + " " + v.location)}`} target="_blank" rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 text-sm rounded-full px-4 py-2 border transition" style={{ color: GOLD, borderColor: `${GOLD}50` }}>
                          📍 {ar ? "فتح في خرائط جوجل" : "Open in Google Maps"}
                        </a>
                      )}
                    </div>
                  </motion.div>
                )
              })}
            </div>
          </motion.div>
        </section>

        {/* Photos — oval frames */}
        {tier !== "bronze" && <section className="py-10 px-6 max-w-4xl mx-auto relative z-10">
          <div className="grid grid-cols-2 gap-8">
            {[photos[4], photos[5]].filter(Boolean).map((src, i) => (
              <motion.div key={i} initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} transition={{ delay: i * 0.15, duration: 0.5 }} viewport={{ once: true }}
                className="overflow-hidden mx-auto" style={{ clipPath: "ellipse(50% 50% at 50% 50%)", aspectRatio: "0.85", width: "100%", border: `2px solid ${GOLD}60` }}>
                <img src={src} alt={`moment ${i + 2}`} className="w-full h-full object-cover" />
              </motion.div>
            ))}
          </div>
        </section>}

        <ScallopDivider />

        {/* Timeline — wax seal medallions as event markers */}
        {!WEDDING.hideTimeline && <section className="py-20 px-6 max-w-lg mx-auto relative z-10">
          <motion.div initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }}>
            <p className="tracking-[0.35em] text-xs uppercase text-center mb-3" style={{ color: GOLD }}>{ar ? "اليوم" : "The Day"}</p>
            <h2 className="text-center mb-14" style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: ar ? "2rem" : "2.4rem", fontWeight: 400, color: ink }}>
              {ar ? "برنامج حفل الزفاف" : "Wedding Timeline"}
            </h2>
            <div className="relative">
              <div className={`absolute ${ar ? "right-[27px]" : "left-[27px]"} top-0 bottom-0 border-l`} style={{ borderColor: `${GOLD}30` }} />
              {(WEDDING.timeline || timeline).map((item, i) => (
                <motion.div key={i} className="mb-9 flex gap-5 items-start"
                  initial={{ opacity: 0, x: -20 }} whileInView={{ opacity: 1, x: 0 }} transition={{ delay: i * 0.1 }} viewport={{ once: true }}>
                  <div className="relative z-10 flex-shrink-0" style={{ background: "#f6efe0" }}><WaxSeal size={56} /></div>
                  <div className="pt-3">
                    <span className="text-xs block mb-1" style={{ color: `${ink}60` }}>{ar ? toArabicTime(item.time) : item.time}</span>
                    <p className="font-medium" style={{ color: ink }}>{ar ? (item.labelAr || item.label) : item.label}</p>
                    {(item.locationAr || item.location || item.desc) && <p className="text-sm mt-0.5" style={{ color: `${ink}60` }}>{ar ? (item.locationAr || item.location || item.desc) : (item.location || item.desc)}</p>}
                  </div>
                </motion.div>
              ))}
            </div>
          </motion.div>
        </section>}

        {!WEDDING.registryAfterRsvp && registrySection}

        {/* Additional Note */}
        {(ar ? WEDDING.noteAr : WEDDING.noteEn) && (
          <section className="py-10 px-6 max-w-lg mx-auto text-center relative z-10">
            <div className="flex justify-center mb-6"><WaxSeal size={40} /></div>
            <p className="leading-relaxed" style={{ fontFamily: ar ? "'Noto Naskh Arabic', serif" : "'Cormorant Garamond', serif", fontSize: ar ? "1.2rem" : "1.1rem", fontStyle: "italic", color: `${ink}d0` }}>
              {ar ? WEDDING.noteAr : WEDDING.noteEn}
            </p>
          </section>
        )}

        <ScallopDivider />

        {/* RSVP — seal-shaped attending/decline toggles */}
        <section className="py-20 px-6 max-w-md mx-auto text-center relative z-10">
          <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} transition={{ duration: 0.8 }} viewport={{ once: true }}>
            <p className="tracking-[0.35em] text-xs uppercase mb-4" style={{ color: GOLD }}>
              {ar
                ? `يرجى الرد قبل ${WEDDING.rsvpDeadline ? formatArabicDate(new Date(WEDDING.rsvpDeadline + "T12:00:00"), { withYear: false }) : "١ آب"}`
                : `Kindly Reply By ${WEDDING.rsvpDeadline ? new Date(WEDDING.rsvpDeadline + "T12:00:00").toLocaleDateString("en-US", { month: "long", day: "numeric" }) : "August 1st"}`}
            </p>
            <h2 className="mb-10" style={{ fontFamily: ar ? "'Noto Naskh Arabic', serif" : "'Cormorant Garamond', serif", fontSize: ar ? "1.9rem" : "2.6rem", fontWeight: 400, color: ink }}>{ar ? "هل ستنضمون إلينا؟" : "Will You Join Us?"}</h2>
            <AnimatePresence mode="wait">
              {status === "success" ? (
                <motion.div key="success" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="py-16">
                  <div className="flex justify-center mb-4"><WaxSeal size={56} /></div>
                  <p className="font-light text-xl mb-2" style={{ fontFamily: "'Cormorant Garamond', serif", color: GOLD }}>{ar ? `شكراً، ${name}!` : `Thank You, ${name}!`}</p>
                  <p style={{ color: `${ink}80` }}>{attending
                    ? (ar ? "تم استلام ردك. لا يسعنا الانتظار للاحتفال معك." : "Your RSVP has been received. We can't wait to celebrate with you.")
                    : (ar ? "سنفتقدكم، شكراً لإعلامنا. ستكونون في قلوبنا يوم الاحتفال." : "We'll miss you — thank you for letting us know. You'll be in our hearts on the big day.")}</p>
                </motion.div>
              ) : (
                <motion.div key="form" className="space-y-4">
                  <input value={name} onChange={e => setName(e.target.value)}
                    type="text" placeholder={ar ? "اسمك الكامل" : "Your Full Name"}
                    disabled={tier !== "bronze" && !!searchParams.get("gn")}
                    className="w-full rounded-full border px-5 py-4 placeholder-black/30 focus:outline-none transition disabled:opacity-60 disabled:cursor-not-allowed"
                    style={{ background: "#fffdf8", borderColor: `${GOLD}40`, color: ink }} />
                  <select value={persons ?? ""} onChange={e => setPersons(parseInt(e.target.value))}
                    className="w-full rounded-full border px-5 py-4 focus:outline-none transition"
                    style={{ background: "#fffdf8", borderColor: `${GOLD}40`, color: ink }}>
                    {persons === null && <option value="" disabled hidden>{ar ? "... عدد الأشخاص" : "... Persons"}</option>}
                    {Array.from({ length: (tier !== "bronze" && searchParams.get("np")) ? parseInt(searchParams.get("np")) : 5 }, (_, i) => i + 1).map(n => <option key={n} value={n}>{ar ? personsLabelAr(n) : `${n} ${n === 1 ? "person" : "persons"}`}</option>)}
                  </select>
                  <div className="flex gap-4 justify-center py-2">
                    <button onClick={() => setAttending(true)} className="flex flex-col items-center gap-1.5 transition">
                      <span className="w-16 h-16 rounded-full border-2 flex items-center justify-center text-xl transition" style={{ borderColor: attending === true ? GOLD : `${GOLD}35`, background: attending === true ? `${GOLD}1a` : "transparent", color: GOLD }}>✓</span>
                      <span className="text-xs tracking-wide" style={{ color: attending === true ? ink : `${ink}60` }}>{ar ? "حاضر" : "Attending"}</span>
                    </button>
                    <button onClick={() => { setAttending(false); setEventChoice(null) }} className="flex flex-col items-center gap-1.5 transition">
                      <span className="w-16 h-16 rounded-full border-2 flex items-center justify-center text-xl transition" style={{ borderColor: attending === false ? `${ink}50` : `${GOLD}35`, background: attending === false ? `${ink}0d` : "transparent", color: `${ink}90` }}>✕</span>
                      <span className="text-xs tracking-wide" style={{ color: attending === false ? ink : `${ink}60` }}>{ar ? "اعتذار" : "Decline"}</span>
                    </button>
                  </div>
                  {requireEventChoice && (
                    <div className="space-y-2.5" dir={ar ? "rtl" : "ltr"}>
                      {eventOptions.map(opt => (
                        <button key={opt.id} type="button" onClick={() => setEventChoice(opt.id)}
                          className={`w-full flex items-center gap-3 p-4 rounded-2xl border transition ${ar ? "text-right" : "text-left"}`}
                          style={{ borderColor: eventChoice === opt.id ? GOLD : `${GOLD}30`, background: eventChoice === opt.id ? `${GOLD}10` : "transparent" }}>
                          <span className="w-5 h-5 rounded-full border-2 flex-shrink-0 flex items-center justify-center transition" style={{ borderColor: eventChoice === opt.id ? GOLD : `${ink}30` }}>
                            {eventChoice === opt.id && <span className="w-2.5 h-2.5 rounded-full" style={{ background: GOLD }} />}
                          </span>
                          <span className="text-sm leading-snug" style={{ color: eventChoice === opt.id ? ink : `${ink}70` }}>{ar ? opt.labelAr : opt.label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  <textarea value={wishes} onChange={e => setWishes(e.target.value)}
                    placeholder={ar ? "شاركنا أمنياتك... (اختياري)" : "Share your wishes... (optional)"}
                    rows={3} maxLength={200}
                    className="w-full rounded-2xl border px-5 py-4 placeholder-black/30 focus:outline-none transition resize-none"
                    style={{ background: "#fffdf8", borderColor: `${GOLD}40`, color: ink }} />
                  <p className="text-xs text-right" style={{ color: `${ink}40` }}>{wishes.length}/200</p>
                  {rsvpError && <p className="text-red-500 text-sm text-center">{rsvpError}</p>}
                  <button onClick={handleRSVP} disabled={status === "loading"}
                    className="w-full py-4 rounded-full font-semibold tracking-wider transition disabled:opacity-50"
                    style={{ background: GOLD, color: "#fff" }}>
                    {status === "loading" ? (ar ? "جارٍ الإرسال..." : "Sending...") : (ar ? "إرسال التأكيد" : "SEND RSVP")}
                  </button>
                </motion.div>
              )}
            </AnimatePresence>
          </motion.div>
        </section>

        {/* Memories — Gold only */}
        {tier === "gold" && WEDDING.memoriesEnabled && (
          <section className="py-12 px-6 max-w-md mx-auto text-center relative z-10">
            <div className="flex justify-center mb-3"><WaxSeal size={40} /></div>
            <h3 className="text-xl font-light mb-2" style={{ fontFamily: "'Cormorant Garamond', serif", color: ink }}>
              {ar ? "شاركونا ذكرياتكم" : "Share Your Memories"}
            </h3>
            <p className="text-sm mb-6 leading-relaxed" style={{ color: `${ink}60` }}>
              {ar ? "خلال الحفل أو بعده، شاركوا صوركم ولحظاتكم معنا" : "During or after the event, open the link below to share your photos with us"}
            </p>
            <a href={`/memories/${WEDDING.slug || "demo6"}`} target="_blank" rel="noopener noreferrer"
              className="inline-block px-8 py-3 rounded-full text-sm tracking-wider transition border"
              style={{ borderColor: `${GOLD}50`, color: GOLD }}>
              {ar ? "📸 شارك الذكريات" : "📸 Share Memories"}
            </a>
          </section>
        )}

        {/* Find My Seat — Gold only */}
        {tier === "gold" && WEDDING.seating?.enabled && (
          <section className="py-4 px-6 max-w-md mx-auto text-center relative z-10">
            <a href={`/seat/${WEDDING.slug || "demo6"}`} target="_blank" rel="noopener noreferrer"
              className="inline-block px-8 py-3 rounded-full text-sm tracking-wider transition border"
              style={{ borderColor: `${GOLD}50`, color: GOLD }}>
              {ar ? "🪑 اعثر على مقعدي" : "🪑 Find My Seat"}
            </a>
          </section>
        )}

        {WEDDING.registryAfterRsvp && registrySection}

        <footer className="text-center py-10 text-sm relative z-10" style={{ color: `${ink}50`, borderTop: `1px solid ${GOLD}20` }}>
          {ar ? "صُنع بـ ✦ بواسطة" : "Made with ✦ by"}<span style={{ color: GOLD }}> Lumivite</span>
        </footer>
      </>)}
    </div>
  )
}
