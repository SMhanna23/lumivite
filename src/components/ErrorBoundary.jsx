import { Component } from "react"
import { useLocation } from "react-router-dom"

class ErrorBoundary extends Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false }
  }

  static getDerivedStateFromError() {
    return { hasError: true }
  }

  componentDidCatch(error, info) {
    console.error("Lumivite crashed:", error, info)
    // Best-effort — if analytics hasn't loaded (no cookie consent yet, or script
    // blocked), this just silently does nothing rather than throwing again.
    if (typeof window.gtag === "function") {
      window.gtag("event", "app_error", { message: error?.message?.slice(0, 150) || "unknown" })
    }
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen flex flex-col items-center justify-center gap-4 text-center px-6"
          style={{ background: "#0c0b09", color: "white", fontFamily: "'Jost', sans-serif" }}>
          <p className="text-5xl" style={{ color: "#c9a96e" }}>✦</p>
          <p className="font-serif text-2xl">Something went wrong</p>
          <p className="text-white/40 text-sm max-w-sm leading-relaxed">
            This page hit an unexpected error. Try reloading — if it keeps happening, let us know.
          </p>
          <div className="flex gap-3 mt-2">
            <button onClick={() => window.location.reload()}
              className="px-6 py-2.5 rounded-full text-sm font-medium"
              style={{ background: "#c9a96e", color: "#000" }}>
              Reload Page
            </button>
            <a href="/"
              className="px-6 py-2.5 rounded-full text-sm font-medium border border-white/15 text-white/60 hover:text-white hover:border-white/30 transition">
              Back to Home
            </a>
          </div>
        </div>
      )
    }
    return this.props.children
  }
}

// Wraps the boundary with a key tied to the current route, so navigating away
// from a page that crashed gets a fresh boundary instead of staying stuck on
// the error screen.
export default function RouteErrorBoundary({ children }) {
  const location = useLocation()
  return <ErrorBoundary key={location.pathname}>{children}</ErrorBoundary>
}
