'use client'

import { useEffect, useState } from 'react'
import { useLang } from '@/lib/LanguageContext'
import { CART_CARD } from '@/components/consumer/CartParts'
import { OrderCardBox, OrderTag } from '@/components/consumer/OrderParts'
import { EmptyNote, PlayIcon } from '@/components/farmer/ProfileParts'

type Media = {
  id: string
  type: 'photo' | 'video'
  url: string
  caption?: string
  language?: string
  has_subtitles?: boolean
}

export default function FarmMediaTab({ media }: { media: Record<string, unknown>[] }) {
  const { tx, L } = useLang()
  const list = media as Media[]
  const photos = list.filter((m) => m.type === 'photo')
  const videos = list.filter((m) => m.type === 'video')

  // Tapping a real farm photo opens it full-screen; placeholders aren't clickable.
  const [lightbox, setLightbox] = useState<Media | null>(null)
  useEffect(() => {
    if (!lightbox) return
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setLightbox(null) }
    window.addEventListener('keydown', onKey)
    document.body.style.overflow = 'hidden'
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = '' }
  }, [lightbox])

  return (
    <div className="space-y-4">
      {photos.length > 0 ? (
        <OrderCardBox title={tx.farmPhotos}>
          <div className="grid grid-cols-3 gap-2">
            {photos.slice(0, 12).map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => setLightbox(item)}
                className="aspect-square rounded-xl overflow-hidden bg-gg-surface-mid"
                aria-label={item.caption || L('View full photo', 'పూర్తి ఫోటో చూడండి')}
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={item.url} alt="" loading="lazy" className="w-full h-full object-cover" />
              </button>
            ))}
          </div>
        </OrderCardBox>
      ) : (
        <EmptyNote>{tx.realPhotosComing}</EmptyNote>
      )}

      {videos.length > 0 && (
        <section className="space-y-2">
          <h2 className="gg-serif text-[17px] font-semibold text-gg-primary">{tx.farmVideos}</h2>
          {videos.map((video) => (
            <a key={video.id} href={video.url} target="_blank" rel="noopener noreferrer" className={`${CART_CARD} min-h-[60px] px-4 py-3 flex items-center gap-3 text-gg-primary active:bg-gg-surface-low`}>
              <PlayIcon />
              <span className="flex-1 min-w-0">
                <span className="block text-[14px] font-semibold break-words">{video.caption ?? L('Farm video', 'పొలం వీడియో')}</span>
                {video.language && <span className="block text-[13px] text-gg-muted">{video.language}</span>}
              </span>
              {video.has_subtitles && <OrderTag tone="info">CC</OrderTag>}
            </a>
          ))}
        </section>
      )}

      {/* Full-screen photo lightbox */}
      {lightbox?.url && (
        <button
          type="button"
          onClick={() => setLightbox(null)}
          className="fixed inset-0 z-[200] bg-black/90 flex items-center justify-center p-4"
          aria-label={L('Close photo', 'ఫోటో మూసివేయండి')}
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={lightbox.url}
            alt={lightbox.caption ?? ''}
            className="max-w-full max-h-full rounded-2xl object-contain shadow-2xl"
          />
        </button>
      )}
    </div>
  )
}
