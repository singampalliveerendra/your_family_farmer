'use client'

import Link from 'next/link'
import { useLang } from '@/lib/LanguageContext'
import BackButton from '@/components/BackButton'
import LanguageToggle from '@/components/LanguageToggle'
import { CART_CARD } from '@/components/consumer/CartParts'
import { BRAND, LEGAL, SITE, legalOr } from '@/lib/legal'

/* The Terms of use (2026-12-31, for Google Play). Short on purpose: a farmer
 * should be able to read all of it. Written in both languages, so keep the two
 * saying the same thing. The wording still needs the client's yes. */

type Part = { title: [string, string]; points: Array<[string, string]> }

const PARTS: Part[] = [
  {
    title: [`What ${BRAND} is`, 'గో గ్రామీణ్ అంటే ఏమిటి'],
    points: [
      [`${BRAND} is a place where farmers and aggregators sell their produce to buyers.`, 'రైతులు, సమీకరణదారులు తమ ఉత్పత్తులను కొనుగోలుదారులకు అమ్ముకునే చోటు ఇది.'],
      ['The seller sets the price and is responsible for the produce. We run the app and help when something goes wrong.', 'ధర పెట్టేది, ఉత్పత్తికి బాధ్యత వహించేది అమ్మకందారు. యాప్ నడపడం, సమస్య వస్తే సహాయం చేయడం మా పని.'],
    ],
  },
  {
    title: ['Your account', 'మీ ఖాతా'],
    points: [
      ['You must be 18 or older.', 'మీకు 18 ఏళ్లు నిండి ఉండాలి.'],
      ['Use your real name and your own phone number.', 'మీ అసలు పేరు, మీ సొంత ఫోన్ నంబర్ ఇవ్వండి.'],
      ['Do not share your password. You are responsible for what is done from your account.', 'మీ పాస్‌వర్డ్ ఎవరికీ చెప్పకండి. మీ ఖాతా నుండి జరిగే వాటికి మీరే బాధ్యులు.'],
    ],
  },
  {
    title: ['Buying', 'కొనుగోలు'],
    points: [
      ['You see the price and all charges before you place an order.', 'ఆర్డర్ పెట్టే ముందు ధర, అన్ని ఛార్జీలు మీకు కనిపిస్తాయి.'],
      ['Order only what you mean to buy, and give the right address and phone number.', 'నిజంగా కొనాలనుకున్నవే ఆర్డర్ చేయండి. సరైన చిరునామా, ఫోన్ నంబర్ ఇవ్వండి.'],
      ['Farm produce is natural, so size, colour and harvest day can change a little.', 'పంటలు సహజమైనవి. సైజు, రంగు, కోత రోజు కొద్దిగా మారవచ్చు.'],
    ],
  },
  {
    title: ['Selling', 'అమ్మకం'],
    points: [
      ['Tell the truth about your produce: what it is, how it was grown, its weight, price and stock.', 'మీ ఉత్పత్తి గురించి నిజమే చెప్పండి: అది ఏమిటి, ఎలా పండించారు, బరువు, ధర, స్టాక్.'],
      ['Sell only food and farm goods that are safe and legal to sell. Follow the food safety rules and keep any licence you need.', 'సురక్షితమైన, చట్టం అనుమతించిన ఆహారం, వ్యవసాయ ఉత్పత్తులే అమ్మండి. ఆహార భద్రత నియమాలు పాటించండి. అవసరమైన లైసెన్స్ ఉంచుకోండి.'],
      ['Use your own photos, or photos you are allowed to use.', 'మీ సొంత ఫోటోలు, లేదా వాడటానికి అనుమతి ఉన్న ఫోటోలే పెట్టండి.'],
      ['Aggregators must name the farmer who grew the produce, and have that farmer’s permission.', 'సమీకరణదారులు పండించిన రైతు పేరు చెప్పాలి. ఆ రైతు అనుమతి కూడా ఉండాలి.'],
    ],
  },
  {
    title: ['What you must not post', 'ఏవి పెట్టకూడదు'],
    points: [
      ['False information, fake products or fake reviews.', 'తప్పు సమాచారం, నకిలీ ఉత్పత్తులు, నకిలీ సమీక్షలు.'],
      ['Insults, threats, hate about caste, religion, gender or place, or sexual words or pictures.', 'తిట్లు, బెదిరింపులు, కులం, మతం, లింగం, ప్రాంతం పేరుతో ద్వేషం, అసభ్యమైన మాటలు లేదా చిత్రాలు.'],
      ['Another person’s phone number, address or photo without their permission.', 'అనుమతి లేకుండా ఇతరుల ఫోన్ నంబర్, చిరునామా, ఫోటో.'],
      ['Anything illegal, advertisements, or links that cheat people.', 'చట్టవిరుద్ధమైనవి, ప్రకటనలు, మోసం చేసే లింకులు.'],
    ],
  },
  {
    title: ['Reporting and removal', 'రిపోర్ట్ చేయడం, తొలగించడం'],
    points: [
      ['See something wrong? Press “Report” on the product, seller or review.', 'ఏదైనా తప్పుగా కనిపిస్తే ఉత్పత్తి, అమ్మకందారు లేదా సమీక్ష దగ్గర “రిపోర్ట్” నొక్కండి.'],
      ['Our team checks it. We may hide a product or review, or close an account that breaks these rules.', 'మా బృందం పరిశీలిస్తుంది. ఈ నిబంధనలు పాటించని ఉత్పత్తి, సమీక్షను దాచవచ్చు, ఖాతాను మూసివేయవచ్చు.'],
      ['If you think we made a mistake, write to us and we will look again.', 'మేము పొరపాటు చేశామని అనిపిస్తే మాకు రాయండి. మళ్ళీ చూస్తాము.'],
    ],
  },
  {
    title: ['Your photos and words', 'మీ ఫోటోలు, మాటలు'],
    points: [
      ['They stay yours. You allow us to show them in the app, translate them, and use them to tell people about your produce.', 'అవి మీవే. వాటిని యాప్‌లో చూపడానికి, అనువదించడానికి, మీ ఉత్పత్తుల గురించి ప్రజలకు చెప్పడానికి మాకు అనుమతి ఇస్తున్నారు.'],
    ],
  },
  {
    title: ['Our responsibility', 'మా బాధ్యత'],
    points: [
      ['We try to keep the app working well, but we cannot promise it will never stop or have a mistake.', 'యాప్ బాగా పనిచేసేలా చూస్తాము. కానీ ఎప్పుడూ ఆగదని, పొరపాటు ఉండదని హామీ ఇవ్వలేము.'],
      ['Nothing here takes away the rights the law gives you as a buyer or a seller.', 'కొనుగోలుదారుగా, అమ్మకందారుగా చట్టం మీకు ఇచ్చిన హక్కులను ఇవి తగ్గించవు.'],
    ],
  },
  {
    title: ['Changes and law', 'మార్పులు, చట్టం'],
    points: [
      ['We may change these terms. The date at the top shows the latest version, and we will show big changes in the app.', 'ఈ నిబంధనలు మారవచ్చు. పైన ఉన్న తేదీ తాజా మార్పును చూపుతుంది. పెద్ద మార్పులను యాప్‌లో చూపిస్తాము.'],
      ['The laws of India apply.', 'భారతదేశ చట్టాలు వర్తిస్తాయి.'],
    ],
  },
]

