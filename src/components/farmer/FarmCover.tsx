'use client'

import { useState, useEffect, useCallback } from 'react'
import Link from 'next/link'
import { useLang } from '@/lib/LanguageContext'
import { useConsumerAuth } from '@/lib/ConsumerAuthContext'
import { profileLinks } from '@/lib/farmerLinks'
import { visitLink } from '@/lib/farmerContact'
import FarmLinkTiles from '@/components/farmer/FarmLinkTiles'
import { FarmerFace, PeopleIcon } from '@/components/farmer/ProfileParts'
import { CalendarIcon, CallIcon, ORDER_PLAIN, ORDER_PRIMARY } from '@/components/consumer/OrderParts'

type Farmer = {
  id: string
  name: string
  village: string
  district: string
  state: string
  farming_since_year: number | null
  cover_photo_url?: string | null
  photo_url?: string | null
  phone?: string | null
  facebook_url?: string | null
  instagram_url?: string | null
  youtube_url?: string | null
  /** Extra links the farmer added (WhatsApp group, website…); see src/lib/farmerLinks.ts. */
  other_links?: unknown
}

export default function FarmCover({
  farmer,
  initialFollowers = 0,
}: {
  farmer: Farmer
  initialFollowers?: number
}) {
  const { tx, L } = useLang()
  const { requireAuth } = useConsumerAuth()
  const [followed, setFollowed] = useState(false)
  const [followers, setFollowers] = useState(initialFollowers)
  const [busy, setBusy] = useState(false)
  const [lightbox, setLightbox] = useState(false)
  // Is the person looking at this public profile the farmer who owns it? Same
  // localStorage session the dashboard uses (see ProduceTab). Client-only, so
  // the server render is identical for everyone and nothing leaks to buyers.
  const [isOwner, setIsOwner] = useState(false)
  useEffect(() => {
    if (farmer.id && localStorage.getItem('yff_farmer_id') === farmer.id) setIsOwner(true)
  }, [farmer.id])

  // Load the live count + whether THIS consumer already follows (the count is
  // public; `following` is false when logged out).
  useEffect(() => {
    let cancelled = false
    fetch(`/api/farmer/${farmer.id}/follow`, { credentials: 'same-origin' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (cancelled || !j) return
        if (typeof j.count === 'number') setFollowers(j.count)
        setFollowed(!!j.following)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [farmer.id])

  // Follow/unfollow. Requires a logged-in consumer (so each person counts once);
  // an anonymous tap opens the login modal and then runs the toggle.
  const doToggle = useCallback(async () => {
    setBusy(true)
    const r = await fetch(`/api/farmer/${farmer.id}/follow`, {
      method: 'POST',
      credentials: 'same-origin',
    }).catch(() => null)
    const j = r ? await r.json().catch(() => null) : null
    if (r && r.ok && j) {
      setFollowed(!!j.following)
      if (typeof j.count === 'number') setFollowers(j.count)
    }
    setBusy(false)
  }, [farmer.id])

  const toggleFollow = () => requireAuth(() => { void doToggle() })

  // Only the channels the farmer actually filled in — the three fixed ones and
  // any extra links — each with a safe href (src/lib/farmerLinks.ts).
  const socialLinks = profileLinks(farmer, farmer.other_links)

  const place = [farmer.village, farmer.district, farmer.state].filter(Boolean).join(', ')
  // Opens WhatsApp to the farmer; null while their phone is private.
  const whatsappVisitLink = visitLink(farmer.phone, farmer.name, tx.visitWhatsApp)

  return (
    <div className="relative">
      {/* Cover — the farmer's photo, or quiet fields when there is none. */}
      <div className="relative w-full h-40 sm:h-60 md:h-72 bg-gg-sage overflow-hidden">
        {farmer.cover_photo_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={farmer.cover_photo_url} alt={`${farmer.name}'s farm`} className="w-full h-full object-cover" />
        ) : (
          <svg aria-hidden viewBox="0 0 390 160" className="w-full h-full" preserveAspectRatio="xMidYMax slice">
            <circle cx="308" cy="52" r="20" fill="#f3dfae" />
            <path d="M0 112C70 74 130 78 200 100s130 16 190-14v74H0Z" fill="#cfdfc8" />
            <path d="M0 134c80-26 170-22 240-8s110 6 150-6v40H0Z" fill="#a9c49c" />
            <path d="M20 160c40-14 90-20 150-20M90 160c40-9 90-12 150-11M190 160c40-6 90-8 170-12" fill="none" stroke="#8fb081" strokeWidth="1.5" />
          </svg>
        )}
        <span className="absolute top-3 left-4 px-3 py-1 rounded-full bg-gg-surface/95 border border-gg-line text-gg-primary text-[12px] font-semibold">
          {L('Natural farm', 'సహజ పొలం')}{farmer.farming_since_year ? ` · ${L(`since ${farmer.farming_since_year}`, `${farmer.farming_since_year} నుండి`)}` : ''}
        </span>
      </div>

      <div className="bg-white">
        <div className="max-w-lg mx-auto px-4 pb-4">
          <div className="-mt-10 relative w-20">
            {farmer.photo_url ? (
              <button type="button" onClick={() => setLightbox(true)} className="block rounded-full" aria-label={L('View full photo', 'పూర్తి ఫోటో చూడండి')}>
                <FarmerFace name={farmer.name} photo={farmer.photo_url} className="w-20 h-20 border-4 border-white" />
              </button>
            ) : (
              <FarmerFace name={farmer.name} className="w-20 h-20 border-4 border-white text-[26px]" />
            )}
          </div>

          <h1 className="gg-serif mt-2 text-[26px] font-bold text-gg-primary leading-tight break-words">{farmer.name}</h1>
          {place && <p className="mt-0.5 text-[14px] text-gg-muted leading-snug">{place}</p>}
          {/* Follower count — a plain number, shown to everyone. */}
          <p className="mt-2 flex items-center gap-1.5 text-[14px] text-gg-muted">
            <PeopleIcon />
            <span><strong className="text-gg-primary">{followers.toLocaleString('en-IN')}</strong> {followers === 1 ? L('follower', 'అనుచరుడు') : L('followers', 'అనుచరులు')}</span>
          </p>
          {farmer.phone && (
            <a href={`tel:+91${farmer.phone.replace(/\D/g, '').slice(-10)}`} className="min-h-[44px] inline-flex items-center gap-1.5 text-[15px] font-semibold text-gg-primary active:opacity-70">
              <CallIcon /> +91 {farmer.phone.replace(/\D/g, '').slice(-10)}
            </a>
          )}

          <div className="mt-3 flex gap-2">
            {/* Owner-only shortcut, straight into the profile form. Replaces
                Visit/Follow, which mean nothing on your own page. */}
            {isOwner ? (
              <Link href="/farmer/dashboard?edit=profile" className={ORDER_PRIMARY}>{tx.editProfile}</Link>
            ) : (
              <>
                <button type="button" onClick={toggleFollow} disabled={busy} aria-pressed={followed} className={followed ? ORDER_PLAIN : ORDER_PRIMARY}>
                  {followed ? tx.following : tx.follow}
                </button>
                {whatsappVisitLink && (
                  <a href={whatsappVisitLink} target="_blank" rel="noopener noreferrer" className={ORDER_PLAIN}><CalendarIcon /> {tx.scheduleVisit}</a>
                )}
              </>
            )}
          </div>

          {/* The farmer's own channels; nothing when none are filled in. Every
              href is normalised, so a non-http string is never linked. */}
          <FarmLinkTiles links={socialLinks} />
        </div>
      </div>

      {/* Full-size photo lightbox */}
      {lightbox && farmer.photo_url && (
        <button
          type="button"
          onClick={() => setLightbox(false)}
          className="fixed inset-0 z-[200] bg-black/90 flex items-center justify-center p-4"
          aria-label={L('Close photo', 'ఫోటో మూసివేయి')}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={farmer.photo_url}
            alt={farmer.name}
            className="max-w-full max-h-full rounded-2xl object-contain shadow-2xl"
          />
        </button>
      )}
    </div>
  )
}
