import React, { useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronUpIcon } from 'lucide-react'
import { twMerge } from 'tailwind-merge'

export function AccountPill({ collapsed }: { collapsed: boolean }) {
  const [open, setOpen] = useState(false)
  return (
    <div className="relative">
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 4 }}
            transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
            className="absolute bottom-full left-0 z-30 mb-2 w-57 origin-bottom-left rounded-2xl border border-line bg-surface p-4 shadow-lift"
          >
            <p className="text-sm font-semibold text-ink">Chithila Transport &amp; Seraa AI</p>
            <p className="mt-0.5 text-xs text-muted">You're the admin of this workspace</p>
          </motion.div>
        )}
      </AnimatePresence>
      <button
        type="button"
        aria-expanded={open}
        aria-label="Account, chithila"
        onClick={() => setOpen(!open)}
        onBlur={() => setOpen(false)}
        className={twMerge(
          'flex w-full items-center gap-2.5 rounded-2xl border border-line bg-surface p-2 text-left transition-colors duration-150 hover:bg-field',
          collapsed && 'justify-center p-1.5'
        )}
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-soft text-sm font-semibold text-accent">
          C
        </span>
        {!collapsed && (
          <>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block text-sm font-semibold text-ink">chithila</span>
              <span className="block truncate text-xs text-muted">+94 71 177 0186</span>
            </span>
            <ChevronUpIcon
              className={twMerge(
                'mr-1 size-4 shrink-0 text-muted transition-transform duration-150 ease-strong',
                open && 'rotate-180'
              )}
            />
          </>
        )}
      </button>
    </div>
  )
}
