import { useState } from "react"
import { getTheme, setTheme as persistTheme } from "../../lib/theme"
import { ThemeContext } from "./ThemeContext"

const COLLAPSE_KEY = "lumivite_dashboard_sidebar_collapsed"

// Shared chrome for Admin and the Partner Portal -- a persistent sidebar +
// top bar, used instead of each page's old header-bar-plus-pill-tabs block.
// Purely presentational: it owns no data or business logic, just navigation
// and layout, so the actual tab content (passed as children) is completely
// unaffected by this component.
//
// Below the md breakpoint the sidebar can't sit beside the content (there's
// no room) -- it becomes a hamburger-triggered slide-in overlay instead,
// closed by default, so mobile gets the full screen width for content.
//
// Light/dark theme: the .lumi-light class (index.css) flips what Tailwind's
// "white" color token resolves to (tailwind.config.js) for every descendant
// -- since nearly all card/border/secondary-text styling across both
// dashboards is already built from white-opacity utilities (text-white/40,
// bg-white/3, border-white/8, ...), this makes the entire existing page
// correctly re-tone for light mode without editing those classes by hand.
// Only the two literal (non-"white") backgrounds -- this shell's own root
// and sidebar -- need an explicit color per theme.
export default function DashboardShell({ navItems, activeTab, onTabChange, title, subtitle, actions, children }) {
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(COLLAPSE_KEY) === "1" } catch { return false }
  })
  const [mobileOpen, setMobileOpen] = useState(false)
  const [theme, setThemeState] = useState(getTheme)

  const toggleCollapsed = () => {
    setCollapsed(prev => {
      const next = !prev
      try { localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0") } catch {}
      return next
    })
  }

  const toggleTheme = () => {
    setThemeState(prev => {
      const next = prev === "light" ? "dark" : "light"
      persistTheme(next)
      return next
    })
  }

  const handleTabChange = (id) => {
    onTabChange(id)
    setMobileOpen(false)
  }

  const isLight = theme === "light"
  const panelBg = isLight ? "#f6f3ec" : "#0a0806"

  return (
    <ThemeContext.Provider value={theme}>
    <div className={`min-h-screen flex ${isLight ? "lumi-light" : "text-white"}`}
      style={{ background: panelBg, colorScheme: theme }}>

      {mobileOpen && (
        <div className="fixed inset-0 bg-black/60 z-40 md:hidden" onClick={() => setMobileOpen(false)} />
      )}

      {/* Sidebar */}
      <aside className={`fixed md:static inset-y-0 left-0 z-50 w-60 flex-shrink-0 border-r border-white/8 flex flex-col transition-all duration-200
        ${mobileOpen ? "translate-x-0" : "-translate-x-full md:translate-x-0"}
        ${collapsed ? "md:w-[68px]" : "md:w-60"}`}
        style={{ background: panelBg }}>
        <div className={`px-5 py-5 border-b border-white/8 flex items-center justify-between gap-2 ${collapsed ? "md:px-3 md:justify-center" : ""}`}>
          <div className="min-w-0">
            <h1 className="font-serif text-xl text-[#c9a96e] truncate">
              <span className={collapsed ? "md:hidden" : ""}>{title}</span>
              <span className={collapsed ? "hidden md:inline" : "hidden"}>L</span>
            </h1>
            <p className={`text-white/30 text-xs mt-0.5 truncate ${collapsed ? "md:hidden" : ""}`}>{subtitle}</p>
          </div>
          <button onClick={() => setMobileOpen(false)} className="md:hidden text-white/40 hover:text-white text-xl flex-shrink-0">✕</button>
        </div>

        <nav className="flex-1 py-4 px-3 space-y-1 overflow-y-auto">
          {navItems.map(item => {
            const active = activeTab === item.id
            return (
              <button key={item.id} onClick={() => handleTabChange(item.id)}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center gap-3 rounded-xl text-sm font-medium transition px-3.5 py-2.5 ${collapsed ? "md:justify-center md:px-0 md:py-3" : ""}`}
                style={{ background: active ? "#c9a96e" : "transparent", color: active ? "#000" : "rgb(var(--lumi-fg) / 0.6)" }}>
                <span className="text-lg flex-shrink-0">{item.icon}</span>
                <span className={`truncate ${collapsed ? "md:hidden" : ""}`}>{item.label}</span>
              </button>
            )
          })}
        </nav>

        <div className="p-3 border-t border-white/8 hidden md:block">
          <button onClick={toggleCollapsed}
            className="w-full flex items-center justify-center gap-2 rounded-xl py-2.5 text-white/30 hover:text-white hover:bg-white/5 transition text-sm">
            {collapsed ? "»" : "« Collapse"}
          </button>
        </div>
      </aside>

      {/* Main column */}
      <div className="flex-1 flex flex-col min-w-0">
        <div className="border-b border-white/8 px-4 md:px-6 py-4 flex items-center justify-between gap-3 flex-wrap">
          <div className="flex items-center gap-3 min-w-0">
            <button onClick={() => setMobileOpen(true)} className="md:hidden text-white/60 hover:text-white text-xl flex-shrink-0">☰</button>
            <h2 className="font-serif text-xl truncate">
              {navItems.find(n => n.id === activeTab)?.label || title}
            </h2>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            <button onClick={toggleTheme} title={isLight ? "Switch to dark mode" : "Switch to light mode"}
              className="w-9 h-9 flex-shrink-0 flex items-center justify-center rounded-lg text-white/50 hover:text-white hover:bg-white/5 transition">
              {isLight ? "🌙" : "☀️"}
            </button>
            {actions}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-4 md:px-6 py-6 md:py-8">
          {children}
        </div>
      </div>
    </div>
    </ThemeContext.Provider>
  )
}
