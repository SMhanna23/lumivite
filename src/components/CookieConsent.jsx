import { useState, useEffect } from "react"
import { motion, AnimatePresence } from "framer-motion"
import { getConsent, setConsent, loadGoogleAnalytics, loadMetaPixel } from "../lib/analytics"

export default function CookieConsent() {
  const [visible, setVisible] = useState(false)

  useEffect(() => {
    const consent = getConsent()
    if (consent === "accepted") {
      loadGoogleAnalytics()
      loadMetaPixel()
    } else if (consent !== "declined") {
      setVisible(true)
    }
  }, [])

  const accept = () => {
    setConsent("accepted")
    loadGoogleAnalytics()
    loadMetaPixel()
    setVisible(false)
  }

  const decline = () => {
    setConsent("declined")
    setVisible(false)
  }

  return (
    <AnimatePresence>
      {visible && (
        <motion.div
          initial={{ opacity: 0, y: 40 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 40 }}
          className="fixed bottom-4 left-4 right-4 md:left-auto md:right-6 md:max-w-sm z-[100] rounded-2xl p-5"
          style={{ background: "#16130c", border: "1px solid rgba(201,169,110,0.3)", boxShadow: "0 10px 40px rgba(0,0,0,0.5)" }}>
          <p className="text-white text-sm font-medium mb-2">🍪 We use cookies</p>
          <p className="text-white/50 text-xs leading-relaxed mb-4">
            We use cookies to understand how visitors use our site and improve your experience. See our{" "}
            <a href="/privacy" className="underline text-[#c9a96e]">Privacy Policy</a> for details.
          </p>
          <div className="flex gap-2">
            <button onClick={accept}
              className="flex-1 py-2.5 rounded-xl text-xs font-semibold transition"
              style={{ background: "#c9a96e", color: "#000" }}>
              Accept
            </button>
            <button onClick={decline}
              className="flex-1 py-2.5 rounded-xl text-xs font-medium border border-white/15 text-white/50 hover:text-white hover:border-white/30 transition">
              Decline
            </button>
          </div>
        </motion.div>
      )}
    </AnimatePresence>
  )
}
