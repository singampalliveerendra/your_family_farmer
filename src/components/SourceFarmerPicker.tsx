'use client'

import { useEffect, useState } from 'react'
import { supabase } from '@/lib/supabase'
import { useLang } from '@/lib/LanguageContext'

export type SourceFarmerOption = { id: string; name: string; village?: string | null }

/* ─── Which farmer grows this produce ──────────────────────────────────
   An aggregator's produce must name the farmer behind it. That used to be
   asked once per harvest; it is now asked once per produce and every harvest
   logged against the listing inherits it (see
   scripts/migrations/20260814_source_farmer_on_produce.sql).

   The hook and the picker are separate because the two forms that own this
   field — the farmer dashboard's produce form and the moderator's ListingForm —
   need the answer for validation before they render anything, and HarvestManager
   needs the names without the input. Shared so the two surfaces cannot drift,
   per the farmer↔moderator parity rule. */

export function useSourceFarmers(farmerId: string | null | undefined) {
  const [isAggregator, setIsAggregator] = useState(false)
  const [sourceFarmers, setSourceFarmers] = useState<SourceFarmerOption[]>([])
  const [loaded, setLoaded] = useState(!farmerId)

  // Reset during render, not in an effect: in the moderator's create form the
  // seller can be switched, and the previous aggregator's list must not linger
  // against the new one for the render in between.
  const [prevFarmerId, setPrevFarmerId] = useState(farmerId)
  if (farmerId !== prevFarmerId) {
    setPrevFarmerId(farmerId)
    setIsAggregator(false)
    setSourceFarmers([])
    setLoaded(!farmerId)
  }

  useEffect(() => {
    if (!farmerId) return
    let cancelled = false

    const load = async () => {
      const { data: owner } = await supabase
        .from('farmers')
        .select('account_type')
        .eq('id', farmerId)
        .maybeSingle()
      if (cancelled) return
      if (owner?.account_type !== 'aggregator') { setLoaded(true); return }
      setIsAggregator(true)
      const { data: rows } = await supabase
        .from('source_farmers')
        .select('id, name, village')
        .eq('aggregator_id', farmerId)
        .order('name', { ascending: true })
      if (cancelled) return
      setSourceFarmers((rows ?? []) as SourceFarmerOption[])
      setLoaded(true)
    }
    void load()
    return () => { cancelled = true }
  }, [farmerId])

  return {
    isAggregator,
    sourceFarmers,
    loaded,
    /** A farmer just added from the produce form ("+ Add new farmer"): into the list, by name. */
    addSourceFarmer: (o: SourceFarmerOption) =>
      setSourceFarmers((prev) => [...prev.filter((r) => r.id !== o.id), o].sort((a, b) => a.name.localeCompare(b.name))),
    /** An aggregator with an empty registry cannot list anything — the trigger
        rejects it. Say so rather than offering an empty dropdown that fails. */
    noSourceFarmers: isAggregator && loaded && sourceFarmers.length === 0,
  }
}

// Village disambiguates two farmers who share a first name — common enough in
// one mandal that the name alone is not a safe label to pick from.
export const sourceFarmerLabel = (r: SourceFarmerOption) =>
  r.village ? `${r.name} — ${r.village}` : r.name

export const sourceFarmerNameOf = (rows: SourceFarmerOption[], id?: string | null) =>
  (id ? rows.find((r) => r.id === id)?.name : null) ?? null

export default function SourceFarmerPicker({
  sourceFarmers,
  noSourceFarmers,
  value,
  onChange,
  manageHref,
  addEndpoint,
  aggregatorId,
  onAdded,
}: {
  sourceFarmers: SourceFarmerOption[]
  noSourceFarmers: boolean
  value: string
  onChange: (id: string) => void
  /** Where to send them to add a farmer. Omitted on the moderator surface,
      which manages the registry on its own farmer-edit page. */
  manageHref?: string
  /** "+ Add new farmer" right here (2026-12-16): '/api/aggregator/source-farmers'
      or '/api/moderator/source-farmers'. Omitted = no inline add. */
  addEndpoint?: string
  /** The aggregator, for the moderator endpoint. */
  aggregatorId?: string
  /** The new farmer, saved — put it in the list; the picker then selects it. */
  onAdded?: (o: SourceFarmerOption) => void
}) {
  const { L } = useLang()
  const addInline = addEndpoint && onAdded ? (
    <AddSourceFarmerInline
      endpoint={addEndpoint}
      aggregatorId={aggregatorId}
      startOpen={noSourceFarmers}
      onAdded={(o) => { onAdded!(o); onChange(o.id) }}
    />
  ) : null

  if (noSourceFarmers) {
    return (
      <div className="bg-amber-50 border border-amber-300 rounded-xl p-3">
        <p className="text-xs font-bold text-amber-900 leading-snug">
          {L('No farmers in your list yet.', 'ఇంకా ఏ రైతూ జాబితాలో లేరు.')}
        </p>
        <p className="text-[11px] text-amber-800 leading-snug mt-0.5">
          {L(
            'Every produce you list has to name the farmer who grows it. Add them first.',
            'మీరు జాబితా చేసే ప్రతి ఉత్పత్తికి దానిని పండించిన రైతు పేరు ఉండాలి. ముందుగా వారిని జోడించండి.',
          )}
        </p>
        {addInline}
        {!addInline && manageHref && (
          <a
            href={manageHref}
            className="inline-block mt-2 text-xs font-extrabold text-green-800 underline"
          >
            {L('Add a farmer', 'రైతును జోడించు')} →
          </a>
        )}
      </div>
    )
  }

  return (
    <div className="space-y-2">
      <label className="text-xs font-semibold text-gray-600 uppercase tracking-wide block">
        {L('Farmer who grows this', 'దీన్ని పండించే రైతు')} <span className="text-red-500">*</span>
      </label>
      <select
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full border border-gray-200 rounded-xl px-4 py-3 text-sm bg-white focus:border-green-500 focus:outline-none"
      >
        <option value="">{L('Select a farmer…', 'రైతును ఎంచుకోండి…')}</option>
        {sourceFarmers.map((r) => (
          <option key={r.id} value={r.id}>{sourceFarmerLabel(r)}</option>
        ))}
      </select>
      <p className="text-[11px] text-gray-500 leading-snug">
        {L(
          'Buyers see their name and village on every harvest of this produce (never the phone).',
          'ఈ ఉత్పత్తి ప్రతి కోతపై కొనుగోలుదారులకు వారి పేరు, ఊరు కనిపిస్తాయి (ఫోన్ కాదు).',
        )}
      </p>
      {addInline}
    </div>
  )
}

