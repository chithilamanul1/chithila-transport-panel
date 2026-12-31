import React from 'react'
import { MicIcon, PanelLeftIcon } from 'lucide-react'
import { twMerge } from 'tailwind-merge'

import { AccountPill } from './AccountPill'
import { Logo } from './Logo'
import { BOT_NAME } from './Mascot'
import { NAV_SECTIONS, type NavItem, type Navigate, type Route } from './navigation'

type Props = {
  route: Route
  onNavigate?: Navigate
  collapsed?: boolean
  onToggle: () => void
  /** Puts the cursor in the bottom bar. */
  onTalk: () => void
}

export function Sidebar({ route, onNavigate, collapsed = false, onToggle, onTalk }: Props) {
  return (
    <aside
      className={twMerge(
        'flex h-full flex-col justify-between gap-4 p-4',
        collapsed ? 'w-[76px]' : 'w-[260px]'
      )}
    >
      <div className={twMerge('flex h-8 shrink-0 items-center', collapsed ? 'justify-center' : 'justify-between pl-2')}>
        {!collapsed && <Logo />}
        <button
          type="button"
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          onClick={onToggle}
          className="grid size-8 place-items-center rounded-lg text-muted transition-colors duration-150 hover:bg-tint-strong hover:text-ink"
        >
          <PanelLeftIcon className="size-4" />
        </button>
      </div>

      <button
        type="button"
        onClick={onTalk}
        aria-label={collapsed ? `Talk to ${BOT_NAME}` : undefined}
        className={twMerge(
          'flex h-11 w-full shrink-0 items-center gap-2.5 rounded-xl border border-line bg-field text-left text-sm font-medium text-ink transition-[background-color,transform] duration-150 ease-strong hover:bg-tint-strong active:scale-[0.98]',
          collapsed ? 'justify-center' : 'px-3'
        )}
      >
        <MicIcon className="size-4 shrink-0 text-accent" />
        {!collapsed && <span className="min-w-0 truncate">Talk to {BOT_NAME}</span>}
      </button>

      <nav aria-label="Main" className="-mx-2 min-h-0 flex-1 overflow-y-auto px-1">
        {NAV_SECTIONS.map((section, i) => (
          <div key={i} className={i > 0 ? 'mt-5' : undefined}>
            {section.label && !collapsed && (
              <p className="mb-1 px-2.5 text-xs font-medium text-muted">{section.label}</p>
            )}
            <ul className="space-y-0.5">
              {section.items.map((item) => (
                <li key={item.route}>
                  <NavButton
                    item={item}
                    active={item.route === route}
                    collapsed={collapsed}
                    onClick={() => onNavigate?.(item.route)}
                  />
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>

      <div className="shrink-0">
        <AccountPill collapsed={collapsed} />
      </div>
    </aside>
  )
}

function NavButton(props: { item: NavItem; active: boolean; collapsed: boolean; onClick: () => void }) {
  const { item, active, collapsed, onClick } = props
  const Icon = item.icon
  return (
    <button
      type="button"
      onClick={onClick}
      title={collapsed ? item.label : undefined}
      aria-label={collapsed ? item.label : undefined}
      aria-current={active ? 'page' : undefined}
      className={twMerge(
        'relative flex h-9 w-full items-center gap-2.5 rounded-xl px-2.5 text-left text-[13px] font-medium transition-colors duration-150',
        collapsed && 'justify-center px-0',
        active ? 'bg-tint-strong text-ink' : 'text-body hover:bg-tint hover:text-ink'
      )}
    >
      <Icon className="size-[18px] shrink-0" strokeWidth={1.8} />
      {!collapsed && <span className="min-w-0 flex-1 truncate">{item.label}</span>}
      {item.badge && !collapsed && (
        <span
          className={twMerge(
            'shrink-0 rounded-full px-1.5 py-1 text-[10px] leading-none font-semibold',
            item.alert ? 'bg-pop text-white' : 'bg-brand-soft text-accent'
          )}
        >
          {item.badge}
        </span>
      )}
      {item.alert && collapsed && <span className="absolute top-1.5 right-2 size-2 rounded-full bg-pop" />}
    </button>
  )
}
