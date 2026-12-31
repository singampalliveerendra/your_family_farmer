'use client'

import Link from 'next/link'
import type { ReactNode } from 'react'
import { useLang } from '@/lib/LanguageContext'
import BackButton from '@/components/BackButton'
import { BRAND, DELETION_DAYS, LEGAL, SITE, legalOr } from '@/lib/legal'

/* The privacy policy (2026-12-22, for Google Play).
 *
 * The full policy is in English: it is the legal text, and a machine-made
 * Telugu copy of a legal text is worse than none. A Telugu summary sits on top
 * so a Telugu reader still learns the essentials. Every statement here was
 * checked against the code on 2026-12-30 — keep it true when features change
 * (new data collected, a new outside service, a new kind of account). */

export default function PrivacyContent() {
  const { L, lang } = useLang()

  return (
    <main className="min-h-screen bg-gray-50 pb-12">
      <div className="bg-green-800 px-4 pt-6 pb-8">
        <BackButton fallback="/" className="!text-white/90" />
        <h1 className="text-white text-xl font-extrabold leading-tight mt-3">
          🔒 {L('Privacy Policy', 'గోప్యతా విధానం')}
        </h1>
        <p className="text-green-100 text-xs mt-1">
          {BRAND} · {SITE} · {L('Last updated', 'చివరి మార్పు')}: {LEGAL.updated}
        </p>
      </div>

      <div className="px-4 -mt-4 space-y-3 max-w-2xl mx-auto">
        {lang === 'te' && (
          <Card title="సంక్షిప్తంగా (తెలుగు)">
            <ul className="list-disc pl-4 space-y-1.5">
              <li>మీ పేరు, ఫోన్ నంబర్, డెలివరీ చిరునామా ఆర్డర్ పూర్తి చేయడానికి మాత్రమే తీసుకుంటాం.</li>
              <li>మీ సమాచారాన్ని మేము ఎవరికీ అమ్మం. ప్రకటనలు లేవు.</li>
              <li>మీ లొకేషన్ మీ ఖాతాలో సేవ్ కాదు. రైతు పొలం ఉన్న చోటు కొనుగోలుదారులకు సుమారుగా (దాదాపు 1 కి.మీ.) మాత్రమే కనిపిస్తుంది.</li>
              <li>మీరు ఆర్డర్ చేసిన రైతుకు, డెలివరీ వ్యక్తికి మాత్రమే మీ పేరు, ఫోన్, చిరునామా కనిపిస్తాయి.</li>
              <li>చెల్లింపులు Cashfree ద్వారా జరుగుతాయి. మీ కార్డ్ / UPI పిన్ మేము చూడం.</li>
              <li>
                మీ ఖాతాను ఎప్పుడైనా తొలగించవచ్చు:{' '}
                <Link href="/delete-account" className="font-bold text-green-700 underline">ఖాతా తొలగించండి</Link>.
              </li>
              <li>పూర్తి విధానం క్రింద ఇంగ్లీష్‌లో ఉంది.</li>
            </ul>
          </Card>
        )}

        <Card title="1. Who we are">
          <p>
            {BRAND} ({SITE}, and the {BRAND} Android app) is a marketplace that connects farmers and
            aggregators in Andhra Pradesh and Telangana directly with buyers. It is run by{' '}
            <b>{legalOr(LEGAL.businessName)}</b>, {legalOr(LEGAL.address)} (&quot;we&quot;, &quot;us&quot;).
          </p>
          <p>
            This policy explains what information we collect, why, who we share it with, how long we
            keep it, and your choices. By using {BRAND} you agree to it.
          </p>
        </Card>

        <Card title="2. What we collect">
          <p className="font-bold text-gray-800">Buyers</p>
          <ul className="list-disc pl-4 space-y-1">
            <li>Name, mobile number and a password (stored only as a one-way hash).</li>
            <li>Delivery address, landmark, pincode and an alternate phone, if you save or enter them.</li>
            <li>An email address, only if you type one while ordering.</li>
            <li>Your orders, payment status and payment screenshots, ratings, reviews, complaints and crop requests.</li>
            <li>Farmers you follow, and produce you asked us to notify you about.</li>
          </ul>
          <p className="font-bold text-gray-800 pt-1">Farmers and aggregators</p>
          <ul className="list-disc pl-4 space-y-1">
            <li>Name, mobile number, password hash, village, district, farm address and the exact farm location you set (GPS or a pin on the map).</li>
            <li>Farm story, photos of the farm and produce, certificates, and social media links you add.</li>
            <li>Produce listings, prices, stock, harvests and orders.</li>
            <li>Payout details you give us: UPI ID / QR code, bank account number and IFSC.</li>
            <li>For aggregators: the growers you buy from (name, phone, address) and your plan payments.</li>
          </ul>
          <p className="font-bold text-gray-800 pt-1">Delivery riders</p>
          <ul className="list-disc pl-4 space-y-1">
            <li>Name, mobile number, alternate phone, password hash, vehicle type and number, service areas and pincodes.</li>
            <li>A photo of an ID proof, seen only by our moderators to approve you.</li>
          </ul>
          <p className="font-bold text-gray-800 pt-1">Everyone</p>
          <ul className="list-disc pl-4 space-y-1">
            <li>
              <b>Buyer&apos;s location:</b> if you allow it, or if you pick a place yourself, it is used to
              show farms near you and whether produce can be delivered to you. It is saved on your phone,
              not in your account. To find the name of your village or area, the point (to about 100
              metres) is sent to our own server.
            </li>
            <li>
              <b>Farm location:</b> the exact point is saved in the farmer&apos;s account. Buyers are shown
              only the village and an approximate point (about 1 km), to see how far the farm is.
            </li>
            <li>
              <b>Place search and map:</b> what you type in the place search, with your rough area (about
              10 km) if known, goes to Photon, a free search service. The map pictures come from
              OpenStreetMap, which sees which part of the map you open. Both see your IP address, like any
              website you visit. We do not send them your name or phone number.
            </li>
            <li>
              <b>Reports:</b> when you report a product, a seller or a review, we save what you reported,
              the reason and anything you write. We do not save who sent it.
            </li>
            <li>
              <b>Terms of use:</b> the date you accepted our{' '}
              <Link href="/terms" className="font-bold text-green-700 underline">Terms of use</Link>.
            </li>
            <li><b>Photos and camera:</b> only the photos you choose to upload.</li>
            <li><b>Notifications:</b> only if you allow them, for order updates.</li>
            <li>
              <b>App installs:</b> when the app is installed we count it once, using a random number made on
              your phone, the type of phone (Android, iPhone or computer) and whether you opened it as a
              buyer or a seller. It is not linked to your name, phone number or account.
            </li>
            <li>
              <b>Technical data:</b> login cookies that keep you signed in, your language choice and cart, and
              server logs (time, page, IP address) kept for security and fixing errors.
            </li>
          </ul>
          <p>We do not use advertising, ad trackers or third-party analytics.</p>
        </Card>

        <Card title="3. Why we use it">
          <ul className="list-disc pl-4 space-y-1">
            <li>To create your account and let you log in.</li>
            <li>To take, confirm, deliver, track and refund orders.</li>
            <li>To send order messages and login codes by WhatsApp or SMS.</li>
            <li>To show farmers&apos; produce and stories to buyers.</li>
            <li>To pay farmers and riders, and to bill aggregator plans.</li>
            <li>To handle complaints, stop fraud and keep the service safe.</li>
            <li>To keep accounting and tax records the law requires.</li>
          </ul>
        </Card>

        <Card title="4. Who we share it with">
          <ul className="list-disc pl-4 space-y-1">
            <li>
              <b>The other side of your order.</b> The farmer or aggregator you buy from, and the delivery
              rider, see your name, phone and delivery address for that order. A buyer sees the
              farmer&apos;s name, village, pickup place and phone for their order.
            </li>
            <li>
              <b>The public.</b> A farmer&apos;s or aggregator&apos;s profile, village, pickup places, farm story,
              photos and listings are public, like a shop front. So are the name and village of the grower an
              aggregator buys from, and the name on a review you write.
            </li>
            <li><b>Our moderators</b>, who approve sellers and riders and handle complaints in their area.</li>
            <li>
              <b>Service providers</b> who work for us: Supabase (database and file storage), Vercel
              (hosting), Cashfree Payments (payments and refunds; it gets your name, phone and the amount — we never see your card details or UPI
              PIN), Meta WhatsApp Business (order messages and login codes), 2Factor (SMS login codes),
              and Google Gemini (translating the text farmers write about their farm and produce between
              English and Telugu — no buyer data is sent), Photon by Komoot (place search) and
              OpenStreetMap (map pictures).
            </li>
            <li><b>The law.</b> When a court, police or government authority requires it.</li>
          </ul>
          <p>We do not sell or rent your personal information to anyone.</p>
        </Card>

        <Card title="5. How long we keep it">
          <ul className="list-disc pl-4 space-y-1">
            <li>Your account information: until you delete your account.</li>
            <li>
              Order records (item, quantity, price, date, town and pincode, payment and refund): kept after an account is
              deleted, because the farmer needs them for their sales and the law requires accounting
              records — but your name, phone, email and address are removed from them.
            </li>
            <li>An aggregator&apos;s plan payment records: kept, for the same accounting reason.</li>
            <li>Login codes expire within minutes. Server logs are kept for a short period, for security.</li>
          </ul>
        </Card>

        <Card title="6. Deleting your account">
          <ul className="list-disc pl-4 space-y-1">
            <li><b>Buyers</b> can delete their account themselves, at once: Settings → Delete my account.</li>
            <li>
              <b>Farmers, aggregators and delivery riders</b> send a request from Settings → Delete my
              account. A moderator first closes any open orders, then completes it within {DELETION_DAYS} days.
            </li>
            <li>
              <b>Without the app</b>, or if you cannot log in, use{' '}
              <Link href="/delete-account" className="font-bold text-green-700 underline">{SITE}/delete-account</Link>.
              We may call you on the account&apos;s phone to confirm it is you.
            </li>
          </ul>
          <p>
            What is deleted: your name, phone, password, address, farm location, saved details, follows,
            crop requests, profile and farm photos, payout details and login. What is kept: order records
            (item, quantity, price, date, town and pincode, payment reference and any payment screenshot)
            without your name, phone, email or address;
            your ratings and reviews without your name; and a farmer&apos;s old product entries with their
            photos, taken off the shop, because past orders point to them.
          </p>
        </Card>

        <Card title="7. Your rights">
          <p>
            You can see and correct your details in your profile, ask us for a copy of the information we
            hold about you, withdraw a permission (location, notifications) in your phone&apos;s settings, or
            delete your account. Write to us using the contact below; we reply within 30 days.
          </p>
        </Card>

        <Card title="8. Security">
          <p>
            Data travels over HTTPS. Passwords are stored as salted hashes. The app on your phone can read
            only the public shop information directly; accounts, orders and payout details are reached only
            through our servers, after a login check. Farm and produce photos are public by design; ID
            proofs, bank details and phone numbers are seen only by the people who need them. No system is
            perfectly secure, so please keep your password private.
          </p>
        </Card>

        <Card title="9. Children">
          <p>{BRAND} is for people aged 18 and over. We do not knowingly collect information from children.</p>
        </Card>

        <Card title="10. Changes">
          <p>
            We may update this policy. The date at the top shows the latest version; important changes
            will be shown in the app.
          </p>
        </Card>

        <Card title="11. Contact and grievance officer">
          <p>For privacy questions, data requests or complaints:</p>
          <ul className="list-none space-y-1">
            <li>Grievance Officer: <b>{legalOr(LEGAL.grievanceOfficer)}</b></li>
            <li>{legalOr(LEGAL.businessName)}, {legalOr(LEGAL.address)}</li>
            <li>Email: <a href={`mailto:${LEGAL.email}`} className="text-green-700 font-bold underline">{LEGAL.email}</a></li>
            <li>Phone / WhatsApp: <a href={`tel:${LEGAL.phone.replace(/\s/g, '')}`} className="text-green-700 font-bold underline">{LEGAL.phone}</a></li>
          </ul>
        </Card>
      </div>
    </main>
  )
}

function Card({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="bg-white rounded-2xl border border-gray-100 p-4 text-sm text-gray-700 leading-relaxed space-y-2">
      <h2 className="font-extrabold text-gray-900 text-base">{title}</h2>
      {children}
    </section>
  )
}
