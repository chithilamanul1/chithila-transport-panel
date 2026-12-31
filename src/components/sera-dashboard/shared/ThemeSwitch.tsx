import React from 'react'
import { MoonIcon, SunIcon } from 'lucide-react'
import { twMerge } from 'tailwind-merge'

import { setTheme, useTheme } from './theme'

export function ThemeSwitch() {
  const theme = useTheme()
  return (
    <div role="group" aria-label="Theme" className="flex shrink-0 gap-0.5 rounded-full border border-line bg-shell p-1">
      {OPTIONS.map(({ value, label, icon: Icon }) => (
        <button
          key={value}
          type="button"
          aria-pressed={theme === value}
          onClick={() => setTheme(value)}
          className={twMerge(
            'inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-[background-color,color] duration-150 ease-strong',
            theme === value ? 'bg-surface text-ink shadow-soft' : 'text-muted hover:text-ink'
          )}
        >
          <Icon className="size-3.5" />
          <span className="max-sm:sr-only">{label}</span>
        </button>
      ))}
    </div>
  )
}

const OPTIONS = [
  { value: 'light', label: 'Light', icon: SunIcon },
  { value: 'dark', label: 'Dark', icon: MoonIcon },
] as const
