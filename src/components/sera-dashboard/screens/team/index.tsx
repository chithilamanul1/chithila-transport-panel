'use client'

import React, { useEffect, useState } from 'react'
import {
  CoinsIcon,
  DownloadIcon,
  FileCheck2Icon,
  FileSpreadsheetIcon,
  FileTextIcon,
  PlusIcon,
  ShieldCheckIcon,
  TruckIcon,
  UsersIcon,
} from 'lucide-react'

import {
  AppShell,
  Badge,
  BOT_NAME,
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
type Props = Partial<Omit<typeof args, 'tab'>> & { tab?: Tab } & ScreenProps

type AirForcePass = {
  id: string
  pass_number: string
  driver_name: string
  driver_id_card: string
  vehicle_number: string
  driver_phone?: string
  visit_date: string
  status: string
  notes?: string
}

type PORecord = {
  id: string
  po_number: string
  vendor_name?: string
  status: string
  total_amount?: number
  currency?: string
  documents?: Array<{ doc_type: string }>
}

type BattaRecord = {
  id: string
  driver_name?: string
  date: string
  amount: number
  trip_hire_id?: string
  notes?: string
}

export default function Team(props: Props) {
  const { title = 'Team & Logistics Operations', tab: firstTab = 'pos', onNavigate } = { ...args, ...props }
  const [tab, setTab] = useState<Tab>(firstTab as Tab)

  // Data states
  const [passes, setPasses] = useState<AirForcePass[]>([])
  const [pos, setPos] = useState<PORecord[]>([])
  const [battaLogs, setBattaLogs] = useState<BattaRecord[]>([])
  const [loading, setLoading] = useState(false)

  // New Pass Modal
  const [isPassModalOpen, setIsPassModalOpen] = useState(false)
  const [driverName, setDriverName] = useState('Bandara')
  const [driverIdCard, setDriverIdCard] = useState('781293405V')
  const [vehicleNumber, setVehicleNumber] = useState('WP PP-8993')
  const [visitDate, setVisitDate] = useState('2026-12-31')
  const [passNotes, setPassNotes] = useState('Cargo Delivery to SLAF Katunayake Base')

  useEffect(() => {
    if (props.tab) setTab(props.tab)
  }, [props.tab])

  useEffect(() => {
    async function loadData() {
      setLoading(true)
      try {
        if (tab === 'passes') {
          const res = await fetch('/api/passes')
          if (res.ok) {
            const data = await res.json()
            if (data.passes) setPasses(data.passes)
          }
        } else if (tab === 'pos' || tab === 'invoices') {
          const res = await fetch('/api/po')
          if (res.ok) {
            const data = await res.json()
            if (data.requests) setPos(data.requests)
          }
        } else if (tab === 'batta') {
          const res = await fetch('/api/driver-batta')
          if (res.ok) {
            const data = await res.json()
            if (data.logs) setBattaLogs(data.logs)
          }
        }
      } catch (err) {
        console.warn('Failed loading tab data:', err)
      } finally {
        setLoading(false)
      }
    }
    loadData()
  }, [tab])

  const handleCreatePass = async (e: React.FormEvent) => {
    e.preventDefault()
    try {
      const res = await fetch('/api/passes', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          driverName,
          driverIdCard,
          vehicleNumber,
          visitDate,
          notes: passNotes,
        }),
      })
      if (res.ok) {
        const data = await res.json()
        if (data.pass) {
          setPasses((prev) => [data.pass, ...prev])
        }
        setIsPassModalOpen(false)
      }
    } catch (err) {
      console.warn('Failed creating pass:', err)
    }
  }

  return (
    <AppShell route={tab === 'passes' ? '/passes' : '/team'} onNavigate={onNavigate} width="wide">
      <PageHeader
        title={tab === 'passes' ? 'Air Force Katunayake SLAF Day Passes' : title}
        subtitle="Manage lorry logistics, driver operations, commercial documentation, and security clearances."
        action={
          tab === 'passes' ? (
            <Button icon={PlusIcon} onClick={() => setIsPassModalOpen(true)}>
              Issue new pass
            </Button>
          ) : (
            <Button icon={TruckIcon} onClick={() => onNavigate?.('/timetable')}>
              View Ammi&apos;s routine
            </Button>
          )
        }
      />

      <Tabs label="Team section" options={TABS} value={tab} onChange={(v) => setTab(v as Tab)} className="mb-6" />

      <TabPanel tab={tab}>
        {/* SLAF PASSES TAB */}
        {tab === 'passes' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-ink">Recent Gate Security Passes</span>
              <Button size="sm" icon={PlusIcon} onClick={() => setIsPassModalOpen(true)}>
                New SLAF Pass
              </Button>
            </div>

            {passes.length === 0 ? (
              <Card className="p-8 text-center">
                <ShieldCheckIcon className="mx-auto size-10 text-emerald-600" />
                <h3 className="mt-3 text-base font-semibold text-ink">No Gate Passes Issued</h3>
                <p className="mt-1 text-sm text-body">
                  Issue an official SLAF Air Force Day Pass for Lorry WP PP-8993 and Bandara.
                </p>
                <div className="mt-4">
                  <Button size="sm" icon={PlusIcon} onClick={() => setIsPassModalOpen(true)}>
                    Create First Pass
                  </Button>
                </div>
              </Card>
            ) : (
              <div className="grid gap-3 sm:grid-cols-2">
                {passes.map((p) => (
                  <Card key={p.id} className="p-4">
                    <div className="flex items-start justify-between">
                      <div className="flex items-center gap-2">
                        <span className="grid size-8 place-items-center rounded-lg bg-emerald-100 text-emerald-800">
                          <ShieldCheckIcon className="size-4" />
                        </span>
                        <div>
                          <span className="block text-sm font-semibold text-ink">Pass #{p.pass_number || p.id.slice(0, 8)}</span>
                          <span className="block text-xs text-muted">{p.visit_date}</span>
                        </div>
                      </div>
                      <Badge tone={p.status === 'APPROVED' ? 'green' : 'amber'}>
                        {p.status || 'ACTIVE'}
                      </Badge>
                    </div>

                    <div className="mt-3 border-t border-line pt-2 text-xs text-body space-y-1">
                      <div className="flex justify-between">
                        <span className="text-muted">Driver:</span>
                        <span className="font-medium text-ink">{p.driver_name} ({p.driver_id_card})</span>
                      </div>
                      <div className="flex justify-between">
                        <span className="text-muted">Vehicle:</span>
                        <span className="font-medium text-ink">{p.vehicle_number}</span>
                      </div>
                      {p.notes && (
                        <div className="text-muted italic pt-1">{p.notes}</div>
                      )}
                    </div>

                    <div className="mt-3 flex justify-end gap-2 border-t border-line pt-2">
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

        {/* HAYLEYS POS TAB */}
        {tab === 'pos' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-ink">Hayleys Purchase Orders & Dispatch Files</span>
              <span className="text-xs text-muted">{pos.length} orders tracked</span>
            </div>

            {pos.length === 0 ? (
              <Card className="p-8 text-center">
                <FileSpreadsheetIcon className="mx-auto size-10 text-brand" />
                <h3 className="mt-3 text-base font-semibold text-ink">No Hayleys POs Loaded</h3>
                <p className="mt-1 text-sm text-body">
                  Sync with Hayleys or create a dispatch package.
                </p>
              </Card>
            ) : (
              <div className="space-y-2">
                {pos.map((po) => (
                  <Card key={po.id} className="flex flex-wrap items-center justify-between gap-4 p-4">
                    <div className="flex items-center gap-3">
                      <div className="grid size-9 place-items-center rounded-xl bg-brand-soft text-accent">
                        <FileTextIcon className="size-5" />
                      </div>
                      <div>
                        <span className="block text-sm font-semibold text-ink">{po.po_number}</span>
                        <span className="block text-xs text-muted">
                          {po.vendor_name || 'Hayleys Advantis'} • {po.documents?.length || 0} documents staged
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-3">
                      {po.total_amount ? (
                        <span className="text-sm font-semibold tabular-nums text-ink">
                          LKR {po.total_amount.toLocaleString()}
                        </span>
                      ) : null}
                      <Badge tone={po.status === 'SUBMITTED' ? 'green' : 'amber'}>
                        {po.status}
                      </Badge>
                    </div>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}

        {/* DRIVER BATTA TAB */}
        {tab === 'batta' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-ink">Driver Bandara Trip Allowances & Batta</span>
              <span className="text-xs text-muted">Vehicle WP PP-8993</span>
            </div>

            {battaLogs.length === 0 ? (
              <Card className="p-8 text-center">
                <CoinsIcon className="mx-auto size-10 text-amber-500" />
                <h3 className="mt-3 text-base font-semibold text-ink">No Batta Logs for This Period</h3>
                <p className="mt-1 text-sm text-body">
                  Driver Bandara&apos;s daily trip allowances and meal expenses will show here.
                </p>
              </Card>
            ) : (
              <div className="space-y-2">
                {battaLogs.map((log) => (
                  <Card key={log.id} className="flex items-center justify-between p-4">
                    <div>
                      <span className="block text-sm font-semibold text-ink">{log.driver_name || 'Bandara'}</span>
                      <span className="block text-xs text-muted">{log.date} • {log.notes || 'Trip batta'}</span>
                    </div>
                    <span className="text-sm font-bold tabular-nums text-emerald-700">
                      LKR {log.amount.toLocaleString()}
                    </span>
                  </Card>
                ))}
              </div>
            )}
          </div>
        )}

        {/* INVOICES TAB */}
        {tab === 'invoices' && (
          <div className="space-y-4">
            <div className="flex items-center justify-between">
              <span className="text-sm font-semibold text-ink">Commercial Invoices & Billing</span>
              <span className="text-xs text-muted">HNB Seeduwa Account</span>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <Card className="p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted">Active Invoices</span>
                  <FileCheck2Icon className="size-4 text-brand" />
                </div>
                <div className="mt-3 text-2xl font-bold tabular-nums text-ink">LKR 45,000</div>
                <div className="mt-1 text-xs text-muted">Invoice #24 for Hayleys Advantis</div>
              </Card>

              <Card className="p-5">
                <div className="flex items-center justify-between">
                  <span className="text-xs font-semibold uppercase tracking-wider text-muted">Settled (Dec)</span>
                  <CoinsIcon className="size-4 text-emerald-600" />
                </div>
                <div className="mt-3 text-2xl font-bold tabular-nums text-emerald-600">LKR 180,000</div>
                <div className="mt-1 text-xs text-muted">3 PO payments received via HNB Seeduwa</div>
              </Card>
            </div>
          </div>
        )}
      </TabPanel>

      {/* New Pass Modal */}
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
            <Button onClick={handleCreatePass}>Issue Pass</Button>
          </>
        }
      >
        <form onSubmit={handleCreatePass} className="space-y-4">
          <TextField
            label="Driver Full Name"
            value={driverName}
            onChange={(e) => setDriverName(e.target.value)}
            required
          />
          <div className="grid gap-3 sm:grid-cols-2">
            <TextField
              label="Driver NIC / ID Card"
              value={driverIdCard}
              onChange={(e) => setDriverIdCard(e.target.value)}
              required
            />
            <TextField
              label="Vehicle Registration No."
              value={vehicleNumber}
              onChange={(e) => setVehicleNumber(e.target.value)}
              required
            />
          </div>
          <TextField
            label="Date of Visit"
            type="date"
            value={visitDate}
            onChange={(e) => setVisitDate(e.target.value)}
            required
          />
          <TextField
            label="Purpose / Notes"
            value={passNotes}
            onChange={(e) => setPassNotes(e.target.value)}
            placeholder="Cargo delivery, Base entrance, etc."
          />
        </form>
      </Modal>
    </AppShell>
  )
}

export const args = {
  title: 'Team & Logistics Operations',
  tab: 'pos',
}

export const argTypes = {
  title: { control: 'text' },
  tab: { control: 'select', options: ['pos', 'batta', 'invoices', 'passes'] },
}

const TABS: { value: Tab; label: string }[] = [
  { value: 'pos', label: 'Hayleys POs' },
  { value: 'batta', label: 'Driver Batta' },
  { value: 'invoices', label: 'Invoices' },
  { value: 'passes', label: 'SLAF Passes' },
]
