'use client'

import Link from 'next/link'
import Image from 'next/image'
import { useLang } from '@/lib/LanguageContext'
import { SproutMark } from '@/components/BrandLogo'
import LanguageToggle from '@/components/LanguageToggle'
import HomeInstallCta from '@/components/home/HomeInstallCta'
import HomeApkCta from '@/components/home/HomeApkCta'
import RoleSelect from '@/components/home/RoleSelect'
import HomeSettings from '@/components/home/HomeSettings'
import { useHomeTheme } from '@/lib/homeTheme'
import { activeSocialLinks } from '@/lib/social'
import type { PlanRow } from '@/lib/subscriptionPlans'

/* The body of /home.
 *
 * A client island rather than part of the server page, because the landing page
 * carries the language chooser: the visitor picks English or Telugu here,
 * BEFORE they continue into the app, so every word on this page has to switch
 * with the toggle. The install CTA and the role list were already client
 * components for the same reason.
 *
 * It still server-renders — this is SSR + hydration, not client-only fetching —
 * so the first paint and the 10-minute cache in page.tsx are unaffected. Only
 * the photos come from the server, as props. */

type Shot = { id: string; name: string; image_url: string }

// [English, తెలుగు] throughout, matching RoleSelect.
type Pair = [string, string]

/* The header's section nav. Mostly sections further down this same page; the
 * two role explainers (2026-11-04) are the exception, since they ARE what a
 * farmer or aggregator came to read. */
// Resolved once: the list is a constant, not state.
const SOCIALS = activeSocialLinks()

const NAV: { href: string; label: Pair }[] = [
  { href: '/home/farmer', label: ['For farmers', 'రైతుల కోసం'] },
  { href: '/home/aggregator#plans', label: ['Aggregator plans', 'అగ్రిగేటర్ ప్లాన్లు'] },
  { href: '#android', label: ['Android app', 'ఆండ్రాయిడ్ యాప్'] },
  { href: '#how', label: ['How it works', 'ఎలా పనిచేస్తుంది'] },
  { href: '#about', label: ['About', 'మా గురించి'] },
  { href: '#contact', label: ['Contact', 'సంప్రదించండి'] },
]

const FEATURES: { icon: string; title: Pair; body: Pair }[] = [
  {
    icon: '🌾',
    title: ['Straight from the farm', 'నేరుగా పొలం నుండి'],
    body: [
      'You buy from the grower. Nobody stands in between taking a cut.',
      'పండించిన రైతు నుండే మీరు కొంటారు. మధ్యలో ఎవరూ కమీషన్ తీసుకోరు.',
    ],
  },
  {
    icon: '⏱️',
    title: ['Harvested-today clock', 'నేటి కోత గడియారం'],
    body: [
      'Every listing shows when it was actually picked. Freshness you can check, not a claim.',
      'ప్రతి ఉత్పత్తికి కోసిన సమయం కనిపిస్తుంది. తాజాదనం అనేది మాట కాదు — మీరే చూడొచ్చు.',
    ],
  },
  {
    icon: '🧑‍🌾',
    title: ['The farmer is named', 'రైతు పేరు కనిపిస్తుంది'],
    body: [
      'Even when an aggregator sells it, the grower’s name travels with the produce.',
      'అగ్రిగేటర్ అమ్మినా, పండించిన రైతు పేరు ఉత్పత్తితో పాటే వస్తుంది.',
    ],
  },
  {
    icon: '🚙',
    title: ['Pickup or delivery', 'మీరే తీసుకెళ్లండి లేదా డెలివరీ'],
    body: [
      'Collect from the farm, or have a local rider bring it to your door.',
      'పొలం నుండి తీసుకోండి, లేదా స్థానిక రైడర్ మీ ఇంటికి తెస్తారు.',
    ],
  },
  {
    icon: '🔒',
    title: ['Pay securely', 'సురక్షితమైన చెల్లింపు'],
    body: [
      'UPI and cards through Cashfree. Refunds handled automatically if an order is declined.',
      'క్యాష్‌ఫ్రీ ద్వారా UPI, కార్డులు. ఆర్డర్ తిరస్కరిస్తే రీఫండ్ ఆటోమేటిక్‌గా వస్తుంది.',
    ],
  },
  {
    icon: '🗣️',
    title: ['English & తెలుగు', 'English & తెలుగు'],
    body: [
      'The whole app switches language in one tap.',
      'ఒక్క ట్యాప్‌తో యాప్ మొత్తం భాష మారుతుంది.',
    ],
  },
]

