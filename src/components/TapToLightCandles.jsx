import { useState } from "react"
import { motion } from "framer-motion"

// A row of candles guests can tap to "light" — each stays lit once tapped.
// Uses the native 🕯️ glyph (already drawn with a flame) desaturated to look
// unlit, then restored to color with a soft glow + gentle flicker once tapped.
export default function TapToLightCandles({ count = 5, accentColor = "#c9a96e", ar, onAllLit }) {
  const [lit, setLit] = useState(() => Array(count).fill(false))
  const allLit = lit.every(Boolean)

  const light = (i) => {
    if (lit[i]) return
    setLit(prev => {
      const next = [...prev]
      next[i] = true
      if (next.every(Boolean)) onAllLit?.()
      return next
    })
  }

  return (
    <div className="text-center">
      <div className="flex items-center justify-center gap-3 flex-wrap">
        {lit.map((isLit, i) => (
          <button
            key={i}
            type="button"
            onClick={() => light(i)}
            aria-label={ar ? "أضئ شمعة" : "Light a candle"}
            className="relative text-4xl leading-none p-2"
            style={{ filter: isLit ? "none" : "grayscale(1) brightness(0.5)", transition: "filter 0.7s ease", cursor: isLit ? "default" : "pointer" }}
          >
            {isLit && (
              <motion.span
                className="absolute inset-0 rounded-full -z-10"
                style={{ background: accentColor, filter: "blur(16px)" }}
                initial={{ opacity: 0 }}
                animate={{ opacity: [0.25, 0.5, 0.25] }}
                transition={{ duration: 1.8, repeat: Infinity, ease: "easeInOut" }}
              />
            )}
            <motion.span
              className="inline-block"
              animate={isLit ? { rotate: [0, -2, 1.5, -1, 0], scale: [1, 1.03, 0.98, 1.02, 1] } : {}}
              transition={{ duration: 2.2, repeat: isLit ? Infinity : 0, ease: "easeInOut" }}
            >
              🕯️
            </motion.span>
          </button>
        ))}
      </div>
      <p className="mt-4 text-sm" style={{ color: `${accentColor}cc` }}>
        {allLit
          ? (ar ? "🕯️ شكراً على أمنياتكم الجميلة" : "🕯️ Thank you for your warm wishes")
          : (ar ? "المسوا شمعة لإضاءتها" : "Tap a candle to light it")}
      </p>
    </div>
  )
}
