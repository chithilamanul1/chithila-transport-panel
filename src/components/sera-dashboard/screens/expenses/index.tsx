'use client'

import React, { useCallback, useEffect, useState } from 'react'
import { PlusIcon, RefreshCwIcon, Trash2Icon, WalletIcon } from 'lucide-react'

import {
  AppShell,
  Badge,
  Button,
  Card,
  Modal,
  PageHeader,
  SelectField,
  TextField,
  type ScreenProps,
} from '../../shared/kit'

type Member = 'ALL' | 'MOM' | 'DAD' | 'HOME' | 'ME'

type ExpenseItem = {
  id: string
  member: 'MOM' | 'DAD' | 'HOME' | 'ME'
  amount: number
  category: string
  description: string
  expense_date: string
}

type ExpenseSummary = {
  monthName: string
  totalAmount: number
  byMember: { MOM: number; DAD: number; HOME: number; ME: number }
}

const MEMBER_LABELS: Record<ExpenseItem['member'], string> = {
  MOM: '👩 Amma',
  DAD: '👨 Thaththa / Lorry',
  HOME: '🏡 Home & Bills',
  ME: '🧑 Personal',
}

export default function Expenses({ onNavigate, startNew }: ScreenProps) {
  const [expenses, setExpenses] = useState<ExpenseItem[]>([])
  const [summary, setSummary] = useState<ExpenseSummary | null>(null)
  const [filter, setFilter] = useState<Member>('ALL')
  const [loading, setLoading] = useState(true)
  const [adding, setAdding] = useState(Boolean(startNew))
  const [clearing, setClearing] = useState(false)
  const [busy, setBusy] = useState(false)

  const [amount, setAmount] = useState('')
  const [description, setDescription] = useState('')
  const [category, setCategory] = useState('General')
  const [member, setMember] = useState<ExpenseItem['member']>('ME')

  const load = useCallback(async () => {
    try {
      setLoading(true)
      const res = await fetch('/api/brain')
      if (!res.ok) return
      const data = await res.json()
      setExpenses(Array.isArray(data.familyExpenses) ? data.familyExpenses : [])
      setSummary(data.expenseSummary || null)
    } catch (err) {
      console.warn('Failed loading expenses:', err)
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => {
    void load()
    const onRefresh = () => void load()
    window.addEventListener('sera:refresh', onRefresh)
    return () => window.removeEventListener('sera:refresh', onRefresh)
  }, [load])

  const filtered = filter === 'ALL' ? expenses : expenses.filter((e) => e.member === filter)

  const handleAdd = async (e: React.FormEvent) => {
    e.preventDefault()
    const numeric = parseFloat(amount.replace(/,/g, ''))
    if (!numeric || isNaN(numeric) || !description.trim()) return
    try {
      setBusy(true)
      const res = await fetch('/api/brain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'CREATE_EXPENSE',
          amount: numeric,
          description: description.trim(),
          category,
          member,
        }),
      })
      if (res.ok) {
        setAmount('')
        setDescription('')
        setAdding(false)
        await load()
      }
    } finally {
      setBusy(false)
    }
  }

  const handleDelete = async (expenseId: string) => {
    setExpenses((prev) => prev.filter((e) => e.id !== expenseId))
    try {
      await fetch('/api/brain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'DELETE_EXPENSE', expenseId }),
      })
      await load()
    } catch (err) {
      console.warn('Failed deleting expense:', err)
    }
  }

  const handleClearAll = async () => {
    try {
      setBusy(true)
      await fetch('/api/brain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'CLEAR_ALL_EXPENSES', member: filter }),
      })
      setClearing(false)
      await load()
    } finally {
      setBusy(false)
    }
  }

  const fmt = (n: number) =>
    `LKR ${Number(n || 0).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`

  return (
    <AppShell route="/expenses" onNavigate={onNavigate} width="wide">
      <PageHeader
        title="Family & Production Expenses"
        subtitle={
          summary
            ? `${summary.monthName} live total: ${fmt(summary.totalAmount)} across ${expenses.length} item(s).`
            : 'Synced live with WhatsApp and Sera AI.'
        }
        action={
          <div className="flex flex-wrap gap-2">
            {expenses.length > 0 && (
              <Button variant="secondary" icon={Trash2Icon} onClick={() => setClearing(true)}>
                Clear all
              </Button>
            )}
            <Button icon={PlusIcon} onClick={() => setAdding(true)}>
              Add expense
            </Button>
          </div>
        }
      />

      {/* Breakdown cards */}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-5">
        <button type="button" onClick={() => setFilter('ALL')} className="text-left">
          <Card className={`h-full rounded-2xl p-4 ${filter === 'ALL' ? 'ring-2 ring-brand' : ''}`}>
            <span className="text-[11px] font-semibold uppercase tracking-wide text-muted">Total</span>
            <p className="mt-1.5 text-base font-bold tabular-nums text-ink">{fmt(summary?.totalAmount || 0)}</p>
          </Card>
        </button>
        {(['MOM', 'HOME', 'ME', 'DAD'] as const).map((m) => (
          <button key={m} type="button" onClick={() => setFilter(m)} className="text-left">
            <Card className={`h-full rounded-2xl p-4 ${filter === m ? 'ring-2 ring-brand' : ''}`}>
              <span className="text-[11px] font-semibold text-muted">{MEMBER_LABELS[m]}</span>
              <p className="mt-1.5 text-base font-bold tabular-nums text-ink">
                {fmt(summary?.byMember?.[m] || 0)}
              </p>
            </Card>
          </button>
        ))}
      </div>

      {/* Expense list */}
      <Card className="rounded-3xl p-5 sm:p-6">
        <div className="mb-4 flex items-center justify-between border-b border-line pb-3">
          <div>
            <h2 className="text-base font-bold text-ink">
              {filter === 'ALL' ? 'All logged expenses' : `${MEMBER_LABELS[filter]} expenses`} ({filtered.length})
            </h2>
            <p className="text-xs text-muted">
              Tip: On WhatsApp or in the bar below, say &ldquo;delete last expense&rdquo; or &ldquo;clear all expenses&rdquo;.
            </p>
          </div>
          <Button size="sm" variant="ghost" icon={RefreshCwIcon} onClick={() => void load()}>
            Refresh
          </Button>
        </div>

        {loading ? (
          <p className="py-10 text-center text-sm text-muted">Loading live expenses…</p>
        ) : filtered.length === 0 ? (
          <div className="py-12 text-center">
            <WalletIcon className="mx-auto size-10 text-muted" />
            <p className="mt-3 text-sm font-semibold text-ink">Clean slate — LKR 0.00</p>
            <p className="mt-1 text-xs text-muted">
              No expenses recorded yet. Send a voice note like &ldquo;Kade giya 3500&rdquo; or click Add expense.
            </p>
          </div>
        ) : (
          <ul className="space-y-2">
            {filtered.map((exp) => (
              <li
                key={exp.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-line bg-surface px-4 py-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="truncate text-sm font-semibold text-ink">{exp.description}</span>
                    <Badge>{exp.category}</Badge>
                  </div>
                  <p className="mt-0.5 text-xs text-muted">
                    {MEMBER_LABELS[exp.member]} • {exp.expense_date}
                  </p>
                </div>
                <div className="flex items-center gap-3">
                  <span className="whitespace-nowrap text-sm font-bold tabular-nums text-ink">
                    {fmt(exp.amount)}
                  </span>
                  <button
                    type="button"
                    aria-label={`Delete ${exp.description}`}
                    onClick={() => void handleDelete(exp.id)}
                    className="grid size-8 place-items-center rounded-lg text-muted hover:bg-field hover:text-danger"
                  >
                    <Trash2Icon className="size-4" />
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>

      {/* Add expense modal */}
      <Modal
        open={adding}
        onClose={() => setAdding(false)}
        title="Add expense"
        footer={
          <>
            <Button variant="ghost" onClick={() => setAdding(false)}>
              Cancel
            </Button>
            <Button onClick={handleAdd} disabled={busy || !amount || !description.trim()}>
              {busy ? 'Saving…' : 'Save expense'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleAdd} className="space-y-4">
          <TextField
            label="Description"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            required
            placeholder="e.g. Keells groceries, diesel, electricity bill"
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              label="Amount (LKR)"
              type="number"
              min="1"
              step="0.01"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              required
              placeholder="3500"
            />
            <SelectField label="For" value={member} onChange={(e) => setMember(e.target.value as ExpenseItem['member'])}>
              <option value="ME">Personal</option>
              <option value="MOM">Amma (Mom)</option>
              <option value="HOME">Home &amp; Utilities</option>
              <option value="DAD">Thaththa / Lorry</option>
            </SelectField>
          </div>
          <SelectField label="Category" value={category} onChange={(e) => setCategory(e.target.value)}>
            <option value="General">General</option>
            <option value="Groceries & House">Groceries &amp; House</option>
            <option value="Utilities & Bills">Utilities &amp; Bills</option>
            <option value="Medical & Health">Medical &amp; Health</option>
            <option value="Fuel & Vehicle">Fuel &amp; Vehicle</option>
            <option value="Food & Dining">Food &amp; Dining</option>
            <option value="Education">Education</option>
            <option value="Personal & Shopping">Personal &amp; Shopping</option>
          </SelectField>
        </form>
      </Modal>

      {/* Confirm Clear All Modal */}
      <Modal
        open={clearing}
        onClose={() => setClearing(false)}
        title="Clear all expenses?"
        subtitle="This resets the selected expense records to LKR 0.00 so you can start fresh for production."
        footer={
          <>
            <Button variant="ghost" onClick={() => setClearing(false)}>
              Cancel
            </Button>
            <Button
              variant="primary"
              className="bg-red-600 text-white hover:bg-red-700"
              onClick={() => void handleClearAll()}
              disabled={busy}
            >
              {busy ? 'Clearing…' : 'Yes, clear all'}
            </Button>
          </>
        }
      >
        <p className="text-sm text-body">
          You are about to remove <strong>{filtered.length}</strong> expense record(s) under{' '}
          <strong>{filter === 'ALL' ? 'all family members' : MEMBER_LABELS[filter]}</strong>.
        </p>
      </Modal>
    </AppShell>
  )
}
