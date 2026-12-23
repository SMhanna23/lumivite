import { createContext, useCallback, useContext, useMemo, useRef, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"

const ToastContext = createContext(null)

// Replaces alert()/native-popup-style feedback with small stacked cards that
// match the dashboard's own visual language, instead of a browser chrome box.
export function ToastProvider({ children }) {
  const [toasts, setToasts] = useState([])
  const idRef = useRef(0)

  const dismiss = useCallback(id => {
    setToasts(prev => prev.filter(t => t.id !== id))
  }, [])

  const push = useCallback((message, kind) => {
    const id = ++idRef.current
    setToasts(prev => [...prev, { id, message, kind }])
    setTimeout(() => dismiss(id), 4000)
  }, [dismiss])

  const toast = useMemo(() => ({
    success: msg => push(msg, "success"),
    error: msg => push(msg, "error"),
  }), [push])

  return (
    <ToastContext.Provider value={toast}>
      {children}
      <div className="fixed bottom-5 right-5 z-[100] flex flex-col gap-2 w-[min(90vw,340px)]">
        <AnimatePresence>
          {toasts.map(t => (
            <motion.div key={t.id}
              initial={{ opacity: 0, y: 16, scale: 0.95 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, x: 40, transition: { duration: 0.15 } }}
              onClick={() => dismiss(t.id)}
              className="rounded-xl px-4 py-3 shadow-2xl cursor-pointer text-sm flex items-start gap-2.5 backdrop-blur-sm"
              style={{
                background: t.kind === "error" ? "rgba(40,15,15,0.95)" : "rgba(15,30,20,0.95)",
                border: `1px solid ${t.kind === "error" ? "rgba(248,113,113,0.35)" : "rgba(74,222,128,0.35)"}`,
                color: t.kind === "error" ? "#fca5a5" : "#86efac",
              }}>
              <span className="flex-shrink-0">{t.kind === "error" ? "⚠️" : "✓"}</span>
              <span className="flex-1 text-white/90">{t.message}</span>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  )
}

export function useToast() {
  const ctx = useContext(ToastContext)
  if (!ctx) throw new Error("useToast must be used within a ToastProvider")
  return ctx
}
