'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { useLang } from '@/lib/LanguageContext'
import { useConsumerAuth } from '@/lib/ConsumerAuthContext'
import { BTN_OUTLINE, BTN_PRIMARY, SELLER_ERROR, SellerSection } from '@/components/farmer/SellerParts'

/**
 * The seller's way over to the buyer side — one tap, no second sign-up.
 *
 * Two destinations because sellers arrive here for two different reasons:
 * they want to BUY from other farmers, or they want to check how their own
 * harvest reads on a buyer's phone before they trust it to sell. Both need the
 * same buyer session, so both go through `enterBuyerMode()`; only the landing
 * page differs.
 *
 * The seller session is untouched throughout, and the amber bar that follows
 * them around the shop brings them back here.
 */
export default function BuyerViewSwitch({ slug }: { slug: string | null }) {
  const { L } = useLang()
  const router = useRouter()
  const { enterBuyerMode } = useConsumerAuth()
  const [busy, setBusy] = useState<'shop' | 'preview' | null>(null)
  const [error, setError] = useState<string | null>(null)

  const go = async (where: 'shop' | 'preview') => {
    if (busy) return
    setBusy(where)
    setError(null)
    const result = await enterBuyerMode().catch(() => ({
      ok: false as const,
      error: L('No internet. Please try again.', 'ఇంటర్నెట్ లేదు. మళ్లీ ప్రయత్నించండి.'),
    }))
    if (!result.ok) {
      setBusy(null)
      setError(result.error)
      return
    }
    // No setBusy(null): the button stays in its loading state until the new
    // page paints, so a farmer on slow 4G doesn't tap it a second time.
    router.push(where === 'preview' && slug ? `/farmer/${slug}` : '/consumer')
  }

  return (
    <SellerSection
      title={L('Buyer view', 'కొనుగోలుదారు వీక్షణ')}
      note={L(
        'Shop from other farmers, or see your own harvests exactly as a buyer sees them. You stay logged in here.',
        'ఇతర రైతుల నుండి కొనండి, లేదా మీ కోతలు కొనుగోలుదారుకు ఎలా కనిపిస్తాయో చూడండి. మీరు ఇక్కడ లాగిన్‌లోనే ఉంటారు.',
      )}
    >
      <div className="grid grid-cols-2 gap-2.5">
        <button type="button" onClick={() => go('shop')} disabled={busy !== null} className={BTN_PRIMARY}>
          {busy === 'shop' ? L('Opening…', 'తెరుస్తోంది…') : L('Shop as buyer', 'కొనుగోలుదారుగా')}
        </button>
        <button type="button" onClick={() => go('preview')} disabled={busy !== null || !slug} className={BTN_OUTLINE}>
          {busy === 'preview' ? L('Opening…', 'తెరుస్తోంది…') : L('Preview my shop', 'నా షాప్ ప్రివ్యూ')}
        </button>
      </div>
      {error && <p role="alert" className={`${SELLER_ERROR} mt-2.5`}>{error}</p>}
    </SellerSection>
  )
}
