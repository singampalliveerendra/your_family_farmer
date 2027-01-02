'use client'

import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { ReactNode } from 'react'
import { PinIcon } from '@/components/consumer/CartParts'
import { CallIcon, OrderLine } from '@/components/consumer/OrderParts'
import { BTN_TEXT, rupees } from '@/components/farmer/SellerParts'
import { useLang } from '@/lib/LanguageContext'
import { formatQty } from '@/lib/saleStep'

/* Shared look of one order on the seller's Orders page (2026-12-30): the card
 * to act on, the cancelled card and the history card start the same way. Looks
 * only; what a seller may do with an order is decided in the cards. */

type SummaryOrder = {
  id: string
  order_code?: string | null
  buyer_name: string | null
  buyer_phone: string | null
  produce_name: string | null
  quantity: number | null
  unit: string | null
  total_price: number | null
  pickup_location: string | null
  pickup_phone?: string | null
}

const CALL = `${BTN_TEXT} underline decoration-gg-line underline-offset-4 tabular-nums`

/** Who, what, how much and where. Tapping it opens the order's own page. */
export function OrderSummary({ order, when, status, tags, struck = false, children }: {
  order: SummaryOrder
  when: string
  status: ReactNode
  tags?: ReactNode
  /** Cancelled: the money is not coming. */
  struck?: boolean
  children?: ReactNode
}) {
  const { L } = useLang()
  const router = useRouter()
  const stop = (e: { stopPropagation: () => void }) => e.stopPropagation()
  return (
    // Keyboard and screen readers use the Full details link below the card.
    <div onClick={() => router.push(`/farmer/dashboard/orders/${order.id}`)} className="cursor-pointer space-y-2.5">
      <div>
        <div className="flex items-start justify-between gap-3">
          <p className="gg-serif min-w-0 text-[18px] font-semibold leading-tight text-gg-primary break-words">{order.buyer_name || '—'}</p>
          <div className="flex-shrink-0">{status}</div>
        </div>
        <p className="mt-1 text-[13px] leading-snug text-gg-muted tabular-nums">{[order.order_code, when].filter(Boolean).join(' · ')}</p>
      </div>

      <div className="flex items-baseline justify-between gap-3">
        <p className="min-w-0 break-words text-[15px] leading-snug text-gg-muted">
          <span className="font-semibold text-gg-primary">{order.produce_name || '—'}</span>
          {' · '}{formatQty(order.quantity)} {order.unit || 'kg'}
        </p>
        {order.total_price != null && order.total_price > 0 && (
          <p className={`flex-shrink-0 text-[17px] font-bold tabular-nums ${struck ? 'text-gg-muted line-through' : 'text-gg-primary'}`}>{rupees(order.total_price)}</p>
        )}
      </div>

      {tags && <div className="flex flex-wrap items-center gap-1.5">{tags}</div>}
      {children}
      {order.pickup_location && <OrderLine icon={<PinIcon />}>{order.pickup_location}</OrderLine>}

      {(order.buyer_phone || order.pickup_phone) && (
        <div className="!-mb-2 !mt-0 flex flex-wrap items-center gap-x-5">
          {order.buyer_phone && (
            <a href={`tel:+91${order.buyer_phone}`} onClick={stop} className={CALL}><CallIcon /> +91 {order.buyer_phone}</a>
          )}
          {/* Whoever the buyer said would actually collect, when it is someone else. */}
          {order.pickup_phone && order.pickup_phone !== order.buyer_phone && (
            <a href={`tel:${order.pickup_phone}`} onClick={stop} className={CALL}>
              <CallIcon /> {L('Other number', 'మరో నంబర్')}: {order.pickup_phone}
            </a>
          )}
        </div>
      )}
    </div>
  )
}

/** A small link-button under the summary. No prefetch: a long list of orders
 *  would otherwise load every order's page on a slow phone. */
export function OrderLinkButton({ href, icon, children }: { href: string; icon?: ReactNode; children: ReactNode }) {
  return (
    <Link href={href} prefetch={false} className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-1.5 rounded-xl border border-gg-line bg-white px-3 text-center text-[14px] font-semibold leading-tight text-gg-primary active:bg-gg-surface-low">
      {icon}{children}
    </Link>
  )
}

const BOX = {
  sage: 'bg-gg-sage text-gg-primary',
  warn: 'bg-gg-warn-bg text-gg-on-warn-bg',
  bad: 'bg-red-50 text-red-800',
  ok: 'bg-gg-success-bg text-gg-on-success-bg',
}

/** A tinted note inside a white card: which harvest, how to send it, a refund. */
export function OrderBox({ tone = 'sage', title, children }: { tone?: keyof typeof BOX; title?: ReactNode; children?: ReactNode }) {
  return (
    <div className={`rounded-xl px-3.5 py-3 text-[14px] leading-snug ${BOX[tone]}`}>
      {title && <p className="font-semibold">{title}</p>}
      {children && <div className={title ? 'mt-1' : ''}>{children}</div>}
    </div>
  )
}
