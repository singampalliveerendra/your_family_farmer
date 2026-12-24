import { readFileSync } from 'fs'
import { join } from 'path'
import { describe, expect, it } from 'vitest'

const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

// Gaps found while redesigning the buyer's order pages (2026-12-24).
describe('buyer order details', () => {
  const page = src('src/app/consumer/orders/[id]/page.tsx')
  it('bill and receipt show the same total, delivery included', () => {
    expect(page).toMatch(/const orderTotal = .*total_price.*platform_fee.*delivery_fee/)
    expect(page.match(/₹\{orderTotal\(order\)\}/g)).toHaveLength(2)
  })
  it('the address shows with a rider and when the farmer delivers', () => {
    expect(page.match(/<DeliveryAddress order=\{order\} \/>/g)).toHaveLength(2)
  })
  it('cancelling warns about a deposit: shared sheet, and the server sends the amount', () => {
    expect(page).toMatch(/<CancelOrderModal/)
    expect(src('src/app/api/consumer/orders/[id]/route.ts')).toMatch(/cod_deposit, cod_balance_due/)
  })
})
