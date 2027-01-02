'use client'

import { useId, useState, type ReactNode } from 'react'
import { isEveryDay, toggleAllDays, toggleDay, WEEK_DAYS } from '@/lib/deliveryDays'
import { SELLER_INPUT, SELLER_NOTE } from '@/components/farmer/SellerParts'

/* Tap an answer instead of typing it (owner, 2026-12-31). Every button is at
 * least 48px tall: these are filled in with a thumb, standing in a field. */

type Translate = (en: string, te: string) => string

/** The name of a question: bolder than in Settings, there are only a few on a slide. */
export const STEP_LABEL = 'mb-1.5 block text-[15px] font-semibold leading-snug text-gg-primary'

/** "Password · At least 6 characters" on one line: a line saved on a small phone. */
export function LabelWithNote({ label, note }: { label: string; note: string }) {
  return (
    <span className="flex flex-wrap items-baseline justify-between gap-x-3">
      <span>{label}</span>
      <span className="text-[13px] font-normal text-gg-muted">{note}</span>
    </span>
  )
}

export const chip = (on: boolean) =>
  `min-h-[48px] rounded-xl border px-1 text-[15px] leading-tight transition-colors ${on ? 'border-gg-primary bg-gg-primary font-semibold text-white' : 'border-gg-line bg-white font-medium text-gg-primary active:bg-gg-surface-low'}`

/** Mon … Sun, any number of them, and All for every day. */
export function DayChips({ days, onChange, labelledBy, L }: { days: number[]; onChange: (days: number[]) => void; labelledBy: string; L: Translate }) {
  const every = isEveryDay(days)
  return (
    <div role="group" aria-labelledby={labelledBy} className="grid grid-cols-4 gap-2">
      {WEEK_DAYS.map((d) => (
        <button key={d.n} type="button" aria-pressed={days.includes(d.n)} onClick={() => onChange(toggleDay(days, d.n))} className={chip(days.includes(d.n))}>
          {L(d.en, d.te)}
        </button>
      ))}
      <button type="button" aria-pressed={every} onClick={() => onChange(toggleAllDays(days))} className={chip(every)}>
        {L('All', 'అన్నీ')}
      </button>
    </div>
  )
}

/** One of a few numbers, or "Other" and type it. */
export function PickNumber({ label, note, value, choices, show, prefix, suffix, onChange, L }: {
  label: string
  note?: ReactNode
  /** As typed; '' = nothing picked yet. */
  value: string
  choices: readonly string[]
  show: (v: string) => string
  prefix?: string
  suffix?: string
  onChange: (v: string) => void
  L: Translate
}) {
  const id = useId()
  const [typing, setTyping] = useState(false)
  const other = typing || (value !== '' && !choices.includes(value))
  return (
    <div>
      <p id={id} className={STEP_LABEL}>{label}</p>
      <div role="group" aria-labelledby={id} className={`grid gap-2 ${choices.length > 3 ? 'grid-cols-[1.3fr_1fr_1fr_1fr_1.15fr] !gap-1.5' : 'grid-cols-4'}`}>
        {choices.map((c) => (
          <button key={c} type="button" aria-pressed={!other && value === c} onClick={() => { setTyping(false); onChange(c) }} className={chip(!other && value === c)}>
            {show(c)}
          </button>
        ))}
        <button type="button" aria-pressed={other} onClick={() => { if (!other) { setTyping(true); onChange('') } }} className={chip(other)}>
          {L('Other', 'ఇతర')}
        </button>
      </div>
      {other && (
        <div className="relative mt-2">
          {prefix && <span aria-hidden className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[16px] text-gg-muted">{prefix}</span>}
          <input
            type="text" inputMode="numeric" autoFocus={typing} aria-label={label} value={value} maxLength={5}
            onChange={(e) => { setTyping(true); onChange(e.target.value.replace(/\D/g, '').replace(/^0+(?=\d)/, '').slice(0, 5)) }}
            className={`${SELLER_INPUT} ${prefix ? '!pl-8' : ''} ${suffix ? '!pr-14' : ''}`}
          />
          {suffix && <span aria-hidden className="absolute right-3.5 top-1/2 -translate-y-1/2 text-[15px] text-gg-muted">{suffix}</span>}
        </div>
      )}
      {note && <p className={`${SELLER_NOTE} mt-1.5`}>{note}</p>}
    </div>
  )
}

/** One of a few words. Tapping the chosen one again clears it when `clearable`. */
export function PickOne<T extends string>({ choices, value, onChange, labelledBy, columns, clearable = false }: {
  choices: Array<{ key: T; label: string; note?: string }>
  value: T | ''
  onChange: (v: T | '') => void
  labelledBy: string
  /** A Tailwind grid-cols class. */
  columns: string
  clearable?: boolean
}) {
  return (
    <div role="group" aria-labelledby={labelledBy} className={`grid gap-2 ${columns}`}>
      {choices.map((c) => {
        const on = value === c.key
        return (
          <button key={c.key} type="button" aria-pressed={on} onClick={() => onChange(on && clearable ? '' : c.key)} className={`${chip(on)} ${c.note ? '!px-3 py-2 text-left' : ''}`}>
            <span className="block">{c.label}</span>
            {c.note && <span className={`mt-0.5 block text-[13px] font-normal leading-snug ${on ? 'text-white/85' : 'text-gg-muted'}`}>{c.note}</span>}
          </button>
        )
      })}
    </div>
  )
}

/** Words to tap into a text box, any number of them. */
export function PhraseChips({ phrases, has, onToggle }: { phrases: string[]; has: (p: string) => boolean; onToggle: (p: string) => void }) {
  return (
    <div className="flex flex-wrap gap-2">
      {phrases.map((p) => (
        <button key={p} type="button" aria-pressed={has(p)} onClick={() => onToggle(p)} className={`${chip(has(p))} !px-3.5`}>{p}</button>
      ))}
    </div>
  )
}
