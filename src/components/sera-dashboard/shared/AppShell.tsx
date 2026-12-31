import React, { useEffect, useRef, useState } from 'react'
import { AnimatePresence, motion, MotionConfig } from 'framer-motion'
import { MenuIcon } from 'lucide-react'
import { twMerge } from 'tailwind-merge'

import { Logo } from './Logo'
import { PLACEHOLDERS, type Navigate, type Route } from './navigation'
import { OmniBar } from './OmniBar'
import { Sidebar } from './Sidebar'
import { useTheme } from './theme'
import { ThemeSwitch } from './ThemeSwitch'

type Props = {
  /** Which sidebar item is lit, and which placeholder the bottom bar shows. */
  route: Route
  onNavigate?: Navigate
  /** 'narrow' is the calm centred column; 'wide' is for tables, boards and grids. */
  width?: 'narrow' | 'wide'
  /** A function takes the large composer and places it itself; otherwise the bar docks at the bottom. */
  children: React.ReactNode | ((composer: React.ReactNode) => React.ReactNode)
}

/** Sidebar, mobile drawer, page background and bottom bar around one screen. */
export function AppShell({ route, onNavigate, width = 'narrow', children }: Props) {
  const theme = useTheme()
  const [collapsed, setCollapsed] = useState(lastCollapsed)
  const [drawerOpen, setDrawerOpen] = useState(false)
  const inputRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!drawerOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setDrawerOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [drawerOpen])

  const toggleCollapsed = () => {
    lastCollapsed = !collapsed
    setCollapsed(!collapsed)
  }
  const talk = () => {
    setDrawerOpen(false)
    inputRef.current?.focus()
  }

  const placesComposer = typeof children === 'function'
  const composer = (
    <OmniBar
      ref={inputRef}
      large={placesComposer}
      placeholder={PLACEHOLDERS[route]}
      onNavigate={onNavigate}
    />
  )

  return (
    <MotionConfig reducedMotion="user">
      <div data-theme={theme} className="relative flex h-screen w-full overflow-hidden bg-shell font-sans text-ink">
        <div className="relative z-30 hidden shrink-0 lg:block">
          <Sidebar
            route={route}
            onNavigate={onNavigate}
            collapsed={collapsed}
            onToggle={toggleCollapsed}
            onTalk={talk}
          />
        </div>

        <div className="bg-aura relative flex min-w-0 flex-1 flex-col overflow-hidden lg:my-2 lg:mr-2 lg:rounded-3xl lg:border lg:border-line">
          <div className="hidden h-16 shrink-0 items-center justify-end px-4 lg:flex">
            <ThemeSwitch />
          </div>
          <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line bg-surface/70 px-3 backdrop-blur-lg lg:hidden">
            <button
              type="button"
              aria-label="Open menu"
              aria-expanded={drawerOpen}
              onClick={() => setDrawerOpen(true)}
              className="grid size-10 place-items-center rounded-full text-body hover:bg-field"
            >
              <MenuIcon className="size-5" />
            </button>
            <Logo />
            <div className="ml-auto">
              <ThemeSwitch />
            </div>
          </header>

          <main className="min-h-0 flex-1 overflow-y-auto">
            <div
              className={twMerge(
                'mx-auto w-full px-4 pt-8 sm:px-8 lg:pt-4',
                placesComposer ? 'pb-10' : 'pb-36',
                width === 'wide' ? 'max-w-6xl' : 'max-w-3xl'
              )}
            >
              {placesComposer ? children(composer) : children}
            </div>
          </main>

          {!placesComposer && composer}
        </div>

        <AnimatePresence>
          {drawerOpen && (
            <div className="absolute inset-0 z-40 lg:hidden" role="dialog" aria-modal="true" aria-label="Menu">
              <motion.div
                className="absolute inset-0 bg-black/50"
                initial={{ opacity: 0 }}
                animate={{ opacity: 1 }}
                exit={{ opacity: 0 }}
                transition={{ duration: 0.2 }}
                onClick={() => setDrawerOpen(false)}
              />
              <motion.div
                className="absolute inset-y-0 left-0 bg-shell shadow-lift"
                initial={{ x: '-100%' }}
                animate={{ x: 0 }}
                exit={{ x: '-100%' }}
                transition={{ duration: 0.26, ease: [0.23, 1, 0.32, 1] }}
              >
                <Sidebar
                  route={route}
                  onNavigate={(to, options) => {
                    setDrawerOpen(false)
                    onNavigate?.(to, options)
                  }}
                  onToggle={() => setDrawerOpen(false)}
                  onTalk={talk}
                />
              </motion.div>
            </div>
          )}
        </AnimatePresence>
      </div>
    </MotionConfig>
  )
}

/** Each screen mounts its own shell, so the choice outlives the screen. */
let lastCollapsed = false
