'use client'

import React, { useCallback, useEffect, useState } from 'react'
import {
  CoinsIcon,
  DownloadIcon,
  FileCheck2Icon,
  FileSpreadsheetIcon,
  FileTextIcon,
  PlusIcon,
  RefreshCwIcon,
  ShieldCheckIcon,
  TruckIcon,
} from 'lucide-react'

import {
  AppShell,
  Badge,
  Button,
  Card,
  Modal,
  PageHeader,
  TabPanel,
  Tabs,
  TextField,
  type ScreenProps,
} from '../../shared/kit'

type Tab = 'pos' | 'batta' | 'invoices' | 'passes'
type Props = { tab?: Tab } & ScreenProps

type AirForcePass = {
  id: string
  pass_ref?: string
  driver_name: string
  driver_id_card: string
  vehicle_number: string
  driver_phone?: string | null
  visit_date: string
  status: string
  notes?: string | null
}

type PORecord = {
  id: string
  po_number: string
  vendor?: string
  ref_no?: string
  vehicle_no?: string
  status: string
  payment_status?: string
  invoice_number?: string | null
  invoice_amount?: number | null
  documents?: Array<{ doc_type: string }>
}

type BattaRecord = {
  id: string
  driver_name: string
  trip_date: string
  vehicle_no: string
  route: string
  batta_amount: number
  advance_amount: number
  notes?: string | null
}

const TABS: { value: Tab; label: string }[] = [
  { value: 'pos', label: 'Hayleys POs' },
  { value: 'batta', label: 'Driver Batta' },
  { value: 'invoices', label: 'Invoices' },
  { value: 'passes', label: 'SLAF Passes' },
]

