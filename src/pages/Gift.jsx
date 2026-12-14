import { useState } from "react"
import { useNavigate } from "react-router-dom"
import { motion } from "framer-motion"
import { collection, addDoc, serverTimestamp } from "firebase/firestore"
import { db } from "../firebase"
import Logo from "../components/Logo"

const packages = [
  { id: "bronze", name: "Bronze", nameAr: "برونز", price: "$89", priceValue: 89, color: "#cd7f32", features: ["1 template", "RSVP dashboard", "Countdown timer", "1 shared link"], featuresAr: ["قالب واحد", "لوحة RSVP", "عداد تنازلي", "رابط مشترك واحد"] },
  { id: "silver", name: "Silver", nameAr: "فضي", price: "$139", priceValue: 139, color: "#c9a96e", features: ["Personalized guest links", "Background music", "Photo gallery", "Excel import"], featuresAr: ["روابط مخصصة للضيوف", "موسيقى خلفية", "معرض صور", "استيراد Excel"], popular: true },
  { id: "gold", name: "Gold", nameAr: "ذهبي", price: "$279", priceValue: 279, color: "#ffd700", features: ["All template choices", "Google Maps embed", "Guest Memory Wall", "Seating Arrangement tool", "Priority support"], featuresAr: ["كل خيارات القوالب", "خريطة Google", "جدار ذكريات الضيوف", "أداة ترتيب الجلوس", "دعم أولوية"] },
]

const T = {
  en: {
    subtitle: "Gift an Invitation",
    heading: "Surprise a Couple with Lumivite",
    sub: "Buy a package for an engaged couple you know — we'll reach out to them directly to build it as a surprise. They never need to pay a thing.",
    choosePackage: "Choose a Package",
    mostPopular: "MOST POPULAR",
    recipientTitle: "Who's the Gift For?",
    recipientSub: "So we know who to contact once it's time to build the invitation",
    recipientName: "Couple's Name(s)",
    recipientNamePh: "Christopher & Joelle",
    recipientPhone: "Their WhatsApp Number (optional, but helps us reach them faster)",
    recipientPhonePh: "+961 71 234 567",
    giftMessage: "A Personal Note (optional)",
    giftMessagePh: "Congrats on the engagement! This one's on us...",
    yourTitle: "Your Info",
    yourSub: "So we can arrange payment with you",
    yourName: "Your Full Name",
    yourNamePh: "Sarah Abboud",
    yourPhone: "Your WhatsApp Number",
    yourPhonePh: "+961 71 234 567",
    totalDue: "Total",
    placeOrder: "Send This Gift →",
    placing: "Sending...",
    noCharge: "We'll reach you on WhatsApp to arrange payment. No upfront charge.",
    howItWorks: "How it works",
    steps: [
      "Pick a package and tell us about the couple",
      "We contact you on WhatsApp to arrange payment",
      "Once paid, we reach out to the couple directly to build it as a surprise",
      "They get a beautiful invitation — on you",
    ],
    required: "Please fill in the package, the couple's name, and your name and WhatsApp number.",
  },
  ar: {
    subtitle: "أهدِ دعوة",
    heading: "فاجئوا زوجين بدعوة من Lumivite",
    sub: "اشترِ باقة لزوجين مخطوبين تعرفهم — سنتواصل معهم مباشرة لبناء الدعوة كمفاجأة. لا داعي لأن يدفعوا أي شيء.",
    choosePackage: "اختر باقة",
    mostPopular: "الأكثر طلباً",
    recipientTitle: "لمن هذه الهدية؟",
    recipientSub: "لنعرف بمن نتواصل عند حان وقت بناء الدعوة",
    recipientName: "اسم العروسين",
    recipientNamePh: "كريستوفر وجويل",
    recipientPhone: "رقم واتسابهم (اختياري، يساعدنا على التواصل بشكل أسرع)",
    recipientPhonePh: "+961 71 234 567",
    giftMessage: "رسالة شخصية (اختياري)",
    giftMessagePh: "مبروك الخطوبة! هذه هديتنا لكما...",
    yourTitle: "معلوماتك",
    yourSub: "لنتمكن من ترتيب الدفع معك",
    yourName: "اسمك الكامل",
    yourNamePh: "سارة عبود",
    yourPhone: "رقم واتسابك",
    yourPhonePh: "+961 71 234 567",
    totalDue: "المجموع",
    placeOrder: "أرسل هذه الهدية ←",
    placing: "جارٍ الإرسال...",
    noCharge: "سنتواصل معك عبر واتساب لترتيب الدفع. لا يوجد أي رسوم مسبقة.",
    howItWorks: "كيف يعمل الأمر",
    steps: [
      "اختر باقة وأخبرنا عن العروسين",
      "نتواصل معك عبر واتساب لترتيب الدفع",
      "بعد الدفع، نتواصل مع العروسين مباشرة لبناء الدعوة كمفاجأة",
      "يحصلون على دعوة رائعة — على حسابك",
    ],
    required: "يرجى تعبئة الباقة واسم العروسين واسمك ورقم واتسابك.",
  },
}

