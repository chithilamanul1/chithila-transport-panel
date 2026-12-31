import React from 'react'
import { twMerge } from 'tailwind-merge'

/** A labelled input. Takes everything an <input> does. */
export function TextField({ label, className, ...rest }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className={twMerge('block', className)}>
      <span className={LABEL}>{label}</span>
      <input {...rest} className={CONTROL} />
    </label>
  )
}

/** A labelled select. Pass <option>s as children. */
export function SelectField({ label, className, ...rest }: { label: string } & React.SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <label className={twMerge('block', className)}>
      <span className={LABEL}>{label}</span>
      <select {...rest} className={CONTROL} />
    </label>
  )
}

const LABEL = 'mb-1.5 block text-sm font-medium text-body'
const CONTROL =
  'h-11 w-full min-w-0 rounded-xl border border-slate-200 bg-surface px-3.5 text-base text-ink placeholder:text-muted sm:text-sm'
