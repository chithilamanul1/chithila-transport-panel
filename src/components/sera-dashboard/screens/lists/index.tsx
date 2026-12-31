'use client'

import React, { useEffect, useState } from 'react'
import {
  CheckSquareIcon,
  ChevronRightIcon,
  ListPlusIcon,
  PlusIcon,
  ShoppingCartIcon,
  SquareIcon,
  Trash2Icon,
  TruckIcon,
} from 'lucide-react'
import { twMerge } from 'tailwind-merge'

import {
  AppShell,
  BOT_NAME,
  Button,
  Card,
  Mascot,
  Modal,
  PageHeader,
  Tabs,
  TextField,
  type ScreenProps,
} from '../../shared/kit'

type ListItem = {
  id: string
  list_id: string
  item_text: string
  is_checked: boolean
}

type UserList = {
  id: string
  title: string
  items?: ListItem[]
}

const DEFAULT_STARTER_LISTS: UserList[] = [
  {
    id: 'starter-groceries',
    title: 'Shared Groceries',
    items: [
      { id: 'g1', list_id: 'starter-groceries', item_text: 'Fresh milk for Ammi', is_checked: false },
      { id: 'g2', list_id: 'starter-groceries', item_text: 'Tea leaves & Ginger', is_checked: true },
      { id: 'g3', list_id: 'starter-groceries', item_text: 'Vegetables from market', is_checked: false },
    ],
  },
  {
    id: 'starter-lorry',
    title: 'Lorry WP PP-8993 Maintenance',
    items: [
      { id: 'l1', list_id: 'starter-lorry', item_text: 'Check engine oil & brake fluid', is_checked: true },
      { id: 'l2', list_id: 'starter-lorry', item_text: 'Rear tyre pressure inspection', is_checked: false },
      { id: 'l3', list_id: 'starter-lorry', item_text: 'Keep SLAF pass copy in cabin', is_checked: false },
    ],
  },
]

type Props = Partial<typeof args> & ScreenProps

