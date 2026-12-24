'use client'

import { useEffect, useState } from 'react'
import AddressFields from '@/components/consumer/AddressFields'
import { useConsumerAuth } from '@/lib/ConsumerAuthContext'
import { useLang } from '@/lib/LanguageContext'
import { EMPTY_ADDRESS, isAddressComplete, type SavedAddress } from '@/lib/savedAddress'
import { AccountAvatar } from '@/components/consumer/AccountParts'
import { CART_CARD, CartAlert, CartSection } from '@/components/consumer/CartParts'
import { LockIcon, ORDER_PRIMARY, OrderLoading, OrderNotice, OrdersHeader } from '@/components/consumer/OrderParts'

// Account — reached from the Settings tab. Who is signed in, plus the buyer's
// one saved delivery address, which the cart pre-selects for home delivery so
// it isn't retyped on every order.
export default function ConsumerProfilePage() {
  const { L } = useLang()
  const { state, consumer, openAuth } = useConsumerAuth()
  const [addr, setAddr] = useState<SavedAddress>(EMPTY_ADDRESS)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const [saved, setSaved] = useState(false)

  useEffect(() => {
    // Anonymous renders the log-in prompt before `loading` is ever checked.
    if (state.status !== 'authenticated') return
    let cancelled = false
    void (async () => {
      const r = await fetch('/api/consumer/profile', { credentials: 'same-origin' }).catch(() => null)
      const json = r ? await r.json().catch(() => ({})) : null
      if (cancelled) return
      if (!r || !r.ok) setError(L('Could not load your address.', 'మీ చిరునామా లోడ్ కాలేదు.'))
      else if (json.address) setAddr(json.address as SavedAddress)
      setLoading(false)
    })()
    return () => { cancelled = true }
    // L only words the error; a language switch must not reload the form.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [state.status])

  const save = async () => {
    setSaving(true); setError(''); setSaved(false)
    const r = await fetch('/api/consumer/profile', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      credentials: 'same-origin',
      body: JSON.stringify(addr),
    }).catch(() => null)
    const json = r ? await r.json().catch(() => ({})) : null
    setSaving(false)
    if (!r || !r.ok) {
      setError(L(json?.error ?? 'Could not save. Check your connection.', 'సేవ్ కాలేదు. మీ కనెక్షన్ చూడండి.'))
      return
    }
    setAddr(json.address as SavedAddress)
    setSaved(true)
  }

  const complete = isAddressComplete(addr)
  const altPartial = addr.altPhone.length > 0 && addr.altPhone.length < 10

  return (
    <main className="min-h-screen bg-gg-surface pb-8">
      <OrdersHeader title={L('Account', 'ఖాతా')} fallback="/consumer/settings" />

      <div className="max-w-lg mx-auto px-4 pt-4 space-y-5">
        {state.status === 'anonymous' ? (
          <OrderNotice icon={<LockIcon size={26} />} title={L('Log in to save your address.', 'చిరునామా సేవ్ చేయడానికి లాగిన్ అవ్వండి.')}>
            <button type="button" onClick={() => openAuth()} className={ORDER_PRIMARY}>{L('Log in', 'లాగిన్')}</button>
          </OrderNotice>
        ) : (
          <>
            {consumer && (
              <div className={`${CART_CARD} flex items-center gap-4 p-4`}>
                <AccountAvatar name={consumer.name} />
                <div className="min-w-0">
                  {consumer.name && <p className="text-[17px] font-semibold text-gg-primary leading-snug break-words">{consumer.name}</p>}
                  <p className="text-[14px] text-gg-muted leading-snug">+91 {consumer.phone}</p>
                </div>
              </div>
            )}

            {loading ? <OrderLoading /> : (
              <CartSection
                title={L('Delivery address', 'డెలివరీ చిరునామా')}
                note={L('Saved for home delivery, so you don’t type it every order', 'హోమ్ డెలివరీ కోసం సేవ్ — ప్రతి ఆర్డర్‌కు టైప్ చేయనక్కర్లేదు')}
              >
                <div className={`${CART_CARD} p-4 space-y-4`}>
                  <AddressFields value={addr} onChange={(a) => { setAddr(a); setSaved(false) }} />
                  {error && <CartAlert>{error}</CartAlert>}
                  {saved && <p role="status" className="text-[14px] font-semibold text-gg-on-success-bg bg-gg-success-bg rounded-xl px-3 py-2.5">{L('✓ Address saved', '✓ చిరునామా సేవ్ అయింది')}</p>}
                  <button type="button" onClick={save} disabled={!complete || altPartial || saving} className={ORDER_PRIMARY}>
                    {saving ? L('Saving…', 'సేవ్ అవుతోంది…') : L('Save address', 'చిరునామా సేవ్ చేయండి')}
                  </button>
                  {!complete && (
                    <p className="text-[13px] text-gg-muted leading-snug">
                      {L('Needs the full address, city/town and a 6-digit PIN code.', 'పూర్తి చిరునామా, నగరం మరియు 6 అంకెల పిన్ కోడ్ అవసరం.')}
                    </p>
                  )}
                  {complete && altPartial && (
                    <p className="text-[13px] text-gg-muted leading-snug">
                      {L('The alternate phone needs 10 digits, or leave it empty.', 'ప్రత్యామ్నాయ ఫోన్‌కు 10 అంకెలు కావాలి, లేదా ఖాళీగా వదిలేయండి.')}
                    </p>
                  )}
                </div>
              </CartSection>
            )}
          </>
        )}
      </div>
    </main>
  )
}
