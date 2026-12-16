import { useState, useEffect } from "react"
import { useParams } from "react-router-dom"
import { doc, getDoc, collection, query, where, getDocs } from "firebase/firestore"
import { db } from "../firebase"
import { motion } from "framer-motion"

export default function MemoriesView() {
  const { slug } = useParams()
  const isDemo = slug?.startsWith("demo")
  const [wedding, setWedding] = useState(null)
  const [memories, setMemories] = useState([])
  const [status, setStatus] = useState("loading")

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
            <p className="text-[#c4a35a] text-xs tracking-widest uppercase mb-4">
              {memories.length} Memor{memories.length === 1 ? "y" : "ies"} Shared
            </p>
            <div className="columns-2 gap-3">
              {memories.map((m, i) => (
                <motion.div key={m.id}
                  initial={{ opacity: 0, scale: 0.95 }}
                  animate={{ opacity: 1, scale: 1 }}
                  transition={{ delay: Math.min(i * 0.04, 0.4) }}
                  className="break-inside-avoid mb-3 rounded-xl overflow-hidden relative group">
                  <img src={m.url} alt="memory" className="w-full object-cover" loading="lazy" />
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
    </div>
  )
}
