import { readFileSync } from 'fs'
import { createHash } from 'node:crypto'
import { join } from 'path'
import { describe, expect, it } from 'vitest'
import { newFarmerSlug, slugBase, slugHasPhone } from '@/lib/farmerSlug'
import { currentSlugFor, oldLinkHash, oldLinkOwner } from '@/lib/oldFarmerLink'

const src = (p: string) => readFileSync(join(process.cwd(), p), 'utf8')

describe('farmer page links never carry a phone number', () => {
  it('knows a link with a phone in it', () => {
    expect(slugHasPhone('f-9876543210-e6wn')).toBe(true)
    expect(slugHasPhone('a-9876543210-t2ai')).toBe(true)
    expect(slugHasPhone('kapil-korlepara-0n0')).toBe(false)
    expect(slugHasPhone(null)).toBe(false)
  })
  it('makes one from the name', () => {
    expect(slugBase('Ramu  Rao')).toBe('ramu-rao')
    expect(slugBase('రాము')).toBe('farmer')
    expect(slugBase('')).toBe('farmer')
    expect(slugBase('Ravi 98765 43210')).toBe('ravi')
    expect(slugBase('x'.repeat(90))).toHaveLength(40)
    for (const n of ['Ramu Rao', 'రాము', '9876543210', 'Ravi 98765-43210 farm', '  -- ']) {
      const s = newFarmerSlug(n)
      expect(s).toMatch(/^[a-z0-9]+(?:-[a-z0-9]+)*$/)
      expect(slugHasPhone(s)).toBe(false)
      expect(s.length).toBeLessThanOrEqual(60)
    }
  })
  it('both sign-ups and the profile form use it', () => {
    for (const p of ['src/app/api/auth/register/route.ts', 'src/app/api/aggregator/register/route.ts']) {
      expect(src(p)).toMatch(/slug = newFarmerSlug\(name\)/)
      expect(src(p)).not.toMatch(/`[fa]-\$\{phone\}/)
    }
    expect(src('src/app/farmer/dashboard/page.tsx')).toMatch(/slugHasPhone\(farmer\.slug\) \? newFarmerSlug\(name\) : farmer\.slug/)
    expect(src('src/app/api/farmer/profile/route.ts')).toMatch(/slugHasPhone\(.*\)\) delete patch\.slug/)
  })
})

describe('old links keep working', () => {
  it('the page follows an old link before saying "not found"', () => {
    expect(src('src/app/farmer/[slug]/page.tsx')).toMatch(/currentSlugFor\(slug\)[\s\S]*redirect\([\s\S]*notFound\(\)/)
  })
  it('the hash is the one the database trigger writes', () => {
    expect(oldLinkHash('f-9876543210-e6wn')).toBe(createHash('sha256').update('f-9876543210-e6wn').digest('hex'))
    expect(src('scripts/farmer-links-migration.sql')).toMatch(/encode\(sha256\(convert_to\(OLD\.slug, 'UTF8'\)\), 'hex'\)/)
  })
  it('no table yet, or no server key: simply no old link', async () => {
    const db = { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: null, error: { message: 'relation does not exist' } }) }) }) }) }
    expect(await oldLinkOwner(db as never, 'x')).toBeNull()
    const key = process.env.SUPABASE_SERVICE_ROLE_KEY
    delete process.env.SUPABASE_SERVICE_ROLE_KEY
    expect(await currentSlugFor('x')).toBeNull()
    if (key !== undefined) process.env.SUPABASE_SERVICE_ROLE_KEY = key
  })
})
