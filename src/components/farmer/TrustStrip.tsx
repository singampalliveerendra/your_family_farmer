'use client'

import { useLang } from '@/lib/LanguageContext'

type Farmer = {
  farming_since_year: number | null
  rating_avg: number
  buyer_count: number
}

export default function TrustStrip({
  farmer,
  produceCount,
}: {
  farmer: Farmer
  produceCount: number
}) {
  const { tx, lang } = useLang()
  // No start year given is "—": counting from year 0 showed "2026 years".
  const years = farmer.farming_since_year ? Math.max(0, new Date().getFullYear() - farmer.farming_since_year) : null

  const stats = [
    { label: tx.yearsFarming, value: years === null ? '—' : String(years) },
    // Nobody has rated yet is not the same as a rating of zero.
    { label: tx.starRating, value: Number(farmer.rating_avg) > 0 ? `${farmer.rating_avg} ★` : '—' },
    { label: tx.buyers, value: farmer.buyer_count.toString() },
    { label: tx.produceNow, value: `${produceCount}` },
  ]

  return (
    <div className="bg-white border-y border-gg-line">
      <div className="max-w-lg mx-auto grid grid-cols-4 divide-x divide-gg-line/60 py-3">
        {stats.map((stat) => (
          <div key={stat.label} className="flex flex-col items-center px-1">
            <span className="text-[17px] font-bold text-gg-primary tabular-nums">{stat.value}</span>
            <span className={`${lang === 'te' ? 'text-[11px]' : 'text-[12px]'} text-gg-muted text-center leading-tight mt-0.5`}>{stat.label}</span>
          </div>
        ))}
      </div>
    </div>
  )
}
