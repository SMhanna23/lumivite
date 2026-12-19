import { useState, useEffect } from "react"
import { useParams } from "react-router-dom"
import { doc, getDoc, collection, query, where, getDocs, deleteDoc } from "firebase/firestore"
import { db } from "../firebase"
import { motion } from "framer-motion"
import JSZip from "jszip"

async function downloadImage(url, filename) {
  try {
    const res = await fetch(url, { mode: "cors" })
    const blob = await res.blob()
    const blobUrl = URL.createObjectURL(blob)
    const a = document.createElement("a")
    a.href = blobUrl
    a.download = filename
    a.click()
    URL.revokeObjectURL(blobUrl)
  } catch {
    window.open(url, "_blank")
  }
}

export default function MemoriesView() {
  const { slug } = useParams()
  const isDemo = slug?.startsWith("demo")
  const [wedding, setWedding] = useState(null)
  const [memories, setMemories] = useState([])
  const [status, setStatus] = useState("loading")
  const [activeIndex, setActiveIndex] = useState(null)
  const [zipping, setZipping] = useState(false)
  const [zipProgress, setZipProgress] = useState(0)

  const downloadAll = async () => {
    setZipping(true)
    setZipProgress(0)
    try {
      const zip = new JSZip()
      let done = 0
      // Fetched in small batches, not all at once -- a large Memory Wall
      // holding every full-size photo in memory simultaneously could exhaust
      // an older phone's memory or hit the browser's per-host connection cap.
      const BATCH_SIZE = 4
      for (let start = 0; start < memories.length; start += BATCH_SIZE) {
        const batch = memories.slice(start, start + BATCH_SIZE)
        await Promise.all(batch.map(async (m, j) => {
          const i = start + j
          try {
            const res = await fetch(m.url, { mode: "cors" })
            const blob = await res.blob()
            zip.file(`${slug}-memory-${i + 1}.jpg`, blob)
          } catch {
            // skip any photo that fails to fetch rather than aborting the whole zip
          }
          done++
          setZipProgress(done)
        }))
      }
      const content = await zip.generateAsync({ type: "blob" })
      const blobUrl = URL.createObjectURL(content)
      const a = document.createElement("a")
      a.href = blobUrl
      a.download = `${slug}-memories.zip`
      a.click()
      URL.revokeObjectURL(blobUrl)
    } catch {
      alert("Couldn't create the zip — try downloading photos one by one instead.")
    }
    setZipping(false)
  }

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
        const mSnap = await getDocs(query(collection(db, "memories"), where("slug", "==", slug)))
        setMemories(
          mSnap.docs
            .map(d => ({ id: d.id, ...d.data() }))
            .sort((a, b) => (b.uploadedAt?.seconds || 0) - (a.uploadedAt?.seconds || 0))
        )
        setStatus("ready")
      } catch {
        setStatus("ready")
      }
    }
    load()
  }, [slug, isDemo])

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
  const active = activeIndex !== null ? memories[activeIndex] : null

  const goTo = (delta) => {
    setActiveIndex(prev => {
      if (prev === null) return prev
      const next = prev + delta
      if (next < 0 || next >= memories.length) return prev
      return next
    })
  }

  const handleDelete = async (m) => {
    if (!window.confirm("Delete this photo? This can't be undone.")) return
    try {
      await deleteDoc(doc(db, "memories", m.id))
      setMemories(prev => prev.filter(x => x.id !== m.id))
      setActiveIndex(null)
    } catch {
      alert("Couldn't delete this photo — please try again.")
    }
  }

  return (
    <div className="min-h-screen bg-[#0c0b09] text-white" style={{ fontFamily: "'Jost', sans-serif" }}>

      <div className="text-center pt-16 pb-10 px-6"
        style={{ background: "radial-gradient(ellipse at 50% 0%, #1a1508, #0c0b09)" }}>
        <p className="text-[#c4a35a] tracking-[0.3em] text-xs uppercase mb-3">Your Memory Wall</p>
        <h1 className="font-serif text-4xl font-light text-white mb-3">{couple}</h1>
        <p className="text-white/40 text-sm max-w-sm mx-auto leading-relaxed">
          Private — only visible to you. Here's everything your guests have shared.
        </p>
      </div>

      <div className="max-w-xl mx-auto px-6 pb-20">
        {memories.length > 0 ? (
          <>
            <div className="flex items-center justify-between mb-4 gap-3">
              <p className="text-[#c4a35a] text-xs tracking-widest uppercase">
                {memories.length} Memor{memories.length === 1 ? "y" : "ies"} Shared
              </p>
              <button onClick={downloadAll} disabled={zipping}
                className="text-xs px-3 py-2 rounded-xl font-medium whitespace-nowrap disabled:opacity-50"
                style={{ background: "rgba(196,163,90,0.12)", border: "1px solid rgba(196,163,90,0.35)", color: "#c4a35a" }}>
                {zipping ? `Zipping ${zipProgress}/${memories.length}…` : "⬇ Download All"}
              </button>
            </div>
            <div className="columns-2 gap-3">
              {memories.map((m, i) => (
                <motion.div key={m.id}
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: Math.min(i * 0.04, 0.4) }}
                  className="break-inside-avoid mb-3 rounded-xl overflow-hidden relative group cursor-pointer"
                  onClick={() => setActiveIndex(i)}>
                  <img src={m.url} alt={m.guestName ? `Photo shared by ${m.guestName}` : "Guest photo"} className="w-full object-cover" loading="lazy" />
                  <div className="absolute top-2 right-2 flex gap-1.5 opacity-0 group-hover:opacity-100 transition">
                    <button
                      onClick={e => { e.stopPropagation(); downloadImage(m.url, `${slug}-memory-${i + 1}.jpg`) }}
                      className="w-8 h-8 rounded-full flex items-center justify-center text-sm"
                      style={{ background: "rgba(12,11,9,0.75)", border: "1px solid rgba(196,163,90,0.4)" }}
                      title="Download photo">
                      ⬇
                    </button>
                    <button
                      onClick={e => { e.stopPropagation(); handleDelete(m) }}
                      className="w-8 h-8 rounded-full flex items-center justify-center text-sm"
                      style={{ background: "rgba(12,11,9,0.75)", border: "1px solid rgba(239,68,68,0.4)", color: "#ef4444" }}
                      title="Delete photo">
                      🗑
                    </button>
                  </div>
                  {m.guestName && m.guestName !== "A Guest" && (
                    <div className="absolute bottom-0 left-0 right-0 bg-gradient-to-t from-black/70 to-transparent px-3 py-2 opacity-0 group-hover:opacity-100 transition">
                      <p className="text-white text-xs">{m.guestName}</p>
                    </div>
                  )}
                </motion.div>
              ))}
            </div>
          </>
        ) : (
          <div className="text-center py-16">
            <p className="text-4xl mb-4">📸</p>
            <p className="text-white/20 text-sm">No memories shared yet — check back once your guests start uploading!</p>
          </div>
        )}
      </div>

      <footer className="text-center py-8 text-white/20 text-xs border-t border-white/5">
        Made with ✦ by <span style={{ color: "#c4a35a" }}>Lumivite</span>
      </footer>

      {active && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center p-4"
          style={{ background: "rgba(0,0,0,0.92)" }}
          onClick={() => setActiveIndex(null)}>

          <button onClick={() => setActiveIndex(null)}
            className="absolute top-4 right-4 w-10 h-10 rounded-full flex items-center justify-center text-xl text-white"
            style={{ background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.15)" }}>
            ✕
          </button>

          {activeIndex > 0 && (
            <button onClick={e => { e.stopPropagation(); goTo(-1) }}
              className="absolute left-2 md:left-6 w-10 h-10 rounded-full flex items-center justify-center text-xl text-white"
              style={{ background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.15)" }}>
              ‹
            </button>
          )}
          {activeIndex < memories.length - 1 && (
            <button onClick={e => { e.stopPropagation(); goTo(1) }}
              className="absolute right-2 md:right-6 w-10 h-10 rounded-full flex items-center justify-center text-xl text-white"
              style={{ background: "rgba(255,255,255,0.08)", border: "1px solid rgba(255,255,255,0.15)" }}>
              ›
            </button>
          )}

          <img src={active.url} alt={active.guestName ? `Photo shared by ${active.guestName}` : "Guest photo"} className="max-w-full max-h-[75vh] rounded-xl object-contain"
            onClick={e => e.stopPropagation()} />

          <div className="flex flex-col items-center gap-2 mt-5" onClick={e => e.stopPropagation()}>
            {active.guestName && active.guestName !== "A Guest" && (
              <p className="text-white/50 text-sm">Shared by {active.guestName}</p>
            )}
            <div className="flex gap-3">
              <button
                onClick={() => downloadImage(active.url, `${slug}-memory-${activeIndex + 1}.jpg`)}
                className="px-5 py-2.5 rounded-xl text-sm font-medium"
                style={{ background: "rgba(196,163,90,0.12)", border: "1px solid rgba(196,163,90,0.35)", color: "#c4a35a" }}>
                ⬇ Download Photo
              </button>
              <button
                onClick={() => handleDelete(active)}
                className="px-5 py-2.5 rounded-xl text-sm font-medium"
                style={{ background: "rgba(239,68,68,0.1)", border: "1px solid rgba(239,68,68,0.35)", color: "#ef4444" }}>
                🗑 Delete
              </button>
            </div>
            <p className="text-white/20 text-xs">On mobile, you can also press and hold the photo to save it</p>
          </div>
        </div>
      )}
    </div>
  )
}