const STEPS: { n: string; title: Pair; body: Pair }[] = [
  {
    n: '01',
    title: ['Install in one tap', 'ఒక్క ట్యాప్‌లో ఇన్‌స్టాల్'],
    body: [
      'No Play Store, no 50 MB download. It installs from the browser in seconds.',
      'ప్లే స్టోర్ అవసరం లేదు, 50 MB డౌన్‌లోడ్ లేదు. బ్రౌజర్ నుండే సెకన్లలో ఇన్‌స్టాల్ అవుతుంది.',
    ],
  },
  {
    n: '02',
    title: ['See today’s harvest', 'నేటి కోత చూడండి'],
    body: [
      'Real produce, real farms near you, with the picking time on every card.',
      'మీ దగ్గరి నిజమైన పొలాలు, నిజమైన ఉత్పత్తులు — ప్రతి కార్డుపై కోసిన సమయం.',
    ],
  },
  {
    n: '03',
    title: ['Order direct', 'నేరుగా ఆర్డర్ చేయండి'],
    body: [
      'Pick up from the farm or get it delivered. The farmer gets paid, not a middleman.',
      'పొలం నుండి తీసుకోండి లేదా డెలివరీ పొందండి. డబ్బు రైతుకు చేరుతుంది, మధ్యవర్తికి కాదు.',
    ],
  },
]

