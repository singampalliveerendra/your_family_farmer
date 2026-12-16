'use client'

import { useState, type ReactNode } from 'react'
import { PRODUCE_CATALOG, catalogLabelTe, searchCatalog, type CatalogItem } from '@/lib/produceCatalog'
import { WIZARD_STEP_TITLE, wizardPosition, type WizardStep } from '@/lib/produceWizard'

/* The pieces of the Add-produce screens (src/lib/produceWizard.ts): the
 * progress bar, the picture grid, the optional "+ Add" cards, the Check
 * screen's rows and the Back / Next bar. Shared so the moderator's form can
 * use the same screens. */

type Translate = (en: string, te: string) => string

/** "Step 3 of 8" + the screen's question, with a thin bar. */
export function WizardProgress({ steps, at, L }: { steps: WizardStep[]; at: WizardStep; L: Translate }) {
  const { n, of } = wizardPosition(steps, at)
  const t = WIZARD_STEP_TITLE[at]
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between text-xs font-bold text-gray-500">
        <span>{L(`Step ${n} of ${of}`, `దశ ${n} / ${of}`)}</span>
      </div>
      <div className="h-1.5 w-full overflow-hidden rounded-full bg-gray-100" aria-hidden>
        <div className="h-full rounded-full bg-green-600 transition-all" style={{ width: `${(n / of) * 100}%` }} />
      </div>
      <h4 className="pt-1 text-lg font-extrabold leading-snug text-gray-900">{L(t.en, t.te)}</h4>
    </div>
  )
}

/** One tap picks a common crop; the search box finds it in English or Telugu. */
export function ProducePicker({ selected, onPick, L }: { selected: string; onPick: (item: CatalogItem) => void; L: Translate }) {
  const [q, setQ] = useState('')
  const items = q ? searchCatalog(q) : PRODUCE_CATALOG
  return (
    <div className="space-y-3">
      <input
        type="search"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        placeholder={L('🔍 Search: tomato, టమాటా…', '🔍 వెతకండి: టమాటా, tomato…')}
        className="w-full rounded-xl border border-gray-200 px-4 py-3 text-sm focus:border-green-500 focus:outline-none"
      />
      <div className="grid grid-cols-4 gap-2">
        {items.map((c) => {
          const on = selected.trim().toLowerCase() === c.name.toLowerCase()
          return (
            <button
              key={c.name}
              type="button"
              onClick={() => onPick(c)}
              aria-pressed={on}
              className={`flex flex-col items-center gap-1 rounded-xl px-1 py-2 text-center transition-all ${
                on ? 'bg-green-100 ring-2 ring-green-600' : 'bg-gray-50 active:bg-gray-100'
              }`}
            >
              <span className="text-2xl leading-none">{c.emoji}</span>
              <span className="text-[11px] font-semibold leading-tight text-gray-800">{L(c.name, catalogLabelTe(c))}</span>
            </button>
          )
        })}
      </div>
      {items.length === 0 && (
        <p className="text-center text-xs text-gray-500">
          {L('Not in the list? Type the name in the box below.', 'జాబితాలో లేదా? కింద పెట్టెలో పేరు టైప్ చేయండి.')}
        </p>
      )}
    </div>
  )
}

/** An optional detail on the "make it special" screen: closed as "+ Add", or showing what is filled. */
export function ExtraCard({
  icon, title, summary, children, L,
}: { icon: string; title: string; summary?: string | null; children: ReactNode; L: Translate }) {
  const [open, setOpen] = useState(false)
  const filled = !!summary
  return (
    <div className={`rounded-xl border ${open ? 'border-green-300 bg-white' : 'border-gray-200 bg-gray-50/60'}`}>
      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open} className="flex w-full items-center gap-3 px-3 py-3 text-left">
        <span className="text-xl">{icon}</span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-bold text-gray-900">{title}</span>
          {filled && !open && <span className="block truncate text-xs text-green-700">{summary}</span>}
        </span>
        <span className={`flex-shrink-0 rounded-full px-3 py-1 text-xs font-bold ${filled ? 'bg-white text-gray-600 border border-gray-200' : 'bg-green-700 text-white'}`}>
          {open ? L('Done', 'సరే') : filled ? L('Edit', 'మార్చు') : L('+ Add', '+ చేర్చు')}
        </span>
      </button>
      {open && <div className="space-y-4 border-t border-gray-100 px-3 pb-4 pt-3">{children}</div>}
    </div>
  )
}

/** A row on the Check screen; tapping it opens that screen. */
export function ReviewRow({ label, value, missing = false, onEdit, L }: { label: string; value: string; missing?: boolean; onEdit: () => void; L: Translate }) {
  return (
    <button type="button" onClick={onEdit} className="flex w-full items-center gap-3 border-b border-gray-100 py-3 text-left last:border-b-0">
      <span className="w-28 flex-shrink-0 text-xs font-semibold text-gray-500">{label}</span>
      <span className={`min-w-0 flex-1 truncate text-sm font-semibold ${missing ? 'text-red-600' : 'text-gray-900'}`}>{value}</span>
      <span className="flex-shrink-0 text-xs font-bold text-green-700">{L('Change', 'మార్చు')} ›</span>
    </button>
  )
}

/** Back / Next, fixed at the bottom of the screen where a thumb reaches it. */
export function WizardNav({
  onBack, onNext, nextLabel, busy = false, L,
}: { onBack: (() => void) | null; onNext: () => void; nextLabel: string; busy?: boolean; L: Translate }) {
  return (
    <div className="sticky bottom-0 z-10 -mx-4 flex gap-3 border-t border-gray-100 bg-white px-4 py-3">
      {onBack && (
        <button type="button" onClick={onBack} disabled={busy} className="flex-1 rounded-xl border-2 border-gray-300 py-3.5 text-sm font-semibold text-gray-700 disabled:opacity-50">
          ‹ {L('Back', 'వెనక్కి')}
        </button>
      )}
      <button type="button" onClick={onNext} disabled={busy} className="flex-[2] rounded-xl bg-green-700 py-3.5 text-base font-bold text-white active:bg-green-800 disabled:opacity-50">
        {nextLabel}
      </button>
    </div>
  )
}
