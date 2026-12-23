import { canDeliver, canPickup, normalizeDeliveryMode } from './fulfillment'
import type { Reachability } from './retailReach'

type Tr = (en: string, te: string) => string

/* How this product reaches this buyer, in one or two short lines for the
 * product page (2026-12-23). Said here, not first in the cart. When we don't
 * know where the buyer is, nothing is promised. */
export function deliveryNotes(
  item: { delivery_mode?: unknown; courier_type?: unknown; delivery_paid_by?: unknown },
  reach: Reachability | null,
  L: Tr,
): Array<{ key: 'transport' | 'pickup' | 'local'; text: string }> {
  const mode = normalizeDeliveryMode(item.delivery_mode)
  const notes: Array<{ key: 'transport' | 'pickup' | 'local'; text: string }> = []
  if (reach?.kind === 'transport') {
    // Cargo, anywhere in India (2026-11-11): ToPay, or the farmer pays.
    const text = item.courier_type === 'cargo' || item.courier_type === 'both'
      ? (item.delivery_paid_by === 'farmer'
          ? L('Sent by cargo, free delivery', 'కార్గో ద్వారా పంపుతారు, ఉచిత డెలివరీ')
          : L('Sent by cargo. Pay the cargo company on delivery (ToPay)', 'కార్గో ద్వారా పంపుతారు. డెలివరీ సమయంలో కార్గో కంపెనీకి చెల్లించండి (ToPay)'))
      : reach.charge > 0
        ? L(`Sent by courier, ₹${reach.charge} transport`, `కొరియర్ ద్వారా పంపుతారు, రవాణా ₹${reach.charge}`)
        : L('Sent by courier, free transport', 'కొరియర్ ద్వారా పంపుతారు, రవాణా ఉచితం')
    notes.push({ key: 'transport', text })
  }
  if (!canDeliver(mode)) {
    notes.push({ key: 'pickup', text: L('Pickup only. The farmer doesn’t deliver this', 'పికప్ మాత్రమే. రైతు దీన్ని డెలివరీ చేయరు') })
  } else if (reach?.kind === 'out_of_range') {
    notes.push({ key: 'pickup', text: L('This farmer does not deliver to your area. Pickup only', 'ఈ రైతు మీ ప్రాంతానికి డెలివరీ చేయరు. పికప్ మాత్రమే') })
  } else if (reach?.kind === 'local') {
    notes.push({ key: 'local', text: canPickup(mode) ? L('Home delivery or farm pickup', 'హోమ్ డెలివరీ లేదా పొలం వద్ద పికప్') : L('Home delivery', 'హోమ్ డెలివరీ') })
  }
  return notes
}
