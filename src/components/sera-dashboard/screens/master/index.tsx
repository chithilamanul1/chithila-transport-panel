'use client'

import React, { useEffect, useState } from 'react'
import { BellIcon, BrainIcon, MicIcon, SparklesIcon, Volume2Icon, WalletIcon } from 'lucide-react'

import { AppShell, Badge, Button, Card, MascotCard, PageHeader, type ScreenProps } from '../../shared/kit'

type Stats = {
  learningStats?: {
    totalLearnedExamples: number
    totalAiCalls: number
    fastPathSaves: number
    estimatedTokensSaved: number
  }
  systemStatus?: {
    openRouterConfigured: boolean
    evolutionConfigured: boolean
    brainModel: string
    transcribeModel: string
    audioModel: string
  }
}

export default function MasterSeraBot({ onNavigate }: ScreenProps) {
  const [stats, setStats] = useState<Stats | null>(null)

  useEffect(() => {
    fetch('/api/brain')
      .then((r) => (r.ok ? r.json() : null))
      .then((d) => d && setStats(d))
      .catch(() => {})
  }, [])

  const sys = stats?.systemStatus
  const learn = stats?.learningStats

  return (
    <AppShell route="/master" onNavigate={onNavigate}>
      <PageHeader
        title="Master Sera AI"
        subtitle="Live model pipeline, self-learning progress, and credit efficiency."
      />

      <div className="mb-6 grid gap-3 sm:grid-cols-3">
        <Card className="rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <BrainIcon className="size-4 text-accent" />
            <Badge tone={sys?.openRouterConfigured ? 'green' : 'red'}>
              {sys?.openRouterConfigured ? 'Active' : 'Missing key'}
            </Badge>
          </div>
          <p className="mt-3 text-sm font-semibold text-ink">AI Brain</p>
          <p className="mt-0.5 truncate text-xs text-muted">{sys?.brainModel || 'google/gemini-3.1-flash-lite'}</p>
        </Card>

        <Card className="rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <MicIcon className="size-4 text-accent" />
            <Badge tone="green">OpenRouter</Badge>
          </div>
          <p className="mt-3 text-sm font-semibold text-ink">Voice Transcribe</p>
          <p className="mt-0.5 truncate text-xs text-muted">{sys?.transcribeModel || 'google/gemini-3.5-flash'}</p>
        </Card>

        <Card className="rounded-2xl p-4">
          <div className="flex items-center justify-between">
            <Volume2Icon className="size-4 text-accent" />
            <Badge tone="green">PCM16 → WAV</Badge>
          </div>
          <p className="mt-3 text-sm font-semibold text-ink">Voice Replies (TTS)</p>
          <p className="mt-0.5 truncate text-xs text-muted">{sys?.audioModel || 'openai/gpt-audio-mini'}</p>
        </Card>
      </div>

      <Card className="mb-6 rounded-3xl p-5 sm:p-6">
        <div className="flex items-center gap-2">
          <SparklesIcon className="size-4 text-accent" />
          <h2 className="text-base font-bold text-ink">Self-Learning &amp; Credit Efficiency</h2>
        </div>
        <div className="mt-4 grid grid-cols-2 gap-4 sm:grid-cols-4">
          <div>
            <p className="text-xs text-muted">Learned patterns</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-ink">{learn?.totalLearnedExamples ?? 0}</p>
          </div>
          <div>
            <p className="text-xs text-muted">AI calls</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-ink">{learn?.totalAiCalls ?? 0}</p>
          </div>
          <div>
            <p className="text-xs text-muted">Zero-credit hits</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-success">{learn?.fastPathSaves ?? 0}</p>
          </div>
          <div>
            <p className="text-xs text-muted">Tokens saved</p>
            <p className="mt-1 text-2xl font-bold tabular-nums text-accent">
              {(learn?.estimatedTokensSaved ?? 0).toLocaleString()}
            </p>
          </div>
        </div>
      </Card>

      <MascotCard
        title="Try Sera in Sinhala, Singlish, or English"
        body='Try saying "Clear all expenses", "Remind me in 2 minutes", or "What is my HNB bank account number?" in the bar below.'
        action={
          <div className="flex flex-wrap justify-center gap-2">
            <Button icon={BellIcon} onClick={() => onNavigate?.('/reminders', { startNew: true })}>
              New reminder
            </Button>
            <Button variant="secondary" icon={WalletIcon} onClick={() => onNavigate?.('/expenses')}>
              Open expenses
            </Button>
          </div>
        }
      />
    </AppShell>
  )
}
