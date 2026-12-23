import { createContext, useCallback, useContext, useRef, useState } from "react"
import { AnimatePresence, motion } from "framer-motion"

const ConfirmContext = createContext(null)

// Replaces native confirm() with a modal matching the dashboard's own visual
// language. useConfirm() returns a promise so call sites keep their existing
// `if (!await confirm(...)) return` shape with zero logic changes.
export function ConfirmProvider({ children }) {
  const [request, setRequest] = useState(null)
  const resolverRef = useRef(null)

  const confirm = useCallback(({ title = "Are you sure?", body = "", danger = true, confirmLabel = "Delete" } = {}) => {
    return new Promise(resolve => {
      resolverRef.current = resolve
      setRequest({ title, body, danger, confirmLabel })
    })
  }, [])

  const settle = (value) => {
    setRequest(null)
    resolverRef.current?.(value)
    resolverRef.current = null
  }

  return (
    <ConfirmContext.Provider value={confirm}>
      {children}
      <AnimatePresence>
        {request && (
          <motion.div className="fixed inset-0 z-[110] flex items-center justify-center px-4"
            initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }}>
            <motion.div className="absolute inset-0 bg-black/70" onClick={() => settle(false)} />
            <motion.div
              initial={{ opacity: 0, scale: 0.95, y: 10 }} animate={{ opacity: 1, scale: 1, y: 0 }} exit={{ opacity: 0, scale: 0.95 }}
              className="relative w-full max-w-sm rounded-2xl p-6 shadow-2xl"
              style={{ background: "#15110c", border: "1px solid rgba(201,169,110,0.25)" }}>
              <h3 className="text-lg font-medium text-white mb-2">{request.title}</h3>
              {request.body && <p className="text-white/50 text-sm mb-6">{request.body}</p>}
              <div className="flex justify-end gap-3">
                <button onClick={() => settle(false)}
                  className="text-sm px-4 py-2 rounded-xl text-white/50 hover:text-white hover:bg-white/5 transition">
                  Cancel
                </button>
                <button onClick={() => settle(true)}
                  className="text-sm px-4 py-2 rounded-xl font-medium transition"
                  style={request.danger
                    ? { background: "rgba(248,113,113,0.15)", color: "#f87171", border: "1px solid rgba(248,113,113,0.35)" }
                    : { background: "#c9a96e", color: "black" }}>
                  {request.confirmLabel}
                </button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </ConfirmContext.Provider>
  )
}

export function useConfirm() {
  const ctx = useContext(ConfirmContext)
  if (!ctx) throw new Error("useConfirm must be used within a ConfirmProvider")
  return ctx
}
