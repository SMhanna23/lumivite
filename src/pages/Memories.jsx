import { useState, useEffect, useRef } from "react"
import { useParams } from "react-router-dom"
import { doc, getDoc, collection, query, where, getDocs, addDoc, serverTimestamp } from "firebase/firestore"
import { db } from "../firebase"
import { motion } from "framer-motion"
import { compressImage } from "../lib/compressImage"

export default function Memories() {
  const { slug } = useParams()
  const isDemo = slug?.startsWith("demo")
  const [wedding, setWedding] = useState(null)
  const [status, setStatus] = useState("loading")
  const [guestName, setGuestName] = useState("")
  const [uploading, setUploading] = useState(false)
  const [justUploaded, setJustUploaded] = useState(false)
  const [uploadError, setUploadError] = useState("")
  const fileInputRef = useRef(null)

  useEffect(() => {
    const load = async () => {
      try {
        if (!isDemo) {
          const snap = await getDoc(doc(db, "invitations", slug))
          if (snap.exists()) {
            const d = snap.data()
            if (!d.memoriesEnabled) { setStatus("disabled"); return }
            setWedding(d)
          }
        }
        setStatus("ready")
      } catch {
        setStatus("ready")
      }
    }
    load()
  }, [slug, isDemo])

  const handleUpload = async (files) => {
    if (!files?.length) return
    setUploading(true)
    try {
      const apiKey = import.meta.env.VITE_IMGBB_KEY
      const urls = await Promise.all(
        Array.from(files).slice(0, 10).map(async (file) => {
          const compressed = await compressImage(file)
          const formData = new FormData()
          formData.append("image", compressed)
          const res = await fetch(`https://api.imgbb.com/1/upload?key=${apiKey}`, { method: "POST", body: formData })
          const data = await res.json()
          if (!data.success) throw new Error(data.error?.message || "Upload failed")
          return data.data.url
        })
      )
      await Promise.all(urls.map(url =>
        addDoc(collection(db, "memories"), {
          slug,
          url,
          guestName: guestName.trim() || "A Guest",
          uploadedAt: serverTimestamp(),
        })
      ))
      setJustUploaded(true)
    } catch (e) {
      setUploadError("Upload failed: " + e.message)
      setTimeout(() => setUploadError(""), 4000)
    }
    setUploading(false)
    if (fileInputRef.current) fileInputRef.current.value = ""
  }

  if (status === "loading") return (
    <div className="min-h-screen bg-[#0c0b09] flex items-center justify-center">
      <p className="text-[#c4a35a] font-serif text-xl animate-pulse">Loading memories...</p>
    </div>
  )

  if (status === "disabled") return (
    <div className="min-h-screen bg-[#0c0b09] flex flex-col items-center justify-center gap-4 text-center px-6">
      <p className="text-4xl">📸</p>
      <p className="text-white font-serif text-2xl">Memory upload not available</p>
      <p className="text-white/40 text-sm">This feature hasn't been enabled for this invitation.</p>
    </div>
  )

  const couple = wedding ? `${wedding.groom} & ${wedding.bride}` : "The Happy Couple"

  return (
    <div className="min-h-screen bg-[#0c0b09] text-white" style={{ fontFamily: "'Jost', sans-serif" }}>

      {/* Header */}
      <div className="text-center pt-16 pb-10 px-6"
        style={{ background: "radial-gradient(ellipse at 50% 0%, #1a1508, #0c0b09)" }}>
        <p className="text-[#c4a35a] tracking-[0.3em] text-xs uppercase mb-3">Wedding Memories</p>
        <h1 className="font-serif text-4xl font-light text-white mb-3">{couple}</h1>
        <p className="text-white/40 text-sm max-w-sm mx-auto leading-relaxed">
          Share your photos from our special day — your memories mean the world to us.
        </p>
      </div>

      <div className="max-w-xl mx-auto px-6 pb-20">

        {/* Upload card */}
        <motion.div initial={{ opacity: 0, y: 20 }} animate={{ opacity: 1, y: 0 }}
          className="rounded-2xl p-6 mb-10"
          style={{ background: "rgba(196,163,90,0.04)", border: "1px solid rgba(196,163,90,0.2)" }}>
          <p className="text-[#c4a35a] text-sm font-medium mb-4">📸 Upload Your Photos</p>

          <div className="mb-4">
            <label className="text-white/40 text-xs mb-1 block">Your Name (optional)</label>
            <input
              value={guestName}
              onChange={e => setGuestName(e.target.value)}
              placeholder="e.g. John & Mary"
              className="w-full bg-white/5 border border-white/10 rounded-lg px-4 py-2.5 text-white text-sm focus:outline-none focus:border-[#c4a35a]"
            />
          </div>

          <input ref={fileInputRef} type="file" accept="image/*" multiple className="hidden"
            onChange={e => handleUpload(e.target.files)} />

          <button
            onClick={() => fileInputRef.current?.click()}
            disabled={uploading}
            className="w-full py-4 rounded-xl font-semibold text-sm tracking-wider transition disabled:opacity-50"
            style={{ background: justUploaded ? "rgba(74,222,128,0.12)" : "rgba(196,163,90,0.12)", border: `1px solid ${justUploaded ? "rgba(74,222,128,0.4)" : "rgba(196,163,90,0.35)"}`, color: justUploaded ? "#4ade80" : "#c4a35a" }}>
            {uploading ? "Uploading..." : justUploaded ? "✓ Photos Shared! Thank you 🤍" : "📷 Choose Photos to Upload"}
          </button>
          {uploadError && <p className="text-red-400 text-xs text-center mt-2">{uploadError}</p>}
          <p className="text-white/20 text-xs text-center mt-2">You can select multiple photos at once</p>
        </motion.div>

        <p className="text-center text-white/20 text-xs mb-10">
          Your photos go straight to {couple} — only they can see them here. 🤍
        </p>

        {/* Instagram follow */}
        <div className="flex flex-col items-center gap-3 text-center">
          <p className="text-white/30 text-xs">Getting married too? ✨</p>
          <a href="https://www.instagram.com/lumivitewedding/" target="_blank" rel="noopener noreferrer"
            className="inline-flex items-center gap-2 px-5 py-2.5 rounded-full text-sm font-medium transition hover:opacity-80"
            style={{ background: "rgba(196,163,90,0.08)", border: "1px solid rgba(196,163,90,0.25)", color: "#c4a35a" }}>
            <svg width="18" height="18" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
              <defs>
                <linearGradient id="igGradMemories" x1="0" y1="24" x2="24" y2="0">
                  <stop offset="0%" stopColor="#feda75" />
                  <stop offset="25%" stopColor="#fa7e1e" />
                  <stop offset="50%" stopColor="#d62976" />
                  <stop offset="75%" stopColor="#962fbf" />
                  <stop offset="100%" stopColor="#4f5bd5" />
                </linearGradient>
              </defs>
              <rect x="2" y="2" width="20" height="20" rx="6" stroke="url(#igGradMemories)" strokeWidth="2" />
              <circle cx="12" cy="12" r="4.2" stroke="url(#igGradMemories)" strokeWidth="2" />
              <circle cx="17.2" cy="6.8" r="1.1" fill="url(#igGradMemories)" />
            </svg>
            @lumivitewedding on Instagram
          </a>
        </div>
      </div>

      <footer className="text-center py-8 text-white/20 text-xs border-t border-white/5">
        Made with ✦ by <span style={{ color: "#c4a35a" }}>Lumivite</span>
      </footer>

      {justUploaded && (
        <div className="fixed inset-0 z-50 flex items-center justify-center px-6"
          style={{ background: "rgba(0,0,0,0.6)" }}
          onClick={() => setJustUploaded(false)}>
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            className="rounded-2xl p-8 text-center max-w-xs"
            style={{ background: "#16130c", border: "1px solid rgba(196,163,90,0.3)" }}
            onClick={e => e.stopPropagation()}>
            <p className="text-5xl mb-4">✓</p>
            <p className="text-white font-serif text-xl mb-2">Thank you!</p>
            <p className="text-white/50 text-sm mb-6">Your photos were shared successfully 🤍</p>
            <button onClick={() => setJustUploaded(false)}
              className="w-full py-3 rounded-xl text-sm font-medium"
              style={{ background: "rgba(196,163,90,0.12)", border: "1px solid rgba(196,163,90,0.35)", color: "#c4a35a" }}>
              Done
            </button>
          </motion.div>
        </div>
      )}
    </div>
  )
}
