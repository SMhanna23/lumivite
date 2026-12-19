import { useState, useEffect, useRef } from "react"
import { updateDoc } from "firebase/firestore"
import { db } from "../../firebase"
import { formatTime12, downloadQrFor } from "../../lib/adminHelpers"
import { compressImage } from "../../lib/compressImage"

export default function BuildInvitationModal({ order }) {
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
          const compressed = await compressImage(file)
          const formData = new FormData()
          formData.append("image", compressed)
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

