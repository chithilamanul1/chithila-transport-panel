import { useSyncExternalStore } from 'react'

export type Theme = 'dark' | 'light'

/** Held outside React: every screen mounts its own shell, and the choice outlives it. */
let theme: Theme = 'dark'
const listeners = new Set<() => void>()

export function setTheme(next: Theme) {
  if (next === theme) return
  theme = next
  listeners.forEach((notify) => notify())
}

export function useTheme() {
  return useSyncExternalStore(subscribe, () => theme)
}

function subscribe(notify: () => void) {
  listeners.add(notify)
  return () => {
    listeners.delete(notify)
  }
}
