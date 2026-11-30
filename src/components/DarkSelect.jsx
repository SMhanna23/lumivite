import { useState, useRef, useEffect } from "react"

// A drop-in replacement for <select> that never defers to the browser's
// native dropdown popup. On Windows, Chrome renders that popup using the
// OS's light/dark theme instead of any author CSS (color-scheme included),
// so on a light-mode Windows machine the options list comes out
// white-on-white and unreadable no matter what we style. This renders its
// own options list instead, so it always looks the way we tell it to.
export default function DarkSelect({ value, onChange, options, placeholder, className = "", wrapperClassName = "", capitalizeOptions = false }) {
  const [open, setOpen] = useState(false)
  const ref = useRef(null)

  useEffect(() => {
    if (!open) return
    const onClick = e => { if (ref.current && !ref.current.contains(e.target)) setOpen(false) }
    document.addEventListener("mousedown", onClick)
    return () => document.removeEventListener("mousedown", onClick)
  }, [open])

  const opts = options.map(o => (typeof o === "string" ? { value: o, label: o } : o))
  const current = opts.find(o => o.value === value)

  return (
    <div ref={ref} className={`relative ${wrapperClassName}`}>
      <button type="button" onClick={() => setOpen(o => !o)}
        className={`${className} flex items-center justify-between gap-2 cursor-pointer`}>
        <span className={`${current ? "" : "text-white/30"} ${capitalizeOptions ? "capitalize" : ""}`}>{current ? current.label : (placeholder || "Select...")}</span>
        <span className="text-white/30 text-xs flex-shrink-0">{open ? "▴" : "▾"}</span>
      </button>
      {open && (
        <div className="absolute z-50 mt-1 w-full max-h-60 overflow-auto rounded-xl border border-white/10 shadow-xl"
          style={{ background: "#1c1712" }}>
          {opts.map(o => (
            <div key={o.value} onClick={() => { onChange(o.value); setOpen(false) }}
              className={`px-4 py-2.5 text-sm cursor-pointer hover:bg-white/10 transition ${capitalizeOptions ? "capitalize" : ""}`}
              style={{ color: o.value === value ? "#c9a96e" : "white" }}>
              {o.label}
            </div>
          ))}
        </div>
      )}
    </div>
  )
}
