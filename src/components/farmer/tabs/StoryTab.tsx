'use client'

import { useLang } from '@/lib/LanguageContext'
import { localizeText } from '@/lib/textTranslations'
import { OrderCardBox, ORDER_PRIMARY } from '@/components/consumer/OrderParts'
import { FactRows } from '@/components/farmer/ProfileParts'
import { visitLink } from '@/lib/farmerContact'
import { farmSizeLabel } from '@/lib/sellerSignup'

type Farmer = {
  account_type?: string | null
  story_quote?: string
  how_we_aggregate?: string | null
  farm_size_acres?: number
  farm_size_range?: string | null
  village?: string
  district?: string
  farming_since_year?: number
  method?: string
  water_source?: string
  pickup_available?: boolean
  delivery_available?: boolean
  farm_visit_day?: string
  name?: string
  phone?: string
}

export default function StoryTab({ farmer }: { farmer: Record<string, unknown> }) {
  const { tx, L, lang } = useLang()
  const f = farmer as Farmer
  // The farmer's story in the reader's language (English / Telugu copy), or as typed.
  const story = localizeText(f.story_quote, lang, farmer.translations, 'story_quote')
  const aggregate = f.account_type === 'aggregator'
    ? localizeText(f.how_we_aggregate, lang, farmer.translations, 'how_we_aggregate')
    : ''
  const visit = visitLink(f.phone, f.name, tx.visitWhatsApp)

  // The exact acres, or the range tapped at registration.
  const size = farmSizeLabel(f.farm_size_range)

  const rows = [
    { label: tx.farmSize, value: f.farm_size_acres ? `${f.farm_size_acres} ${L('acres', 'ఎకరాలు')}` : size && L(size.en, size.te) },
    { label: tx.location, value: [f.village, f.district].filter(Boolean).join(', ') },
    { label: tx.farmingSince, value: f.farming_since_year ?? null },
    { label: tx.method, value: f.method === 'natural' ? tx.naturalFarming : f.method },
    { label: tx.waterSource, value: f.water_source },
    {
      label: tx.pickupDelivery,
      value: [f.pickup_available && L('Pickup', 'పికప్'), f.delivery_available && L('Delivery', 'డెలివరీ')]
        .filter(Boolean)
        .join(' · ') || tx.pickupOnly,
    },
    {
      label: `${L('Phone', 'ఫోన్')} (${tx.whatsapp})`,
      value: visit && <a href={visit} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2">+91 {f.phone}</a>,
    },
  ]

  const prose = 'text-[15px] text-gg-muted leading-relaxed whitespace-pre-line break-words'
  return (
    <div className="space-y-4">
      {aggregate && (
        <OrderCardBox title={L('How we aggregate', 'మేము ఎలా సేకరిస్తాము')}><p className={prose}>{aggregate}</p></OrderCardBox>
      )}
      {story && (
        <OrderCardBox title={aggregate ? L('Our story', 'మా కథ') : tx.howWeGrow}><p className={prose}>{story}</p></OrderCardBox>
      )}

      <OrderCardBox title={tx.farmDetails}><FactRows rows={rows} /></OrderCardBox>

      <OrderCardBox title={tx.visitFarm}>
        <p className="-mt-1 text-[14px] text-gg-muted leading-snug">
          {/* Only a day the farmer gave: "Saturday morning" used to be shown for everyone. */}
          {f.farm_visit_day ? `${tx.visitFarmDesc} ${f.farm_visit_day}. ` : ''}{tx.visitFarmDesc2}
        </p>
        {/* Only with a number to message: the farmer's phone is not public
            since the security fix (2026-11-04). */}
        {visit && <a href={visit} target="_blank" rel="noopener noreferrer" className={`mt-3 ${ORDER_PRIMARY}`}>{tx.scheduleVisit}</a>}
      </OrderCardBox>
    </div>
  )
}
