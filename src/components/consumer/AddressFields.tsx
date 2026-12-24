'use client'

import { useLang } from '@/lib/LanguageContext'
import type { SavedAddress } from '@/lib/savedAddress'
import { CART_INPUT, CART_LABEL } from '@/components/consumer/CartParts'

// The delivery-address inputs, shared by the cart's "different address" form
// and the /consumer/profile "My address" page so the two never drift apart.
export default function AddressFields({
  value,
  onChange,
}: {
  value: SavedAddress
  onChange: (next: SavedAddress) => void
}) {
  const { L } = useLang()
  const set = (patch: Partial<SavedAddress>) => onChange({ ...value, ...patch })
  const label = CART_LABEL
  const input = CART_INPUT

  return (
    <>
      <div>
        <label className={label}>
          {L('Full address (door no, street, area)', 'పూర్తి చిరునామా (ఇంటి నం, వీధి, ప్రాంతం)')}
        </label>
        <textarea
          value={value.address}
          onChange={(e) => set({ address: e.target.value.slice(0, 400) })}
          rows={3}
          placeholder={L('H.No 12-3, Main Road, Anand Nagar', 'ఇం.నం 12-3, మెయిన్ రోడ్, ఆనంద్ నగర్')}
          className={`${input} resize-none`}
        />
      </div>
      <div>
        <label className={label}>{L('City / Town', 'నగరం / పట్టణం')}</label>
        <input
          type="text"
          value={value.city}
          onChange={(e) => set({ city: e.target.value.slice(0, 100) })}
          placeholder={L('e.g. Guntur', 'ఉదా. గుంటూరు')}
          className={input}
        />
      </div>
      <div>
        <label className={label}>{L('Landmark (optional)', 'గుర్తు (ఐచ్ఛికం)')}</label>
        <input
          type="text"
          value={value.landmark}
          onChange={(e) => set({ landmark: e.target.value.slice(0, 200) })}
          placeholder={L('Near the temple', 'గుడి దగ్గర')}
          className={input}
        />
      </div>
      <div>
        <label className={label}>{L('PIN code', 'పిన్ కోడ్')}</label>
        <input
          type="tel"
          inputMode="numeric"
          value={value.pincode}
          onChange={(e) => set({ pincode: e.target.value.replace(/\D/g, '').slice(0, 6) })}
          maxLength={6}
          placeholder="522001"
          className={input}
        />
      </div>
      <div>
        <label className={label}>{L('Alternate phone (optional)', 'ప్రత్యామ్నాయ ఫోన్ (ఐచ్ఛికం)')}</label>
        <div className="flex gap-2">
          <span className="flex items-center px-3 bg-gg-surface-low border border-gg-line rounded-xl text-[14px] text-gg-muted">
            +91
          </span>
          <input
            type="tel"
            inputMode="numeric"
            value={value.altPhone}
            onChange={(e) => set({ altPhone: e.target.value.replace(/\D/g, '').slice(0, 10) })}
            maxLength={10}
            placeholder={L('Family member / spouse', 'కుటుంబ సభ్యుడు / జీవిత భాగస్వామి')}
            className={`flex-1 min-w-0 ${input.replace('w-full ', '')}`}
          />
        </div>
      </div>
    </>
  )
}
