'use client'

import { useEffect } from 'react'
import { CartSheet, useCart } from '@/components/consumer/Cart'
import { cartSignature, CART_SEEN_KEY } from '@/lib/bottomNav'
import { useGoBack } from '@/components/BackButton'
import { useConsumerAuth } from '@/lib/ConsumerAuthContext'

// Full-screen cart / checkout page. The cart used to be a bottom-sheet overlay
// on the consumer home; it now has its own route so it reads like a proper
// checkout flow (Flipkart / Blinkit style) with a back arrow and full-height
// sections. All the checkout logic lives in CartSheet — here we just mount it
// in fullPage mode; the back arrow returns to the page the buyer came from
// (home when the cart was opened directly).
export default function ConsumerCartPage() {
  const goBack = useGoBack()
  const { items, cart } = useCart()
  const { state, openAuth } = useConsumerAuth()

  // Reached without logging in (a direct link, or back/forward): ask here too,
  // like the cart buttons do (2026-12-18). Closing the form still shows the
  // cart; "Place order" asks again.
  useEffect(() => {
    if (state.status === 'anonymous') openAuth()
  }, [state.status, openAuth])

  // Being here is "looking at the cart": the bottom bar's cart button stops
  // glowing until something new goes in. Kept in step with edits made here.
  useEffect(() => {
    try { localStorage.setItem(CART_SEEN_KEY, cartSignature(cart)) } catch { /* blocked */ }
  }, [cart])

  return (
    <main className="min-h-screen bg-gg-surface">
      <CartSheet items={items} fullPage onClose={() => goBack('/consumer')} />
    </main>
  )
}
