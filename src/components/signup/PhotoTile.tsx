'use client'

import { useId, useRef, useState } from 'react'
import { compressImage } from '@/lib/compressImage'
import { uploadFarmImage } from '@/lib/farmImageUpload'
import type { UploadKind } from '@/lib/sellerWriteRules'
import { CameraIcon } from '@/components/farmer/SellerParts'

/* One photo, one tap: the phone asks Camera or Gallery by itself. It is made
 * small and sent while the person fills in the rest, so the button at the
 * bottom has nothing to wait for. */

type Translate = (en: string, te: string) => string

export default function PhotoTile({ label, url, kind, farmerId, compact = false, onChange, onBusy, L }: {
  label: string
  /** '' = no photo yet. */
  url: string
  kind: UploadKind
  /** Only for a moderator: whose photo it is. */
  farmerId?: string | null
  /** A button-high tile beside a text box. */
  compact?: boolean
  onChange: (url: string) => void
  /** +1 when a photo starts going up, -1 when it is done. */
  onBusy: (n: 1 | -1) => void
  L: Translate
}) {
  const id = useId()
  const [state, setState] = useState<'idle' | 'busy' | 'failed'>('idle')
  const input = useRef<HTMLInputElement>(null)

  const pick = async (file: File | undefined) => {
    if (input.current) input.current.value = '' // the same photo again must count as a pick
    if (!file || state === 'busy') return
    setState('busy')
    onBusy(1)
    // A paper must stay readable: a little larger than a face.
    const small = await compressImage(file, kind === 'profile' ? 800 : 1280, 0.75)
    const r = await uploadFarmImage(small, kind, farmerId).catch(() => ({ url: null }))
    onBusy(-1)
    setState(r.url ? 'idle' : 'failed')
    if (r.url) onChange(r.url)
  }

  const done = url !== '' && state === 'idle'
  const text = state === 'busy' ? L('Adding…', 'చేరుస్తోంది…') : state === 'failed' ? L('Did not upload. Tap to try again.', 'అప్‌లోడ్ కాలేదు. మళ్ళీ నొక్కండి.') : label
  const box = compact
    ? `flex min-h-[48px] items-center justify-center gap-2 rounded-xl border px-3 py-1.5 text-[14px] font-semibold leading-tight ${url ? 'border-gg-primary' : 'border-gg-line'} bg-gg-sage`
    : `relative flex h-full min-h-[104px] flex-col items-center justify-center gap-2 overflow-hidden rounded-2xl border px-3 py-3 text-center text-[15px] font-semibold leading-tight ${url ? 'border-gg-primary bg-gg-sage' : 'border-dashed border-gg-muted/50 bg-white'}`
  return (
    <div className="min-w-0">
      <label htmlFor={id} className={`${box} cursor-pointer text-gg-primary focus-within:outline focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-gg-primary active:opacity-80`}>
        {/* eslint-disable-next-line @next/next/no-img-element -- our own small photo, straight from storage */}
        {url && <img src={url} alt="" className={compact ? 'h-9 w-9 rounded-lg object-cover' : 'absolute inset-0 h-full w-full object-cover'} />}
        {state === 'busy'
          ? <span aria-hidden className="relative h-6 w-6 animate-spin rounded-full border-2 border-gg-primary border-t-transparent bg-white/70" />
          : !url && <span aria-hidden className={compact ? '' : 'flex h-11 w-11 items-center justify-center rounded-full bg-gg-sage'}><CameraIcon /></span>}
        <span role="status" className={`relative min-w-0 ${state === 'failed' ? 'text-red-800' : ''} ${url && !compact ? 'mt-auto rounded-full bg-white/95 px-3 py-1 text-[13px]' : ''}`}>
          {done ? <><span className="sr-only">{label} </span>✓ {L('Change', 'మార్చండి')}</> : text}
        </span>
        <input ref={input} id={id} type="file" accept="image/*" disabled={state === 'busy'} onChange={(e) => void pick(e.target.files?.[0])} className="sr-only" />
      </label>
    </div>
  )
}
