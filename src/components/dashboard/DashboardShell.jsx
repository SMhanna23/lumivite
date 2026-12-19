import { useState } from "react"

const COLLAPSE_KEY = "lumivite_dashboard_sidebar_collapsed"

// Shared chrome for Admin and the Partner Portal -- a persistent sidebar +
// top bar, used instead of each page's old header-bar-plus-pill-tabs block.
// Purely presentational: it owns no data or business logic, just navigation
// and layout, so the actual tab content (passed as children) is completely
// unaffected by this component.
export default function DashboardShell({ navItems, activeTab, onTabChange, title, subtitle, actions, children }) {
  const [collapsed, setCollapsed] = useState(() => {
    try { return localStorage.getItem(COLLAPSE_KEY) === "1" } catch { return false }
  })

  const toggleCollapsed = () => {
    setCollapsed(prev => {
      const next = !prev
      try { localStorage.setItem(COLLAPSE_KEY, next ? "1" : "0") } catch {}
      return next
    })
  }

  return (
    <div className="min-h-screen flex bg-[#0a0806] text-white" style={{ colorScheme: "dark" }}>

      {/* Sidebar */}
      <aside className={`flex-shrink-0 border-r border-white/8 flex flex-col transition-all duration-200 ${collapsed ? "w-[68px]" : "w-60"}`}>
        <div className={`px-5 py-5 border-b border-white/8 ${collapsed ? "px-3 text-center" : ""}`}>
          <h1 className="font-serif text-xl text-[#c9a96e] truncate">{collapsed ? "L" : title}</h1>
          {!collapsed && <p className="text-white/30 text-xs mt-0.5 truncate">{subtitle}</p>}
        </div>

        <nav className="flex-1 py-4 px-3 space-y-1 overflow-y-auto">
          {navItems.map(item => {
            const active = activeTab === item.id
            return (
              <button key={item.id} onClick={() => onTabChange(item.id)}
                title={collapsed ? item.label : undefined}
                className={`w-full flex items-center gap-3 rounded-xl text-sm font-medium transition ${collapsed ? "justify-center px-0 py-3" : "px-3.5 py-2.5"}`}
                style={{ background: active ? "#c9a96e" : "transparent", color: active ? "#000" : "rgba(255,255,255,0.55)" }}>
                <span className="text-lg flex-shrink-0">{item.icon}</span>
                {!collapsed && <span className="truncate">{item.label}</span>}
              </button>
            )
          })}
        </nav>

        <div className="p-3 border-t border-white/8">
          <button onClick={toggleCollapsed}
            className="w-full flex items-center justify-center gap-2 rounded-xl py-2.5 text-white/30 hover:text-white hover:bg-white/5 transition text-sm">
            {collapsed ? "»" : "« Collapse"}
          </button>
        </div>
      </aside>

      {/* Main column */}
      <div className="flex-1 flex flex-col min-w-0">
        <div className="border-b border-white/8 px-6 py-4 flex items-center justify-between gap-4 flex-wrap">
          <div className="min-w-0">
            <h2 className="font-serif text-xl text-white truncate">
              {navItems.find(n => n.id === activeTab)?.label || title}
            </h2>
          </div>
          <div className="flex items-center gap-2 flex-wrap">
            {actions}
          </div>
        </div>

        <div className="flex-1 overflow-y-auto px-6 py-8">
          {children}
        </div>
      </div>
    </div>
  )
}