export default function TermsContent() {
  const { L } = useLang()
  const link = 'font-semibold text-gg-primary underline underline-offset-2'
  return (
    <main className="min-h-screen bg-gg-surface pb-12">
      <div className="mx-auto max-w-lg space-y-4 px-4 pt-4">
        <div className="flex items-center justify-between gap-3">
          <BackButton fallback="/" round className="flex h-11 w-11 items-center justify-center rounded-full border border-gg-line bg-white text-gg-primary" />
          <LanguageToggle variant="light" />
        </div>
        <header>
          <h1 className="gg-serif text-[28px] font-bold leading-tight text-gg-primary">{L('Terms of use', 'వినియోగ నిబంధనలు')}</h1>
          <p className="mt-1 text-[13px] text-gg-muted">{L('Last updated', 'చివరి మార్పు')}: {L(LEGAL.termsUpdated, LEGAL.termsUpdatedTe)}</p>
          <p className="mt-3 text-[15px] leading-relaxed text-gg-primary">
            {L(`By using ${BRAND} you agree to these simple rules.`, 'గో గ్రామీణ్ వాడటం అంటే ఈ సులభమైన నియమాలకు అంగీకరించినట్లే.')}
          </p>
        </header>

        {PARTS.map((p, i) => (
          <section key={p.title[0]} className={`${CART_CARD} p-4`}>
            <h2 className="gg-serif text-[18px] font-semibold leading-tight text-gg-primary">{i + 1}. {L(...p.title)}</h2>
            <ul className="mt-2 list-disc space-y-1.5 pl-5 text-[14px] leading-relaxed text-gg-muted marker:text-gg-line">
              {p.points.map(([en, te]) => <li key={en}>{L(en, te)}</li>)}
            </ul>
            {p.title[0] === 'Buying' && (
              <p className="mt-3 text-[14px]"><Link href="/buyer-protection" className={link}>{L('How payments and refunds work', 'చెల్లింపులు, రీఫండ్‌లు ఎలా పనిచేస్తాయి')}</Link></p>
            )}
          </section>
        ))}

        <section className={`${CART_CARD} space-y-2 p-4 text-[14px] leading-relaxed text-gg-muted`}>
          <h2 className="gg-serif text-[18px] font-semibold leading-tight text-gg-primary">{L('Contact us', 'మమ్మల్ని సంప్రదించండి')}</h2>
          <p>
            {L(`${BRAND} (${SITE}) is run by`, `గో గ్రామీణ్ (${SITE}) నిర్వహణ:`)} {legalOr(LEGAL.businessName)}, {legalOr(LEGAL.address)}.
          </p>
          <p>{L('Grievance officer', 'ఫిర్యాదుల అధికారి')}: {legalOr(LEGAL.grievanceOfficer)}</p>
          <p><a href={`mailto:${LEGAL.email}`} className={link}>{LEGAL.email}</a></p>
          <p><a href={`tel:${LEGAL.phone.replace(/\s/g, '')}`} className={link}>{LEGAL.phone}</a></p>
          <p className="flex flex-wrap gap-x-5 gap-y-1 border-t border-gg-line/60 pt-3">
            <Link href="/privacy" className={link}>{L('Privacy policy', 'గోప్యతా విధానం')}</Link>
            <Link href="/delete-account" className={link}>{L('Delete my account', 'నా ఖాతా తొలగించండి')}</Link>
          </p>
        </section>
      </div>
    </main>
  )
}
