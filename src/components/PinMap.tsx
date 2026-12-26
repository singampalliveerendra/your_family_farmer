'use client'

import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent as RPointerEvent } from 'react'
import { useLang } from '@/lib/LanguageContext'
import { MAX_ZOOM, MIN_ZOOM, tilesFor, toLatLng, toPixels, type LatLng, type Point } from '@/lib/mapTiles'

/* A small street map with a pin fixed in the middle: move the MAP until the pin
 * is on the right house or farm (the way delivery apps do it). OpenStreetMap
 * pictures; no map library, so it costs a phone nothing until it is opened.
 * One finger moves, two fingers or + / − zoom, arrow keys work too. */

export default function PinMap({ center, zoom, onCenter, onZoom }: {
  center: LatLng
  zoom: number
  onCenter: (c: LatLng) => void
  onZoom: (z: number) => void
}) {
  const { L } = useLang()
  const boxRef = useRef<HTMLDivElement>(null)
  const [size, setSize] = useState({ w: 0, h: 0 })
  const [failed, setFailed] = useState(false)
  const fingers = useRef(new Map<number, Point>())
  const pinch = useRef(0)
  // The newest centre, for several moves inside one frame.
  const at = useRef(center)
  useEffect(() => { at.current = center }, [center])

  useLayoutEffect(() => {
    const el = boxRef.current
    if (!el) return
    const read = () => setSize({ w: el.clientWidth, h: el.clientHeight })
    read()
    const ro = new ResizeObserver(read)
    ro.observe(el)
    return () => ro.disconnect()
  }, [])

  const moveBy = useCallback((dx: number, dy: number) => {
    const p = toPixels(at.current, zoom)
    at.current = toLatLng({ x: p.x - dx, y: p.y - dy }, zoom)
    onCenter(at.current)
  }, [zoom, onCenter])

  const zoomBy = useCallback((d: number) => {
    const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom + d))
    if (z !== zoom) { setFailed(false); onZoom(z) }
  }, [zoom, onZoom])

  const spread = () => {
    const [a, b] = [...fingers.current.values()]
    return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0
  }
  const down = (e: RPointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId)
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    pinch.current = spread()
  }
  const move = (e: RPointerEvent<HTMLDivElement>) => {
    const was = fingers.current.get(e.pointerId)
    if (!was) return
    fingers.current.set(e.pointerId, { x: e.clientX, y: e.clientY })
    if (fingers.current.size === 1) { moveBy(e.clientX - was.x, e.clientY - was.y); return }
    const now = spread()
    if (!pinch.current) { pinch.current = now; return }
    if (now / pinch.current > 1.5) { zoomBy(1); pinch.current = now }
    else if (now / pinch.current < 0.67) { zoomBy(-1); pinch.current = now }
  }
  const up = (e: RPointerEvent<HTMLDivElement>) => {
    fingers.current.delete(e.pointerId)
    pinch.current = 0
  }

  const btn = 'flex h-11 w-11 items-center justify-center bg-white text-[22px] font-semibold leading-none text-gg-primary active:bg-gg-surface-low disabled:opacity-40'
  return (
    <div className="relative h-full w-full overflow-hidden bg-gg-surface-mid">
      <div
        ref={boxRef}
        role="application"
        tabIndex={0}
        aria-label={L('Map. Move it to put the pin on your place. Arrow keys move, plus and minus zoom.', 'మ్యాప్. పిన్ మీ స్థలంపై ఉండేలా జరపండి.')}
        className="absolute inset-0 cursor-grab touch-none select-none outline-none active:cursor-grabbing focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-gg-primary"
        onPointerDown={down}
        onPointerMove={move}
        onPointerUp={up}
        onPointerCancel={up}
        onKeyDown={(e) => {
          const step: Record<string, [number, number]> = { ArrowUp: [0, 40], ArrowDown: [0, -40], ArrowLeft: [40, 0], ArrowRight: [-40, 0] }
          if (step[e.key]) { e.preventDefault(); moveBy(...step[e.key]) }
          else if (e.key === '+' || e.key === '=') zoomBy(1)
          else if (e.key === '-') zoomBy(-1)
        }}
      >
        {size.w > 0 && tilesFor(center, zoom, size.w, size.h).map((t) => (
          // Plain img on purpose: map pictures are already small, and their
          // rules ask browsers to fetch them directly.
          // eslint-disable-next-line @next/next/no-img-element
          <img key={t.key} src={t.url} alt="" draggable={false} width={256} height={256} onError={() => setFailed(true)} onLoad={() => setFailed(false)}
            className="pointer-events-none absolute max-w-none" style={{ left: t.left, top: t.top, width: 256, height: 256 }} />
        ))}
      </div>

      {/* The pin: its tip is the exact middle of the map. */}
      <svg aria-hidden viewBox="0 0 32 42" className="pointer-events-none absolute left-1/2 top-1/2 h-[46px] w-[35px] -translate-x-1/2 -translate-y-full drop-shadow-md">
        <path d="M16 41C16 41 30 26 30 15A14 14 0 0 0 2 15C2 26 16 41 16 41Z" fill="#123000" stroke="#fff" strokeWidth="2" />
        <circle cx="16" cy="15" r="5" fill="#fff" />
      </svg>
      <span aria-hidden className="pointer-events-none absolute left-1/2 top-1/2 h-1.5 w-1.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-gg-primary/60" />

      {failed && (
        <p role="status" className="pointer-events-none absolute inset-x-3 top-3 rounded-xl bg-white/95 px-3 py-2 text-center text-[13px] font-medium text-gg-primary">
          {L('The map picture is not loading. You can still confirm this place.', 'మ్యాప్ చిత్రం లోడ్ కావడం లేదు. అయినా ఈ స్థలాన్ని నిర్ధారించవచ్చు.')}
        </p>
      )}

      <div className="absolute right-3 top-1/2 -translate-y-1/2 divide-y divide-gg-line overflow-hidden rounded-xl border border-gg-line shadow-sm">
        <button type="button" onClick={() => zoomBy(1)} disabled={zoom >= MAX_ZOOM} aria-label={L('Zoom in', 'దగ్గరగా')} className={btn}>+</button>
        <button type="button" onClick={() => zoomBy(-1)} disabled={zoom <= MIN_ZOOM} aria-label={L('Zoom out', 'దూరంగా')} className={btn}>−</button>
      </div>
      <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer" className="absolute bottom-0 right-0 rounded-tl-md bg-white/85 px-1.5 py-0.5 text-[11px] text-gg-muted">© OpenStreetMap</a>
    </div>
  )
}
