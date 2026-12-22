import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { HEADER_AT_TOP, nextHeaderScroll } from '@/lib/headerHide'

// Owner, 2026-12-22: the header goes away while scrolling the harvests and
// comes back on a small scroll up.
const H = 88
const run = (ys: number[], max?: number) => ys.reduce((s, y) => nextHeaderScroll(s, y, H, max), HEADER_AT_TOP)

describe('header hides on scroll down, returns on scroll up', () => {
  it('at the top it always shows', () => {
    expect(run([0, 40, 88]).hidden).toBe(false)
    expect(run([0, 400, 900, 60]).hidden).toBe(false)
  })
  it('scrolling down hides it, in one jump or in tiny steps', () => {
    expect(run([0, 500]).hidden).toBe(true)
    expect(run(Array.from({ length: 60 }, (_, i) => i * 5)).hidden).toBe(true)
  })
  it('a small scroll up brings it back, even in tiny steps', () => {
    expect(run([0, 500, 470]).hidden).toBe(false)
    expect(run([0, 500, 495, 490, 485, 480, 475, 470]).hidden).toBe(false)
  })
  it('thumb jitter does not flip it', () => {
    expect(run([0, 500, 490, 500, 488, 495]).hidden).toBe(true)
    expect(run([0, 500, 460, 465, 462, 468]).hidden).toBe(false)
  })
  it('the bounce at the end of the page does not bring it back', () => {
    expect(run([0, 2000, 2080, 2040, 2000], 2000).hidden).toBe(true)
  })
  it('only the buyer home asks for it, and a keyboard user can still reach it', () => {
    const src = (p: string) => readFileSync(join(__dirname, '../..', p), 'utf8')
    expect(src('src/app/consumer/page.tsx')).toMatch(/<GlobalNav[^>]*\bhideOnScroll\b/)
    expect(src('src/app/farmer/dashboard/page.tsx')).not.toMatch(/hideOnScroll/)
    expect(src('src/components/consumer/GlobalNav.tsx')).toMatch(/onFocusCapture/)
  })
})