export default function Gift() {
  const navigate = useNavigate()
  const [lang, setLang] = useState("en")
  const isAr = lang === "ar"
  const t = T[lang]

  const [pkg, setPkg] = useState("silver")
  const [recipientName, setRecipientName] = useState("")
  const [recipientPhone, setRecipientPhone] = useState("")
  const [giftMessage, setGiftMessage] = useState("")
  const [yourName, setYourName] = useState("")
  const [yourPhone, setYourPhone] = useState("")
  const [status, setStatus] = useState("idle")
  const [error, setError] = useState("")

  const selectedPackage = packages.find(p => p.id === pkg)
  const inp = "w-full bg-white/5 border border-white/10 rounded-xl px-4 py-3 text-white placeholder-white/20 focus:outline-none focus:border-[#c9a96e] transition"

  const handleSubmit = async () => {
    if (!pkg || !recipientName.trim() || !yourName.trim() || !yourPhone.trim()) {
      setError(t.required)
      return
    }
    setError("")
    setStatus("loading")
    try {
      const docRef = await addDoc(collection(db, "orders"), {
        isGift: true,
        package: pkg,
        recipientName: recipientName.trim(),
        recipientPhone: recipientPhone.trim(),
        giftMessage: giftMessage.trim(),
        yourName: yourName.trim(),
        yourPhone: yourPhone.trim(),
        status: "pending_payment",
        createdAt: serverTimestamp(),
      })
      const msg = `🎁 New GIFT Order on Lumivite!\n📦 ${pkg.toUpperCase()} Package — ${selectedPackage.price}\n💝 For: ${recipientName}${recipientPhone ? ` (${recipientPhone})` : ""}\n👤 Gift from: ${yourName}\n📞 ${yourPhone}${giftMessage ? `\n💌 "${giftMessage}"` : ""}\n⚠️ Awaiting payment confirmation!`
      fetch("/api/notify-whatsapp", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text: msg }),
      }).catch(() => {})
      navigate(`/my-order/${docRef.id}`)
    } catch (e) {
      setStatus("error")
      setError(e.message)
    }
  }

  return (
    <div className="min-h-screen bg-[#0a0806] text-white"
      dir={isAr ? "rtl" : "ltr"}
      style={{ background: "radial-gradient(ellipse at 50% 0%, #1a0f07 0%, #0a0806 60%)" }}>

      {/* Header */}
      <div className="text-center pt-16 pb-8 px-6 relative">
        <div className="flex justify-center mb-2">
          <Logo size="md" />
        </div>
        <p className="text-white/30 text-xs mt-1 tracking-widest uppercase">{t.subtitle}</p>
        <button onClick={() => setLang(isAr ? "en" : "ar")}
          className="absolute top-16 right-6 text-xs px-3 py-1.5 rounded-full border border-white/15 text-white/40 hover:border-[#c9a96e]/50 hover:text-[#c9a96e] transition"
          style={{ fontFamily: isAr ? "'Jost', sans-serif" : "'Noto Naskh Arabic', sans-serif" }}>
          {isAr ? "English" : "عربي"}
        </button>
      </div>

      <div className="max-w-2xl mx-auto px-6 pb-24">
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }} className="text-center mb-12">
          <h1 className="font-serif text-4xl font-light mb-4">🎁 {t.heading}</h1>
          <p className="text-white/50 max-w-lg mx-auto">{t.sub}</p>
        </motion.div>

        {/* How it works */}
        <div className="bg-white/3 border border-white/10 rounded-2xl p-6 mb-10">
          <p className="text-[#c9a96e] text-xs uppercase tracking-widest mb-4">{t.howItWorks}</p>
          <div className="space-y-3">
            {t.steps.map((s, i) => (
              <div key={i} className="flex items-start gap-3">
                <span className="w-5 h-5 rounded-full flex items-center justify-center text-xs font-bold flex-shrink-0 mt-0.5" style={{ background: "#c9a96e", color: "black" }}>{i + 1}</span>
                <p className="text-white/60 text-sm">{s}</p>
              </div>
            ))}
          </div>
        </div>

        {/* Package */}
        <div className="mb-10">
          <h2 className="font-serif text-2xl font-light mb-6">{t.choosePackage}</h2>
          <div className="grid md:grid-cols-3 gap-4">
            {packages.map(p => (
              <button key={p.id} onClick={() => setPkg(p.id)}
                className="relative text-left p-5 rounded-2xl border-2 transition"
                style={{ borderColor: pkg === p.id ? p.color : "rgba(255,255,255,0.1)", background: pkg === p.id ? `${p.color}10` : "rgba(255,255,255,0.02)" }}>
                {p.popular && (
                  <div className={`absolute -top-3 ${isAr ? "right-6" : "left-6"} text-xs font-bold px-3 py-1 rounded-full bg-[#c9a96e] text-black`}>
                    {t.mostPopular}
                  </div>
                )}
                <p className="font-semibold tracking-wider text-sm mb-1" style={{ color: p.color }}>{(isAr ? p.nameAr : p.name).toUpperCase()}</p>
                <p className="text-2xl font-serif mb-3">{p.price}</p>
                <ul className="space-y-1">
                  {(isAr ? p.featuresAr : p.features).map((f, i) => (
                    <li key={i} className="text-white/40 text-xs flex items-start gap-1.5">
                      <span style={{ color: p.color }}>✓</span> {f}
                    </li>
                  ))}
                </ul>
              </button>
            ))}
          </div>
        </div>

        {/* Recipient */}
        <div className="mb-10">
          <h2 className="font-serif text-2xl font-light mb-1">{t.recipientTitle}</h2>
          <p className="text-white/40 text-sm mb-5">{t.recipientSub}</p>
          <div className="space-y-4">
            <div>
              <label className="text-white/50 text-xs mb-1.5 block">{t.recipientName}</label>
              <input value={recipientName} onChange={e => setRecipientName(e.target.value)} placeholder={t.recipientNamePh} className={inp} />
            </div>
            <div>
              <label className="text-white/50 text-xs mb-1.5 block">{t.recipientPhone}</label>
              <input value={recipientPhone} onChange={e => setRecipientPhone(e.target.value)} placeholder={t.recipientPhonePh} className={inp} type="tel" />
            </div>
            <div>
              <label className="text-white/50 text-xs mb-1.5 block">{t.giftMessage}</label>
              <textarea value={giftMessage} onChange={e => setGiftMessage(e.target.value)} placeholder={t.giftMessagePh} rows={3} className={`${inp} resize-none`} />
            </div>
          </div>
        </div>

        {/* Your info */}
        <div className="mb-10">
          <h2 className="font-serif text-2xl font-light mb-1">{t.yourTitle}</h2>
          <p className="text-white/40 text-sm mb-5">{t.yourSub}</p>
          <div className="space-y-4">
            <div>
              <label className="text-white/50 text-xs mb-1.5 block">{t.yourName}</label>
              <input value={yourName} onChange={e => setYourName(e.target.value)} placeholder={t.yourNamePh} className={inp} />
            </div>
            <div>
              <label className="text-white/50 text-xs mb-1.5 block">{t.yourPhone}</label>
              <input value={yourPhone} onChange={e => setYourPhone(e.target.value)} placeholder={t.yourPhonePh} className={inp} type="tel" />
            </div>
          </div>
        </div>

        {error && <p className="text-red-400 text-sm mb-4 text-center">{error}</p>}

        <div className="flex items-center justify-between mb-4 bg-white/3 border border-white/10 rounded-2xl px-6 py-4">
          <span className="text-white/50 text-sm">{t.totalDue}</span>
          <span className="text-2xl font-serif" style={{ color: selectedPackage.color }}>{selectedPackage.price}</span>
        </div>

        <button onClick={handleSubmit} disabled={status === "loading"}
          className="w-full py-4 rounded-xl font-semibold text-black transition disabled:opacity-50"
          style={{ background: "#c9a96e" }}>
          {status === "loading" ? t.placing : t.placeOrder}
        </button>
        <p className="text-white/30 text-xs text-center mt-3">{t.noCharge}</p>
      </div>
    </div>
  )
}