export default function HomeLanding({
  shots,
  installs,
  plans = [],
}: {
  shots: Shot[]
  /** Devices that have installed the app — the badge beside Download. */
  installs: number | null
  /** Active aggregator plans — only the Aggregator card's badge uses them. */
  plans?: PlanRow[]
}) {
  const { L } = useLang()
  // The language pill is a white-on-translucent-white lockup built for the
  // dark header; on the light page that pill is invisible, so it switches
  // to the variant made for white headers.
  const theme = useHomeTheme()

  return (
    <main className="gghome relative min-h-screen overflow-x-hidden bg-[#f6f9f0] text-green-950 dark:bg-[#04140b] dark:text-white">
      {/* Scoped to .gghome and prefixed, so nothing here can reach any other
          page's styles. Keyframes only — layout stays in Tailwind. */}
      <style>{`
        @keyframes gghome-rise { from { opacity: 0; transform: translateY(18px) } to { opacity: 1; transform: none } }
        @keyframes gghome-float { 0%, 100% { transform: translateY(0) } 50% { transform: translateY(-16px) } }
        @keyframes gghome-drift { 0%, 100% { transform: translate(0, 0) scale(1) } 50% { transform: translate(4%, -6%) scale(1.12) } }
        @keyframes gghome-sheen { from { background-position: 0% 50% } to { background-position: 200% 50% } }
        .gghome-rise  { animation: gghome-rise .7s cubic-bezier(.2,.7,.3,1) both }
        .gghome-float { animation: gghome-float 7s ease-in-out infinite }
        .gghome-blob  { animation: gghome-drift 18s ease-in-out infinite }
        .gghome-grad  {
          background: linear-gradient(100deg, #4d7c0f, #15803d, #3f6212, #4d7c0f);
          background-size: 200% 100%;
          -webkit-background-clip: text; background-clip: text; color: transparent;
          animation: gghome-sheen 7s linear infinite;
        }
        .gg-dark .gghome-grad { background-image: linear-gradient(100deg, #d9f99d, #4ade80, #a3e635, #d9f99d) }
        .gghome-card { transition: transform .25s ease, border-color .25s ease, background-color .25s ease }
        .gghome-card:hover { transform: translateY(-3px) }
        .gghome-grid {
          background-image:
            linear-gradient(rgba(22,101,52,.07) 1px, transparent 1px),
            linear-gradient(90deg, rgba(22,101,52,.07) 1px, transparent 1px);
          background-size: 46px 46px;
          mask-image: radial-gradient(ellipse 80% 60% at 50% 0%, #000 40%, transparent 100%);
          -webkit-mask-image: radial-gradient(ellipse 80% 60% at 50% 0%, #000 40%, transparent 100%);
        }
        .gg-dark .gghome-grid {
          background-image:
            linear-gradient(rgba(163,230,53,.07) 1px, transparent 1px),
            linear-gradient(90deg, rgba(163,230,53,.07) 1px, transparent 1px);
        }
        /* The header nav jumps down the page; ease it so the reader keeps
           their bearings. Scoped to this page — the tag unmounts with it. */
        html { scroll-behavior: smooth }
        /* Anyone who has asked the OS for less motion gets a still page. */
        @media (prefers-reduced-motion: reduce) {
          .gghome-rise, .gghome-float, .gghome-blob, .gghome-grad { animation: none !important }
          .gghome-card:hover { transform: none }
          html { scroll-behavior: auto }
        }
      `}</style>

      {/* ── Ambient background ─────────────────────────────────────── */}
      <div aria-hidden className="pointer-events-none absolute inset-0 overflow-hidden">
        <div className="gghome-grid absolute inset-x-0 top-0 h-[70vh]" />
        <div className="gghome-blob absolute -left-24 -top-24 h-80 w-80 rounded-full bg-emerald-400/20 blur-3xl dark:bg-emerald-500/20" />
        <div className="gghome-blob absolute -right-20 top-40 h-96 w-96 rounded-full bg-lime-300/35 blur-3xl dark:bg-lime-400/15" style={{ animationDelay: '3s' }} />
        <div className="gghome-blob absolute bottom-0 left-1/3 h-80 w-80 rounded-full bg-teal-300/25 blur-3xl dark:bg-teal-400/10" style={{ animationDelay: '6s' }} />
      </div>

      {/* ── Header ─────────────────────────────────────────────────── */}
      <header className="relative z-20 mx-auto max-w-6xl px-4 py-4">
        <div className="flex items-center justify-between">
          {/* min-w-0 + truncate: at 390px the wordmark gives way before the
              Download pill does, so the CTA can never be pushed off-screen. */}
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-[14px] bg-gradient-to-br from-green-500 to-green-700 ring-1 ring-green-900/10 dark:ring-white/15">
              <SproutMark className="h-5 w-5 text-[#f4f7ec]" />
            </span>
            <span className="brand-wordmark truncate text-[15px] font-bold leading-none">{L('Go Grameen', 'గో గ్రామీణ్')}</span>
          </div>
          {/* Download is what the page is for, so it takes the loud pill up
              here too. "Open the app" drops to a quiet secondary link and hides
              below sm, so the row still fits at 390px — which is also why the
              language toggle runs at its `sm` size here. */}
          <div className="flex shrink-0 items-center gap-2">
            <LanguageToggle size="sm" variant={theme === 'dark' ? 'dark' : 'light'} />
            <Link
              href="/consumer"
              className="hidden rounded-full border border-green-900/12 bg-white px-4 py-2 text-xs font-bold text-green-900/75 shadow-sm backdrop-blur-sm transition hover:border-lime-600/40 hover:text-green-950 dark:border-white/15 dark:bg-white/5 dark:text-lime-100 dark:shadow-none dark:hover:border-lime-300/50 dark:hover:text-white sm:inline-flex"
            >
              {L('Open the app →', 'యాప్ తెరవండి →')}
            </Link>
            <HomeInstallCta size="compact" />
            <HomeSettings />
          </div>
        </div>

        {/* Section nav. Plain anchors, so it works before hydration and costs
            nothing on 4G — every target is already on this page. It wraps
            rather than scrolls: at 390px the Telugu labels are long enough to
            need a second line, and a wrapped row reads better than a strip
            with content hidden off the right edge. */}
        <nav className="mt-3.5 flex flex-wrap items-center justify-center gap-2 sm:justify-start">
          {NAV.map((n) => (
            <a
              key={n.href}
              href={n.href}
              className="rounded-full border border-green-900/10 bg-white px-4 py-2 text-xs font-bold text-green-900/75 shadow-sm backdrop-blur-sm transition hover:border-lime-600/40 hover:bg-lime-50 hover:text-green-950 dark:border-white/10 dark:bg-white/5 dark:text-lime-100 dark:shadow-none dark:hover:border-lime-300/50 dark:hover:bg-white/10 dark:hover:text-white"
            >
              {L(n.label[0], n.label[1])}
            </a>
          ))}
        </nav>
      </header>

      {/* ── Hero ───────────────────────────────────────────────────── */}
      <section className="relative z-10 mx-auto max-w-6xl px-4 pt-10 pb-16 sm:pt-16">
        <div className="grid items-center gap-12 lg:grid-cols-[1.1fr_.9fr]">
          <div>
            <span className="gghome-rise inline-flex items-center gap-2 rounded-full border border-lime-600/30 bg-lime-100 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-green-800 dark:border-lime-300/25 dark:bg-lime-300/10 dark:text-lime-200">
              <span className="h-1.5 w-1.5 rounded-full bg-lime-600 dark:bg-lime-300" />
              {L('Farm direct · Harvested today', 'నేరుగా పొలం నుండి · నేడే కోత')}
            </span>

            <h1 className="gghome-rise brand-wordmark mt-5 text-4xl font-bold leading-[1.05] sm:text-6xl" style={{ animationDelay: '.08s' }}>
              {L('Food Straight From Farm', 'నేరుగా పొలం నుండి ఆహారం')}
              <br />
              {L('Improving Farmers Income', 'రైతుల ఆదాయం పెంపు')}
              <br />
              <span className="gghome-grad">{L('No Middlemen', 'మధ్యవర్తులు లేరు')}</span>
            </h1>

            <p className="gghome-rise mt-5 max-w-md text-base leading-relaxed text-green-900/75 dark:text-lime-100/70 sm:text-lg" style={{ animationDelay: '.16s' }}>
              {L(
                'Go Grameen connects farmers directly to consumers.',
                'గో గ్రామీణ్ రైతులను నేరుగా వినియోగదారులతో కలుపుతుంది.',
              )}{' '}
              {L(
                'Harvested today, priced by the farmer, delivered to you.',
                'నేడే కోత, ధర రైతుదే, నేరుగా మీ ఇంటికి.',
              )}
            </p>

            <div className="gghome-rise mt-8 flex flex-col items-start gap-3 sm:flex-row sm:items-center" style={{ animationDelay: '.24s' }}>
              <HomeInstallCta count={installs} resumeHandoff />
              <Link
                href="/consumer"
                className="w-full rounded-2xl border border-green-900/15 bg-white px-6 py-4 text-center text-sm font-bold text-green-950 shadow-sm transition hover:border-lime-600/50 hover:bg-lime-50 dark:border-white/15 dark:bg-transparent dark:text-white dark:shadow-none dark:hover:border-lime-300/50 dark:hover:bg-white/5 sm:w-auto"
              >
                {L('Browse today’s harvest', 'నేటి కోతలు చూడండి')}
              </Link>
            </div>
          </div>

          {/* Photo cluster — real listings, or nothing at all. */}
          {shots.length > 0 && (
            <div className="relative mx-auto w-full max-w-sm lg:max-w-none">
              <div className="grid grid-cols-2 gap-3">
                {shots.slice(0, 4).map((s, i) => (
                  <div
                    key={s.id}
                    className={`gghome-float relative aspect-square overflow-hidden rounded-3xl border border-green-900/10 shadow-xl dark:border-white/10 dark:shadow-2xl ${i % 2 ? 'mt-6' : ''}`}
                    style={{ animationDelay: `${i * 0.9}s` }}
                  >
                    <Image
                      src={s.image_url}
                      alt={s.name}
                      fill
                      sizes="(max-width: 640px) 45vw, 22vw"
                      className="object-cover"
                      priority={i < 2}
                    />
                    <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-2.5">
                      <p className="truncate text-[11px] font-bold text-white">{s.name}</p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </section>

      {/* ── Who are you — right under the hero (2026-11-04): the three roles
          are the first thing a new visitor chooses between. ─────────── */}
      <section className="relative z-10 mx-auto max-w-4xl px-4 py-16">
        <h2 className="brand-wordmark text-center text-2xl font-bold sm:text-3xl">
          {L('Where would you like to start?', 'మీరు ఎక్కడ మొదలుపెడతారు?')}
        </h2>
        <p className="mx-auto mt-2 mb-8 max-w-md text-center text-sm text-green-900/65 dark:text-lime-100/60">
          {L('One app, three ways in. You can switch any time.', 'ఒకే యాప్, మూడు దారులు. ఎప్పుడైనా మారవచ్చు.')}
        </p>
        <RoleSelect plans={plans} />
      </section>

      {/* ── Pull quote ─────────────────────────────────────────────── */}
      <section className="relative z-10 border-y border-green-900/10 bg-lime-50/70 py-14 backdrop-blur-sm dark:border-white/10 dark:bg-black/20">
        <div className="mx-auto max-w-4xl px-4 text-center">
          <p className="brand-wordmark text-2xl font-bold leading-snug sm:text-4xl">
            {L('“The farmer sets the price.', '“ధరను రైతే నిర్ణయిస్తారు.')}
            <br className="hidden sm:block" />{' '}
            <span className="gghome-grad">
              {L('Nobody takes a cut in between.”', 'మధ్యలో ఎవరూ కమీషన్ తీసుకోరు.”')}
            </span>
          </p>
        </div>
      </section>

      {/* ── Android app (direct APK) ───────────────────────────────── */}
      {/* Deliberately its own section, and not folded into the closing CTA:
          that one offers the browser install, this one hands over a real
          signed APK. Sits mid-page rather than in the hero because the hero's
          Download button already means the browser install — two download
          buttons in one row would be a coin toss for the visitor. Promote
          this one to the hero once the APK is the app we actually want on
          people's phones. */}
      <section id="android" className="relative z-10 mx-auto max-w-4xl px-4 py-16 scroll-mt-4">
        <div className="relative overflow-hidden rounded-3xl border border-lime-600/25 bg-gradient-to-br from-lime-50 to-emerald-50 p-8 text-center shadow-sm backdrop-blur-sm dark:border-lime-300/25 dark:from-emerald-950/80 dark:to-green-900/60 dark:shadow-none sm:p-12">
          <div aria-hidden className="gghome-blob pointer-events-none absolute -left-16 -bottom-16 h-64 w-64 rounded-full bg-lime-300/35 blur-3xl dark:bg-lime-400/15" />

          <span className="inline-flex items-center gap-2 rounded-full border border-lime-600/30 bg-lime-100 px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-green-800 dark:border-lime-300/25 dark:bg-lime-300/10 dark:text-lime-200">
            <span className="h-1.5 w-1.5 rounded-full bg-lime-600 dark:bg-lime-300" />
            {L('Android', 'ఆండ్రాయిడ్')}
          </span>

          <h2 className="brand-wordmark mt-4 text-3xl font-bold leading-tight sm:text-4xl">
            {L('Get the', 'ఆండ్రాయిడ్ యాప్')}{' '}
            <span className="gghome-grad">{L('Android app', 'పొందండి')}</span>
          </h2>

          <p className="mx-auto mt-3 max-w-md text-sm leading-relaxed text-green-900/75 dark:text-lime-100/70">
            {/* Copy follows the APK kill switch in lib/apkRelease.ts: while the
                button installs the PWA there is no file to allow, so promising
                an "allow the install" step would be describing a flow the
                visitor never sees. Restore the sideloading wording with it. */}
            {L(
              'Install it straight from here — one tap, no Play Store, and it works on a slow connection.',
              'ఇక్కడి నుండే ఇన్‌స్టాల్ చేసుకోండి — ఒక్క ట్యాప్, ప్లే స్టోర్ అవసరం లేదు, నెమ్మది కనెక్షన్‌లోనూ పని చేస్తుంది.',
            )}
          </p>

          <div className="mt-8 flex flex-col items-center">
            <HomeApkCta />
          </div>
        </div>
      </section>

      {/* ── Features (the nav's "About": what Go Grameen is) ───────── */}
      <section id="about" className="relative z-10 mx-auto max-w-6xl px-4 py-16 scroll-mt-4">
        <h2 className="brand-wordmark text-center text-2xl font-bold sm:text-3xl">
          {L('Built for how villages actually sell', 'గ్రామాలు నిజంగా అమ్మే విధానానికి తగ్గట్టు')}
        </h2>
        <div className="mt-10 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {FEATURES.map((f, i) => (
            <div
              key={f.title[0]}
              className="gghome-card gghome-rise rounded-2xl border border-green-900/10 bg-white p-5 shadow-sm backdrop-blur-sm hover:border-lime-600/40 dark:border-white/10 dark:bg-white/5 dark:shadow-none dark:hover:border-lime-300/40"
              style={{ animationDelay: `${0.05 * i}s` }}
            >
              <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-lime-100 text-xl ring-1 ring-lime-600/20 dark:bg-lime-300/15 dark:ring-lime-300/25" aria-hidden>
                {f.icon}
              </span>
              <h3 className="mt-4 font-extrabold text-green-950 dark:text-white">{L(f.title[0], f.title[1])}</h3>
              <p className="mt-1.5 text-sm leading-relaxed text-green-900/65 dark:text-lime-100/60">{L(f.body[0], f.body[1])}</p>
            </div>
          ))}
        </div>
      </section>

      {/* ── How it works ───────────────────────────────────────────── */}
      <section id="how" className="relative z-10 border-y border-green-900/10 bg-lime-50/70 py-16 backdrop-blur-sm dark:border-white/10 dark:bg-black/20 scroll-mt-4">
        <div className="mx-auto max-w-5xl px-4">
          <h2 className="brand-wordmark text-center text-2xl font-bold sm:text-3xl">
            {L('Three taps to fresh food', 'మూడు ట్యాప్‌లలో తాజా ఆహారం')}
          </h2>
          <div className="mt-10 grid grid-cols-1 gap-6 sm:grid-cols-3">
            {STEPS.map((s) => (
              <div key={s.n} className="relative rounded-2xl border border-green-900/10 bg-white p-6 shadow-sm dark:border-white/10 dark:bg-white/5 dark:shadow-none">
                <span className="brand-wordmark block text-4xl font-bold text-lime-600/35 dark:text-lime-300/30">{s.n}</span>
                <h3 className="mt-2 font-extrabold text-green-950 dark:text-white">{L(s.title[0], s.title[1])}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-green-900/65 dark:text-lime-100/60">{L(s.body[0], s.body[1])}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Harvest strip ──────────────────────────────────────────── */}
      {shots.length > 0 && (
        <section className="relative z-10 mx-auto max-w-6xl px-4 py-16">
          <h2 className="brand-wordmark text-center text-2xl font-bold sm:text-3xl">
            {L('On the app right now', 'ఇప్పుడు యాప్‌లో ఉన్నవి')}
          </h2>
          <p className="mt-2 text-center text-sm text-green-900/65 dark:text-lime-100/60">
            {L('Real listings from real farms — not stock photos.', 'నిజమైన పొలాల నుండి నిజమైన ఉత్పత్తులు — స్టాక్ ఫోటోలు కాదు.')}
          </p>
          <div className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
            {shots.map((s) => (
              <Link
                key={s.id}
                href="/consumer"
                className="gghome-card group relative aspect-square overflow-hidden rounded-2xl border border-green-900/10 dark:border-white/10"
              >
                <Image
                  src={s.image_url}
                  alt={s.name}
                  fill
                  sizes="(max-width: 640px) 45vw, 16vw"
                  className="object-cover transition duration-500 group-hover:scale-110"
                />
                <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/85 to-transparent p-2">
                  <p className="truncate text-[11px] font-bold text-white">{s.name}</p>
                </div>
              </Link>
            ))}
          </div>
        </section>
      )}

      {/* ── Closing CTA ────────────────────────────────────────────── */}
      {/* id is the target the header pill uses on iOS, where there is no
          install dialog and the manual steps have to be reachable. */}
      <section id="install" className="relative z-10 mx-auto max-w-4xl px-4 pb-20 scroll-mt-20">
        <div className="relative overflow-hidden rounded-3xl border border-lime-600/25 bg-gradient-to-br from-emerald-50 to-lime-50 p-8 text-center shadow-sm backdrop-blur-sm dark:border-lime-300/25 dark:from-green-900/80 dark:to-emerald-950/80 dark:shadow-none sm:p-14">
          <div aria-hidden className="gghome-blob pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-lime-300/40 blur-3xl dark:bg-lime-400/20" />
          <SproutMark className="mx-auto h-10 w-10 text-lime-600 dark:text-lime-300" />
          {/* Telugu puts the verb last, so the sentence is split into three
              slots and the trailing one is empty in English. */}
          <h2 className="brand-wordmark mt-4 text-3xl font-bold leading-tight sm:text-4xl">
            {L('Put the farm', 'పొలాన్ని')}{' '}
            <span className="gghome-grad">{L('on your home screen', 'మీ హోమ్ స్క్రీన్‌లో')}</span>
            {L('', ' పెట్టుకోండి')}
          </h2>
          <p className="mx-auto mt-3 max-w-md text-sm text-green-900/75 dark:text-lime-100/70">
            {L(
              'No Play Store. No download. It installs straight from your browser and opens like any other app.',
              'ప్లే స్టోర్ అవసరం లేదు. డౌన్‌లోడ్ లేదు. బ్రౌజర్ నుండే ఇన్‌స్టాల్ అయి మిగతా యాప్‌ల లాగే తెరుచుకుంటుంది.',
            )}
          </p>
          <div className="mt-8 flex justify-center">
            <HomeInstallCta count={installs} />
          </div>
        </div>
      </section>

      {/* ── Footer ─────────────────────────────────────────────────── */}
      <footer id="contact" className="relative z-10 border-t border-green-900/10 px-4 py-10 text-center dark:border-white/10 scroll-mt-4">
        <div className="mt-1 flex flex-wrap justify-center gap-x-5 gap-y-2 text-xs font-semibold text-green-900/65 dark:text-lime-100/60">
          <Link href="/consumer" className="hover:text-lime-700 dark:hover:text-lime-300">{L('Browse harvests', 'కోతలు చూడండి')}</Link>
          <Link href="/farmer/login" className="hover:text-lime-700 dark:hover:text-lime-300">{L('Farmer login', 'రైతు లాగిన్')}</Link>
          <Link href="/aggregator/login" className="hover:text-lime-700 dark:hover:text-lime-300">{L('Aggregator login', 'అగ్రిగేటర్ లాగిన్')}</Link>
          <Link href="/terms" className="hover:text-lime-700 dark:hover:text-lime-300">{L('Terms of use', 'వినియోగ నిబంధనలు')}</Link>
          <Link href="/privacy" className="hover:text-lime-700 dark:hover:text-lime-300">{L('Privacy policy', 'గోప్యతా విధానం')}</Link>
          <Link href="/delete-account" className="hover:text-lime-700 dark:hover:text-lime-300">{L('Delete account', 'ఖాతా తొలగింపు')}</Link>
        </div>

        {/* Contact. Real mailto:/tel: links, not plain text — on a phone the
            number has to be one tap to dial, which is the whole point of
            putting it here. */}
        <div className="mt-7 flex flex-col items-center justify-center gap-3 sm:flex-row sm:gap-4">
          <a
            href="mailto:GovuGrameenam@gmail.com"
            className="inline-flex items-center gap-2.5 rounded-full border border-green-900/10 bg-white px-4 py-2.5 text-sm font-semibold text-green-900 shadow-sm transition hover:border-lime-600/40 hover:text-green-950 dark:border-white/10 dark:bg-white/5 dark:text-lime-100 dark:shadow-none dark:hover:border-lime-300/50 dark:hover:text-white"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9}
                 strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 shrink-0 text-lime-700 dark:text-lime-300" aria-hidden>
              <rect x="2.5" y="4.5" width="19" height="15" rx="2.5" />
              <path d="m3 7 8.2 5.6a1.5 1.5 0 0 0 1.6 0L21 7" />
            </svg>
            GovuGrameenam@gmail.com
          </a>

          <a
            href="tel:+919603174271"
            className="inline-flex items-center gap-2.5 rounded-full border border-green-900/10 bg-white px-4 py-2.5 text-sm font-semibold text-green-900 shadow-sm transition hover:border-lime-600/40 hover:text-green-950 dark:border-white/10 dark:bg-white/5 dark:text-lime-100 dark:shadow-none dark:hover:border-lime-300/50 dark:hover:text-white"
          >
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9}
                 strokeLinecap="round" strokeLinejoin="round" className="h-4 w-4 shrink-0 text-lime-700 dark:text-lime-300" aria-hidden>
              <path d="M6.2 3.5h3l1.5 4-2 1.4a12.5 12.5 0 0 0 6.4 6.4l1.4-2 4 1.5v3a2 2 0 0 1-2.2 2A17.5 17.5 0 0 1 4.2 5.7a2 2 0 0 1 2-2.2Z" />
            </svg>
            9603174271
          </a>
        </div>

        {/* Social. Round icon buttons rather than another pill row: these are
            recognised by their logo, not read as text, and a wide pill would
            compete with the contact links above — which are the ones we
            actually want tapped. Brand colours on purpose; a lime Instagram
            glyph stops being an Instagram glyph. */}
        {SOCIALS.length > 0 && (
          <div className="mt-7 flex items-center justify-center gap-3">
            {SOCIALS.map((s) => (
              <a
                key={s.name}
                href={s.url}
                target="_blank"
                // noreferrer as well as noopener: without it the opened tab can
                // read window.opener and we leak the referring page.
                rel="noopener noreferrer"
                aria-label={L(`Go Grameen on ${s.label}`, `${s.label} లో గో గ్రామీణ్`)}
                title={s.label}
                className="inline-flex h-10 w-10 items-center justify-center rounded-full border border-green-900/10 bg-white shadow-sm transition hover:-translate-y-0.5 hover:border-lime-600/40 hover:shadow dark:border-white/10 dark:bg-white/5 dark:shadow-none dark:hover:border-lime-300/50"
              >
                {s.name === 'instagram' ? (
                  <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={1.9}
                       strokeLinecap="round" strokeLinejoin="round" className="h-[18px] w-[18px] text-[#E1306C]" aria-hidden>
                    <rect x="3" y="3" width="18" height="18" rx="5.2" />
                    <circle cx="12" cy="12" r="3.8" />
                    <circle cx="17.4" cy="6.6" r="1.1" fill="currentColor" stroke="none" />
                  </svg>
                ) : (
                  <svg viewBox="0 0 24 24" fill="currentColor" className="h-[18px] w-[18px] text-[#1877F2]" aria-hidden>
                    <path d="M22 12a10 10 0 1 0-11.56 9.88v-6.99H7.9V12h2.54V9.8c0-2.5 1.49-3.89 3.77-3.89.75 0 1.54.06 2.24.19v2.47h-1.26c-1.24 0-1.63.77-1.63 1.56V12h2.78l-.44 2.89h-2.34v6.99A10 10 0 0 0 22 12Z" />
                  </svg>
                )}
              </a>
            ))}
          </div>
        )}

        <p className="mt-7 text-xs text-green-900/45 dark:text-lime-100/40">
          {L('Go Grameen · Your Family Farmer', 'గో గ్రామీణ్ · మీ కుటుంబ రైతు')}
        </p>
      </footer>
    </main>
  )
}
