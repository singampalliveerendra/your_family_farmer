'use client'

import { useState } from 'react'
import { AgreeText } from '@/components/TermsParts'
import { BTN_PRIMARY, SheetHeader } from '@/components/farmer/SellerParts'
import { useBackToClose } from '@/lib/useBackToClose'

/* The agreement an aggregator accepts when the account is made. It is the
 * product's trust claim: the API refuses the account without the tick and
 * records farmers.terms_accepted_at. The words open in a sheet, so the slide
 * stays one screen. */

type Translate = (en: string, te: string) => string

// Buyers see a grower's name and village ("Grown by"); the phone number is for
// Go Grameen only.
const AGREEMENT = [
  {
    en: 'I collect farm produce from farmers. I will pass on as much of the benefit as I can to the farmers, and keep only what is needed to run the business.',
    te: 'నేను రైతుల నుండి పంట సేకరిస్తాను. వీలైనంత ఎక్కువ లాభం రైతులకే ఇస్తాను, వ్యాపారం నడపడానికి అవసరమైనంత మాత్రమే ఉంచుకుంటాను.',
  },
  {
    en: 'I will be open with farmers and buyers. For each harvest I will give Go Grameen the farmer’s name, address and phone number, and I will never mix the harvests of different farmers in one product.',
    te: 'రైతులతో, కొనుగోలుదారులతో పారదర్శకంగా ఉంటాను. ప్రతి కోతకు రైతు పేరు, చిరునామా, ఫోన్ నంబర్ Go Grameen కు ఇస్తాను. వేర్వేరు రైతుల పంటలను ఒకే ఉత్పత్తిలో ఎప్పుడూ కలపను.',
  },
  {
    en: 'I will tell the farmer what buyers say about the produce, so the farmer can improve.',
    te: 'కొనుగోలుదారులు చెప్పిన అభిప్రాయాలను రైతుకు తెలియజేస్తాను, దానితో రైతు మెరుగుపరచుకోవచ్చు.',
  },
  {
    en: 'Every farmer I add has agreed that buyers can see the farmer’s name and village on Go Grameen.',
    te: 'నేను చేర్చే ప్రతి రైతు, తమ పేరు, ఊరు Go Grameen లో కొనుగోలుదారులకు కనిపించడానికి అంగీకరించారు.',
  },
]

export default function AggregatorAgreement({ on, onChange, L }: { on: boolean; onChange: (on: boolean) => void; L: Translate }) {
  const [reading, setReading] = useState(false)
  return (
    <>
      <label className="flex min-h-[48px] cursor-pointer select-none items-start gap-3 text-[14px] leading-relaxed text-gg-primary">
        <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 h-6 w-6 flex-shrink-0 accent-gg-primary" />
        <span>
          <AgreeText plus={<button type="button" onClick={() => setReading(true)} className="font-semibold underline underline-offset-2">{L('Aggregator agreement', 'అగ్రిగేటర్ ఒప్పందం')}</button>} />
        </span>
      </label>
      {reading && <AgreementSheet onClose={() => setReading(false)} onAccept={() => { onChange(true); setReading(false) }} L={L} />}
    </>
  )
}

function AgreementSheet({ onClose, onAccept, L }: { onClose: () => void; onAccept: () => void; L: Translate }) {
  useBackToClose(true, onClose)
  return (
    <div role="dialog" aria-modal="true" aria-label={L('Aggregator agreement', 'అగ్రిగేటర్ ఒప్పందం')} className="fixed inset-0 z-50 !m-0 flex items-end justify-center bg-black/40" onClick={onClose}>
      <div onClick={(e) => e.stopPropagation()} className="step-fwd flex max-h-[88dvh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl bg-gg-surface text-gg-primary">
        <SheetHeader title={L('Aggregator agreement', 'అగ్రిగేటర్ ఒప్పందం')} onClose={onClose} />
        <ol className="list-decimal space-y-3 overflow-y-auto py-4 pl-9 pr-5 text-[15px] leading-relaxed">
          {AGREEMENT.map((p) => <li key={p.en}>{L(p.en, p.te)}</li>)}
        </ol>
        <div className="border-t border-gg-line/60 px-4 pb-[calc(12px+env(safe-area-inset-bottom,0px))] pt-3">
          <button type="button" onClick={onAccept} className={`${BTN_PRIMARY} w-full !min-h-[52px]`}>{L('I agree', 'నేను అంగీకరిస్తున్నాను')}</button>
        </div>
      </div>
    </div>
  )
}
