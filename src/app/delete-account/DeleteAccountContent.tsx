'use client'

import Link from 'next/link'
import { useSearchParams } from 'next/navigation'
import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { useLang } from '@/lib/LanguageContext'
import BackButton from '@/components/BackButton'
import { DELETION_DAYS, LEGAL, SITE } from '@/lib/legal'
import { NAME_MAX, REASON_MAX, type DeletionRole } from '@/lib/accountDeletion'

/* /delete-account — one page for every way in (2026-12-22, Google Play):
 *   - a logged-in BUYER deletes at once (password asked again);
 *   - a logged-in FARMER / AGGREGATOR / RIDER sends a request to a moderator;
 *   - anyone else (no app, forgotten password) fills the form at the bottom.
 * Settings links here with ?as=buyer|seller|rider so the right card comes
 * first when one phone is logged in as more than one role. */

type Pending = { status: string; created_at: string } | null
type Me = {
  buyer: { name: string | null; phone: string } | null
  seller: { name: string | null; phone: string | null; role: 'farmer' | 'aggregator'; request: Pending } | null
  rider: { name: string | null; phone: string | null; request: Pending } | null
}

type Who = 'buyer' | 'seller' | 'rider'

export default function DeleteAccountContent() {
  const { L } = useLang()
  const params = useSearchParams()
  const asParam = params.get('as')
  const first: Who | null = asParam === 'buyer' || asParam === 'seller' || asParam === 'rider' ? asParam : null
  const deleted = params.get('done') === '1'
  const [me, setMe] = useState<Me | null>(null)

  const load = useCallback(async () => { setMe(await fetchMe()) }, [])

  useEffect(() => {
    let live = true
    void fetchMe().then((m) => { if (live) setMe(m) })
    return () => { live = false }
  }, [])

  const order: Who[] = (['buyer', 'seller', 'rider'] as Who[]).sort((a, b) => (a === first ? -1 : b === first ? 1 : 0))
  const loggedIn = !!(me?.buyer || me?.seller || me?.rider)

  return (
    <main className="min-h-screen bg-gray-50 pb-12">
      <div className="bg-green-800 px-4 pt-6 pb-8">
        <BackButton fallback="/" className="!text-white/90" />
        <h1 className="text-white text-xl font-extrabold leading-tight mt-3">
          🗑️ {L('Delete my account', 'నా ఖాతా తొలగించండి')}
        </h1>
        <p className="text-green-100 text-xs mt-1">Go Grameen · {SITE}</p>
      </div>

      <div className="px-4 -mt-4 space-y-3 max-w-lg mx-auto">
        {deleted && (
          <Card tone="green">
            <p className="font-extrabold text-green-900">{L('Your account is deleted.', 'మీ ఖాతా తొలగించబడింది.')}</p>
            <p className="text-sm text-green-900/80 mt-1">
              {L(
                'Your name, phone, address and saved details are gone. Thank you for buying from our farmers.',
                'మీ పేరు, ఫోన్, చిరునామా, సేవ్ చేసిన వివరాలు తొలగించబడ్డాయి. మా రైతుల నుండి కొన్నందుకు ధన్యవాదాలు.',
              )}
            </p>
          </Card>
        )}

        <Card>
          <p className="font-extrabold text-gray-900 text-sm">{L('What happens', 'ఏమి జరుగుతుంది')}</p>
          <ul className="mt-2 space-y-1.5 text-xs text-gray-600 list-disc pl-4">
            <li>{L(
              'Deleted: your name, phone, password, address, farm location, saved details, follows, crop requests, profile and farm photos, and payout details. You cannot log in again with this account.',
              'తొలగించబడేవి: మీ పేరు, ఫోన్, పాస్‌వర్డ్, చిరునామా, పొలం లొకేషన్, సేవ్ చేసిన వివరాలు, ఫాలోలు, పంట అభ్యర్థనలు, ప్రొఫైల్ మరియు పొలం ఫోటోలు, చెల్లింపు వివరాలు. ఈ ఖాతాతో మళ్ళీ లాగిన్ అవ్వలేరు.',
            )}</li>
            <li>{L(
              'Kept: past order records (item, quantity, price, date, town, pincode, payment) without your name, phone or address — the farmer needs them for accounts and refunds. Ratings and reviews stay without your name. A farmer’s old product entries and their photos are taken off the shop but kept for those orders.',
              'ఉంచబడేవి: పాత ఆర్డర్ రికార్డులు (వస్తువు, పరిమాణం, ధర, తేదీ, ఊరు, పిన్‌కోడ్, చెల్లింపు) — మీ పేరు, ఫోన్, చిరునామా లేకుండా. రైతు లెక్కలకు, రీఫండ్‌లకు అవసరం. రేటింగ్‌లు, రివ్యూలు మీ పేరు లేకుండా ఉంటాయి. రైతు పాత ఉత్పత్తులు, వాటి ఫోటోలు షాప్ నుండి తీసేస్తాం, కానీ ఆ ఆర్డర్ల కోసం ఉంచుతాం.',
            )}</li>
            <li>{L(
              `Buyers: deleted at once. Farmers, aggregators and delivery riders: a moderator closes open orders first, then deletes it within ${DELETION_DAYS} days.`,
              `కొనుగోలుదారులు: వెంటనే తొలగించబడుతుంది. రైతులు, సమీకరణదారులు, డెలివరీ వ్యక్తులు: మోడరేటర్ పెండింగ్ ఆర్డర్లు ముగించి ${DELETION_DAYS} రోజుల్లో తొలగిస్తారు.`,
            )}</li>
            <li>{L('This cannot be undone. You can always make a new account later.', 'దీన్ని వెనక్కి తీసుకోలేరు. తర్వాత కొత్త ఖాతా చేసుకోవచ్చు.')}</li>
          </ul>
        </Card>

        {me === null ? (
          <Card><p className="text-sm text-gray-500">{L('Loading…', 'లోడ్ అవుతోంది…')}</p></Card>
        ) : (
          order.map((who) => {
            if (who === 'buyer' && me.buyer) return <BuyerCard key="b" name={me.buyer.name} phone={me.buyer.phone} />
            if (who === 'seller' && me.seller) {
              return (
                <RequestCard
                  key="s" as="seller" name={me.seller.name} phone={me.seller.phone} request={me.seller.request} onSent={load}
                  title={me.seller.role === 'aggregator'
                    ? L('Delete my aggregator account', 'నా సమీకరణదారు ఖాతా తొలగించండి')
                    : L('Delete my farmer account', 'నా రైతు ఖాతా తొలగించండి')}
                />
              )
            }
            if (who === 'rider' && me.rider) {
              return (
                <RequestCard
                  key="r" as="rider" name={me.rider.name} phone={me.rider.phone} request={me.rider.request} onSent={load}
                  title={L('Delete my delivery account', 'నా డెలివరీ ఖాతా తొలగించండి')}
                />
              )
            }
            return null
          })
        )}

        {me !== null && <WebForm collapsed={loggedIn} />}

        <Card>
          <p className="text-xs text-gray-600">
            {L('Questions? Write to', 'సందేహాలా? ఇక్కడ రాయండి')}{' '}
            <a href={`mailto:${LEGAL.email}`} className="font-bold text-green-700 underline">{LEGAL.email}</a>{' '}
            {L('or call', 'లేదా కాల్ చేయండి')}{' '}
            <a href={`tel:${LEGAL.phone.replace(/\s/g, '')}`} className="font-bold text-green-700 underline">{LEGAL.phone}</a>.{' '}
            <Link href="/privacy" className="font-bold text-green-700 underline">{L('Privacy policy', 'గోప్యతా విధానం')}</Link>
          </p>
        </Card>
      </div>
    </main>
  )
}

