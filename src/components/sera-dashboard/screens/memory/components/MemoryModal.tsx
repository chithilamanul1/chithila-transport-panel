import React, { useState } from 'react'
import { PencilIcon, UploadIcon } from 'lucide-react'
import { twMerge } from 'tailwind-merge'

import { BOT_NAME, Button, Modal, SelectField, TextField } from '../../../shared/kit'

import { KINDS, TODAY, TOPICS, savedLabel, type Kind, type Memory } from './memories'

export type MemoryDialog = { mode: 'new'; kind?: Kind; title?: string } | { mode: 'view' | 'edit'; id: string }

type Props = {
  dialog: MemoryDialog | null
  item?: Memory
  onDialog: (dialog: MemoryDialog | null) => void
  onSave: (item: Memory) => void
  onForget: (item: Memory) => void
}

/** One dialog for reading, editing and saving, so moving between them never stacks two. */
export function MemoryModal({ dialog, item, onDialog, onSave, onForget }: Props) {
  const close = () => onDialog(null)
  const viewing = dialog?.mode === 'view' && item
  const kind = item && KINDS.find(({ value }) => value === item.kind)

  return (
    <Modal
      open={dialog !== null}
      onClose={close}
      title={viewing ? item.title : dialog?.mode === 'edit' ? 'Edit this memory' : 'Save something'}
      subtitle={
        viewing
          ? `${kind?.name} · ${item.topic} · ${savedLabel(item.savedOn)}`
          : dialog?.mode === 'edit'
            ? undefined
            : `${BOT_NAME} will find it later from any word you remember.`
      }
      footer={
        viewing ? (
          <>
            <Button variant="ghost" className="mr-auto text-danger hover:text-danger" onClick={() => onForget(item)}>
              Forget this
            </Button>
            <Button variant="secondary" icon={PencilIcon} onClick={() => onDialog({ mode: 'edit', id: item.id })}>
              Edit
            </Button>
          </>
        ) : (
          <>
            <Button variant="ghost" onClick={close}>
              Cancel
            </Button>
            <Button type="submit" form={FORM_ID}>
              Save
            </Button>
          </>
        )
      }
    >
      {viewing ? (
        <Details item={item} />
      ) : (
        <MemoryForm
          item={item}
          startKind={dialog?.mode === 'new' ? dialog.kind : undefined}
          startTitle={dialog?.mode === 'new' ? dialog.title : undefined}
          onSave={onSave}
        />
      )}
    </Modal>
  )
}

const FORM_ID = 'memory-form'

function Details({ item }: { item: Memory }) {
  const awaitsFile = !item.file && (item.kind === 'photo' || item.kind === 'document')
  return (
    <>
      {item.body && <p className="text-[15px] leading-relaxed wrap-anywhere whitespace-pre-wrap text-body">{item.body}</p>}
      {item.url && (
        <a
          href={item.url}
          target="_blank"
          rel="noreferrer"
          className="block text-sm font-medium wrap-anywhere text-accent underline underline-offset-4"
        >
          {item.url}
        </a>
      )}
      {item.file && item.kind === 'photo' && (
        <img src={item.file.url} alt={item.title} className="max-h-80 w-full rounded-2xl bg-field object-contain" />
      )}
      {item.file && item.kind === 'document' && (
        <a
          href={item.file.url}
          download={item.file.name}
          className="block text-sm font-medium wrap-anywhere text-accent underline underline-offset-4"
        >
          {item.file.name}
        </a>
      )}
      {awaitsFile && (
        <p className="rounded-2xl bg-field px-4 py-3 text-sm text-body">
          No {item.kind} attached yet. Choose Edit to add one.
        </p>
      )}
      {!item.body && !item.url && !item.file && !awaitsFile && (
        <p className="text-sm text-muted">No details added.</p>
      )}
    </>
  )
}

type FormProps = { item?: Memory; startKind?: Kind; startTitle?: string; onSave: (item: Memory) => void }

function MemoryForm({ item, startKind, startTitle, onSave }: FormProps) {
  const [kind, setKind] = useState<Kind>(item?.kind ?? startKind ?? 'note')
  const [title, setTitle] = useState(item?.title ?? startTitle ?? '')
  const [body, setBody] = useState(item?.body ?? '')
  const [url, setUrl] = useState(item?.url ?? '')
  const [topic, setTopic] = useState(item?.topic ?? TOPICS[0])
  const [file, setFile] = useState(item?.file)
  const takesFile = kind === 'photo' || kind === 'document'

  const submit = (e: React.FormEvent) => {
    e.preventDefault()
    if (!title.trim()) return
    onSave({
      id: item?.id ?? `memory-${Date.now()}`,
      savedOn: item?.savedOn ?? TODAY,
      favourite: item?.favourite ?? false,
      keywords: item?.keywords,
      keep: item?.keep,
      kind,
      title: title.trim(),
      body: body.trim(),
      topic,
      url: kind === 'link' ? url : undefined,
      file: takesFile ? file : undefined,
    })
  }

  return (
    <form id={FORM_ID} onSubmit={submit} className="space-y-4">
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium text-body">What is it?</legend>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
          {KINDS.map(({ value, name, icon: Icon }) => (
            <label
              key={value}
              className={twMerge(
                'flex h-10 cursor-pointer items-center justify-center gap-1.5 rounded-xl border text-sm font-medium transition-colors duration-150 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 has-focus-visible:outline-brand',
                value === kind
                  ? 'border-brand bg-brand-soft text-accent'
                  : 'border-line text-body hover:border-slate-300'
              )}
            >
              <input
                type="radio"
                name="kind"
                checked={value === kind}
                onChange={() => {
                  setKind(value)
                  setFile(undefined)
                }}
                className="sr-only"
              />
              <Icon className="size-4" />
              {name}
            </label>
          ))}
        </div>
      </fieldset>
      <TextField
        label="Name"
        required
        pattern=".*\S.*"
        autoFocus={Boolean(item)}
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Spare key for the lorry"
      />
      {kind === 'link' && (
        <TextField
          label="Link"
          type="url"
          required
          value={url}
          onChange={(e) => setUrl(e.target.value)}
          placeholder="https://"
        />
      )}
      {takesFile && (
        <label className="relative flex min-h-14 cursor-pointer items-center gap-3 rounded-xl border border-dashed border-slate-300 px-4 py-3 text-sm text-body hover:bg-field has-focus-visible:outline-2 has-focus-visible:outline-brand">
          <UploadIcon className="size-4 shrink-0 text-muted" />
          <span className="min-w-0 wrap-anywhere">{file ? file.name : `Choose a ${kind}`}</span>
          <input
            key={kind}
            type="file"
            accept={kind === 'photo' ? 'image/*' : undefined}
            onChange={(e) => {
              const picked = e.target.files?.[0]
              if (picked) setFile({ name: picked.name, url: URL.createObjectURL(picked) })
            }}
            className="sr-only"
          />
        </label>
      )}
      <label className="block">
        <span className="mb-1.5 block text-sm font-medium text-body">Details (optional)</span>
        <textarea
          rows={3}
          value={body}
          onChange={(e) => setBody(e.target.value)}
          className="block w-full resize-y rounded-xl border border-slate-200 bg-surface px-3.5 py-2.5 text-base text-ink sm:text-sm"
        />
      </label>
      <SelectField label="Topic" value={topic} onChange={(e) => setTopic(e.target.value)}>
        {TOPICS.map((name) => (
          <option key={name}>{name}</option>
        ))}
      </SelectField>
    </form>
  )
}
