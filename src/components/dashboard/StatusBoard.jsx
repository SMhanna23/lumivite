import { motion } from "framer-motion"

const listVariants = {
  hidden: {},
  show: { transition: { staggerChildren: 0.04 } },
}
const cardVariants = {
  hidden: { opacity: 0, y: 8 },
  show: { opacity: 1, y: 0 },
}

// A lightweight Kanban-style board (no drag-and-drop) for any list with a
// small fixed set of status values -- Admin Orders and Partner Events both
// already group their STATUS_CONFIG/STATUS_COLOR this way. Grouping is pure
// client-side over data already in state; clicking a card runs the same
// onSelect used by the existing list view, so there's no separate write path.
export default function StatusBoard({ columns, items, getStatus, renderCard, onSelect }) {
  return (
    <div className="flex gap-4 overflow-x-auto pb-2 -mx-1 px-1">
      {columns.map(col => {
        const colItems = items.filter(it => getStatus(it) === col.key)
        return (
          <div key={col.key} className="flex-shrink-0 w-[280px]">
            <div className="flex items-center gap-2 mb-3 px-1">
              <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background: col.color }} />
              <h4 className="text-sm font-medium text-white/70">{col.label}</h4>
              <span className="text-xs text-white/30">{colItems.length}</span>
            </div>
            <motion.div variants={listVariants} initial="hidden" animate="show" className="space-y-2 min-h-[40px]">
              {colItems.map(item => (
                <motion.div key={item.id} variants={cardVariants}
                  whileHover={{ y: -2 }}
                  onClick={() => onSelect?.(item)}
                  className="rounded-xl p-3 cursor-pointer transition-colors"
                  style={{ background: "rgb(var(--lumi-fg) / 0.03)", border: "1px solid rgb(var(--lumi-fg) / 0.08)" }}>
                  {renderCard(item)}
                </motion.div>
              ))}
              {colItems.length === 0 && (
                <p className="text-white/15 text-xs px-1">—</p>
              )}
            </motion.div>
          </div>
        )
      })}
    </div>
  )
}
