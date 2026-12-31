import React, { useEffect, useState } from 'react'
import { CalendarIcon, PlusIcon, SearchIcon, StarIcon, XIcon } from 'lucide-react'
import { twMerge } from 'tailwind-merge'

import {
  AppShell,
  BOT_NAME,
  Button,
  MascotCard,
  PageHeader,
  TabPanel,
  Tabs,
  type ScreenProps,
} from '../../shared/kit'

import { Bubbles } from './components/Bubbles'
import { Cleanup } from './components/Cleanup'
import { MemoryCard } from './components/MemoryCard'
import { MemoryModal, type MemoryDialog } from './components/MemoryModal'
import { KINDS, SAMPLES, TODAY, WEEK_START, searchMemories, type Kind, type Memory } from './components/memories'

type Tab = 'saved' | 'bubbles' | 'cleanup'
type Props = Partial<typeof args> & ScreenProps

export default function MemoryScreen(props: Props) {
  const { state, tab: startTab, onNavigate, startNew } = { ...args, ...props }
  const [items, setItems] = useState<Memory[]>(() => (state === 'empty' ? [] : SAMPLES))
  const [tab, setTab] = useState(startTab as Tab)
  const [query, setQuery] = useState('')
  const [kinds, setKinds] = useState<Kind[]>([])
  const [thisWeek, setThisWeek] = useState(false)
  const [favourites, setFavourites] = useState(false)
  const [dialog, setDialog] = useState<MemoryDialog | null>(startNew ? { mode: 'new' } : null)
  const [removed, setRemoved] = useState<{ item: Memory; index: number } | null>(null)

  const loadMemories = async () => {
    try {
      const res = await fetch('/api/brain')
      if (!res.ok) return
      const data = await res.json()
      if (data?.memories && Array.isArray(data.memories)) {
        const mapped: Memory[] = data.memories.map(
          (m: { id: string; content_text: string; source_type?: string; summary?: string; created_at?: string }) => {
            const rawCategory = (m.summary || '').replace(/[\[\]]/g, '').toLowerCase()
            const src = (m.source_type || '').toLowerCase()
            const kind: Kind = ['photo', 'link', 'document', 'note'].includes(rawCategory)
              ? (rawCategory as Kind)
              : src === 'pdf'
                ? 'document'
                : src === 'image'
                  ? 'photo'
                  : 'note'
            return {
              id: m.id,
              kind,
              title: m.content_text,
              body: m.summary || '',
              topic: /lorry|wp|pass|po\b|hayleys|bandara|diesel/i.test(m.content_text)
                ? 'Lorry'
                : /hnb|bank|account|invoice|bill|seranex/i.test(m.content_text)
                  ? 'Work'
                  : /amma|mom|medicine|doctor/i.test(m.content_text)
                    ? 'Health'
                    : 'Home',
              savedOn: m.created_at ? String(m.created_at).slice(0, 10) : TODAY,
              favourite: false,
            }
          }
        )
        setItems(mapped)
      }
    } catch (err) {
      console.warn('Failed to load memories from backend:', err)
    }
  }

  useEffect(() => {
    void loadMemories()
    const onRefresh = () => void loadMemories()
    window.addEventListener('sera:refresh', onRefresh)
    return () => window.removeEventListener('sera:refresh', onRefresh)
  }, [])

  useEffect(() => setTab(startTab as Tab), [startTab])
  useEffect(() => setItems(state === 'empty' ? [] : SAMPLES), [state])
  useEffect(() => {
    if (!removed) return
    const timer = setTimeout(() => setRemoved(null), 8000)
    return () => clearTimeout(timer)
  }, [removed])

  const narrowed = Boolean(query.trim() || kinds.length || thisWeek || favourites)
  const shown = searchMemories(items, query).filter(
    (item) =>
      (!kinds.length || kinds.includes(item.kind)) &&
      (!thisWeek || (item.savedOn >= WEEK_START && item.savedOn <= TODAY)) &&
      (!favourites || item.favourite)
  )

  const clear = () => {
    setQuery('')
    setKinds([])
    setThisWeek(false)
    setFavourites(false)
  }
  const save = async (item: Memory) => {
    const isNew = !items.some((other) => other.id === item.id)
    setItems(isNew ? [item, ...items] : items.map((other) => (other.id === item.id ? item : other)))
    setDialog(null)
    if (isNew) {
      clear()
      setTab('saved')
      try {
        await fetch('/api/brain', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            action: 'CREATE_MEMORY',
            text: item.title,
            category: item.kind,
          }),
        })
      } catch (err) {
        console.warn('Failed to save memory to backend:', err)
      }
    }
  }
  const forget = async (item: Memory) => {
    setRemoved({ item, index: items.findIndex((other) => other.id === item.id) })
    setItems(items.filter((other) => other.id !== item.id))
    setDialog(null)
    try {
      await fetch('/api/brain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'DELETE_MEMORY',
          memoryId: item.id,
        }),
      })
    } catch (err) {
      console.warn('Failed to delete memory in backend:', err)
    }
  }
  const undo = () => {
    if (!removed) return
    setItems([...items.slice(0, removed.index), removed.item, ...items.slice(removed.index)])
    setRemoved(null)
  }
  const card = (item: Memory) => (
    <li key={item.id}>
      <MemoryCard
        item={item}
        onOpen={() => setDialog({ mode: 'view', id: item.id })}
        onFavourite={() =>
          setItems(items.map((other) => (other.id === item.id ? { ...other, favourite: !other.favourite } : other)))
        }
      />
    </li>
  )

  return (
    <AppShell route="/memory" onNavigate={onNavigate}>
      <PageHeader
        title="Memory"
        action={
          <Button icon={PlusIcon} onClick={() => setDialog({ mode: 'new' })}>
            Save something
          </Button>
        }
      />

      <Tabs
        label="Memory view"
        value={tab}
        onChange={setTab}
        options={[
          { value: 'saved', label: 'Saved items' },
          { value: 'bubbles', label: 'Bubbles' },
          { value: 'cleanup', label: 'Cleanup' },
        ]}
      />

      <div role="status">
        {removed && (
          <div className="mt-4 flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface py-2 pr-2 pl-4 text-sm text-body">
            <p className="min-w-0 wrap-anywhere">
              Forgot “<span className="font-medium text-ink">{removed.item.title}</span>”
            </p>
            <Button size="sm" variant="soft" onClick={undo}>
              Undo
            </Button>
          </div>
        )}
      </div>

      <div className="mt-5">
        <TabPanel tab={tab}>
          {tab === 'saved' && (
            <>
              <div className="relative">
                <SearchIcon className="pointer-events-none absolute top-1/2 left-5 size-[18px] -translate-y-1/2 text-muted" />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  aria-label="Search your memory"
                  placeholder="What are you looking for? Say it the way you remember it"
                  className="h-13 w-full rounded-full border border-line bg-surface pr-13 pl-12 text-base text-ellipsis text-ink shadow-soft placeholder:text-muted sm:text-[15px]"
                />
                {query && (
                  <button
                    type="button"
                    aria-label="Clear search"
                    onClick={() => setQuery('')}
                    className="absolute top-1/2 right-2 grid size-9 -translate-y-1/2 place-items-center rounded-full text-muted hover:bg-field hover:text-ink"
                  >
                    <XIcon className="size-4" />
                  </button>
                )}
              </div>

              <div role="group" aria-label="Filter saved items" className="mt-3 flex flex-wrap gap-2">
                {KINDS.map(({ value, label, icon }) => (
                  <Chip
                    key={value}
                    icon={icon}
                    active={kinds.includes(value)}
                    onClick={() =>
                      setKinds(kinds.includes(value) ? kinds.filter((kind) => kind !== value) : [...kinds, value])
                    }
                  >
                    {label}
                  </Chip>
                ))}
                <Chip icon={CalendarIcon} active={thisWeek} onClick={() => setThisWeek(!thisWeek)}>
                  From this week
                </Chip>
                <Chip icon={StarIcon} active={favourites} onClick={() => setFavourites(!favourites)}>
                  Favourites
                </Chip>
              </div>

              <section className="mt-8" aria-label="Saved items">
                {items.length > 0 && (
                  <div className="mb-3 flex h-8 items-center justify-between gap-3">
                    <h2 aria-live="polite" className="text-base font-semibold text-ink">
                      {narrowed ? `${shown.length} ${shown.length === 1 ? 'match' : 'matches'}` : 'Recently saved'}
                    </h2>
                    {narrowed && (
                      <Button size="sm" variant="ghost" onClick={clear}>
                        Clear all
                      </Button>
                    )}
                  </div>
                )}
                {shown.length > 0 ? (
                  <ul className="space-y-3">{shown.map(card)}</ul>
                ) : items.length > 0 ? (
                  <MascotCard
                    title="I couldn't find that"
                    body="Try another word, or save it now so it's here next time."
                    action={
                      <Button
                        icon={PlusIcon}
                        onClick={() => setDialog({ mode: 'new', kind: kinds[0], title: query.trim() })}
                      >
                        Save it now
                      </Button>
                    }
                  />
                ) : (
                  <MascotCard
                    title="Nothing saved yet"
                    body={`Give ${BOT_NAME} a photo, a link, a document or a note, and find it later in your own words.`}
                    action={
                      <Button icon={PlusIcon} onClick={() => setDialog({ mode: 'new' })}>
                        Save something
                      </Button>
                    }
                  />
                )}
              </section>
            </>
          )}
          {tab === 'bubbles' && <Bubbles items={items} renderCard={card} />}
          {tab === 'cleanup' && (
            <Cleanup
              items={items}
              onForget={forget}
              onKeep={(item) => setItems(items.map((other) => (other.id === item.id ? { ...other, keep: true } : other)))}
            />
          )}
        </TabPanel>
      </div>

      <MemoryModal
        dialog={dialog}
        item={dialog?.mode === 'view' || dialog?.mode === 'edit' ? items.find(({ id }) => id === dialog.id) : undefined}
        onDialog={setDialog}
        onSave={save}
        onForget={forget}
      />
    </AppShell>
  )
}

export const args = {
  state: 'default',
  tab: 'saved',
}

export const argTypes = {
  state: { control: 'radio', options: ['default', 'empty'] },
  tab: { control: 'select', options: ['saved', 'bubbles', 'cleanup'] },
}

function Chip({
  icon: Icon,
  active,
  onClick,
  children,
}: {
  icon: typeof StarIcon
  active: boolean
  onClick: () => void
  children: React.ReactNode
}) {
  return (
    <button
      type="button"
      aria-pressed={active}
      onClick={onClick}
      className={twMerge(
        'inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-[13px] font-medium whitespace-nowrap transition-[background-color,border-color,color,transform] duration-150 ease-strong active:scale-[0.97]',
        active
          ? 'border-brand bg-brand-soft text-accent'
          : 'border-line bg-surface text-body hover:border-slate-300 hover:text-ink'
      )}
    >
      <Icon className="size-3.5" />
      {children}
    </button>
  )
}
