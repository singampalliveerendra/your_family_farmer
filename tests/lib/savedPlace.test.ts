import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { describeSavedPlace, trustedName } from '@/lib/savedPlace'
import { placeNear } from '@/lib/places'

// "✓ Farm" on the Farm location card (owner, 2026-12-26): show the real place.
const gajuwaka = { name: 'Gajuwaka', te: 'గాజువాక', mandal: 'Gajuwaka', district: 'Visakhapatnam' }
const hamlet = { name: 'Kommugudem', te: '', mandal: 'Tadepalligudem', district: 'West Godavari' }

describe('the name of a saved farm point', () => {
  it('replaces "Farm" with the village, mandal and district', () => {
    expect(describeSavedPlace('Farm', hamlet, {}, 'en')).toEqual({ title: 'Kommugudem', line: 'Tadepalligudem, West Godavari', name: 'Kommugudem' })
  })
  it('does not repeat a mandal that has the village name', () => {
    expect(describeSavedPlace('Farm', gajuwaka, {}, 'en')).toMatchObject({ title: 'Gajuwaka', line: 'Visakhapatnam' })
  })
  it('drops the profile village when the phone was somewhere else', () => {
    expect(describeSavedPlace('Tadepalligudem', gajuwaka, { village: 'Tadepalligudem' }, 'en').title).toBe('Gajuwaka')
  })
  it('keeps the profile village when the point is in that mandal', () => {
    expect(describeSavedPlace('Tadepalligudem', hamlet, { village: 'Tadepalligudem' }, 'en')).toMatchObject({ title: 'Tadepalligudem', line: 'Kommugudem, West Godavari' })
  })
  it('keeps a street or place the farmer picked, and names its village', () => {
    expect(describeSavedPlace('RTC Complex', gajuwaka, { village: 'Tadepalligudem' }, 'en')).toEqual({ title: 'RTC Complex', line: 'Gajuwaka, Visakhapatnam', name: 'RTC Complex' })
  })
  it('never takes the farmer’s own name for a place', () => {
    expect(trustedName('Ravi Kumar', null, { farmer: 'ravi kumar' })).toBeNull()
  })
  it('shows Telugu but saves the English name', () => {
    expect(describeSavedPlace('Farm', gajuwaka, {}, 'te')).toMatchObject({ title: 'గాజువాక', name: 'Gajuwaka' })
  })
  it('never shows "Farm", even before the place is known', () => {
    expect(describeSavedPlace('Farm', null, {}, 'en')).toEqual({ title: null, line: '', name: '' })
    expect(describeSavedPlace('Eluru', null, {}, 'en').title).toBe('Eluru')
  })
  it('works with the real village list', () => {
    const d = describeSavedPlace('Farm', placeNear(17.69, 83.21), {}, 'en')
    expect(d.title).toBeTruthy()
    expect(d.title).not.toBe('Farm')
    expect(d.line).toContain('Visakhapatnam')
  })
  it('both forms use it, and save the real name', () => {
    for (const f of ['src/app/farmer/dashboard/page.tsx', 'src/components/moderator/ModeratorFarmerForm.tsx']) {
      const s = readFileSync(f, 'utf8')
      expect(s, f).toContain('farmPlace.title')
      expect(s, f).toMatch(/location_name: .*farmPlace\.name/)
    }
  })
})
