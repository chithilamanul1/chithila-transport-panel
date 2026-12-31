import React, { useEffect, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { CheckCheckIcon, PlusIcon } from 'lucide-react'

import {
  AppShell,
  Badge,
  BOT_NAME,
  Button,
  Mascot,
  MascotCard,
  PageHeader,
  TabPanel,
  Tabs,
  type ScreenProps,
} from '../../shared/kit'

import { PrintSheet } from './components/PrintSheet'
import { PLANS, type PlanName } from './components/schedule'
import { SendModal } from './components/SendModal'
import { TimetableGrid } from './components/TimetableGrid'

type Props = Partial<typeof args> & ScreenProps

export default function Timetable(props: Props) {
  const { title, profile: startProfile, state, onNavigate } = { ...args, ...props }
  const [profile, setProfile] = useState(startProfile)
  const [planName, setPlanName] = useState<PlanName>(state === 'rebalanced' ? 'balanced' : 'original')
  const [explaining, setExplaining] = useState(state === 'rebalanced')
  const [open, setOpen] = useState<'send' | 'print' | null>(overlayFor(state))
  const [sentPlan, setSentPlan] = useState<PlanName | null>(null)
  const [sending, setSending] = useState(false)

  // Follows the screen's own controls when they change.
  useEffect(() => {
    setProfile(startProfile)
    setPlanName(state === 'rebalanced' ? 'balanced' : 'original')
    setExplaining(state === 'rebalanced')
    setOpen(overlayFor(state))
  }, [startProfile, state])

  const plan = PLANS[planName]
  const sent = sentPlan === planName

  const handleSendWhatsApp = async () => {
    try {
      setSending(true)
      const res = await fetch('/api/brain', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'SEND_TIMETABLE_WHATSAPP',
          targetPhone: '0774139621',
          plan: plan,
          personName: 'අම්මා',
        }),
      })
      if (!res.ok) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || 'Failed to dispatch timetable')
      }
      setSentPlan(planName)
    } catch (err: unknown) {
      console.error(err)
      alert(err instanceof Error ? err.message : 'Failed to send timetable over WhatsApp')
    } finally {
      setSending(false)
    }
  }

  return (
    <AppShell route="/timetable" onNavigate={onNavigate} width="wide">
      <PageHeader title={title} />

      <div className="mb-6 flex flex-wrap items-center justify-between gap-x-6 gap-y-4">
        <Tabs
          label="Whose timetable"
          options={[
            { value: 'ammi', label: '👩 Ammi - 0774139621' },
            { value: 'chithila', label: '👨 Chithila' },
          ]}
          value={profile}
          onChange={setProfile}
        />
        {profile === 'ammi' && (
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <Button variant="success" icon={PlusIcon} onClick={() => setOpen('send')} className="w-full sm:w-auto">
              Send to WhatsApp
            </Button>
            <Button
              variant="soft"
              className="flex-1 sm:flex-none"
              onClick={() => {
                setPlanName('balanced')
                setExplaining(true)
              }}
            >
              ✨ AI Re-Balance
            </Button>
            <Button variant="secondary" className="flex-1 sm:flex-none" onClick={() => setOpen('print')}>
              🖨️ Print View
            </Button>
          </div>
        )}
      </div>

      <TabPanel tab={profile}>
        {profile === 'ammi' ? (
          <>
            <div aria-live="polite">
              <AnimatePresence initial={false}>
                {explaining && (
                  <motion.div
                    initial={{ opacity: 0, y: -6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -6 }}
                    transition={{ duration: 0.2, ease: [0.23, 1, 0.32, 1] }}
                    className="mb-5 flex flex-wrap items-center gap-x-4 gap-y-3 rounded-2xl bg-tint p-4"
                  >
                    <Mascot decorative className="w-11" />
                    <div className="min-w-0 flex-1 basis-52">
                      <p className="text-sm font-semibold text-ink">
                        {BOT_NAME} gave lunch and rest 30 more minutes
                      </p>
                      <p className="mt-0.5 text-sm leading-relaxed text-body">
                        Sewing and business work now ends at 12:30 PM. Nothing else moves.
                      </p>
                    </div>
                    <div className="flex gap-2">
                      <Button
                        variant="ghost"
                        onClick={() => {
                          setPlanName('original')
                          setExplaining(false)
                        }}
                      >
                        Undo
                      </Button>
                      <Button
                        onClick={async () => {
                          setExplaining(false)
                          try {
                            await fetch('/api/brain', {
                              method: 'POST',
                              headers: { 'Content-Type': 'application/json' },
                              body: JSON.stringify({
                                action: 'SAVE_TIMETABLE',
                                timetable: {
                                  person_name: 'අම්මා',
                                  phone: '0774139621',
                                  title: 'Daily Routine (AI Balanced)',
                                  days_range: 'MON_TO_FRI',
                                  is_active: true,
                                  slots: plan.map((b, idx) => ({
                                    id: b.id || `slot-${idx}`,
                                    startTime: b.start,
                                    endTime: b.end,
                                    timeLabel: `${b.start} – ${b.end}`,
                                    activity: b.text,
                                    category: 'REST',
                                    days: ['MON', 'TUE', 'WED', 'THU', 'FRI'],
                                  })),
                                },
                              }),
                            })
                          } catch (err) {
                            console.warn('Failed saving balanced timetable:', err)
                          }
                        }}
                      >
                        Keep it
                      </Button>
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>
              {sent && (
                <Badge tone="green" icon={CheckCheckIcon} className="mb-4">
                  Sent to Ammi on WhatsApp
                </Badge>
              )}
            </div>
            <TimetableGrid plan={plan} showChanges={explaining} />
          </>
        ) : (
          <MascotCard
            title="No timetable for Chithila yet"
            body={`Tell ${BOT_NAME} about your week in the bar below when you're ready to plan it.`}
          />
        )}
      </TabPanel>

      <SendModal
        open={open === 'send'}
        plan={plan}
        sent={sent}
        sending={sending}
        onSend={handleSendWhatsApp}
        onClose={() => setOpen(null)}
      />
      {open === 'print' && <PrintSheet plan={plan} onClose={() => setOpen(null)} />}
    </AppShell>
  )
}

export const args = {
  title: 'Daily Routine & School-Style Timetable',
  profile: 'ammi',
  state: 'default',
}

export const argTypes = {
  title: { control: 'text' },
  profile: { control: 'radio', options: ['ammi', 'chithila'] },
  state: { control: 'select', options: ['default', 'rebalanced', 'whatsapp preview', 'print view'] },
}

function overlayFor(state: string) {
  if (state === 'whatsapp preview') return 'send'
  if (state === 'print view') return 'print'
  return null
}
