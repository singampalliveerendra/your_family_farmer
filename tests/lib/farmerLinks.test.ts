import { describe, expect, it } from 'vitest'
import { cleanOtherLinks, linkKind, MAX_OTHER_LINKS, profileLinks } from '@/lib/farmerLinks'

describe('cleanOtherLinks', () => {
  it('normalises urls and trims labels', () => {
    expect(cleanOtherLinks([{ label: '  Farm WhatsApp group ', url: ' chat.whatsapp.com/AbC123 ' }])).toEqual([
      { label: 'Farm WhatsApp group', url: 'https://chat.whatsapp.com/AbC123' },
    ])
  })

  it('keeps a link without a label', () => {
    expect(cleanOtherLinks([{ url: 'myfarm.in' }])).toEqual([{ label: '', url: 'https://myfarm.in/' }])
  })

  it.each([
    ['javascript:alert(1)'],
    ['ftp://files.example.com'],
    [''],
    ['   '],
    ['x'.repeat(301)],
  ])('drops an unusable url %j', (url) => {
    expect(cleanOtherLinks([{ label: 'Bad', url }])).toEqual([])
  })

  it('drops duplicates and caps the list', () => {
    const many = Array.from({ length: 9 }, (_, i) => ({ label: `L${i}`, url: `site${i}.com` }))
    expect(cleanOtherLinks(many)).toHaveLength(MAX_OTHER_LINKS)
    expect(cleanOtherLinks([{ url: 'a.com' }, { url: 'https://a.com' }])).toHaveLength(1)
  })

  it('cuts very long labels', () => {
    expect(cleanOtherLinks([{ label: 'a'.repeat(80), url: 'a.com' }])[0].label).toHaveLength(30)
  })

  it.each([null, undefined, 'text', 42, { url: 'a.com' }, [null, 'a.com', 3]])('treats %j as no links', (raw) => {
    expect(cleanOtherLinks(raw)).toEqual([])
  })
})

describe('linkKind', () => {
  it.each([
    ['https://chat.whatsapp.com/AbC', 'whatsapp'],
    ['wa.me/919876543210', 'whatsapp'],
    ['https://t.me/myfarm', 'telegram'],
    ['m.facebook.com/myfarm', 'facebook'],
    ['https://www.instagram.com/myfarm', 'instagram'],
    ['youtu.be/abc', 'youtube'],
    ['https://x.com/myfarm', 'x'],
    ['myfarm.in', 'website'],
    ['notfacebook.com', 'website'],
    [null, 'website'],
  ] as const)('%s → %s', (url, kind) => {
    expect(linkKind(url)).toBe(kind)
  })
})

describe('profileLinks', () => {
  it('lists the fixed channels first, then the extra links, each with a safe href', () => {
    const links = profileLinks(
      { facebook_url: null, instagram_url: 'instagram.com/farm', youtube_url: 'youtube.com/@farm' },
      [
        { label: 'Our WhatsApp group', url: 'chat.whatsapp.com/xyz' },
        { label: '', url: 'myfarm.in' },
      ],
    )
    expect(links.map((l) => [l.kind, l.title.en, l.href])).toEqual([
      ['instagram', 'Instagram', 'https://instagram.com/farm'],
      ['youtube', 'YouTube', 'https://youtube.com/@farm'],
      ['whatsapp', 'Our WhatsApp group', 'https://chat.whatsapp.com/xyz'],
      ['website', 'Website', 'https://myfarm.in/'],
    ])
    expect(links[3].action.en).toBe('myfarm.in')
  })

  it('shows nothing when nothing is filled in', () => {
    expect(profileLinks({}, null)).toEqual([])
  })

  it('does not repeat a link given in a fixed box', () => {
    const links = profileLinks({ youtube_url: 'youtube.com/@farm' }, [{ label: 'My channel', url: 'https://youtube.com/@farm' }])
    expect(links).toHaveLength(1)
  })

  it('never links an unsafe value from a fixed column', () => {
    expect(profileLinks({ facebook_url: 'javascript:alert(1)' }, [])).toEqual([])
  })
})
