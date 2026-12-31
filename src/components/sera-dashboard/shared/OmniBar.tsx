import React, { forwardRef, useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import {
  ArrowUpIcon,
  BellIcon,
  CircleCheckIcon,
  LayersIcon,
  ListChecksIcon,
  MicIcon,
  PaperclipIcon,
  PlusIcon,
  SparkleIcon,
  SquareIcon,
} from 'lucide-react'
import { twMerge } from 'tailwind-merge'

import { BOT_NAME, Mascot } from './Mascot'
import type { Navigate, Route } from './navigation'

type Props = {
  placeholder: string
  onNavigate?: Navigate
  /** Home's composer: a tall box in the page, with its shortcuts in view. */
  large?: boolean
}

export const OmniBar = forwardRef<HTMLInputElement, Props>(function OmniBar(
  { placeholder, onNavigate, large = false },
  ref
) {
  const [text, setText] = useState('')
  const [listening, setListening] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const [noted, setNoted] = useState<string | null>(null)
  const [aiReply, setAiReply] = useState<string | null>(null)
  const [sending, setSending] = useState(false)
  const [speechLang, setSpeechLang] = useState<'en-US' | 'si-LK'>('en-US')

  useEffect(() => {
    if (!noted && !aiReply) return
    const timer = setTimeout(() => {
      setNoted(null)
      setAiReply(null)
    }, 9000)
    return () => clearTimeout(timer)
  }, [noted, aiReply])

  useEffect(() => {
    if (!menuOpen) return
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setMenuOpen(false)
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [menuOpen])

  // Real Speech Recognition integration
  useEffect(() => {
    if (!listening) return

    const windowObj = typeof window !== 'undefined' ? (window as unknown as Record<string, unknown>) : null
    const SpeechRec = (windowObj?.SpeechRecognition || windowObj?.webkitSpeechRecognition) as
      | (new () => {
          continuous: boolean
          interimResults: boolean
          lang: string
          onresult: (e: { results: Array<Array<{ transcript: string }>> }) => void
          onerror: () => void
          onend: () => void
          start: () => void
          stop: () => void
        })
      | undefined

    if (!SpeechRec) {
      alert('Speech recognition is not supported in this browser. Please use Chrome, Edge, or type your message.')
      setListening(false)
      return
    }

    try {
      const recognition = new SpeechRec()
      recognition.continuous = false
      recognition.interimResults = true
      recognition.lang = speechLang
      recognition.onresult = (event) => {
        const transcript = Array.from(event.results)
          .map((r) => r[0]?.transcript)
          .join('')
        setText(transcript)
      }
      recognition.onerror = () => setListening(false)
      recognition.onend = () => setListening(false)
      recognition.start()

      return () => {
        try {
          recognition.stop()
        } catch {
          // Ignore error
        }
      }
    } catch (e) {
      console.warn('Speech recognition start failed:', e)
      setListening(false)
    }
  }, [listening, speechLang])

  const send = async (e: React.FormEvent) => {
    e.preventDefault()
    const query = text.trim()
    if (!query || sending) return
    setNoted(query)
    setAiReply('Thinking…')
    setText('')
    setListening(false)
    setSending(true)

    try {
      const res = await fetch('/api/brain/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ message: query }),
      })
      const data = await res.json().catch(() => ({}))
      if (res.ok && data?.reply) {
        setAiReply(data.reply)
        if (data.mutated && typeof window !== 'undefined') {
          window.dispatchEvent(new CustomEvent('sera:refresh'))
        }
        if (data.navigateTo && onNavigate) {
          setTimeout(() => onNavigate(data.navigateTo as Route), 500)
        }
      } else {
        setAiReply(data?.error || 'Could not process that request. Please try again.')
      }
    } catch (err) {
      console.warn('Assistant dispatch error:', err)
      setAiReply('Network error reaching Sera AI. Please check your connection.')
    } finally {
      setSending(false)
    }
  }

  const input = (
    <input
      ref={ref}
      value={text}
      onChange={(e) => setText(e.target.value)}
      aria-label={`Message ${BOT_NAME}`}
      placeholder={listening ? 'Listening…' : placeholder}
      className="min-w-0 flex-1 bg-transparent text-base text-ink outline-none placeholder:text-muted sm:text-[15px]"
    />
  )
  const submit = (
    <button
      type={text ? 'submit' : 'button'}
      aria-label={text ? 'Send' : listening ? 'Stop listening' : `Talk to ${BOT_NAME}`}
      onClick={text ? undefined : () => setListening(!listening)}
      className={twMerge(
        'grid size-9 shrink-0 place-items-center rounded-full bg-brand text-white shadow-md transition-[background-color,transform] duration-150 ease-strong hover:bg-brand-strong active:scale-95',
        listening && !text && 'ring-4 ring-brand/20'
      )}
    >
      {text ? (
        <ArrowUpIcon className="size-[18px]" />
      ) : listening ? (
        <SquareIcon className="size-3.5 fill-current" />
      ) : (
        <MicIcon className="size-[18px]" />
      )}
    </button>
  )
  const toast = (noted || aiReply) && !menuOpen && (
    <motion.div
      {...pop}
      className="pointer-events-auto mx-auto flex w-fit max-w-full items-center gap-3 rounded-2xl border border-line bg-surface py-2.5 pr-4 pl-3 shadow-lift"
    >
      <Mascot decorative className="w-8 shrink-0" />
      <div className="min-w-0 text-sm text-body">
        <p>
          <span className="font-semibold text-ink">{BOT_NAME}</span>:
        </p>
        <p className="mt-0.5 line-clamp-3 text-xs text-muted wrap-anywhere">
          {aiReply || `Noted “${noted}”`}
        </p>
      </div>
    </motion.div>
  )

  if (large) {
    return (
      <div className="relative w-full text-left">
        <div aria-live="polite" className="absolute inset-x-0 top-0 z-10">
          <AnimatePresence>{toast}</AnimatePresence>
        </div>
        {/* Makes way for the note that says a message landed. */}
        <div className={twMerge('mb-3 flex min-h-9 flex-wrap gap-2', noted && 'invisible')}>
          {QUICK_ADD.filter(({ route }) => route !== '/memory').map(({ route, label, icon: Icon }) => (
            <button
              key={route}
              type="button"
              onClick={() => onNavigate?.(route, { startNew: true })}
              className="inline-flex h-9 items-center gap-2 rounded-full border border-line bg-shell px-3.5 text-[13px] font-medium whitespace-nowrap text-ink transition-[background-color,transform] duration-150 ease-strong hover:bg-tint-strong active:scale-[0.97]"
            >
              {label}
              <Icon className="size-3.5 text-muted" />
            </button>
          ))}
        </div>
        <form
          onSubmit={send}
          className="flex min-h-36 flex-col justify-between gap-6 rounded-3xl border border-accent/45 bg-surface/80 p-4 shadow-dock backdrop-blur-xl focus-within:border-accent"
        >
          <label className="flex min-h-10 cursor-text items-center gap-3 px-1">
            <SparkleIcon className="size-5 shrink-0 fill-current text-accent" />
            {input}
          </label>
          <div className="flex items-center justify-between gap-3">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => onNavigate?.('/memory', { startNew: true })}
                className="inline-flex h-9 items-center gap-2 rounded-full px-2.5 text-[13px] font-medium text-body transition-colors duration-150 hover:bg-field hover:text-ink"
              >
                <PaperclipIcon className="size-4" />
                Attach
              </button>
              <button
                type="button"
                onClick={() => setSpeechLang(speechLang === 'en-US' ? 'si-LK' : 'en-US')}
                title="Switch voice recognition language"
                className="inline-flex h-8 items-center rounded-full border border-line bg-field px-2.5 text-[11px] font-semibold text-body hover:text-ink"
              >
                {speechLang === 'en-US' ? 'EN' : 'සිං'}
              </button>
            </div>
            {submit}
          </div>
        </form>
      </div>
    )
  }

  return (
    <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 px-4 pb-4 sm:pb-6">
      <div className="relative mx-auto w-full max-w-2xl">
        {menuOpen && <div className="pointer-events-auto fixed inset-0" onClick={() => setMenuOpen(false)} />}

        <div aria-live="polite" className="absolute inset-x-0 bottom-full mb-3">
          <AnimatePresence>
            {toast}
          </AnimatePresence>
        </div>

        <AnimatePresence>
          {menuOpen && (
            <motion.div
              {...pop}
              className="pointer-events-auto absolute bottom-full left-0 mb-3 w-56 origin-bottom-left rounded-2xl border border-line bg-surface p-1.5 shadow-lift"
            >
              {QUICK_ADD.map(({ route, label, icon: Icon }) => (
                <button
                  key={route}
                  type="button"
                  onClick={() => {
                    setMenuOpen(false)
                    onNavigate?.(route, { startNew: true })
                  }}
                  className="flex h-10 w-full items-center gap-3 rounded-xl px-3 text-left text-sm font-medium text-body hover:bg-field hover:text-ink"
                >
                  <Icon className="size-4 text-muted" />
                  {label}
                </button>
              ))}
            </motion.div>
          )}
        </AnimatePresence>

        <form
          onSubmit={send}
          className="pointer-events-auto relative flex w-full items-center justify-between gap-3 rounded-full border border-line bg-surface/90 px-2.5 py-2.5 shadow-dock backdrop-blur-xl focus-within:border-brand/50"
        >
          <button
            type="button"
            aria-label="Add something"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen(!menuOpen)}
            className="grid size-9 shrink-0 place-items-center rounded-full bg-field text-body transition-colors duration-150 hover:bg-tint-strong"
          >
            <PlusIcon
              className={twMerge('size-5 transition-transform duration-150 ease-strong', menuOpen && 'rotate-45')}
            />
          </button>
          {input}
          {submit}
        </form>
      </div>
    </div>
  )
})

const pop = {
  initial: { opacity: 0, scale: 0.97, y: 6 },
  animate: { opacity: 1, scale: 1, y: 0 },
  exit: { opacity: 0, scale: 0.97, y: 6 },
  transition: { duration: 0.18, ease: [0.23, 1, 0.32, 1] as [number, number, number, number] },
}

const QUICK_ADD: { route: Route; label: string; icon: typeof BellIcon }[] = [
  { route: '/reminders', label: 'New reminder', icon: BellIcon },
  { route: '/tasks', label: 'New task', icon: CircleCheckIcon },
  { route: '/lists', label: 'New list', icon: ListChecksIcon },
  { route: '/memory', label: 'Save something', icon: LayersIcon },
]
