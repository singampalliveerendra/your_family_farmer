// Shown only on Vercel Preview builds (the staging/test site).
// NEXT_PUBLIC_VERCEL_ENV is set by Vercel itself: 'production' on main,
// 'preview' on every other branch. Production therefore never renders this.
export default function StagingBanner() {
  if (process.env.NEXT_PUBLIC_VERCEL_ENV !== 'preview') return null

  return (
    // A small floating pill, not a full-width bar (owner, 2026-12-21): it
    // still says "test" on every screen without taking a row off the page.
    // Bottom-left, above the bottom menu bar; taps pass through it.
    <div
      role="status"
      title="Test site — test data, test payments. Not the real Go Grameen."
      className="pointer-events-none fixed left-2 bottom-[calc(76px+env(safe-area-inset-bottom))] z-[100] rounded-full bg-amber-400/95 px-2.5 py-1 text-[10px] font-bold text-amber-950 shadow-md"
    >
      ⚠️ TEST SITE
    </div>
  )
}