async function fetchMe(): Promise<Me> {
  const r = await fetch('/api/account/deletion', { credentials: 'same-origin', cache: 'no-store' }).catch(() => null)
  return r && r.ok ? ((await r.json()) as Me) : { buyer: null, seller: null, rider: null }
}

function Card({ children, tone }: { children: ReactNode; tone?: 'green' }) {
  return (
    <section className={`${tone === 'green' ? 'bg-green-50 border-green-200' : 'bg-white border-gray-100'} rounded-2xl border p-4`}>
      {children}
    </section>
  )
}

function ErrorLine({ text }: { text: string | null }) {
  if (!text) return null
  return <p role="alert" className="text-sm text-red-700 bg-red-50 rounded-xl px-3 py-2 mt-3">{text}</p>
}

/** A logged-in buyer: delete now, password asked again. */
function BuyerCard({ name, phone }: { name: string | null; phone: string }) {
  const { L } = useLang()
  const [password, setPassword] = useState('')
  const [sure, setSure] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [blockedByOrders, setBlockedByOrders] = useState(false)

  const submit = async () => {
    setBusy(true); setError(null); setBlockedByOrders(false)
    const r = await fetch('/api/consumer/account/delete', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password }),
    }).catch(() => null)
    if (r?.ok) {
      // Full reload: every buyer screen re-reads the (now cleared) login.
      window.location.replace('/delete-account?done=1')
      return
    }
    const j = r ? await r.json().catch(() => ({})) : {}
    setBlockedByOrders(r?.status === 409)
    setError((j as { error?: string }).error ?? L('No internet. Please try again.', 'ఇంటర్నెట్ లేదు. మళ్ళీ ప్రయత్నించండి.'))
    setBusy(false)
  }

  return (
    <Card>
      <p className="font-extrabold text-gray-900">{L('Delete my buyer account', 'నా కొనుగోలుదారు ఖాతా తొలగించండి')}</p>
      <p className="text-xs text-gray-500 mt-0.5">{name ?? ''} · +91 {phone}</p>
      <label className="block text-xs font-bold text-gray-700 mt-3" htmlFor="del-pw">{L('Enter your password to confirm', 'నిర్ధారించడానికి పాస్‌వర్డ్ ఇవ్వండి')}</label>
      <input
        id="del-pw" type="password" autoComplete="current-password" value={password}
        onChange={(e) => setPassword(e.target.value)}
        className="mt-1 w-full border border-gray-300 rounded-xl px-3 py-3 text-base"
      />
      <label className="flex items-start gap-2 mt-3 text-sm text-gray-700">
        <input type="checkbox" checked={sure} onChange={(e) => setSure(e.target.checked)} className="mt-1 w-5 h-5 flex-shrink-0" />
        <span>{L('I understand my account will be deleted now and cannot be brought back.', 'నా ఖాతా ఇప్పుడే తొలగించబడుతుందని, తిరిగి రాదని నాకు అర్థమైంది.')}</span>
      </label>
      <ErrorLine text={error} />
      {blockedByOrders && (
        <Link href="/consumer/orders" className="block text-sm font-bold text-green-700 underline mt-2">
          {L('Open my orders', 'నా ఆర్డర్లు చూడండి')} ›
        </Link>
      )}
      <button
        onClick={() => void submit()}
        disabled={!password || !sure || busy}
        className="mt-4 w-full bg-red-600 disabled:bg-red-300 text-white font-bold py-3.5 rounded-xl text-sm active:bg-red-700"
      >
        {busy ? L('Deleting…', 'తొలగిస్తోంది…') : L('Delete my account now', 'ఇప్పుడే నా ఖాతా తొలగించండి')}
      </button>
    </Card>
  )
}

