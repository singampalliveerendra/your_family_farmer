'use client'

import { useLang } from '@/lib/LanguageContext'
import type { LinkKind, ProfileLink } from '@/lib/farmerLinks'

// The farmer's channels on their public profile, as big tappable tiles in each
// service's own colour, so buyers notice them and can follow the farm.
// Two per row on a phone; a lone last tile takes the full row.
//
// Colours are the brands' darker shades where needed so white text stays
// readable (WhatsApp/Telegram's light greens and blues fail contrast).

const TILE_STYLES: Record<LinkKind, string> = {
  facebook: 'bg-[#1877F2]',
  instagram: 'bg-gradient-to-br from-[#F58529] via-[#DD2A7B] to-[#8134AF]',
  youtube: 'bg-[#CC0000]',
  whatsapp: 'bg-[#128C7E]',
  telegram: 'bg-[#1C7FB0]',
  x: 'bg-gray-900',
  website: 'bg-green-700',
}

/** Simple, recognisable brand marks (white, 24px). Decorative: the tile text names the service. */
function LinkIcon({ kind }: { kind: LinkKind }) {
  const common = { width: 26, height: 26, viewBox: '0 0 24 24', 'aria-hidden': true as const }
  switch (kind) {
    case 'facebook':
      return (
        <svg {...common} fill="currentColor">
          <path d="M14 8h3V4h-3c-2.8 0-4.5 1.8-4.5 4.6V11H7v4h2.5v9h4v-9h3l.5-4h-3.5V9c0-.6.4-1 1-1z" />
        </svg>
      )
    case 'instagram':
      return (
        <svg {...common} fill="none" stroke="currentColor" strokeWidth={2}>
          <rect x="3" y="3" width="18" height="18" rx="5" />
          <circle cx="12" cy="12" r="4" />
          <circle cx="17.5" cy="6.5" r="1" fill="currentColor" stroke="none" />
        </svg>
      )
    case 'youtube':
      return (
        <svg {...common} fill="currentColor">
          <path d="M22 8.2c-.2-1.6-1-2.6-2.6-2.8C17.2 5.1 12 5.1 12 5.1s-5.2 0-7.4.3C3 5.6 2.2 6.6 2 8.2 1.8 9.4 1.8 12 1.8 12s0 2.6.2 3.8c.2 1.6 1 2.6 2.6 2.8 2.2.3 7.4.3 7.4.3s5.2 0 7.4-.3c1.6-.2 2.4-1.2 2.6-2.8.2-1.2.2-3.8.2-3.8s0-2.6-.2-3.8zM10 15.2V8.8l5.4 3.2L10 15.2z" />
        </svg>
      )
    case 'whatsapp':
      return (
        <svg {...common} fill="none" stroke="currentColor" strokeWidth={2} strokeLinejoin="round">
          <path d="M4 20l1.3-3.9A8 8 0 1 1 8 18.8L4 20z" />
          <path d="M9.2 8.6c.2-.4.6-.4.8-.1l.8 1.6c.1.3 0 .5-.2.7l-.5.5c.5 1 1.3 1.8 2.4 2.4l.5-.5c.2-.2.5-.3.7-.2l1.6.8c.3.2.3.6-.1.9-1 .8-2.3.7-3.7-.2-1.3-.8-2.4-2-3-3.3-.4-1-.2-1.9.5-2.6z" fill="currentColor" stroke="none" />
        </svg>
      )
    case 'telegram':
      return (
        <svg {...common} fill="currentColor">
          <path d="M21.5 3.5L2.8 10.7c-.9.4-.9 1.6.1 1.9l4.6 1.4 1.8 5.6c.3.8 1.3 1 1.9.4l2.6-2.5 4.6 3.4c.7.5 1.7.1 1.9-.8l3-14.6c.2-1.1-.8-1.9-1.8-1.5zM9.6 14.4l-.4 3.6-1.4-4.5 9.9-6.4-8.1 7.3z" />
        </svg>
      )
    case 'x':
      return (
        <svg {...common} fill="currentColor">
          <path d="M17.7 3h3.1l-6.8 7.8L22 21h-6.3l-4.9-6.4L5.1 21H2l7.3-8.4L1.8 3h6.4l4.4 5.9L17.7 3zm-1.1 16.2h1.7L7.5 4.7H5.7l10.9 14.5z" />
        </svg>
      )
    default:
      return (
        <svg {...common} fill="none" stroke="currentColor" strokeWidth={2} strokeLinecap="round" strokeLinejoin="round">
          <circle cx="12" cy="12" r="9" />
          <path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z" />
        </svg>
      )
  }
}

export default function FarmLinkTiles({ links }: { links: ProfileLink[] }) {
  const { L } = useLang()
  if (links.length === 0) return null

  return (
    <section aria-label={L('Follow this farm', 'ఈ పొలాన్ని ఫాలో అవ్వండి')} className="mt-4">
      <p className="text-[11px] font-bold uppercase tracking-wide text-gray-500 mb-2">
        {L('Follow this farm', 'ఈ పొలాన్ని ఫాలో అవ్వండి')}
      </p>
      <div className="grid grid-cols-2 gap-2.5">
        {links.map((link, i) => (
          <a
            key={link.href}
            href={link.href}
            target="_blank"
            rel="noopener noreferrer"
            className={`${TILE_STYLES[link.kind]} ${
              links.length % 2 === 1 && i === links.length - 1 ? 'col-span-2' : ''
            } flex items-center gap-3 min-h-[64px] rounded-2xl px-3.5 py-3 text-white shadow-sm active:scale-[0.98] transition-transform`}
          >
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/20">
              <LinkIcon kind={link.kind} />
            </span>
            <span className="min-w-0">
              <span className="block text-sm font-extrabold leading-tight line-clamp-2 break-words">{L(link.title.en, link.title.te)}</span>
              <span className="block text-[11px] font-semibold text-white/90 leading-snug truncate">
                {L(link.action.en, link.action.te)} →
              </span>
            </span>
          </a>
        ))}
      </div>
    </section>
  )
}
