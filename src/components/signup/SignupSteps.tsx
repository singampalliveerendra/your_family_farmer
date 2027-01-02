'use client'

import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import LocationPin, { fetchPlaceNear, gpsMessage, type PickedPlace, type PinStart } from '@/components/LocationPin'
import LocationSearch from '@/components/LocationSearch'
import { BoxIcon, BTN_OUTLINE, BTN_TEXT, LeafIcon, SELLER_ERROR, SELLER_INPUT, SELLER_NOTE, SellerField, TargetIcon } from '@/components/farmer/SellerParts'
import { chip, DayChips, LabelWithNote, PhraseChips, PickNumber, PickOne, STEP_LABEL } from '@/components/signup/Choices'
import PhotoTile from '@/components/signup/PhotoTile'
import { formatDeliveryDays, isEveryDay } from '@/lib/deliveryDays'
import { locate, WEAK_ACCURACY_M } from '@/lib/gps'
import {
  aboutPhrases, CHARGE_CHOICES, DISTANCE_CHOICES, FARM_SIZE_LABELS, FARM_SIZES, hasPhrase, makesOnly, MAX_ABOUT, METHOD_CHOICES, NO_FARM,
  ORG_TYPE_CHOICES, PROOF_LABELS, PROOF_TYPES, togglePhrase, type CountedStep, type Sells, type SignupAnswers,
} from '@/lib/sellerSignup'

/* What the four registration slides ask, one component per slide. The seller's
 * own sign-up and the moderator's "Register new farmer" both show these, so the
 * two can never ask different things. `self` = the seller is filling it in;
 * otherwise the moderator is. */

type Translate = (en: string, te: string) => string
type StepProps = { a: SignupAnswers; set: (patch: Partial<SignupAnswers>) => void; self: boolean; L: Translate }

// ── Slide 1 ────────────────────────────────────────────────────────

export function AccountStep({ a, set, self, fixed = false, L }: StepProps & { /** The account exists: what it sells and its number stay. */ fixed?: boolean }) {
  const id = useId()
  const collects = a.sells === 'collect'
  const kinds: Array<{ key: Sells; label: string; icon: ReactNode }> = [
    { key: 'own', label: self ? L('What I grow or make', 'నేను పండించేవి, చేసేవి') : L('What they grow or make', 'వారు పండించేవి, చేసేవి'), icon: <LeafIcon /> },
    { key: 'collect', label: self ? L('What I collect from others', 'ఇతరుల నుండి సేకరించేవి') : L('What they collect from others', 'ఇతరుల నుండి సేకరించేవి'), icon: <BoxIcon /> },
  ]
  const phoneNote = fixed ? L('Your login number', 'మీ లాగిన్ నంబర్') : self ? L('For login and WhatsApp', 'లాగిన్, వాట్సాప్ కోసం') : L('They log in with it', 'దీనితోనే లాగిన్')
  const name = collects ? L('Organisation name', 'సంస్థ పేరు') : self ? L('Your name', 'మీ పేరు') : L('Farmer’s name', 'రైతు పేరు')
  return (
    <>
      {!fixed && (
        <div>
          <p id={id} className={STEP_LABEL}>{self ? L('I sell', 'నేను అమ్మేవి') : L('They sell', 'వారు అమ్మేవి')}</p>
          <div role="group" aria-labelledby={id} className="grid grid-cols-2 gap-2.5">
            {kinds.map((k) => (
              <button key={k.key} type="button" aria-pressed={a.sells === k.key} onClick={() => set({ sells: k.key })} className={`${chip(a.sells === k.key)} flex min-h-[76px] flex-col items-start justify-center gap-1.5 !px-3.5 py-2.5 text-left !font-semibold`}>
                {k.icon}
                <span>{k.label}</span>
              </button>
            ))}
          </div>
        </div>
      )}
      <SellerField labelClass={STEP_LABEL} label={name}>
        {(fid) => <input id={fid} type="text" autoComplete={self ? (collects ? 'organization' : 'name') : 'off'} enterKeyHint="next" maxLength={80} value={a.name} onChange={(e) => set({ name: e.target.value })} className={SELLER_INPUT} />}
      </SellerField>
      <SellerField labelClass={STEP_LABEL} label={<LabelWithNote label={L('Mobile number', 'మొబైల్ నంబర్')} note={phoneNote} />}>
        {(fid) => (
          <div className="relative">
            <span aria-hidden className="absolute inset-y-px left-px flex items-center rounded-l-[11px] border-r border-gg-line bg-gg-sage px-3 text-[16px] font-semibold">+91</span>
            <input
              id={fid} type="tel" inputMode="numeric" autoComplete={self ? 'tel-national' : 'off'} enterKeyHint="next" value={a.phone} disabled={fixed}
              onChange={(e) => set({ phone: e.target.value.replace(/\D/g, '').replace(/^(?:0|91)(?=\d{10})/, '').slice(0, 10) })}
              className={`${SELLER_INPUT} !pl-[72px] tracking-wide disabled:opacity-60`}
            />
          </div>
        )}
      </SellerField>
    </>
  )
}