/** A logged-in farmer / aggregator / rider: ask a moderator. */
function RequestCard({ as, title, name, phone, request, onSent }: {
  as: 'seller' | 'rider'; title: string; name: string | null; phone: string | null; request: Pending; onSent: () => Promise<void>
}) {
  const { L } = useLang()
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)

  const submit = async () => {
    setBusy(true); setError(null)
    const r = await fetch('/api/account/deletion', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ as, reason }),
    }).catch(() => null)
    if (r?.ok) { await onSent(); setBusy(false); return }
    const j = r ? await r.json().catch(() => ({})) : {}
    setError((j as { error?: string }).error ?? L('No internet. Please try again.', 'ఇంటర్నెట్ లేదు. మళ్ళీ ప్రయత్నించండి.'))
    setBusy(false)
  }

  return (
    <Card>
      <p className="font-extrabold text-gray-900">{title}</p>
      <p className="text-xs text-gray-500 mt-0.5">{name ?? ''}{phone ? ` · +91 ${phone}` : ''}</p>
      {request ? (
        <p className="text-sm text-green-900 bg-green-50 rounded-xl px-3 py-2.5 mt-3">
          ✅ {L(
            `Request sent on ${new Date(request.created_at).toLocaleDateString('en-IN')}. A moderator will call you, close any open orders, and delete the account within ${DELETION_DAYS} days.`,
            `${new Date(request.created_at).toLocaleDateString('en-IN')} న అభ్యర్థన పంపారు. మోడరేటర్ మీకు కాల్ చేసి, పెండింగ్ ఆర్డర్లు ముగించి, ${DELETION_DAYS} రోజుల్లో ఖాతా తొలగిస్తారు.`,
          )}
        </p>
      ) : (
        <>
          <p className="text-xs text-gray-600 mt-2">
            {L(
              'Your listings, orders or deliveries may still be running, so a moderator finishes this for you.',
              'మీ ఉత్పత్తులు, ఆర్డర్లు లేదా డెలివరీలు ఇంకా నడుస్తూ ఉండవచ్చు, అందుకే మోడరేటర్ దీన్ని పూర్తి చేస్తారు.',
            )}
          </p>
          <label className="block text-xs font-bold text-gray-700 mt-3" htmlFor={`reason-${as}`}>{L('Reason (optional)', 'కారణం (ఐచ్ఛికం)')}</label>
          <textarea
            id={`reason-${as}`} rows={2} maxLength={REASON_MAX} value={reason}
            onChange={(e) => setReason(e.target.value)}
            className="mt-1 w-full border border-gray-300 rounded-xl px-3 py-2 text-base"
          />
          <ErrorLine text={error} />
          <button
            onClick={() => void submit()} disabled={busy}
            className="mt-3 w-full bg-red-600 disabled:bg-red-300 text-white font-bold py-3.5 rounded-xl text-sm active:bg-red-700"
          >
            {busy ? L('Sending…', 'పంపుతోంది…') : L('Request account deletion', 'ఖాతా తొలగింపు అభ్యర్థించండి')}
          </button>
        </>
      )}
    </Card>
  )
}

