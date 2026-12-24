'use client'

import { useState } from 'react'
import { useLang } from '@/lib/LanguageContext'
import { CART_INPUT, CART_LABEL, CartAlert } from '@/components/consumer/CartParts'
import { ORDER_PLAIN, ORDER_PRIMARY, OrderSheet } from '@/components/consumer/OrderParts'

// Bilingual labels for the complaint categories (matches the moderator side).
const TYPE_OPTIONS = (L: (en: string, te: string) => string) => [
  { value: 'quality_complaint', label: L('Quality problem', 'నాణ్యత సమస్య') },
  { value: 'delivery_delay', label: L('Delivery delay', 'డెలివరీ ఆలస్యం') },
  { value: 'payment_issue', label: L('Payment / refund issue', 'చెల్లింపు సమస్య') },
  { value: 'other', label: L('Something else', 'ఇతర') },
]

/**
 * Shared complaint form for consumers. Pass `presetOrderCode` to pin a complaint
 * to a specific order (the field is then locked); leave it out for a general
 * complaint. "Raised by" is filled server-side from the logged-in account.
 */
export default function ComplaintModal({
  presetOrderCode,
  onClose,
  onCreated,
}: {
  presetOrderCode?: string | null
  onClose: () => void
  onCreated: () => void
}) {
  const { L } = useLang()
  const [type, setType] = useState('quality_complaint')
  const [description, setDescription] = useState('')
  const [orderCode, setOrderCode] = useState(presetOrderCode ?? '')
  const [saving, setSaving] = useState(false)
  const [err, setErr] = useState('')
  const locked = Boolean(presetOrderCode)

  const submit = async () => {
    if (!description.trim()) { setErr(L('Please describe the problem', 'సమస్యను వివరించండి')); return }
    setSaving(true); setErr('')
    const r = await fetch('/api/consumer/complaints', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify({ type, description: description.trim(), order_code: orderCode.trim() }),
    }).catch(() => null)
    setSaving(false)
    if (!r || !r.ok) {
      const j = r ? await r.json().catch(() => ({})) : {}
      setErr(j?.error ?? L('Could not submit. Try again.', 'సమర్పించలేకపోయాం. మళ్ళీ ప్రయత్నించండి.'))
      return
    }
    onCreated()
  }

  const field = `${CART_INPUT} bg-white text-[16px]`
  return (
    <OrderSheet title={L('Log a complaint', 'ఫిర్యాదు')} onClose={onClose} locked={saving}>
      <div>
        <label htmlFor="complaint-type" className={CART_LABEL}>{L('Type', 'రకం')}</label>
        <select id="complaint-type" value={type} onChange={(e) => setType(e.target.value)} className={field}>
          {TYPE_OPTIONS(L).map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
        </select>
      </div>

      <div>
        <label htmlFor="complaint-text" className={CART_LABEL}>{L('What happened?', 'ఏం జరిగింది?')}</label>
        <textarea
          id="complaint-text"
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          rows={4}
          autoFocus
          placeholder={L('e.g. Tomatoes arrived spoiled', 'ఉదా: టమోటాలు పాడైపోయాయి')}
          className={`${field} resize-none`}
        />
      </div>

      <div>
        <label htmlFor="complaint-order" className={CART_LABEL}>
          {L('Order code', 'ఆర్డర్ కోడ్')}{locked ? '' : ` ${L('(optional)', '(ఐచ్ఛికం)')}`}
        </label>
        <input
          id="complaint-order"
          value={orderCode}
          onChange={(e) => setOrderCode(e.target.value)}
          readOnly={locked}
          placeholder="YFF-1042"
          className={locked ? field.replace('bg-white', 'bg-gg-surface-mid') : field}
        />
      </div>

      {err && <CartAlert>{err}</CartAlert>}

      <div className="grid grid-cols-2 gap-2">
        <button type="button" onClick={onClose} className={ORDER_PLAIN}>{L('Cancel', 'రద్దు')}</button>
        <button type="button" onClick={submit} disabled={saving} className={ORDER_PRIMARY}>
          {saving ? L('Sending…', 'పంపుతోంది') : L('Submit', 'సమర్పించండి')}
        </button>
      </div>
    </OrderSheet>
  )
}
