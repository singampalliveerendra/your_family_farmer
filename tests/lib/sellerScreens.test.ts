import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'

// The farmer / aggregator screens in the shop look (2026-12-24). The client's
// rule for the redesign: text and decoration may go, features and routes may not.
const src = (p: string) => readFileSync(p, 'utf8')
const dash = src('src/app/farmer/dashboard/page.tsx')
const main = dash.slice(dash.indexOf('export default function FarmerDashboard'), dash.indexOf('function ProfileEditModal('))
const profile = dash.slice(dash.indexOf('function ProfileEditModal('), dash.indexOf('function ProduceListingForm('))

describe('seller dashboard keeps every way in', () => {
  it.each([
    '?tab=reviews', '<ShareProduceButton', '<SubscriptionStatusCard', '"/aggregator/farmers"', '<NotificationPermissionBanner',
    '/farmer/dashboard/orders?status=pending', '<WholesaleLowStockAlerts', '/farmer/dashboard/orders?time=today',
    '/farmer/dashboard/orders?status=approved&time=all', '<EarningsCard', '<BuyerViewSwitch', 'tel:${r.requester_phone}', 'https://wa.me/91',
    '<DemandSupplyChart', '"/farmer/dashboard/quick-edit"', '<ProduceListingForm', '<FarmPhotosSection', '<ManageListingsModal',
    '"/farmer/complaints"', '<DefaultDashboardSetting shop', '<SellerSwitchRole', '"/privacy"', '"/delete-account?as=seller"',
  ])('%s', (s) => expect(main).toContain(s))
  it('the revenue tile says which days it covers', () => {
    expect(main).toContain("L('Revenue this week'")
  })
})

describe('seller Orders page (shop look, 2026-12-30) keeps every action', () => {
  const page = src('src/app/farmer/dashboard/orders/page.tsx')
  const card = src('src/components/farmer/OrderCard.tsx')
  it.each([
    '<OrderSearchBox shop', '<AggregatorOrdersTabs', 'STATUS_CHIPS.map', 'TIME_CHIPS.map', 'setShowReport(true)', '<OrderReportSheet',
    '<DeclineReasonSheet', '<DeclineSuccessSheet', '<HistoryCard', 'countFor(key)', 'rupees(revenue)', 'order.refund_status', 'farmer_resolved_at',
  ])('page: %s', (s) => expect(page).toContain(s))
  it.each([
    'onApprove(fulfillmentDate)', 'onClick={onDecline}', 'onClick={onAcknowledge}', 'onClick={onMarkPaid}', 'onClick={onMarkShipped}',
    'submitCode(onConfirmPickup)', 'submitCode(onConfirmDelivery)', "onUpdatePaymentStatus('completed')", "onUpdatePaymentStatus('failed')",
    "onUpdatePaymentStatus('pending')", 'onSetFulfillmentDate(newDate, rescheduleReason.trim())', '<ResolveOrderButton shop', '<DeliveryTagForFarmer',
    '<WholesaleOrderBadge', '<PreorderBadge', 'order.is_self_order', 'order.cargo_service', 'order.utr_number', 'href={`tel:${rider.phone}`}',
  ])('card: %s', (s) => expect(card).toContain(s))
  it('both phone numbers can be called, and calling does not open the order', () => {
    const parts = src('src/components/farmer/SellerOrderParts.tsx')
    expect(parts.match(/href=\{`tel:[^`]+`\} onClick=\{stop\}/g)).toHaveLength(2)
  })
  it('a decline reason is saved in the same English words as before', () => {
    const sheet = src('src/components/farmer/DeclineSheets.tsx')
    for (const w of ['Stock finished', 'Not available this week', 'Price changed', 'Incorrect order details']) expect(sheet).toContain(`save: '${w}'`)
    expect(sheet).toContain('setSelected(save)')
  })
  it('order details keeps the plain resolve box', () => {
    expect(src('src/app/farmer/dashboard/orders/[id]/page.tsx')).not.toMatch(/<ResolveOrderButton shop/)
  })
})

describe('edit profile', () => {
  it('Save, Cancel and the error stay outside the scrolling part', () => {
    const scroll = profile.indexOf('overflow-y-auto overscroll-contain')
    const card = profile.indexOf('<DeliverySettingsCard shop')
    const err = profile.indexOf('{error && <p role="alert"')
    expect(scroll).toBeGreaterThan(-1)
    expect(card).toBeGreaterThan(scroll)
    expect(err).toBeGreaterThan(card)
    expect(profile.indexOf('onClick={handleSave}')).toBeGreaterThan(err)
  })
  it('aggregator-only boxes stay hidden from farmers', () => {
    const at = profile.indexOf('{isAggregator && (')
    expect(at).toBeGreaterThan(-1)
    expect(profile.indexOf('value={howWeAggregate}')).toBeGreaterThan(at)
  })
})

describe('shared parts keep the plain look for the moderator', () => {
  it('only the seller asks for the shop look', () => {
    const mod = src('src/app/moderator/farmers/[id]/edit/page.tsx')
    expect(mod).toMatch(/<DeliverySettingsCard/)
    expect(mod).toMatch(/<SourceFarmersManager/)
    expect(mod).not.toMatch(/\bshop\b/)
  })
  it('saving delivery settings does not throw away its own "Saved" message', () => {
    expect(src('src/components/DeliverySettings.tsx')).not.toContain('key={JSON.stringify(settings)}')
  })
})