/** For anyone not logged in here — no app, or a forgotten password. Mounted
 *  only once the login check is back, so `collapsed` is final at mount. */
function WebForm({ collapsed }: { collapsed: boolean }) {
  const { L } = useLang()
  const [open, setOpen] = useState(!collapsed)
  const [phone, setPhone] = useState('')
  const [role, setRole] = useState<DeletionRole | ''>('')
  const [name, setName] = useState('')
  const [reason, setReason] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [sent, setSent] = useState(false)

  const roles: Array<{ v: DeletionRole; en: string; te: string }> = [
    { v: 'buyer', en: 'Buyer', te: 'కొనుగోలుదారు' },
    { v: 'farmer', en: 'Farmer', te: 'రైతు' },
    { v: 'aggregator', en: 'Aggregator', te: 'సమీకరణదారు' },
    { v: 'rider', en: 'Delivery rider', te: 'డెలివరీ వ్యక్తి' },
  ]

  const submit = async () => {
    setBusy(true); setError(null)
    const r = await fetch('/api/account/deletion', {
      method: 'POST', credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ as: 'web', phone, role, name, reason }),
    }).catch(() => null)
    if (r?.ok) { setSent(true); setBusy(false); return }
    const j = r ? await r.json().catch(() => ({})) : {}
    setError((j as { error?: string }).error ?? L('No internet. Please try again.', 'ఇంటర్నెట్ లేదు. మళ్ళీ ప్రయత్నించండి.'))
    setBusy(false)
  }

  if (!open) {
    return (
      <button onClick={() => setOpen(true)} className="w-full text-left bg-white rounded-2xl border border-gray-100 px-4 py-3.5 text-sm font-semibold text-gray-700">
        {L('A different account? Request deletion by phone number', 'వేరే ఖాతానా? ఫోన్ నంబర్‌తో తొలగింపు అభ్యర్థించండి')} ›
      </button>
    )
  }

  return (
    <Card>
      <p className="font-extrabold text-gray-900">{L('Request deletion without logging in', 'లాగిన్ లేకుండా తొలగింపు అభ్యర్థన')}</p>
      <p className="text-xs text-gray-600 mt-1">
        {L(
          `No app, or forgot your password? Send this form. We will call the account's phone to confirm it is you, then delete it within ${DELETION_DAYS} days.`,
          `యాప్ లేదా, పాస్‌వర్డ్ మర్చిపోయారా? ఈ ఫారం పంపండి. ఖాతా ఫోన్‌కు కాల్ చేసి మీరేనని నిర్ధారించుకుని ${DELETION_DAYS} రోజుల్లో తొలగిస్తాం.`,
        )}
      </p>
      {sent ? (
        <p className="text-sm text-green-900 bg-green-50 rounded-xl px-3 py-2.5 mt-3">
          ✅ {L(
            'Request received. If an account with this number exists, we will call to confirm and then delete it.',
            'అభ్యర్థన అందింది. ఈ నంబర్‌తో ఖాతా ఉంటే, కాల్ చేసి నిర్ధారించి తొలగిస్తాం.',
          )}
        </p>
      ) : (
        <>
          <label className="block text-xs font-bold text-gray-700 mt-3" htmlFor="web-phone">{L('Phone number of the account', 'ఖాతా ఫోన్ నంబర్')}</label>
          <input
            id="web-phone" type="tel" inputMode="numeric" autoComplete="tel" maxLength={14} value={phone}
            onChange={(e) => setPhone(e.target.value)} placeholder="98xxxxxxxx"
            className="mt-1 w-full border border-gray-300 rounded-xl px-3 py-3 text-base"
          />
          <p className="block text-xs font-bold text-gray-700 mt-3">{L('Type of account', 'ఖాతా రకం')}</p>
          <div className="grid grid-cols-2 gap-2 mt-1">
            {roles.map((r) => (
              <button
                key={r.v} type="button" onClick={() => setRole(r.v)} aria-pressed={role === r.v}
                className={`rounded-xl border px-3 py-2.5 text-sm font-semibold ${role === r.v ? 'bg-green-700 border-green-700 text-white' : 'bg-white border-gray-300 text-gray-800'}`}
              >
                {L(r.en, r.te)}
              </button>
            ))}
          </div>
          <label className="block text-xs font-bold text-gray-700 mt-3" htmlFor="web-name">{L('Your name (optional)', 'మీ పేరు (ఐచ్ఛికం)')}</label>
          <input
            id="web-name" maxLength={NAME_MAX} value={name} onChange={(e) => setName(e.target.value)}
            className="mt-1 w-full border border-gray-300 rounded-xl px-3 py-3 text-base"
          />
          <label className="block text-xs font-bold text-gray-700 mt-3" htmlFor="web-reason">{L('Reason (optional)', 'కారణం (ఐచ్ఛికం)')}</label>
          <textarea
            id="web-reason" rows={2} maxLength={REASON_MAX} value={reason} onChange={(e) => setReason(e.target.value)}
            className="mt-1 w-full border border-gray-300 rounded-xl px-3 py-2 text-base"
          />
          <ErrorLine text={error} />
          <button
            onClick={() => void submit()} disabled={busy || !phone || !role}
            className="mt-4 w-full bg-red-600 disabled:bg-red-300 text-white font-bold py-3.5 rounded-xl text-sm active:bg-red-700"
          >
            {busy ? L('Sending…', 'పంపుతోంది…') : L('Send deletion request', 'తొలగింపు అభ్యర్థన పంపండి')}
          </button>
        </>
      )}
    </Card>
  )
}
