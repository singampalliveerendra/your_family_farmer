'use client'

import { useLang } from '@/lib/LanguageContext'
import { localizeName } from '@/lib/localizeName'
import { OrderCardBox, OrderTag, ORDER_PRIMARY } from '@/components/consumer/OrderParts'
import { EmptyNote } from '@/components/farmer/ProfileParts'

type Farmer = {
  soil_organic_carbon?: number | null
  soil_ph?: number | null
  pesticide_cert_url?: string | null
}

type Produce = {
  id: string
  name: string
  translations?: unknown
  brix?: number | null
  pesticide_result?: string | null
  storage_notes?: string | null
  status?: string
}

/* Only what this farmer has really filled in. Until 2026-12-24 every page also
 * said "Last soil test: ANGRAU Lab, Guntur · Healthy" and "NPK ✓ Good" — fixed
 * words in the code, not anybody's test result. */
export default function QualityTab({
  farmer,
  produce,
}: {
  farmer: Record<string, unknown>
  produce: Record<string, unknown>[]
}) {
  const { tx, L, lang } = useLang()
  const f = farmer as Farmer
  const available = (produce as Produce[]).filter((p) => p.status === 'available')
  const tested = available.filter((p) => p.brix || p.pesticide_result)
  const stored = available.filter((p) => p.storage_notes)
  const hasBrix = tested.some((p) => p.brix)

  const soil = [
    ...(f.soil_organic_carbon ? [{ label: tx.organicCarbon, value: `${f.soil_organic_carbon}%`, good: f.soil_organic_carbon >= 1.5 }] : []),
    ...(f.soil_ph ? [{ label: tx.soilPh, value: String(f.soil_ph), good: f.soil_ph >= 6 && f.soil_ph <= 7.5 }] : []),
  ]

  if (!soil.length && !tested.length && !stored.length && !f.pesticide_cert_url) {
    return <EmptyNote>{L('No test results added yet.', 'పరీక్ష ఫలితాలు ఇంకా చేర్చలేదు.')}</EmptyNote>
  }

  return (
    <div className="space-y-4">
      {f.pesticide_cert_url && (
        <OrderCardBox title={tx.pesticideCertLabel}>
          <p className="-mt-1 mb-3 text-[14px] text-gg-muted">{tx.certUploaded}</p>
          <a href={f.pesticide_cert_url} target="_blank" rel="noopener noreferrer" className={ORDER_PRIMARY}>{tx.viewCertificate}</a>
        </OrderCardBox>
      )}

      {soil.length > 0 && (
        <OrderCardBox title={tx.soilHealth}>
          <div className="grid grid-cols-2 gap-2">
            {soil.map((s) => (
              <div key={s.label} className="bg-gg-surface-low rounded-xl p-3">
                <p className="text-[13px] text-gg-muted leading-snug">{s.label}</p>
                <p className="text-[20px] font-bold text-gg-primary mb-1">{s.value}</p>
                <OrderTag tone={s.good ? 'ok' : 'wait'}>{s.good ? tx.good : tx.monitor}</OrderTag>
              </div>
            ))}
          </div>
        </OrderCardBox>
      )}

      {tested.length > 0 && (
        <OrderCardBox title={tx.produceQuality}>
          <ul className="divide-y divide-gg-line/40">
            {tested.map((item) => (
              <li key={item.id} className="py-2.5 flex items-center justify-between gap-3">
                <span className="text-[14px] font-medium text-gg-primary min-w-0 break-words">{localizeName(item.name, lang, item.translations)}</span>
                <span className="flex flex-wrap justify-end gap-1.5">
                  {item.brix ? <OrderTag tone="info">BRIX {item.brix}</OrderTag> : null}
                  {item.pesticide_result && <OrderTag tone="ok">{item.pesticide_result}</OrderTag>}
                </span>
              </li>
            ))}
          </ul>
          {hasBrix && (
            <div className="mt-2 pt-3 border-t border-gg-line/60">
              <p className="text-[14px] font-semibold text-gg-primary">{tx.whatIsBrix}</p>
              <p className="mt-1 text-[13px] text-gg-muted leading-relaxed">{tx.brixExplainer}</p>
            </div>
          )}
        </OrderCardBox>
      )}

      {stored.length > 0 && (
        <OrderCardBox title={tx.storageGuide}>
          <ul className="divide-y divide-gg-line/40">
            {stored.map((item) => (
              <li key={item.id} className="py-2.5">
                <p className="text-[14px] font-medium text-gg-primary">{localizeName(item.name, lang, item.translations)}</p>
                <p className="mt-0.5 text-[13px] text-gg-muted leading-snug whitespace-pre-line">{item.storage_notes}</p>
              </li>
            ))}
          </ul>
        </OrderCardBox>
      )}
    </div>
  )
}