// ── Slide 2 ────────────────────────────────────────────────────────

export function PlaceStep(p: StepProps) {
  const { a, set, self, L } = p
  const id = useId()
  if (a.sells === 'collect') {
    return (
      <div className="space-y-4">
        <div>
          <p id={id} className={STEP_LABEL}>{L('Type', 'రకం')}</p>
          <PickOne labelledBy={id} columns="grid-cols-4" value={a.orgType} onChange={(orgType) => set({ orgType })} choices={ORG_TYPE_CHOICES.map((c) => ({ key: c.key, label: L(c.en, c.te) }))} />
        </div>
        <SellerField labelClass={STEP_LABEL} label={L('Contact person name', 'సంప్రదించాల్సిన వ్యక్తి పేరు')}>
          {(fid) => <input id={fid} type="text" autoComplete={self ? 'name' : 'off'} enterKeyHint="next" maxLength={80} value={a.contactPerson} onChange={(e) => set({ contactPerson: e.target.value })} className={SELLER_INPUT} />}
        </SellerField>
        <Place {...p} />
        <SellerField labelClass={STEP_LABEL} label={L('Collection centre address', 'సేకరణ కేంద్రం చిరునామా')}>
          {(fid) => <input id={fid} type="text" autoComplete={self ? 'street-address' : 'off'} enterKeyHint="done" maxLength={300} value={a.address} onChange={(e) => set({ address: e.target.value })} className={SELLER_INPUT} />}
        </SellerField>
      </div>
    )
  }
  return (
    <div className="space-y-4">
      <Place {...p} />
      <div>
        <p id={id} className={STEP_LABEL}>{self ? L('How do you farm?', 'మీరు ఎలా సాగు చేస్తారు?') : L('How do they farm?', 'వారు ఎలా సాగు చేస్తారు?')}</p>
        <PickOne labelledBy={id} columns="grid-cols-2" value={a.method} onChange={(method) => set({ method })} choices={METHOD_CHOICES.map((m) => ({ key: m.key, label: L(m.en, m.te), note: L(m.sub.en, m.sub.te) }))} />
        <button type="button" aria-pressed={a.method === NO_FARM} onClick={() => set({ method: NO_FARM })} className={`${chip(a.method === NO_FARM)} mt-2 w-full !px-3 py-2 text-left`}>
          {self ? L('I don’t farm. I make food or crafts.', 'నేను సాగు చేయను. ఆహారం లేదా చేతివస్తువులు చేస్తాను.') : L('They don’t farm. They make food or crafts.', 'వారు సాగు చేయరు. ఆహారం లేదా చేతివస్తువులు చేస్తారు.')}
        </button>
      </div>
    </div>
  )
}

