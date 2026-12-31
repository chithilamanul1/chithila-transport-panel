import React, { useId } from 'react'
import { motion } from 'framer-motion'
import type { LucideIcon } from 'lucide-react'
import { twMerge } from 'tailwind-merge'

type Props<T extends string> = {
  /** What the tabs choose between, read out by screen readers. */
  label: string
  options: { value: T; label: string; icon?: LucideIcon }[]
  value: T
  onChange: (value: NoInfer<T>) => void
  className?: string
}

/** Segmented pills with a raised active pill that slides. View toggles and sub-tabs alike. */
export function Tabs<T extends string>({ label, options, value, onChange, className }: Props<T>) {
  const id = useId()
  return (
    <div className={twMerge('w-fit max-w-full overflow-x-auto rounded-full bg-tint p-1', className)}>
      <div role="group" aria-label={label} className="flex w-max gap-0.5">
        {options.map(({ value: option, label: text, icon: Icon }) => {
          const active = option === value
          return (
            <button
              key={option}
              type="button"
              aria-pressed={active}
              onClick={() => onChange(option)}
              className={twMerge(
                'relative h-9 rounded-full px-4 text-sm font-medium whitespace-nowrap transition-[color,transform] duration-150 ease-strong -outline-offset-2 active:scale-[0.97]',
                active ? 'text-accent' : 'text-body hover:text-ink'
              )}
            >
              {active && (
                <motion.span
                  layoutId={id}
                  transition={{ duration: 0.22, ease: [0.23, 1, 0.32, 1] }}
                  className="absolute inset-0 rounded-full bg-surface shadow-[0_2px_8px_rgb(30_41_99/0.1)]"
                />
              )}
              <span className="relative inline-flex items-center gap-1.5">
                {Icon && <Icon className="size-4" />}
                {text}
              </span>
            </button>
          )
        })}
      </div>
    </div>
  )
}

/** Wrap what a tab shows, with the tab's value as `tab`: it fades in on each switch. */
export function TabPanel({ tab, children }: { tab: string; children: React.ReactNode }) {
  return (
    <motion.div
      key={tab}
      initial={{ opacity: 0, y: 4 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.18, ease: [0.23, 1, 0.32, 1] }}
    >
      {children}
    </motion.div>
  )
}
