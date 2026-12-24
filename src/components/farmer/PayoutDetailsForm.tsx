'use client'

import { useEffect, useState } from 'react'
import { useLang } from '@/lib/LanguageContext'
import { LockIcon } from '@/components/consumer/OrderParts'
import { BankIcon, BTN_OUTLINE, BTN_PRIMARY, BTN_TEXT, SELLER_ERROR, SELLER_INPUT, SELLER_NOTE, SellerField, SellerSection } from '@/components/farmer/SellerParts'

// Where we send this seller's money. Farmers and aggregators both use this —
// an aggregator is a `farmers` row with account_type = 'aggregator'.
//
// This form deliberately does NOT go through the profile save. That path writes
// to `farmers` with the anon key, and `farmers` is world-readable and
// anon-writable, so bank details there would be public and rewritable by a
// stranger. These fields post to /api/farmer/payout-details, which is gated on
// the signed farmer cookie and writes with the service-role key.
//
// Payout is manual — we receive payment, work out the shares and transfer by
// hand — so nothing here touches the order or payment flow.

type Saved = {
  hasAccount: boolean
  accountHolderName?: string
  accountLast4?: string
  ifsc?: string
  upiId?: string | null
}

export default function PayoutDetailsForm() {
  const { L } = useLang()

  const [saved, setSaved] = useState<Saved | null>(null)
  const [holder, setHolder] = useState('')
  const [account, setAccount] = useState('')
  const [ifsc, setIfsc] = useState('')
  const [upi, setUpi] = useState('')

  // Once an account is on file we show the masked number and keep the form
  // collapsed, so the common case is "yes, it's set" rather than a wall of
  // inputs the farmer might edit by accident.
  const [editing, setEditing] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [success, setSuccess] = useState(false)

  useEffect(() => {
    let cancelled = false
    fetch('/api/farmer/payout-details', { credentials: 'include' })
      .then((r) => r.json())
      .then((j) => {
        if (cancelled || !j?.ok) return
        setSaved(j)
        setHolder(j.accountHolderName ?? '')
        setIfsc(j.ifsc ?? '')
        setUpi(j.upiId ?? '')
        if (!j.hasAccount) setEditing(true)
      })
      .catch(() => {})
    return () => { cancelled = true }
  }, [])

  async function save() {
    setError('')
    setSuccess(false)
    setBusy(true)
    try {
      const res = await fetch('/api/farmer/payout-details', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify({
          account_holder_name: holder,
          account_number: account,
          ifsc,
          upi_id: upi,
        }),
      })
      const json = await res.json()
      if (!res.ok) {
        setError(json?.error || L('Could not save. Please try again.', 'సేవ్ కాలేదు. మళ్ళీ ప్రయత్నించండి.'))
        return
      }
      setSaved({
        hasAccount: true,
        accountHolderName: holder.trim(),
        accountLast4: json.accountLast4,
        ifsc: ifsc.trim().toUpperCase(),
        upiId: upi.trim() || null,
      })
      setAccount('')
      setEditing(false)
      setSuccess(true)
    } catch {
      setError(L('Could not save. Please check your connection.', 'సేవ్ కాలేదు. మీ కనెక్షన్ చూడండి.'))
    } finally {
      setBusy(false)
    }
  }

  return (
    <SellerSection title={L('Payout Details', 'చెల్లింపు ఖాతా వివరాలు')} note={L('The bank account we send your money to', 'మీ డబ్బు పంపే బ్యాంక్ ఖాతా')}>
      <div className="space-y-4">
        {saved?.hasAccount && !editing ? (
          <div className="rounded-xl bg-gg-sage px-3.5 pb-1 pt-3">
            <div className="flex items-start gap-3 text-gg-primary">
              <span className="mt-0.5 flex-shrink-0"><BankIcon /></span>
              <span className="min-w-0 flex-1">
                <span className="block break-words text-[15px] font-semibold leading-snug">{saved.accountHolderName}</span>
                <span className="mt-0.5 block break-words text-[13px] text-gg-muted">{saved.accountLast4} · {saved.ifsc}</span>
                {saved.upiId && <span className="block break-all text-[13px] text-gg-muted">UPI: {saved.upiId}</span>}
              </span>
            </div>
            <button type="button" onClick={() => { setEditing(true); setSuccess(false) }} className={`${BTN_TEXT} ml-[34px]`}>
              {L('Change account', 'ఖాతా మార్చండి')}
            </button>
          </div>
        ) : (
          <>
            <SellerField label={L('Account holder name', 'ఖాతాదారు పేరు')} help={L('Exactly as it appears on your passbook.', 'మీ పాస్‌బుక్‌లో ఉన్నట్టే.')}>
              {(id) => <input id={id} type="text" value={holder} onChange={(e) => setHolder(e.target.value)} placeholder={L('Full name', 'పూర్తి పేరు')} className={SELLER_INPUT} />}
            </SellerField>
            <SellerField
              label={L('Account number', 'ఖాతా నంబర్')}
              help={saved?.hasAccount && L(
                `Currently ${saved.accountLast4}. Type the full number again to change it.`,
                `ప్రస్తుతం ${saved.accountLast4}. మార్చాలంటే పూర్తి నంబర్ మళ్లీ టైప్ చేయండి.`,
              )}
            >
              {(id) => <input id={id} type="text" inputMode="numeric" value={account} onChange={(e) => setAccount(e.target.value)} placeholder="00000000000" className={SELLER_INPUT} />}
            </SellerField>
            <SellerField label="IFSC">
              {(id) => <input id={id} type="text" value={ifsc} onChange={(e) => setIfsc(e.target.value.toUpperCase())} placeholder="SBIN0001234" className={SELLER_INPUT} />}
            </SellerField>
            <SellerField label={L('UPI ID (optional)', 'UPI ID (ఐచ్ఛికం)')}>
              {(id) => <input id={id} type="text" inputMode="email" value={upi} onChange={(e) => setUpi(e.target.value.trim())} placeholder="yourname@ybl" className={SELLER_INPUT} />}
            </SellerField>

            {error && <p role="alert" className={SELLER_ERROR}>{error}</p>}

            <div className="flex gap-2.5">
              {saved?.hasAccount && (
                <button type="button" onClick={() => { setEditing(false); setError(''); setAccount('') }} className={`${BTN_OUTLINE} flex-1`}>
                  {L('Cancel', 'రద్దు')}
                </button>
              )}
              <button type="button" onClick={save} disabled={busy} className={`${BTN_PRIMARY} flex-1`}>
                {busy ? L('Saving…', 'సేవ్ అవుతోంది…') : L('Save payout details', 'సేవ్ చేయండి')}
              </button>
            </div>
          </>
        )}

        {success && <p role="status" className="text-[14px] font-semibold text-gg-success">✓ {L('Payout details saved.', 'చెల్లింపు వివరాలు సేవ్ అయ్యాయి.')}</p>}

        <p className={`${SELLER_NOTE} flex items-start gap-2`}>
          <span className="mt-0.5 flex-shrink-0"><LockIcon size={16} /></span>
          {L(
            'Only you and the Go Grameen team can see these details. They are never shown to buyers.',
            'ఈ వివరాలు మీకు మరియు Go Grameen బృందానికి మాత్రమే కనిపిస్తాయి. కొనుగోలుదారులకు ఎప్పుడూ చూపబడవు.',
          )}
        </p>
      </div>
    </SellerSection>
  )
}