function Place({ a, set, self, L }: StepProps) {
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [weak, setWeak] = useState(false)
  const [pin, setPin] = useState<PinStart | null>(null)
  // The village is not in our list, or GPS could not name it: type it.
  const [typing, setTyping] = useState(a.village !== '' && a.district === '')

  // GPS can take many seconds. Whatever the person does meanwhile (searches,
  // types, starts again, leaves the screen) wins over its late answer.
  const latest = useRef(0)
  useEffect(() => () => { latest.current++ }, [])
  const begin = () => { setError(''); setWeak(false); return ++latest.current }

  const fill = (lat: number, lng: number, name: string, place: PickedPlace | null) => {
    setError('')
    const village = place?.name ?? name
    set({ lat, lng, locationName: name || village, village, district: place?.district ?? '' })
    setTyping(!village || !place?.district)
  }
  const gps = async () => {
    if (busy) return
    const turn = begin()
    setBusy(true)
    const r = await locate()
    if (turn !== latest.current) return
    if (!r.ok) { setBusy(false); setError(gpsMessage(r.error, L)); return }
    const place = await fetchPlaceNear(r.fix.lat, r.fix.lng)
    if (turn !== latest.current) return
    setBusy(false)
    setWeak(r.fix.accuracy > WEAK_ACCURACY_M)
    fill(r.fix.lat, r.fix.lng, place?.name ?? '', place)
  }
  const search = async (lat: number, lng: number, name: string) => {
    const turn = begin()
    setBusy(true)
    const place = await fetchPlaceNear(lat, lng)
    if (turn !== latest.current) return
    setBusy(false)
    fill(lat, lng, name, place)
  }
  const typeIt = () => { begin(); setBusy(false); setTyping(true) }
  const clear = () => { begin(); setBusy(false); setTyping(false); set({ village: '', district: '', lat: null, lng: null, locationName: '' }) }

  let body: ReactNode
  if (typing) {
    body = (
      <div>
        <div className="grid grid-cols-2 gap-2.5">
          <SellerField labelClass={STEP_LABEL} label={L('Village', 'ఊరు')}>
            {(id) => <input id={id} type="text" enterKeyHint="next" maxLength={100} value={a.village} onChange={(e) => set({ village: e.target.value })} className={SELLER_INPUT} />}
          </SellerField>
          <SellerField labelClass={STEP_LABEL} label={L('District', 'జిల్లా')}>
            {(id) => <input id={id} type="text" enterKeyHint="next" maxLength={100} value={a.district} onChange={(e) => set({ district: e.target.value })} className={SELLER_INPUT} />}
          </SellerField>
        </div>
        <button type="button" onClick={clear} className={`${BTN_TEXT} underline underline-offset-4`}>{L('Use GPS or search instead', 'GPS లేదా వెతకడం వాడండి')}</button>
      </div>
    )
  } else if (a.village) {
    body = (
      <div role="status" className="rounded-2xl border border-gg-primary bg-gg-sage px-4 pb-1 pt-3">
        <p className="break-words text-[18px] font-semibold leading-snug">✓ {a.village}</p>
        <p className="mt-0.5 break-words text-[15px] text-gg-muted">{a.district}</p>
        {weak && <p className="mt-2 text-[14px] leading-snug">{L('GPS is weak here. Please check the place on the map.', 'ఇక్కడ GPS బలహీనంగా ఉంది. మ్యాప్‌లో స్థలం సరిచూడండి.')}</p>}
        <div className="flex flex-wrap gap-x-5">
          {a.lat !== null && a.lng !== null && (
            <button type="button" onClick={() => setPin({ lat: a.lat!, lng: a.lng!, name: a.locationName || a.village, zoom: 16 })} className={`${BTN_TEXT} underline underline-offset-4`}>{L('Check on the map', 'మ్యాప్‌లో చూడండి')}</button>
          )}
          <button type="button" onClick={clear} className={`${BTN_TEXT} underline underline-offset-4`}>{L('Change', 'మార్చండి')}</button>
        </div>
      </div>
    )
  } else {
    body = (
      <div className="space-y-2.5">
        <button type="button" onClick={() => void gps()} disabled={busy} className={`${BTN_OUTLINE} w-full !min-h-[52px] !border-gg-primary !text-[16px]`}>
          {busy
            ? <><span aria-hidden className="h-4 w-4 animate-spin rounded-full border-2 border-gg-primary border-t-transparent" /> {L('Finding your village…', 'మీ ఊరు వెతుకుతోంది…')}</>
            : <><TargetIcon /> {L('Use my location', 'నా లొకేషన్ వాడండి')}</>}
        </button>
        <LocationSearch shop placeholder={L('Or type the village name', 'లేదా ఊరి పేరు టైప్ చేయండి')} onSelect={(lat, lng, name) => void search(lat, lng, name)} />
        <button type="button" onClick={typeIt} className={`${BTN_TEXT} underline underline-offset-4`}>{L('The village is not in the list', 'ఊరు జాబితాలో లేదు')}</button>
      </div>
    )
  }
  const where = a.sells === 'collect'
    ? self ? L('Where is your collection centre?', 'మీ సేకరణ కేంద్రం ఎక్కడ ఉంది?') : L('Where is the collection centre?', 'సేకరణ కేంద్రం ఎక్కడ ఉంది?')
    : self ? L('Where is your farm or home?', 'మీ పొలం లేదా ఇల్లు ఎక్కడ ఉంది?') : L('Where is the farm or home?', 'పొలం లేదా ఇల్లు ఎక్కడ ఉంది?')
  return (
    <div>
      <p className={STEP_LABEL}>{where}</p>
      {body}
      {error && <p role="alert" className={`${SELLER_ERROR} mt-3`}>{error}</p>}
      {pin && (
        <LocationPin farm start={pin} onClose={() => setPin(null)} onConfirm={(lat, lng, name, place) => { setPin(null); setWeak(false); fill(lat, lng, name, place) }} />
      )}
    </div>
  )
}

