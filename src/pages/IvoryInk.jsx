import { useState, useEffect, useRef } from "react"
import EnvelopeScreen from "../components/EnvelopeScreen"
import ChristmasVibes from "../components/ChristmasVibes"
import { motion, AnimatePresence } from "framer-motion"
import { collection, addDoc, serverTimestamp } from "firebase/firestore"
import { db } from "../firebase"
import { useSearchParams } from "react-router-dom"
import { formatArabicDate, toArabicDigits, toArabicTime, personsLabelAr } from "../lib/arabicDate"

const COUNTDOWN_LABELS_AR = { days: "أيام", hours: "ساعات", mins: "دقائق", secs: "ثواني" }

function hexToRgbChannels(hex) {
  const m = /^#?([0-9a-f]{6})$/i.exec(hex || "")
  if (!m) return "154 128 100"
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
  envelopeColor: "white",
  registry: [
    { name: "Whish Money", icon: "💳", desc: "Contribute to our honeymoon fund", descAr: "ساهم في صندوق شهر العسل", link: "https://www.wishmoney.io", color: "#9a8064" },
    { name: "ABC Store", icon: "🎁", desc: "Browse our gift registry", descAr: "تصفح قائمة هداياي", link: "https://www.abc.com.lb", color: "#9a8064" },
    { name: "Bank Transfer", icon: "🏦", desc: "iban: LB62 0099 0000 0001 0019 2000 9123", descAr: "iban: LB62 0099 0000 0001 0019 2000 9123", link: null, color: "#9a8064" },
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
    <div className="flex gap-5 justify-center">
      {Object.entries(time).map(([label, val]) => (
        <div key={label} className="flex flex-col items-center">
          <div className="w-14 h-14 border border-[rgb(var(--ink-rgb)/0.2)] flex items-center justify-center text-xl font-light text-[rgb(var(--ink-rgb))]">
            {ar ? toArabicDigits(String(val).padStart(2, "0")) : String(val).padStart(2, "0")}
          </div>
          <span className="text-[rgb(var(--ink-rgb)/0.4)] text-[10px] mt-2 uppercase tracking-[0.25em]">{ar ? COUNTDOWN_LABELS_AR[label] : label}</span>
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

export default function IvoryInk({ override = null }) {
  const WEDDING = override ? { ...DEFAULT_WEDDING, ...override } : DEFAULT_WEDDING
  const accentRgb = hexToRgbChannels(WEDDING.accentColor || "#9a8064")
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
  const namesFontSize = isScriptName ? "clamp(2.75rem, 17vw, 7.5rem)" : "clamp(2.25rem, 13vw, 5.2rem)"
  const namesFontWeight = isScriptName ? 400 : 300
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

  const registrySection = tier === "gold" && !hideGifts && WEDDING.registry?.length > 0 && <section className="py-24 px-6 max-w-2xl mx-auto relative z-10">
    <motion.div initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }}>
      <p className="text-[rgb(var(--accent-rgb))] tracking-[0.35em] text-xs uppercase text-center mb-3">{ar ? "بكل محبة" : "With Love"}</p>
      <h2 className="font-light text-center mb-4 text-[rgb(var(--ink-rgb))] tracking-wide"
        style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: ar ? "2rem" : "2.3rem" }}>
        {ar ? "قائمة الهدايا" : "Gift Registry"}
      </h2>
      <p className={`text-[rgb(var(--ink-rgb)/0.45)] text-sm mb-12 whitespace-pre-line ${ar ? "text-right" : "text-left"}`}>{ar ? "وجودكم معنا هو أجمل هدية! لمن يرغب تتوفر قائمة الهدايا :" : (WEDDING.registrySubtitle || "Your presence is our greatest gift. If you wish to honor us further:")}</p>
      <div className="grid gap-3">
        {WEDDING.registry.map((item, i) => (
          <motion.div key={i} initial={{ opacity: 0, y: 12 }} whileInView={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.1 }} viewport={{ once: true }}>
            {(item.name === "Wish Money" || item.name === "Whish Money") ? (
              <div className="p-5 border border-[rgb(var(--ink-rgb)/0.12)]">
                <div className="flex items-center gap-3 mb-3"><div className="w-9 h-9 overflow-hidden flex-shrink-0"><img src="/whish-money-logo.png" alt="Whish Money" className="w-full h-full object-cover scale-125" /></div><p className="font-medium text-[rgb(var(--ink-rgb))]">Whish Money</p></div>
                {item.acc && <div className="flex items-center justify-between py-2 border-t border-[rgb(var(--ink-rgb)/0.1)]"><span className="text-[rgb(var(--ink-rgb)/0.4)] text-xs font-mono">Acc# {item.acc}</span><button onClick={() => copyToClipboard(item.acc, "wish-acc")} className="text-[rgb(var(--accent-rgb))] text-xs border border-[rgb(var(--accent-rgb)/0.3)] px-3 py-1 hover:bg-[rgb(var(--accent-rgb)/0.1)] transition">{copiedKey === "wish-acc" ? (ar ? "تم النسخ!" : "Copied!") : (ar ? "نسخ" : "Copy")}</button></div>}
                {item.phone && <div className="flex items-center justify-between py-2 border-t border-[rgb(var(--ink-rgb)/0.1)]"><span className="text-[rgb(var(--ink-rgb)/0.4)] text-xs font-mono">{item.phone}</span><button onClick={() => copyToClipboard(item.phone, "wish-phone")} className="text-[rgb(var(--accent-rgb))] text-xs border border-[rgb(var(--accent-rgb)/0.3)] px-3 py-1 hover:bg-[rgb(var(--accent-rgb)/0.1)] transition">{copiedKey === "wish-phone" ? (ar ? "تم النسخ!" : "Copied!") : (ar ? "نسخ" : "Copy")}</button></div>}
                {item.link && <a href={item.link} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-xs px-3 py-1 text-[rgb(var(--accent-rgb))] border border-[rgb(var(--accent-rgb)/0.3)]">Visit →</a>}
              </div>
            ) : item.name === "Bank Transfer" ? (
              <div className="p-5 border border-[rgb(var(--ink-rgb)/0.12)]">
                <div className="flex items-center gap-3 mb-3"><div className="w-9 h-9 bg-[rgb(var(--accent-rgb)/0.1)] flex items-center justify-center text-lg flex-shrink-0">🏦</div><div><p className="font-medium text-[rgb(var(--ink-rgb))]">{ar ? "تحويل بنكي" : "Bank Transfer"}</p>{item.beneficiary && <p className="text-[rgb(var(--ink-rgb)/0.4)] text-xs">{item.beneficiary}</p>}</div></div>
                {(item.iban || item.desc) && <div className="flex items-center justify-between py-2 border-t border-[rgb(var(--ink-rgb)/0.1)]"><span className="text-[rgb(var(--ink-rgb)/0.4)] text-xs font-mono">{item.iban || item.desc?.replace("iban: ", "")}</span><button onClick={() => copyToClipboard(item.iban || item.desc?.replace("iban: ", ""), "bank-iban")} className="text-[rgb(var(--accent-rgb))] text-xs border border-[rgb(var(--accent-rgb)/0.3)] px-3 py-1 hover:bg-[rgb(var(--accent-rgb)/0.1)] transition">{copiedKey === "bank-iban" ? (ar ? "تم النسخ!" : "Copied!") : (ar ? "نسخ" : "Copy")}</button></div>}
                {item.bic && <div className="flex items-center justify-between py-2 border-t border-[rgb(var(--ink-rgb)/0.1)]"><span className="text-[rgb(var(--ink-rgb)/0.4)] text-xs">BIC/Swift: <span className="font-mono">{item.bic}</span></span><button onClick={() => copyToClipboard(item.bic, "bank-bic")} className="text-[rgb(var(--accent-rgb))] text-xs border border-[rgb(var(--accent-rgb)/0.3)] px-3 py-1 hover:bg-[rgb(var(--accent-rgb)/0.1)] transition">{copiedKey === "bank-bic" ? (ar ? "تم النسخ!" : "Copied!") : (ar ? "نسخ" : "Copy")}</button></div>}
              </div>
            ) : item.link ? (
              <a href={item.link} target="_blank" rel="noopener noreferrer" className="flex items-center gap-5 p-5 border border-[rgb(var(--ink-rgb)/0.12)] hover:border-[rgb(var(--accent-rgb)/0.5)] transition group">
                <div className="w-11 h-11 bg-[rgb(var(--accent-rgb)/0.1)] flex items-center justify-center text-xl flex-shrink-0">{item.icon}</div>
                <div className="flex-1 text-left"><p className="font-medium text-[rgb(var(--ink-rgb))]">{item.name}</p><p className="text-[rgb(var(--ink-rgb)/0.45)] text-sm">{ar ? item.descAr : item.desc}</p></div>
                <span className="text-[rgb(var(--accent-rgb))] text-sm opacity-0 group-hover:opacity-100 transition">→</span>
              </a>
            ) : null}
          </motion.div>
        ))}
      </div>
    </motion.div>
  </section>

  return (
    <div className={`${started ? "min-h-screen bg-[#faf7f2] text-[#2a241e] overflow-x-hidden relative" : "fixed inset-0"}${(started && WEDDING.fontColor) ? " lumi-force-text" : ""}${(started && WEDDING.bgColor) ? " lumi-force-bg" : ""}`}
      dir={ar ? "rtl" : "ltr"}
      style={{ fontFamily: ar ? "'Noto Naskh Arabic', serif, 'Apple Color Emoji', 'Segoe UI Emoji', 'Noto Color Emoji', 'Segoe UI Symbol'" : "inherit", "--accent-rgb": accentRgb, "--ink-rgb": "42 36 30", "--force-text-color": WEDDING.fontColor || undefined, "--force-bg-color": WEDDING.bgColor || undefined, "--force-border-color": (WEDDING.accentColor || "#9a8064") + "80" }}>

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
          envelopeColor={WEDDING.envelopeColor || "white"}
        />
      )}

      {started && (<>
        {tier !== "bronze" && (
          <motion.button onClick={toggleMusic}
            initial={{ opacity: 0, scale: 0 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 1 }}
            className="fixed bottom-6 right-6 z-50 w-12 h-12 border border-[rgb(var(--ink-rgb)/0.25)] bg-[#faf7f2] text-[rgb(var(--ink-rgb))] flex items-center justify-center shadow-lg hover:border-[rgb(var(--accent-rgb))] transition text-lg">
            {playing ? "⏸" : "🎵"}
          </motion.button>
        )}

        <motion.button onClick={() => setLang(ar ? "en" : "ar")}
          initial={{ opacity: 0, scale: 0 }} animate={{ opacity: 1, scale: 1 }} transition={{ delay: 1.2 }}
          className="fixed bottom-6 left-6 z-50 h-10 px-4 border flex items-center justify-center shadow-lg text-sm font-medium transition"
          style={{ background: "#faf7f2", borderColor: "rgb(var(--accent-rgb)/0.4)", color: "rgb(var(--accent-rgb))" }}>
          {ar ? "EN" : "عربي"}
        </motion.button>

        {/* Hero — no photo; pure typographic minimalism */}
        <section className="relative min-h-screen !min-h-[100dvh] flex flex-col items-center justify-center px-6 text-center z-10">
          <motion.div className="relative z-10 max-w-lg" initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} transition={{ duration: 1.1 }}>
            <div className="flex items-center justify-center gap-3 mb-8">
              <div className="h-px w-10 bg-[rgb(var(--ink-rgb)/0.25)]" />
              <p className="text-[rgb(var(--accent-rgb))] tracking-[0.4em] text-xs uppercase">{ar ? "نحتفل بزفافنا" : "We're Getting Married"}</p>
              <div className="h-px w-10 bg-[rgb(var(--ink-rgb)/0.25)]" />
            </div>
            <h1 className="text-[rgb(var(--ink-rgb))] mb-1 tracking-wide" style={{ fontFamily: namesFont, fontSize: namesFontSize, fontWeight: namesFontWeight }}>{ar ? WEDDING.groomAr : WEDDING.groom}</h1>
            <p className="text-[rgb(var(--accent-rgb))] text-2xl mb-1" style={{ fontFamily: "'Cormorant Garamond', serif" }}>&</p>
            <h1 className="text-[rgb(var(--ink-rgb))] mb-10 tracking-wide" style={{ fontFamily: namesFont, fontSize: namesFontSize, fontWeight: namesFontWeight }}>{ar ? WEDDING.brideAr : WEDDING.bride}</h1>
            <p className="tracking-[0.2em] uppercase mb-2 text-[rgb(var(--ink-rgb)/0.55)]" style={{ fontSize: subtextSize, fontWeight: subtextWeight }}>
              {ar ? formatArabicDate(new Date(WEDDING.date)) : new Date(WEDDING.date).toLocaleDateString("en-US", { weekday: "long", month: "long", day: "numeric", year: "numeric" })}
            </p>
            <p className="mb-12 text-[rgb(var(--ink-rgb)/0.4)]" style={{ fontSize: subtextSize, fontWeight: subtextWeight }}>
              {ar ? (WEDDING.venueAr || WEDDING.venue) : WEDDING.venue}
            </p>
            <Countdown targetDate={WEDDING.date} ar={ar} />
          </motion.div>
          <motion.div className="absolute bottom-6 left-1/2 flex flex-col items-center gap-2 z-10"
            initial={{ x: "-50%" }} animate={{ x: "-50%", y: [0, 8, 0] }} transition={{ repeat: Infinity, duration: 2 }}>
            <span className="text-[rgb(var(--ink-rgb)/0.4)] text-xs font-medium tracking-[0.3em]">SCROLL</span>
            <div className="w-px h-10 bg-gradient-to-b from-[rgb(var(--ink-rgb)/0.3)] to-transparent" />
          </motion.div>
        </section>

        {/* Quote + Parents */}
        <section className="py-20 px-6 text-center max-w-2xl mx-auto relative z-10">
          <motion.div initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} transition={{ duration: 1 }} viewport={{ once: true }}>
            {!WEDDING.hideQuote && (
              <div className="mb-12">
                <p className="text-[rgb(var(--ink-rgb)/0.6)] text-xl md:text-2xl leading-relaxed" style={{ fontFamily: ar ? "'Noto Naskh Arabic', serif" : "'Cormorant Garamond', serif", fontStyle: "italic" }}>"{ar ? WEDDING.quoteAr : WEDDING.quote}"</p>
                {!WEDDING.hideQuoteRef && WEDDING.quoteRef && <p className={`text-[rgb(var(--accent-rgb))] text-xs mt-3 tracking-widest ${ar ? "text-left" : "text-right"}`}>— {ar ? (WEDDING.quoteRefAr || WEDDING.quoteRef) : WEDDING.quoteRef}</p>}
              </div>
            )}
            <div className="grid grid-cols-2 gap-px bg-[rgb(var(--ink-rgb)/0.1)] mb-8">
              {(ar ? WEDDING.parentsAr : WEDDING.parents).map((p, i) => (
                <motion.div key={i} initial={{ opacity: 0, y: 14 }} whileInView={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.15 }} viewport={{ once: true }}
                  className="bg-[#faf7f2] px-4 py-6 text-center">
                  {!WEDDING.hideParentsLabel && <p className="text-[rgb(var(--accent-rgb))] text-[10px] tracking-[0.3em] uppercase mb-2">{ar ? "عائلة" : "Mr. & Mrs."}</p>}
                  <p className="text-[rgb(var(--ink-rgb))] font-light text-sm leading-relaxed" style={{ fontFamily: ar ? "'Noto Naskh Arabic', serif" : "inherit" }}>{p}</p>
                </motion.div>
              ))}
            </div>
            <p className="text-[rgb(var(--ink-rgb)/0.45)] text-sm italic">{ar ? WEDDING.messageAr : WEDDING.message}</p>
          </motion.div>
        </section>

        {/* Our Story — single flush photo, no polaroid skeuomorphism */}
        {tier !== "bronze" && <section className="py-10 px-6 max-w-xl mx-auto relative z-10">
          <motion.div className="text-center mb-10" initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }}>
            <p className="text-[rgb(var(--accent-rgb))] tracking-[0.35em] text-xs uppercase mb-3">{ar ? "قبل الأبد" : "Before Forever"}</p>
            <h2 className="mb-6" style={{ fontFamily: ar ? "'Noto Naskh Arabic', serif" : "'Cormorant Garamond', serif", fontSize: ar ? "2rem" : "2.4rem", color: "rgb(var(--ink-rgb))", fontWeight: 300 }}>
              {ar ? "لمحة منّا" : "A Glimpse of Us"}
            </h2>
          </motion.div>
          <motion.div initial={{ opacity: 0, y: 24 }} whileInView={{ opacity: 1, y: 0 }} transition={{ duration: 0.6 }} viewport={{ once: true }}
            className="border border-[rgb(var(--ink-rgb)/0.12)] p-2">
            <img src={photos[0]} alt="moment 1" className="w-full" />
          </motion.div>
        </section>}

        {/* Houses */}
        {!WEDDING.hideHouses && (WEDDING.houses?.groom?.name || WEDDING.houses?.bride?.name) && (
          <section className="py-20 px-6 max-w-2xl mx-auto relative z-10">
            <motion.div initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }}>
              <p className="text-[rgb(var(--accent-rgb))] tracking-[0.35em] text-xs uppercase text-center mb-3">{ar ? "قبل الزفاف" : "Before We Begin"}</p>
              <h2 className="text-center mb-12 text-[rgb(var(--ink-rgb))]" style={{ fontFamily: ar ? "'Cormorant Garamond', serif" : "'Cormorant Garamond', serif", fontSize: ar ? "2rem" : "2.4rem", fontWeight: 300 }}>
                {ar ? "منازل العروسين" : "Our Homes"}
              </h2>
              <div className="grid md:grid-cols-2 gap-px bg-[rgb(var(--ink-rgb)/0.1)]">
                {[
                  { label: ar ? "مكان العريس" : "Meet the Groom", h: WEDDING.houses?.groom },
                  { label: ar ? "مكان العروس" : "Meet the Bride", h: WEDDING.houses?.bride },
                ].filter(x => x.h?.name).map((x, i) => (
                  <motion.div key={i} initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.2 }} viewport={{ once: true }}
                    className="p-6 text-center bg-[#faf7f2] hover:bg-[rgb(var(--accent-rgb)/0.04)] transition">
                    <p className="text-[rgb(var(--accent-rgb))] text-xs tracking-widest uppercase mb-2">{x.label}</p>
                    <p className="text-[rgb(var(--ink-rgb))] font-medium mb-4">{ar ? (x.h.nameAr || x.h.name) : x.h.name}</p>
                    {tier === "gold" && (
                      <a href={x.h.map || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(x.h.name)}`} target="_blank" rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 text-[rgb(var(--accent-rgb))] text-sm border border-[rgb(var(--accent-rgb)/0.3)] px-4 py-2 hover:bg-[rgb(var(--accent-rgb)/0.1)] transition">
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
        <section className="py-20 px-6 max-w-2xl mx-auto relative z-10">
          <motion.div initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }}>
            <p className="text-[rgb(var(--accent-rgb))] tracking-[0.35em] text-xs uppercase text-center mb-3">{ar ? "انضموا إلينا" : "Join Us"}</p>
            <h2 className="text-center mb-12 text-[rgb(var(--ink-rgb))]" style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: ar ? "2rem" : "2.4rem", fontWeight: 300 }}>
              {ar ? "الاحتفال" : "The Celebration"}
            </h2>
            <div className="grid md:grid-cols-2 gap-6">
              {WEDDING.venues.map((v, i) => {
                if (i === 0 && WEDDING.hideCeremony) return null
                return (
                  <motion.div key={i} initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.2 }} viewport={{ once: true }}
                    className="border border-[rgb(var(--ink-rgb)/0.12)] hover:border-[rgb(var(--accent-rgb)/0.4)] transition">
                    <div className="h-48 w-full overflow-hidden">
                      <img src={photos[i + 2] || photos[0]} alt={v.place} className="w-full h-full object-cover object-center" />
                    </div>
                    <div className="p-6 text-center">
                      <p className="text-[rgb(var(--accent-rgb))] text-xs tracking-widest uppercase mb-2">{ar ? v.labelAr : v.label}</p>
                      <p style={{ fontFamily: "'Cormorant Garamond', serif" }} className="text-xl font-light mb-1 text-[rgb(var(--ink-rgb))]">{ar ? toArabicTime(v.time) : v.time}</p>
                      <p className="text-[rgb(var(--ink-rgb))] font-medium mb-1">{ar ? (v.placeAr || v.place) : v.place}</p>
                      <p className="text-[rgb(var(--ink-rgb)/0.45)] text-sm mb-4">{ar ? (v.locationAr || v.location) : v.location}</p>
                      {tier === "gold" && (
                        <a href={v.map || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(v.place + " " + v.location)}`} target="_blank" rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 text-[rgb(var(--accent-rgb))] text-sm border border-[rgb(var(--accent-rgb)/0.3)] px-4 py-2 hover:bg-[rgb(var(--accent-rgb)/0.1)] transition">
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

        {/* Photos 2-3 — flush grid, no rotation */}
        {tier !== "bronze" && <section className="py-10 px-6 max-w-4xl mx-auto relative z-10">
          <div className="grid grid-cols-2 gap-px bg-[rgb(var(--ink-rgb)/0.1)]">
            {[photos[4], photos[5]].filter(Boolean).map((src, i) => (
              <motion.div key={i} initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} transition={{ delay: i * 0.15, duration: 0.5 }} viewport={{ once: true }}>
                <img src={src} alt={`moment ${i + 2}`} className="w-full h-full object-cover" />
              </motion.div>
            ))}
          </div>
        </section>}

        {/* Timeline — numbered list, no icon circles */}
        {!WEDDING.hideTimeline && <section className="py-24 px-6 max-w-lg mx-auto relative z-10">
          <motion.div initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} viewport={{ once: true }}>
            <p className="text-[rgb(var(--accent-rgb))] tracking-[0.35em] text-xs uppercase text-center mb-3">{ar ? "اليوم" : "The Day"}</p>
            <h2 className="text-center mb-16 text-[rgb(var(--ink-rgb))]" style={{ fontFamily: "'Cormorant Garamond', serif", fontSize: ar ? "2rem" : "2.4rem", fontWeight: 300 }}>
              {ar ? "برنامج حفل الزفاف" : "Wedding Timeline"}
            </h2>
            <div>
              {(WEDDING.timeline || timeline).map((item, i) => (
                <motion.div key={i} className="flex gap-6 items-start py-6 border-t border-[rgb(var(--ink-rgb)/0.1)] first:border-t-0"
                  initial={{ opacity: 0, y: 10 }} whileInView={{ opacity: 1, y: 0 }} transition={{ delay: i * 0.08 }} viewport={{ once: true }}>
                  <span className="text-[rgb(var(--accent-rgb))] text-sm font-light w-8 flex-shrink-0" style={{ fontFamily: "'Cormorant Garamond', serif" }}>{String(i + 1).padStart(2, "0")}</span>
                  <div className="flex-1">
                    <div className="flex items-baseline justify-between gap-3 mb-1">
                      <p className="font-medium text-[rgb(var(--ink-rgb))]">{ar ? (item.labelAr || item.label) : item.label}</p>
                      <span className="text-[rgb(var(--ink-rgb)/0.4)] text-xs flex-shrink-0">{ar ? toArabicTime(item.time) : item.time}</span>
                    </div>
                    {(item.locationAr || item.location || item.desc) && <p className="text-[rgb(var(--ink-rgb)/0.45)] text-sm">{ar ? (item.locationAr || item.location || item.desc) : (item.location || item.desc)}</p>}
                  </div>
                </motion.div>
              ))}
            </div>
          </motion.div>
        </section>}

        {/* Photos 4-6 */}
        {tier !== "bronze" && <section className="py-10 px-6 max-w-5xl mx-auto relative z-10">
          <div className="grid grid-cols-2 md:grid-cols-3 gap-px bg-[rgb(var(--ink-rgb)/0.1)]">
            {[photos[6], photos[7], photos[8]].filter(Boolean).map((src, i) => (
              <motion.div key={i} initial={{ opacity: 0 }} whileInView={{ opacity: 1 }} transition={{ delay: i * 0.1, duration: 0.5 }} viewport={{ once: true }}>
                <img src={src} alt={`moment ${i + 4}`} className="w-full h-full object-cover" />
              </motion.div>
            ))}
          </div>
        </section>}

        {!WEDDING.registryAfterRsvp && registrySection}

        {/* Additional Note */}
        {(ar ? WEDDING.noteAr : WEDDING.noteEn) && (
          <section className="py-10 px-6 max-w-lg mx-auto text-center relative z-10">
            <div className="flex items-center justify-center gap-4 mb-6">
              <div className="h-px w-16 bg-[rgb(var(--ink-rgb)/0.2)]" />
              <div className="w-1.5 h-1.5 rounded-full bg-[rgb(var(--accent-rgb)/0.5)] lumi-keep-accent" />
              <div className="h-px w-16 bg-[rgb(var(--ink-rgb)/0.2)]" />
            </div>
            <p className="text-[rgb(var(--ink-rgb)/0.75)] leading-relaxed" style={{ fontFamily: ar ? "'Noto Naskh Arabic', serif" : "'Cormorant Garamond', serif", fontSize: ar ? "1.2rem" : "1.1rem", fontStyle: "italic" }}>
              {ar ? WEDDING.noteAr : WEDDING.noteEn}
            </p>
          </section>
        )}

        {/* RSVP — outlined, inverts to ink on select rather than filled accent */}
        <section className="py-24 px-6 max-w-md mx-auto text-center relative z-10">
          <motion.div initial={{ opacity: 0, y: 20 }} whileInView={{ opacity: 1, y: 0 }} transition={{ duration: 0.8 }} viewport={{ once: true }}>
            <p className="text-[rgb(var(--accent-rgb))] tracking-[0.35em] text-xs uppercase mb-4">
              {ar
                ? `يرجى الرد قبل ${WEDDING.rsvpDeadline ? formatArabicDate(new Date(WEDDING.rsvpDeadline + "T12:00:00"), { withYear: false }) : "١ آب"}`
                : `Kindly Reply By ${WEDDING.rsvpDeadline ? new Date(WEDDING.rsvpDeadline + "T12:00:00").toLocaleDateString("en-US", { month: "long", day: "numeric" }) : "August 1st"}`}
            </p>
            <h2 className="mb-10 text-[rgb(var(--ink-rgb))]" style={{ fontFamily: ar ? "'Noto Naskh Arabic', serif" : "'Cormorant Garamond', serif", fontSize: ar ? "1.9rem" : "2.6rem", fontWeight: 300 }}>{ar ? "هل ستنضمون إلينا؟" : "Will You Join Us?"}</h2>
            <AnimatePresence mode="wait">
              {status === "success" ? (
                <motion.div key="success" initial={{ opacity: 0, scale: 0.95 }} animate={{ opacity: 1, scale: 1 }} className="py-16">
                  <div className="text-4xl mb-4">✉</div>
                  <p className="text-[rgb(var(--accent-rgb))] font-light text-xl mb-2" style={{ fontFamily: "'Cormorant Garamond', serif" }}>{ar ? `شكراً، ${name}!` : `Thank You, ${name}!`}</p>
                  <p className="text-[rgb(var(--ink-rgb)/0.55)]">{attending
                    ? (ar ? "تم استلام ردك. لا يسعنا الانتظار للاحتفال معك." : "Your RSVP has been received. We can't wait to celebrate with you.")
                    : (ar ? "سنفتقدكم، شكراً لإعلامنا. ستكونون في قلوبنا يوم الاحتفال." : "We'll miss you — thank you for letting us know. You'll be in our hearts on the big day.")}</p>
                </motion.div>
              ) : (
                <motion.div key="form" className="space-y-4">
                  <input value={name} onChange={e => setName(e.target.value)}
                    type="text" placeholder={ar ? "اسمك الكامل" : "Your Full Name"}
                    disabled={tier !== "bronze" && !!searchParams.get("gn")}
                    className="w-full bg-transparent border border-[rgb(var(--ink-rgb)/0.2)] px-5 py-4 text-[rgb(var(--ink-rgb))] placeholder-[rgb(var(--ink-rgb)/0.35)] focus:outline-none focus:border-[rgb(var(--accent-rgb))] transition disabled:opacity-60 disabled:cursor-not-allowed" />
                  <select value={persons ?? ""} onChange={e => setPersons(parseInt(e.target.value))}
                    className="w-full bg-transparent border border-[rgb(var(--ink-rgb)/0.2)] px-5 py-4 text-[rgb(var(--ink-rgb))] focus:outline-none focus:border-[rgb(var(--accent-rgb))] transition">
                    {persons === null && <option value="" disabled hidden>{ar ? "... عدد الأشخاص" : "... Persons"}</option>}
                    {Array.from({ length: (tier !== "bronze" && searchParams.get("np")) ? parseInt(searchParams.get("np")) : 5 }, (_, i) => i + 1).map(n => <option key={n} value={n} className="bg-[#faf7f2]">{ar ? personsLabelAr(n) : `${n} ${n === 1 ? "person" : "persons"}`}</option>)}
                  </select>
                  <div className="flex gap-3">
                    <button onClick={() => setAttending(true)}
                      className={`flex-1 py-4 border transition font-medium tracking-wider ${attending === true ? "bg-[rgb(var(--ink-rgb))] border-[rgb(var(--ink-rgb))] text-[#faf7f2]" : "border-[rgb(var(--ink-rgb)/0.2)] text-[rgb(var(--ink-rgb)/0.5)] hover:border-[rgb(var(--ink-rgb)/0.5)]"}`}>
                      {ar ? "✓ حاضر" : "✓ Attending"}
                    </button>
                    <button onClick={() => { setAttending(false); setEventChoice(null) }}
                      className={`flex-1 py-4 border transition font-medium tracking-wider ${attending === false ? "bg-[rgb(var(--ink-rgb)/0.08)] border-[rgb(var(--ink-rgb)/0.4)] text-[rgb(var(--ink-rgb))]" : "border-[rgb(var(--ink-rgb)/0.2)] text-[rgb(var(--ink-rgb)/0.5)] hover:border-[rgb(var(--ink-rgb)/0.4)]"}`}>
                      {ar ? "✗ اعتذار" : "✗ Decline"}
                    </button>
                  </div>
                  {requireEventChoice && (
                    <div className="space-y-2.5" dir={ar ? "rtl" : "ltr"}>
                      {eventOptions.map(opt => (
                        <button key={opt.id} type="button" onClick={() => setEventChoice(opt.id)}
                          className={`w-full flex items-center gap-3 p-4 border transition ${ar ? "text-right" : "text-left"} ${eventChoice === opt.id ? "border-[rgb(var(--accent-rgb))] bg-[rgb(var(--accent-rgb)/0.08)]" : "border-[rgb(var(--ink-rgb)/0.15)] hover:border-[rgb(var(--ink-rgb)/0.3)]"}`}>
                          <span className={`w-5 h-5 rounded-full border-2 flex-shrink-0 flex items-center justify-center transition ${eventChoice === opt.id ? "border-[rgb(var(--accent-rgb))]" : "border-[rgb(var(--ink-rgb)/0.3)]"}`}>
                            {eventChoice === opt.id && <span className="w-2.5 h-2.5 rounded-full bg-[rgb(var(--accent-rgb))] lumi-keep-accent" />}
                          </span>
                          <span className={`text-sm leading-snug ${eventChoice === opt.id ? "text-[rgb(var(--ink-rgb))]" : "text-[rgb(var(--ink-rgb)/0.55)]"}`}>{ar ? opt.labelAr : opt.label}</span>
                        </button>
                      ))}
                    </div>
                  )}
                  <textarea value={wishes} onChange={e => setWishes(e.target.value)}
                    placeholder={ar ? "شاركنا أمنياتك... (اختياري)" : "Share your wishes... (optional)"}
                    rows={3} maxLength={200}
                    className="w-full bg-transparent border border-[rgb(var(--ink-rgb)/0.2)] px-5 py-4 text-[rgb(var(--ink-rgb))] placeholder-[rgb(var(--ink-rgb)/0.35)] focus:outline-none focus:border-[rgb(var(--accent-rgb))] transition resize-none" />
                  <p className="text-[rgb(var(--ink-rgb)/0.3)] text-xs text-right">{wishes.length}/200</p>
                  {rsvpError && <p className="text-red-500 text-sm text-center">{rsvpError}</p>}
                  <button onClick={handleRSVP} disabled={status === "loading"}
                    className="w-full py-4 bg-[rgb(var(--ink-rgb))] text-[#faf7f2] font-semibold hover:bg-[rgb(var(--accent-rgb))] transition tracking-wider disabled:opacity-50">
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
            <p className="text-[rgb(var(--accent-rgb))] text-xl mb-3">📸</p>
            <h3 className="text-xl font-light text-[rgb(var(--ink-rgb))] mb-2" style={{ fontFamily: "'Cormorant Garamond', serif" }}>
              {ar ? "شاركونا ذكرياتكم" : "Share Your Memories"}
            </h3>
            <p className="text-[rgb(var(--ink-rgb)/0.45)] text-sm mb-6 leading-relaxed">
              {ar ? "خلال الحفل أو بعده، شاركوا صوركم ولحظاتكم معنا" : "During or after the event, open the link below to share your photos with us"}
            </p>
            <a href={`/memories/${WEDDING.slug || "demo6"}`} target="_blank" rel="noopener noreferrer"
              className="inline-block px-8 py-3 text-sm tracking-wider transition border"
              style={{ borderColor: "rgb(var(--accent-rgb)/0.4)", color: "rgb(var(--accent-rgb))" }}>
              {ar ? "📸 شارك الذكريات" : "📸 Share Memories"}
            </a>
          </section>
        )}

        {/* Find My Seat — Gold only */}
        {tier === "gold" && WEDDING.seating?.enabled && (
          <section className="py-4 px-6 max-w-md mx-auto text-center relative z-10">
            <a href={`/seat/${WEDDING.slug || "demo6"}`} target="_blank" rel="noopener noreferrer"
              className="inline-block px-8 py-3 text-sm tracking-wider transition border"
              style={{ borderColor: "rgb(var(--accent-rgb)/0.4)", color: "rgb(var(--accent-rgb))" }}>
              {ar ? "🪑 اعثر على مقعدي" : "🪑 Find My Seat"}
            </a>
          </section>
        )}

        {WEDDING.registryAfterRsvp && registrySection}

        <footer className="text-center py-10 text-[rgb(var(--ink-rgb)/0.35)] text-sm border-t border-[rgb(var(--ink-rgb)/0.08)] relative z-10">
          {ar ? "صُنع بـ ✦ بواسطة" : "Made with ✦ by"}<span className="text-[rgb(var(--accent-rgb))]"> Lumivite</span>
        </footer>
      </>)}
    </div>
  )
}
