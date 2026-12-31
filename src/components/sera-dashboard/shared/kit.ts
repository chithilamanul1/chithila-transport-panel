/**
 * Everything a Sera bot screen is built from: import { … } from './kit'.
 *
 * A screen returns <AppShell route="/tasks" onNavigate={onNavigate}> around a
 * <PageHeader> and its content, and spreads ScreenProps into its Props.
 * Honour `startNew` by opening the screen's "New …" modal on mount:
 * useState(startNew ?? false). Do not draw a sidebar, bottom bar or page
 * padding; the shell has them.
 *
 * Theme names (in the design's index.css): text-ink / body / muted, bg-surface /
 * canvas / field / brand-soft, brand / brand-strong, border-line, shadow-soft /
 * lift, ease-strong.
 *
 * The bot is called Sera bot: name it with BOT_NAME in all copy.
 */
export { AppShell } from './AppShell'
export { Badge } from './Badge'
export { Button } from './Button'
export { Card } from './Card'
export { SelectField, TextField } from './Field'
export { BOT_NAME, Mascot } from './Mascot'
export { MascotCard } from './MascotCard'
export { Modal } from './Modal'
export type { Navigate, Route, ScreenProps } from './navigation'
export { PageHeader } from './PageHeader'
export { TabPanel, Tabs } from './Tabs'