// ── Slide 3 ────────────────────────────────────────────────────────

export function DeliveryStep({ a, set, self, L }: StepProps) {
  const id = useId()
  return (
    <div className="space-y-5">
      <div>
        <p id={id} className={STEP_LABEL}>{self ? L('Which days can you deliver?', 'ఏ రోజుల్లో డెలివరీ చేయగలరు?') : L('Which days can they deliver?', 'వారు ఏ రోజుల్లో డెలివరీ చేయగలరు?')}</p>
        <DayChips days={a.days} onChange={(days) => set({ days })} labelledBy={id} L={L} />
        <p aria-live="polite" className={`${SELLER_NOTE} mt-1.5`}>
          {isEveryDay(a.days)
            ? L('Orders go every day.', 'ఆర్డర్లు ప్రతి రోజు వెళ్తాయి.')
            : a.days.length
            ? L(`The week’s orders go on ${formatDeliveryDays(a.days, L)}.`, `వారం ఆర్డర్లు ఈ రోజుల్లో వెళ్తాయి: ${formatDeliveryDays(a.days, L)}.`)
            : L('Pick 2 or 3 days a week, or All.', 'వారానికి 2 లేదా 3 రోజులు, లేదా అన్నీ ఎంచుకోండి.')}
        </p>
      </div>
      <PickNumber
        label={L('How far?', 'ఎంత దూరం?')} value={a.radiusKm} choices={DISTANCE_CHOICES} show={(v) => L(`${v} km`, `${v} కి.మీ`)} suffix={L('km', 'కి.మీ')}
        onChange={(radiusKm) => set({ radiusKm })} L={L}
      />
      <PickNumber
        label={L('Delivery charge for the buyer', 'కొనుగోలుదారుకు డెలివరీ ఛార్జ్')} value={a.charge} choices={CHARGE_CHOICES} show={(v) => (v === '0' ? L('Free', 'ఉచితం') : `₹${v}`)} prefix="₹"
        note={L('For each order. All this can be changed later in Settings.', 'ఒక్కో ఆర్డర్‌కు. ఇవన్నీ తర్వాత సెట్టింగ్స్‌లో మార్చవచ్చు.')}
        onChange={(charge) => set({ charge })} L={L}
      />
    </div>
  )
}

// ── Slide 4, optional ──────────────────────────────────────────────