/* "+ Add new farmer" inside the produce form (client 2026-12-16): the grower
   is often someone new, and leaving the form for the farmers page lost the
   produce being typed. Same fields and rules as SourceFarmersManager; the
   server checks them again (src/lib/source-farmers). */
export function AddSourceFarmerInline({
  endpoint, aggregatorId, startOpen, onAdded,
}: { endpoint: string; aggregatorId?: string; startOpen: boolean; onAdded: (o: SourceFarmerOption) => void }) {
  const { L } = useLang()
  const [open, setOpen] = useState(startOpen)
  const [name, setName] = useState('')
  const [village, setVillage] = useState('')
  const [phone, setPhone] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const inputCls = 'w-full border border-gray-200 rounded-xl px-4 py-3 text-base bg-white focus:border-green-500 focus:outline-none'

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className="w-full rounded-xl border-2 border-dashed border-green-300 py-3 text-sm font-bold text-green-800 active:bg-green-50">
        + {L('Add new farmer', 'కొత్త రైతును చేర్చండి')}
      </button>
    )
  }

  const save = async () => {
    if (busy) return
    if (!name.trim()) { setError(L("Please enter the farmer's name.", 'రైతు పేరు నమోదు చేయండి.')); return }
    if (phone.replace(/\D/g, '').length !== 10) { setError(L('Enter a valid 10-digit phone number.', 'సరైన 10 అంకెల ఫోన్ నంబర్ నమోదు చేయండి.')); return }
    setBusy(true)
    setError('')
    try {
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({ name, village, address: '', phone, ...(aggregatorId ? { aggregatorId } : {}) }),
      })
      const json = await res.json().catch(() => ({}))
      const f = json?.sourceFarmer as SourceFarmerOption | undefined
      if (!res.ok || !f?.id) { setError(json?.error ?? L('Could not add the farmer.', 'రైతును చేర్చలేకపోయాం.')); return }
      onAdded({ id: f.id, name: f.name, village: f.village ?? null })
      setName(''); setVillage(''); setPhone(''); setOpen(false)
    } catch {
      setError(L('Could not add the farmer. Please check your connection.', 'రైతును చేర్చలేకపోయాం. నెట్‌వర్క్ చూడండి.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="space-y-2 rounded-xl border border-green-200 bg-green-50/50 p-3">
      <p className="text-sm font-extrabold text-gray-900">{L('New farmer', 'కొత్త రైతు')}</p>
      <input type="text" value={name} onChange={(e) => setName(e.target.value)} placeholder={L('Farmer name', 'రైతు పేరు')} maxLength={100} className={inputCls} />
      <input type="text" value={village} onChange={(e) => setVillage(e.target.value)} placeholder={L('Village', 'ఊరు')} maxLength={100} className={inputCls} />
      <input type="tel" inputMode="numeric" value={phone} onChange={(e) => setPhone(e.target.value.replace(/\D/g, '').slice(0, 10))} placeholder={L('Phone number (not shown to buyers)', 'ఫోన్ నంబర్ (కొనుగోలుదారులకు కనిపించదు)')} maxLength={10} className={inputCls} />
      {error && <p className="text-sm font-semibold text-red-600">{error}</p>}
      <div className="flex items-center gap-3">
        <button type="button" onClick={save} disabled={busy} className="flex-1 rounded-xl bg-green-700 py-3 text-sm font-bold text-white active:bg-green-800 disabled:opacity-50">
          {busy ? L('Saving…', 'సేవ్ అవుతోంది…') : L('Add and select', 'చేర్చి ఎంచుకోండి')}
        </button>
        <button type="button" onClick={() => { setOpen(false); setError('') }} disabled={busy} className="text-sm font-bold text-gray-500">
          {L('Cancel', 'రద్దు')}
        </button>
      </div>
    </div>
  )
}