export default function Lists(props: Props) {
  const { title = 'Lists', onNavigate, startNew } = { ...args, ...props }
  const [lists, setLists] = useState<UserList[]>(DEFAULT_STARTER_LISTS)
  const [activeListId, setActiveListId] = useState<string>('starter-groceries')
  const [newItemText, setNewItemText] = useState('')
  const [isNewListModalOpen, setIsNewListModalOpen] = useState(startNew ?? false)
  const [newListTitle, setNewListTitle] = useState('')
  const [loading, setLoading] = useState(false)

  // Load from backend
  useEffect(() => {
    async function loadLists() {
      try {
        const res = await fetch('/api/brain')
        if (!res.ok) return
        const data = await res.json()
        if (data?.lists && Array.isArray(data.lists) && data.lists.length > 0) {
          setLists(data.lists)
          setActiveListId(data.lists[0].id)
        }
      } catch (err) {
        console.warn('Failed to load lists from backend:', err)
      }
    }
    loadLists()
  }, [])

  const activeList = lists.find((l) => l.id === activeListId) || lists[0]
  const items = activeList?.items || []
  const completedCount = items.filter((i) => i.is_checked).length

  const handleToggleItem = async (itemId: string, currentState: boolean) => {
    if (!activeList) return
    const newState = !currentState

    // Optimistic UI update
    setLists((prev) =>
      prev.map((l) =>
        l.id === activeList.id
          ? {
              ...l,
              items: (l.items || []).map((i) => (i.id === itemId ? { ...i, is_checked: newState } : i)),
            }
          : l
      )
    )

    try {
      await fetch('/api/brain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'TOGGLE_LIST_ITEM',
          listId: activeList.id,
          itemId,
          isChecked: newState,
        }),
      })
    } catch (err) {
      console.warn('Failed toggling list item in DB:', err)
    }
  }

  const handleAddItem = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newItemText.trim() || !activeList) return
    const text = newItemText.trim()
    const tempId = `item-${Date.now()}`

    // Optimistic update
    setLists((prev) =>
      prev.map((l) =>
        l.id === activeList.id
          ? {
              ...l,
              items: [...(l.items || []), { id: tempId, list_id: activeList.id, item_text: text, is_checked: false }],
            }
          : l
      )
    )
    setNewItemText('')

    try {
      const res = await fetch('/api/brain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'ADD_LIST_ITEM',
          listId: activeList.id.startsWith('starter-') ? undefined : activeList.id,
          listTitle: activeList.title,
          itemText: text,
        }),
      })
      if (res.ok) {
        const data = await res.json()
        if (data?.item?.id) {
          setLists((prev) =>
            prev.map((l) =>
              l.id === activeList.id
                ? {
                    ...l,
                    items: (l.items || []).map((i) => (i.id === tempId ? { ...i, id: data.item.id } : i)),
                  }
                : l
            )
          )
        }
      }
    } catch (err) {
      console.warn('Failed to add item to DB:', err)
    }
  }

  const handleDeleteItem = async (itemId: string) => {
    if (!activeList) return
    setLists((prev) =>
      prev.map((l) =>
        l.id === activeList.id
          ? {
              ...l,
              items: (l.items || []).filter((i) => i.id !== itemId),
            }
          : l
      )
    )

    try {
      await fetch('/api/brain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'DELETE_LIST_ITEM',
          listId: activeList.id,
          itemId,
        }),
      })
    } catch (err) {
      console.warn('Failed to delete item from DB:', err)
    }
  }

  const handleCreateList = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!newListTitle.trim()) return
    const title = newListTitle.trim()
    const tempId = `list-${Date.now()}`

    const newList: UserList = {
      id: tempId,
      title,
      items: [],
    }

    setLists((prev) => [...prev, newList])
    setActiveListId(tempId)
    setIsNewListModalOpen(false)
    setNewListTitle('')

    try {
      setLoading(true)
      const res = await fetch('/api/brain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'ADD_LIST_ITEM',
          listTitle: title,
          itemText: 'First item',
        }),
      })
      if (res.ok) {
        const data = await res.json()
        if (data?.item?.list_id) {
          setLists((prev) =>
            prev.map((l) =>
              l.id === tempId
                ? {
                    ...l,
                    id: data.item.list_id,
                    items: [{ id: data.item.id, list_id: data.item.list_id, item_text: 'First item', is_checked: false }],
                  }
                : l
            )
          )
          setActiveListId(data.item.list_id)
        }
      }
    } catch (err) {
      console.warn('Failed creating list in DB:', err)
    } finally {
      setLoading(false)
    }
  }

  const createIdeaList = (title: string, starterItems: string[]) => {
    const tempId = `list-${Date.now()}`
    const newList: UserList = {
      id: tempId,
      title,
      items: starterItems.map((text, i) => ({
        id: `idea-${tempId}-${i}`,
        list_id: tempId,
        item_text: text,
        is_checked: false,
      })),
    }
    setLists((prev) => [...prev, newList])
    setActiveListId(tempId)
  }

  return (
    <AppShell route="/lists" onNavigate={onNavigate}>
      <PageHeader
        title={title}
        action={
          <Button icon={PlusIcon} onClick={() => setIsNewListModalOpen(true)}>
            New list
          </Button>
        }
      />

      {lists.length === 0 ? (
        <div className="space-y-6">
          {/* Empty Hero Card */}
          <div className="relative flex flex-col justify-between overflow-hidden rounded-3xl border border-line bg-gradient-to-br from-surface to-brand-soft/30 p-6 shadow-soft sm:flex-row sm:items-center sm:p-8">
            <div className="max-w-md">
              <h2 className="text-xl font-bold tracking-tight text-ink">You don&apos;t have any lists yet.</h2>
              <p className="mt-2 text-sm leading-relaxed text-body">
                Tell {BOT_NAME} what it&apos;s for and she will make it, or click below to start your first list.
              </p>
              <div className="mt-5">
                <Button icon={PlusIcon} onClick={() => setIsNewListModalOpen(true)}>
                  New list
                </Button>
              </div>
            </div>
            <div className="mt-4 shrink-0 sm:mt-0">
              <Mascot decorative className="w-24 sm:w-28" />
            </div>
          </div>

          {/* Ideas to get started */}
          <div>
            <h3 className="mb-3 text-sm font-semibold tracking-wide text-muted uppercase">Ideas to get started</h3>
            <div className="grid gap-3 sm:grid-cols-2">
              <button
                type="button"
                onClick={() => createIdeaList('Shared Groceries', ['Milk for Ammi', 'Vegetables', 'Tea bags'])}
                className="group flex items-center justify-between rounded-2xl border border-line bg-surface p-4 text-left transition-all hover:border-brand/40 hover:bg-tint"
              >
                <div className="flex items-center gap-3">
                  <div className="grid size-10 place-items-center rounded-xl bg-brand-soft text-accent">
                    <ShoppingCartIcon className="size-5" />
                  </div>
                  <div>
                    <span className="block text-sm font-semibold text-ink">Shared groceries</span>
                    <span className="block text-xs text-muted">“Make a grocery list and share it with Ammi…”</span>
                  </div>
                </div>
                <ChevronRightIcon className="size-4 text-muted group-hover:text-ink" />
              </button>

              <button
                type="button"
                onClick={() => createIdeaList('Lorry WP PP-8993 Checklist', ['Check tyre pressure', 'Diesel receipt', 'Gate pass print'])}
                className="group flex items-center justify-between rounded-2xl border border-line bg-surface p-4 text-left transition-all hover:border-brand/40 hover:bg-tint"
              >
                <div className="flex items-center gap-3">
                  <div className="grid size-10 place-items-center rounded-xl bg-emerald-100 text-emerald-700">
                    <TruckIcon className="size-5" />
                  </div>
                  <div>
                    <span className="block text-sm font-semibold text-ink">Fleet & Trip Checklist</span>
                    <span className="block text-xs text-muted">“Checklist for Bandara before departure…”</span>
                  </div>
                </div>
                <ChevronRightIcon className="size-4 text-muted group-hover:text-ink" />
              </button>
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-6">
          {/* List Selector Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3">
            <Tabs
              label="Select list"
              options={lists.map((l) => ({ value: l.id, label: l.title }))}
              value={activeList?.id || ''}
              onChange={setActiveListId}
            />
            <span className="text-xs font-medium text-muted">
              {completedCount} of {items.length} completed
            </span>
          </div>

          {/* Active List Card */}
          <Card className="rounded-3xl p-5 sm:p-6">
            <div className="mb-4 flex items-center justify-between border-b border-line pb-3">
              <div>
                <h2 className="text-lg font-bold text-ink">{activeList?.title}</h2>
                <p className="text-xs text-muted">Tap an item to mark complete</p>
              </div>
            </div>

            {/* List items */}
            {items.length === 0 ? (
              <p className="py-8 text-center text-sm text-muted">
                This list is empty. Add your first item below!
              </p>
            ) : (
              <ul className="space-y-2">
                {items.map((item) => (
                  <li
                    key={item.id}
                    className={twMerge(
                      'group flex items-center justify-between gap-3 rounded-2xl border border-transparent px-3 py-2.5 transition-colors hover:border-line hover:bg-field/50',
                      item.is_checked && 'opacity-65'
                    )}
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleItem(item.id, item.is_checked)}
                      className="flex min-w-0 flex-1 items-center gap-3 text-left"
                    >
                      {item.is_checked ? (
                        <CheckSquareIcon className="size-5 shrink-0 text-accent" />
                      ) : (
                        <SquareIcon className="size-5 shrink-0 text-muted" />
                      )}
                      <span
                        className={twMerge(
                          'text-sm font-medium text-ink transition-all',
                          item.is_checked && 'line-through text-muted'
                        )}
                      >
                        {item.item_text}
                      </span>
                    </button>
                    <button
                      type="button"
                      aria-label="Delete item"
                      onClick={() => handleDeleteItem(item.id)}
                      className="grid size-8 place-items-center rounded-lg text-muted opacity-0 transition-opacity hover:bg-red-50 hover:text-red-600 group-hover:opacity-100"
                    >
                      <Trash2Icon className="size-4" />
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {/* Add Item form */}
            <form onSubmit={handleAddItem} className="mt-5 flex items-center gap-2 border-t border-line pt-4">
              <input
                value={newItemText}
                onChange={(e) => setNewItemText(e.target.value)}
                placeholder="Add an item to this list…"
                className="h-10 flex-1 rounded-xl border border-line bg-surface px-3 text-sm text-ink placeholder:text-muted focus:border-brand focus:outline-none"
              />
              <Button type="submit" size="sm" icon={PlusIcon}>
                Add
              </Button>
            </form>
          </Card>
        </div>
      )}

      {/* New List Modal */}
      <Modal
        open={isNewListModalOpen}
        onClose={() => setIsNewListModalOpen(false)}
        title="Create new list"
        footer={
          <>
            <Button variant="ghost" onClick={() => setIsNewListModalOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreateList} disabled={loading || !newListTitle.trim()}>
              {loading ? 'Creating…' : 'Create list'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleCreateList} className="space-y-4">
          <TextField
            label="List Title"
            value={newListTitle}
            onChange={(e) => setNewListTitle(e.target.value)}
            required
            autoFocus
            placeholder="e.g. Saturday Errands or Factory Packing"
          />
        </form>
      </Modal>
    </AppShell>
  )
}

export const args = {
  title: 'Lists',
}

export const argTypes = {
  title: { control: 'text' },
}