export default function Team({ tab: firstTab = 'pos', onNavigate }: Props) {
  const [tab, setTab] = useState<Tab>(firstTab)
  const [passes, setPasses] = useState<AirForcePass[]>([])
  const [pos, setPos] = useState<PORecord[]>([])
  const [battaLogs, setBattaLogs] = useState<BattaRecord[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)

  // New Pass Modal
  const [isPassModalOpen, setIsPassModalOpen] = useState(false)
  const [driverName, setDriverName] = useState('B. M. D. K. Bandara')
  const [driverIdCard, setDriverIdCard] = useState('')
  const [vehicleNumber, setVehicleNumber] = useState('WP PP-8993')
  const [driverPhone, setDriverPhone] = useState('')
  const [visitDate, setVisitDate] = useState(() => new Date().toISOString().slice(0, 10))
  const [passNotes, setPassNotes] = useState('Cargo Delivery to SLAF Katunayake Base')
  const [savingPass, setSavingPass] = useState(false)

  useEffect(() => {
    if (firstTab) setTab(firstTab)
  }, [firstTab])

  const loadData = useCallback(async () => {
    setLoading(true)
    setError(null)
    try {
      if (tab === 'passes') {
        const res = await fetch('/api/passes')
        if (!res.ok) throw new Error('Failed to load SLAF passes')
        const data = await res.json()
        setPasses(Array.isArray(data.passes) ? data.passes : [])
      } else if (tab === 'pos' || tab === 'invoices') {
        const res = await fetch('/api/po')
        if (!res.ok) throw new Error('Failed to load Purchase Orders')
        const data = await res.json()
        setPos(Array.isArray(data.pos) ? data.pos : [])
      } else if (tab === 'batta') {
        const res = await fetch('/api/driver-batta')
        if (!res.ok) throw new Error('Failed to load driver batta logs')
        const data = await res.json()
        setBattaLogs(Array.isArray(data.logs) ? data.logs : [])
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed loading live data')
    } finally {
      setLoading(false)
    }
  }, [tab])

  useEffect(() => {
    void loadData()
  }, [loadData])

  const handleCreatePass = async (e: React.FormEvent) => {
    e.preventDefault()
    if (!driverName.trim() || !driverIdCard.trim() || !vehicleNumber.trim()) return
    try {
      setSavingPass(true)
      const res = await fetch('/api/passes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          driverName: driverName.trim(),
          driverIdCard: driverIdCard.trim(),
          vehicleNumber: vehicleNumber.trim(),
          driverPhone: driverPhone.trim() || undefined,
          visitDate,
          notes: passNotes.trim() || undefined,
        }),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) {
        alert(data.error || 'Failed to issue pass')
        return
      }
      if (data.pass) {
        setPasses((prev) => [data.pass, ...prev])
      }
      setIsPassModalOpen(false)
    } finally {
      setSavingPass(false)
    }
  }

  const invoicedPos = pos.filter((p) => p.payment_status === 'INVOICED' || p.payment_status === 'PAID' || (p.invoice_amount || 0) > 0)
  const totalUnpaid = pos
    .filter((p) => p.payment_status === 'INVOICED')
    .reduce((sum, p) => sum + (Number(p.invoice_amount) || 0), 0)
  const totalPaid = pos
    .filter((p) => p.payment_status === 'PAID')
    .reduce((sum, p) => sum + (Number(p.invoice_amount) || 0), 0)

  return (
    <AppShell route={tab === 'passes' ? '/passes' : '/team'} onNavigate={onNavigate} width="wide">
      <PageHeader
        title={tab === 'passes' ? 'Air Force Katunayake SLAF Day Passes' : 'Team & Logistics Operations'}
        subtitle="Live fleet records, Hayleys POs, driver batta, invoices, and gate clearances."
        action={
          <div className="flex gap-2">
            <Button variant="secondary" icon={RefreshCwIcon} onClick={() => void loadData()}>
              Refresh
            </Button>
            {tab === 'passes' ? (
              <Button icon={PlusIcon} onClick={() => setIsPassModalOpen(true)}>
                Issue new pass
              </Button>
            ) : (
              <Button icon={TruckIcon} onClick={() => onNavigate?.('/timetable')}>
                Ammi&apos;s routine
              </Button>
            )}
          </div>
        }
      />

      <Tabs label="Team section" options={TABS} value={tab} onChange={(v) => setTab(v as Tab)} className="mb-6" />

      {error && (
        <div className="mb-4 rounded-2xl border border-red-300 bg-red-50 px-4 py-3 text-sm text-red-700">
          {error}
        </div>
      )}

      <TabPanel tab={tab}>
        {tab === 'passes' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-ink">Gate Security Passes ({passes.length})</span>
              <Button size="sm" icon={PlusIcon} onClick={() => setIsPassModalOpen(true)}>
                New SLAF Pass
              </Button>
            </div>

            {loading ? (
              <Card className="p-8 text-center text-sm text-muted">Loading SLAF passes…</Card>
            ) : passes.length === 0 ? (
              <Card className="p-8 text-center">
                <ShieldCheckIcon className="mx-auto size-10 text-emerald-600" />
                <h3 className="mt-3 text-base font-semibold text-ink">No Gate Passes Issued</h3>
                <p className="mt-1 text-sm text-body">
                  Issue an official SLAF Air Force Day Pass for your driver and vehicle.
                </p>
              </Card>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {passes.map((p) => (
                  <Card key={p.id} className="p-4">
                    <div className="flex items-start justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="grid size-8 place-items-center rounded-lg bg-emerald-100 text-emerald-800">
                          <ShieldCheckIcon className="size-4" />
                        </span>
                        <div>
                          <span className="block text-sm font-semibold text-ink">
                            {p.pass_ref || p.id.slice(0, 8)}
                          </span>
                          <span className="block text-xs text-muted">{p.visit_date}</span>
                        </div>
                      </div>
                      <Badge tone={p.status === 'EMAILED' || p.status === 'APPROVED' ? 'green' : 'amber'}>
                        {p.status}
                      </Badge>
                    </div>
                    <div className="mt-3 space-y-1 border-t border-line pt-2 text-xs text-body">
                      <div className="flex justify-between">
                        <span className="text-muted">Driver:</span>
                        <span className="font-medium text-ink">
                          {p.driver_name} ({p.driver_id_card})
                        </span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted">Vehicle:</span>
                        <span className="font-medium text-ink">{p.vehicle_number}</span>
                      </div>
                      {p.notes && <div className="pt-1 italic text-muted">{p.notes}</div>}
                    </div>
                    <div className="mt-3 flex justify-end border-t border-line pt-2">
                      <a
                        href={`/api/passes/${p.id}/download`}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1.5 rounded-lg border border-line bg-surface px-2.5 py-1 text-xs font-medium text-ink hover:bg-field"
                      >
                        <DownloadIcon className="size-3" /> Download PDF
                      </a>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'pos' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-ink">Purchase Orders &amp; Dispatch Files</span>
              <span className="text-xs text-muted">{pos.length} orders tracked</span>
            </div>

            {loading ? (
              <Card className="p-8 text-center text-sm text-muted">Loading live Purchase Orders…</Card>
            ) : pos.length === 0 ? (
              <Card className="p-8 text-center">
                <FileSpreadsheetIcon className="mx-auto size-10 text-brand" />
                <h3 className="mt-3 text-base font-semibold text-ink">No POs Found</h3>
                <p className="mt-1 text-sm text-body">
                  Sync emails or add a PO from the Classic PO &amp; Transport View.
                </p>
              </Card>
            ) : (
              <div className="space-y-2">
                {pos.slice(0, 50).map((po) => (
                  <Card key={po.id} className="flex flex-wrap items-center justify-between gap-4 p-4">
                    <div className="flex items-center gap-3">
                      <div className="grid size-9 place-items-center rounded-xl bg-brand-soft text-accent">
                        <FileTextIcon className="size-5" />
                      </div>
                      <div>
                        <span className="block text-sm font-semibold text-ink">
                          PO {po.po_number} {po.ref_no ? `• ${po.ref_no}` : ''}
                        </span>
                        <span className="block text-xs text-muted">
                          {po.vendor || 'Hayleys'} • {po.vehicle_no || 'No vehicle'} • {po.documents?.length || 0} doc(s)
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      {po.invoice_amount ? (
                        <span className="text-sm font-semibold tabular-nums text-ink">
                          LKR {Number(po.invoice_amount).toLocaleString()}
                        </span>
                      ) : null}
                      <Badge tone={po.status === 'SUBMITTED' ? 'green' : 'amber'}>{po.status}</Badge>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'batta' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-ink">Driver Trip Allowances &amp; Batta</span>
              <span className="text-xs text-muted">{battaLogs.length} record(s)</span>
            </div>

            {loading ? (
              <Card className="p-8 text-center text-sm text-muted">Loading driver batta logs…</Card>
            ) : battaLogs.length === 0 ? (
              <Card className="p-8 text-center">
                <CoinsIcon className="mx-auto size-10 text-amber-500" />
                <h3 className="mt-3 text-base font-semibold text-ink">No Batta Logs Yet</h3>
                <p className="mt-1 text-sm text-body">Driver trip allowances and advances will appear here.</p>
              </Card>
            ) : (
              <div className="space-y-2">
                {battaLogs.map((log) => (
                  <Card key={log.id} className="flex items-center justify-between gap-3 p-4">
                    <div>
                      <span className="block text-sm font-semibold text-ink">
                        {log.driver_name} • {log.vehicle_no}
                      </span>
                      <span className="block text-xs text-muted">
                        {log.trip_date} • {log.route || log.notes || 'Trip batta'}
                      </span>
                    </div>
                    <div className="text-right">
                      <span className="block text-sm font-bold tabular-nums text-success">
                        LKR {Number(log.batta_amount || 0).toLocaleString()}
                      </span>
                      {log.advance_amount > 0 && (
                        <span className="block text-[11px] tabular-nums text-muted">
                          Adv: LKR {Number(log.advance_amount).toLocaleString()}
                        </span>
                      )}
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'invoices' && (
          <div className="space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <Card className="p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted">Unpaid (Invoiced)</span>
                  <FileCheck2Icon className="size-4 text-accent" />
                </div>
                <div className="mt-3 text-2xl font-bold tabular-nums text-ink">
                  LKR {totalUnpaid.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </div>
                <div className="mt-1 text-xs text-muted">
                  {pos.filter((p) => p.payment_status === 'INVOICED').length} invoice(s) awaiting payment
                </div>
              </Card>

              <Card className="p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted">Paid / Settled</span>
                  <CoinsIcon className="size-4 text-success" />
                </div>
                <div className="mt-3 text-2xl font-bold tabular-nums text-success">
                  LKR {totalPaid.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                </div>
                <div className="mt-1 text-xs text-muted">
                  {pos.filter((p) => p.payment_status === 'PAID').length} invoice(s) settled
                </div>
              </Card>
            </div>

            {invoicedPos.length > 0 && (
              <div className="space-y-2">
                {invoicedPos.slice(0, 30).map((po) => (
                  <Card key={po.id} className="flex flex-wrap items-center justify-between gap-3 p-4">
                    <div>
                      <span className="block text-sm font-semibold text-ink">
                        {po.invoice_number || `PO ${po.po_number}`}
                      </span>
                      <span className="block text-xs text-muted">
                        {po.vendor || 'Hayleys'} • PO {po.po_number} • {po.vehicle_no || '—'}
                      </span>
                    </div>
                    <div className="flex items-center gap-3">
                      <span className="text-sm font-bold tabular-nums text-ink">
                        LKR {Number(po.invoice_amount || 0).toLocaleString()}
                      </span>
                      <Badge tone={po.payment_status === 'PAID' ? 'green' : 'amber'}>
                        {po.payment_status || 'INVOICED'}
                      </Badge>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}
      </TabPanel>

      <Modal
        open={isPassModalOpen}
        onClose={() => setIsPassModalOpen(false)}
        title="Issue Air Force SLAF Day Pass"
        subtitle="Security pass for Katunayake Air Force Base"
        footer={
          <>
            <Button variant="ghost" onClick={() => setIsPassModalOpen(false)}>
              Cancel
            </Button>
            <Button onClick={handleCreatePass} disabled={savingPass}>
              {savingPass ? 'Issuing…' : 'Issue Pass'}
            </Button>
          </>
        }
      >
        <form onSubmit={handleCreatePass} className="space-y-4">
          <TextField label="Driver Full Name" value={driverName} onChange={(e) => setDriverName(e.target.value)} required />
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              label="Driver NIC / ID Card"
              value={driverIdCard}
              onChange={(e) => setDriverIdCard(e.target.value)}
              placeholder="e.g. 870920326V"
              required
            />
            <TextField
              label="Vehicle Registration No."
              value={vehicleNumber}
              onChange={(e) => setVehicleNumber(e.target.value)}
              required
            />
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField label="Driver Phone (optional)" value={driverPhone} onChange={(e) => setDriverPhone(e.target.value)} />
            <TextField label="Date of Visit" type="date" value={visitDate} onChange={(e) => setVisitDate(e.target.value)} required />
          </div>
          <TextField label="Purpose / Notes" value={passNotes} onChange={(e) => setPassNotes(e.target.value)} />
        </form>
      </Modal>
    </AppShell>
  )
}
