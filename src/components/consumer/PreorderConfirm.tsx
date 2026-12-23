'use client'

import { useLang } from '@/lib/LanguageContext'
import { formatHarvestDate } from '@/lib/harvestSchedule'

/**
 * The one thing standing between a buyer and an order for produce that does not
 * exist yet.
 *
 * A finished harvest no longer reads "Sold out" anywhere in the shop — the
 * produce stays browsable and buyable, because the farmer will pick it again.
 * What replaces the dead button is this: the buyer is told plainly that the
 * latest harvest is gone and roughly when the next one lands, and has to say
 * yes before anything reaches their cart.
 *
 * The date comes from the farmer's own harvesting cadence
 * (src/lib/harvestSchedule.ts). When they have not set one there is no honest
 * date to give, so the sheet says so rather than inventing "next week" — a
 * vaguer promise is better than a wrong one, and the buyer is paying up front.
 */
export default function PreorderConfirm({
  produceName,
  expectedDate,
  onConfirm,
  onCancel,
}: {
  produceName: string
  expectedDate: string | null
  onConfirm: () => void
  onCancel: () => void
}) {
  const { L } = useLang()
  const when = formatHarvestDate(expectedDate)

  return (
    <div
      className="fixed inset-0 z-[160] bg-gg-primary/40 flex items-end sm:items-center justify-center"
      role="dialog"
      aria-modal="true"
      aria-labelledby="preorder-title"
    >
      <div className="bg-white w-full max-w-md rounded-t-[20px] sm:rounded-[20px] border-t border-gg-line p-5 pb-[calc(1.5rem+env(safe-area-inset-bottom))] space-y-4 shadow-[0_-8px_24px_rgba(18,48,0,0.14)]">
        <div aria-hidden className="w-10 h-1 rounded-full bg-gg-line mx-auto sm:hidden" />
        <div>
          <h2 id="preorder-title" className="gg-serif text-[20px] font-semibold text-gg-primary leading-snug">
            {L('This harvest is finished. Wait for the next one?', 'ఈ కోత అయిపోయింది. తదుపరి కోత కోసం వేచి ఉంటారా?')}
          </h2>
          <p className="text-[14px] text-gg-muted leading-relaxed mt-1.5">
            {when
              ? L(
                  `${produceName} is picked again around ${when}. Your order waits for that harvest.`,
                  `${produceName} సుమారు ${when} న మళ్లీ కోస్తారు. మీ ఆర్డర్ ఆ కోత కోసం వేచి ఉంటుంది.`,
                )
              : L(
                  `${produceName} will be picked again soon, but the farmer has not set a date. Your order waits for the next harvest.`,
                  `${produceName} త్వరలో మళ్లీ కోస్తారు, కానీ రైతు తేదీ పెట్టలేదు. మీ ఆర్డర్ తదుపరి కోత కోసం వేచి ఉంటుంది.`,
                )}
          </p>
        </div>

        {/* The farmer can still decline — say so here rather than after the
            money has moved. */}
        <p className="text-[12px] text-gg-on-warn-bg bg-gg-warn-bg rounded-xl px-3 py-2.5 leading-snug">
          {L(
            'You pay at checkout as usual. If the farmer cannot supply it, the order is declined and you are refunded in full.',
            'మీరు ఎప్పటిలాగే చెల్లిస్తారు. రైతు సరఫరా చేయలేకపోతే, ఆర్డర్ తిరస్కరించబడి మీకు పూర్తి డబ్బు తిరిగి వస్తుంది.',
          )}
        </p>

        <div className="space-y-2.5">
          <button type="button" onClick={onConfirm} className="w-full min-h-[48px] rounded-2xl bg-gg-primary text-white text-[15px] font-semibold active:opacity-90">
            {L('Yes, pre-order', 'అవును, ముందుగా ఆర్డర్ చేయండి')}
          </button>
          <button type="button" onClick={onCancel} className="w-full min-h-[48px] rounded-2xl bg-gg-surface border border-gg-line text-gg-primary text-[15px] font-semibold active:bg-gg-sage">
            {L('Not now', 'ఇప్పుడు వద్దు')}
          </button>
        </div>
      </div>
    </div>
  )
}
