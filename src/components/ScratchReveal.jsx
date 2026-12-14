import { useRef, useEffect, useState, useCallback } from "react"

// Generic canvas scratch-off card. Draws a solid coating over `children`;
// dragging (mouse or touch) erases it. Coverage is tracked on a coarse grid
// (not per-pixel) so it stays cheap on low-end phones. Once enough of the
// grid is scratched, the coating fades out and stays gone.
export default function ScratchReveal({
  children,
  scratchColor = "#c9a96e",
  label = "Scratch to Reveal",
  icon = "🎁",
  brushSize = 28,
  revealThreshold = 0.55,
  className = "",
  style,
  onReveal,
}) {
  const canvasRef = useRef(null)
  const containerRef = useRef(null)
  const scratchedCellsRef = useRef(new Set())
  const gridRef = useRef({ cols: 1, rows: 1, width: 1, height: 1 })
  const drawingRef = useRef(false)
  const [revealed, setRevealed] = useState(false)

  const setupCanvas = useCallback(() => {
    const canvas = canvasRef.current
    const container = containerRef.current
    if (!canvas || !container) return
    const rect = container.getBoundingClientRect()
    if (rect.width === 0 || rect.height === 0) return
    const dpr = window.devicePixelRatio || 1
    canvas.width = rect.width * dpr
    canvas.height = rect.height * dpr
    canvas.style.width = `${rect.width}px`
    canvas.style.height = `${rect.height}px`
    const ctx = canvas.getContext("2d")
    ctx.setTransform(1, 0, 0, 1, 0, 0)
    ctx.scale(dpr, dpr)
    ctx.fillStyle = scratchColor
    ctx.fillRect(0, 0, rect.width, rect.height)
    ctx.fillStyle = "rgba(255,255,255,0.85)"
    ctx.font = "600 15px 'Jost', sans-serif"
    ctx.textAlign = "center"
    ctx.textBaseline = "middle"
    ctx.fillText(`${icon}  ${label}`, rect.width / 2, rect.height / 2)
    scratchedCellsRef.current = new Set()
    const cols = Math.max(6, Math.round(rect.width / 24))
    const rows = Math.max(4, Math.round(rect.height / 24))
    gridRef.current = { cols, rows, width: rect.width, height: rect.height }
    setRevealed(false)
  }, [scratchColor, label, icon])

  useEffect(() => {
    setupCanvas()
    window.addEventListener("resize", setupCanvas)
    return () => window.removeEventListener("resize", setupCanvas)
  }, [setupCanvas])

  const scratchAt = (x, y) => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext("2d")
    ctx.globalCompositeOperation = "destination-out"
    ctx.beginPath()
    ctx.arc(x, y, brushSize, 0, Math.PI * 2)
    ctx.fill()

    const { cols, rows, width, height } = gridRef.current
    const col = Math.min(cols - 1, Math.max(0, Math.floor((x / width) * cols)))
    const row = Math.min(rows - 1, Math.max(0, Math.floor((y / height) * rows)))
    scratchedCellsRef.current.add(`${col}-${row}`)
    const pct = scratchedCellsRef.current.size / (cols * rows)
    if (pct >= revealThreshold) {
      setRevealed(true)
      onReveal?.()
    }
  }

  const getPos = (e) => {
    const rect = canvasRef.current.getBoundingClientRect()
    const point = e.touches ? e.touches[0] : e
    return { x: point.clientX - rect.left, y: point.clientY - rect.top }
  }

  const handleDown = (e) => {
    if (revealed) return
    drawingRef.current = true
    const { x, y } = getPos(e)
    scratchAt(x, y)
  }
  const handleMove = (e) => {
    if (!drawingRef.current || revealed) return
    e.preventDefault()
    const { x, y } = getPos(e)
    scratchAt(x, y)
  }
  const handleUp = () => { drawingRef.current = false }

  return (
    <div ref={containerRef} className={`relative select-none ${className}`} style={{ touchAction: "none", ...style }}>
      <div className="absolute inset-0 flex items-center justify-center">{children}</div>
      <canvas
        ref={canvasRef}
        className="absolute inset-0 w-full h-full rounded-2xl transition-opacity duration-700 ease-out"
        style={{ opacity: revealed ? 0 : 1, pointerEvents: revealed ? "none" : "auto", cursor: revealed ? "default" : "pointer" }}
        onMouseDown={handleDown} onMouseMove={handleMove} onMouseUp={handleUp} onMouseLeave={handleUp}
        onTouchStart={handleDown} onTouchMove={handleMove} onTouchEnd={handleUp}
      />
    </div>
  )
}
