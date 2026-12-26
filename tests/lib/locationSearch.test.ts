import { describe, it, expect } from 'vitest'
import { readFileSync } from 'fs'
import { searchPlaces } from '@/lib/location'
import { localSuggestions, mergeSuggestions } from '@/components/LocationSearch'

// "Search your location" showed nothing when the online search (Photon) was
// down (2026-12-18). Built-in towns now answer instantly, offline.
describe('search the built-in town list', () => {
  it('finds a town from its first letters, any case', () => {
    expect(searchPlaces('elu').map((p) => p.name)).toContain('Eluru')
    expect(searchPlaces('TADEP')[0].name).toBe('Tadepalligudem')
  })
  it('starts-with matches come before contains matches', () => {
    const names = searchPlaces('pur', 50).map((p) => p.name.toLowerCase())
    const firstContains = names.findIndex((n) => !n.startsWith('pur'))
    if (firstContains >= 0) expect(names.slice(firstContains).every((n) => !n.startsWith('pur'))).toBe(true)
  })
  it('needs 2 letters, and caps the list', () => {
    expect(searchPlaces('e')).toEqual([])
    expect(searchPlaces('a', 6)).toEqual([])
    expect(searchPlaces('an').length).toBeLessThanOrEqual(6)
  })
  it('gives state and coordinates for the dropdown', () => {
    const s = localSuggestions('Eluru')[0]
    expect(s).toMatchObject({ name: 'Eluru', subtitle: 'Andhra Pradesh' })
    expect(s.lat).toBeGreaterThan(15)
  })
})

describe('built-in first, then online, no repeats', () => {
  it('drops an online result already listed', () => {
    const local = [{ name: 'Eluru', subtitle: 'Andhra Pradesh', lat: 16.7, lng: 81.1 }]
    const online = [
      { name: 'eluru', subtitle: 'Eluru, Andhra Pradesh', lat: 16.71, lng: 81.09 },
      { name: 'Eluru Rural', subtitle: 'Andhra Pradesh', lat: 16.72, lng: 81.1 },
    ]
    expect(mergeSuggestions(local, online).map((s) => s.name)).toEqual(['Eluru', 'Eluru Rural'])
  })
})

describe('wiring', () => {
  const src = readFileSync('src/components/LocationSearch.tsx', 'utf8')
  it('shows built-in matches before the online answer, and keeps them on error', () => {
    expect(src).toMatch(/const local = localSuggestions\(clean\)\s*\n\s*setSuggestions\(local\)/)
    expect(src).toContain('setNoResults(mergeSuggestions(villages ?? local, streets).length === 0)')
  })
})