export function MoreStep({ a, set, self, farmerId, onBusy, L }: StepProps & { /** Only for the moderator. */ farmerId?: string | null; onBusy: (n: 1 | -1) => void }) {
  const sizeId = useId()
  const aboutId = useId()
  const proofId = useId()
  const collects = a.sells === 'collect'
  const crafts = makesOnly(a)
  const photo = { farmerId, onBusy, L }
  const about = collects ? L('How we aggregate', 'మేము ఎలా సేకరిస్తాము') : crafts ? L('How we make it', 'మేము ఎలా చేస్తాము') : L('How we grow', 'మేము ఎలా పండిస్తాము')
  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 gap-2.5">
        <PhotoTile {...photo} kind="profile" url={a.photoUrl} onChange={(photoUrl) => set({ photoUrl })}
          label={collects ? L('Photo or logo', 'ఫోటో లేదా లోగో') : self ? L('Your photo', 'మీ ఫోటో') : L('Farmer’s photo', 'రైతు ఫోటో')} />
        <PhotoTile {...photo} kind="cover" url={a.coverUrl} onChange={(coverUrl) => set({ coverUrl })}
          label={collects ? L('Collection centre photo', 'సేకరణ కేంద్రం ఫోటో') : crafts ? L('Photo of the work', 'పని ఫోటో') : L('Farm photo', 'పొలం ఫోటో')} />
      </div>

      {!collects && !crafts && (
        <div>
          <p id={sizeId} className={STEP_LABEL}>{L('Farm size', 'పొలం పరిమాణం')}</p>
          <PickOne clearable labelledBy={sizeId} columns="grid-cols-2" value={a.farmSize} onChange={(farmSize) => set({ farmSize })} choices={FARM_SIZES.map((key) => ({ key, label: L(FARM_SIZE_LABELS[key].en, FARM_SIZE_LABELS[key].te) }))} />
        </div>
      )}

      <div>
        <label htmlFor={aboutId} className={STEP_LABEL}>{about}</label>
        <PhraseChips phrases={aboutPhrases(a).map((p) => L(p.en, p.te))} has={(p) => hasPhrase(a.about, p)} onToggle={(p) => set({ about: togglePhrase(a.about, p).slice(0, MAX_ABOUT) })} />
        <textarea
          id={aboutId} rows={2} maxLength={MAX_ABOUT} value={a.about} onChange={(e) => set({ about: e.target.value })}
          placeholder={L('Type, or tap the mic on the keyboard and speak', 'టైప్ చేయండి, లేదా కీబోర్డ్‌లో మైక్ నొక్కి మాట్లాడండి')}
          className={`${SELLER_INPUT} mt-2 block resize-none`}
        />
      </div>

      {collects && (
        <div>
          <p id={proofId} className={STEP_LABEL}>{L('Business proof', 'వ్యాపార రుజువు')}</p>
          <PickOne clearable labelledBy={proofId} columns="grid-cols-4" value={a.proofType} onChange={(proofType) => set({ proofType })} choices={PROOF_TYPES.map((key) => ({ key, label: PROOF_LABELS[key] }))} />
          <div className="mt-2 grid grid-cols-[1fr_auto] gap-2">
            <input
              type="text" autoCapitalize="characters" autoComplete="off" enterKeyHint="done" maxLength={40} value={a.proofNo} onChange={(e) => set({ proofNo: e.target.value })}
              aria-label={L('Registration number', 'రిజిస్ట్రేషన్ నంబర్')} placeholder={L('Registration number', 'రిజిస్ట్రేషన్ నంబర్')} className={SELLER_INPUT}
            />
            <PhotoTile {...photo} compact kind="certificate" url={a.proofUrl} onChange={(proofUrl) => set({ proofUrl })} label={L('Add photo', 'ఫోటో చేర్చండి')} />
          </div>
          <p className={`${SELLER_NOTE} mt-1.5`}>{L('For our team to check.', 'మా టీమ్ సరిచూడటానికి.')}</p>
        </div>
      )}
    </div>
  )
}

/** The title of a slide and the line under it. */
export function stepHeading(step: CountedStep, a: SignupAnswers, self: boolean, L: Translate): { title: string; note: string; badge?: string } {
  const collects = a.sells === 'collect'
  if (step === 'account') return {
    title: self ? L('Create your account', 'మీ ఖాతా తెరవండి') : L('New seller', 'కొత్త విక్రేత'),
    note: collects ? L('For a group or a collection centre.', 'గ్రూప్ లేదా సేకరణ కేంద్రం కోసం.') : L('A name and a mobile number to start.', 'మొదలు పెట్టడానికి పేరు, మొబైల్ నంబర్ చాలు.'),
  }
  if (step === 'place') {
    if (collects) return { title: self ? L('Your organisation', 'మీ సంస్థ') : L('The organisation', 'సంస్థ'), note: L('The type and the collection centre.', 'సంస్థ రకం, సేకరణ కేంద్రం.') }
    return { title: self ? L('Your village', 'మీ ఊరు') : L('Their village', 'వారి ఊరు'), note: L('Buyers nearby will see the products.', 'దగ్గరలోని కొనుగోలుదారులకు ఉత్పత్తులు కనిపిస్తాయి.') }
  }
  if (step === 'delivery') return { title: L('Delivery', 'డెలివరీ'), note: L('No need to go every day.', 'ప్రతి రోజు వెళ్లాల్సిన అవసరం లేదు.') }
  return { title: L('Tell buyers more', 'మరింత చెప్పండి'), note: L('Buyers trust a full profile more.', 'పూర్తి వివరాలు ఉంటే నమ్మకం పెరుగుతుంది.'), badge: L('Optional', 'ఐచ్ఛికం') }
}
