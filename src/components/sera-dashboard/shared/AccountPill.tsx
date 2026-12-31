'use client'

import React, { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { ChevronUpIcon, LogOutIcon } from 'lucide-react'
import { twMerge } from 'tailwind-merge'

type SessionUser = {
  full_name?: string
  username?: string
  phone?: string | null
  role?: string
}

export function AccountPill({ collapsed }: { collapsed: boolean }) {
  const [open, setOpen] = useState(false)
  const [user, setUser] = useState<SessionUser | null>(null)

  useEffect(() => {
    fetch('/api/auth/login')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => {
        if (d?.user) setUser(d.user)
      })
      .catch(() => {})
  }, [])

  const displayName = user?.full_name || user?.username || 'Admin'
  const displayPhone = user?.phone || user?.role || 'Sera Workspace'
  const initial = displayName.charAt(0).toUpperCase() || 'S'

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/login', { method: 'DELETE' })
      window.location.href = '/login'
    } catch {
      window.location.href = '/login'
    }
  }

  return (
    <div className="relative">
      <AnimatePresence>
        {open && (
          <motion.div
            initial={{ opacity: 0, scale: 0.97, y: 4 }}
            animate={{ opacity: 1, scale: 1, y: 0 }}
            exit={{ opacity: 0, scale: 0.97, y: 4 }}
            transition={{ duration: 0.16, ease: [0.23, 1, 0.32, 1] }}
            className="absolute bottom-full left-0 z-30 mb-2 w-60 origin-bottom-left rounded-2xl border border-line bg-surface p-4 shadow-lift"
          >
            <p className="text-sm font-semibold text-ink">Chithila Transport &amp; Sera AI</p>
            <p className="mt-0.5 text-xs text-muted">
              Signed in as {displayName} ({user?.role || 'ADMIN'})
            </p>
            <button
              type="button"
              onMouseDown={(e) => {
                e.preventDefault()
                void handleLogout()
              }}
              className="mt-3 flex w-full items-center gap-2 rounded-xl border border-line px-3 py-2 text-xs font-medium text-danger transition-colors hover:bg-field"
            >
              <LogOutIcon className="size-3.5" />
              Log out
            </button>
          </motion.div>
        )}
      </AnimatePresence>
      <button
        type="button"
        aria-expanded={open}
        aria-label={`Account, ${displayName}`}
        onClick={() => setOpen(!open)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        className={twMerge(
          'flex w-full items-center gap-2.5 rounded-2xl border border-line bg-surface p-2 text-left transition-colors duration-150 hover:bg-field',
          collapsed && 'justify-center p-1.5'
        )}
      >
        <span className="grid size-8 shrink-0 place-items-center rounded-full bg-brand-soft text-sm font-semibold text-accent">
          {initial}
        </span>
        {!collapsed && (
          <>
            <span className="min-w-0 flex-1 leading-tight">
              <span className="block truncate text-sm font-semibold text-ink">{displayName}</span>
              <span className="block truncate text-xs text-muted">{displayPhone}</span>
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
