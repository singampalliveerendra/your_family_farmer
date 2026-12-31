'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import LanguageToggle from '@/components/LanguageToggle'
import DefaultDashboardSetting from '@/components/DefaultDashboardSetting'
import { useConsumerAuth } from '@/lib/ConsumerAuthContext'
import { useLang } from '@/lib/LanguageContext'
import { readBuyerView, sellerDashboardPath, type SellerRole } from '@/lib/buyerView'
import { AccountAvatar, ChevronIcon, GlobeIcon, LogoutIcon, RequestIcon, ReturnIcon, SETTINGS_ROW, SettingsGroup, SettingsIcon, SettingsRow } from '@/components/consumer/AccountParts'
import { BinIcon, CART_CARD, LeafIcon, StallIcon, TruckIcon } from '@/components/consumer/CartParts'
import { HelpIcon, LockIcon, ORDER_PRIMARY, OrdersHeader, ReceiptIcon } from '@/components/consumer/OrderParts'

// The bottom bar's Settings tab — the one place for account things: the Account
// button (name, phone, saved address), language, requests, complaints, the
// default dashboard, switch role, log out. Order history is not here: it is the
// History tab on the Orders page.
export default function ConsumerSettingsPage() {
  const { L } = useLang()
  const { state, consumer, openAuth, logout } = useConsumerAuth()
  const loggedIn = state.status === 'authenticated'

  // A seller in buyer view goes BACK to their dashboard rather than being asked
  // to log in as a farmer again. Cookie read after mount (not there in SSR).
  const [sellerRole, setSellerRole] = useState<SellerRole | null>(null)
  useEffect(() => { setSellerRole(readBuyerView()) }, [])

  return (
    <main className="min-h-screen bg-gg-surface pb-8">
      <OrdersHeader title={L('Settings', 'సెట్టింగ్‌లు')} fallback="/consumer" language={false} />

      <div className="max-w-lg mx-auto px-4 pt-4 space-y-5">
        {/* Account */}
        {loggedIn ? (
          <Link href="/consumer/profile" className={`${CART_CARD} flex items-center gap-4 p-4 active:bg-gg-surface-low`}>
            <AccountAvatar name={consumer?.name} />
            <span className="flex-1 min-w-0">
              <span className="block text-[17px] font-semibold text-gg-primary leading-snug truncate">{consumer?.name || L('Account', 'ఖాతా')}</span>
              {consumer?.phone && <span className="block text-[14px] text-gg-muted leading-snug">+91 {consumer.phone}</span>}
              <span className="block text-[13px] text-gg-success font-semibold leading-snug mt-1">{L('Account & delivery address', 'ఖాతా & డెలివరీ చిరునామా')}</span>
            </span>
            <span className="text-gg-muted/70 flex-shrink-0"><ChevronIcon /></span>
          </Link>
        ) : state.status === 'loading' ? (
          <div role="status" aria-label={L('Loading...', 'లోడ్ అవుతోంది')} className={`${CART_CARD} h-[90px] animate-pulse`} />
        ) : (
          <div className={`${CART_CARD} p-4 space-y-4`}>
            <div className="flex items-center gap-4">
              <AccountAvatar />
              <p className="flex-1 text-[15px] text-gg-primary leading-snug">{L('Log in to see your account and orders.', 'మీ ఖాతా, ఆర్డర్లు చూడటానికి లాగిన్ అవ్వండి.')}</p>
            </div>
            <button type="button" onClick={() => openAuth()} className={ORDER_PRIMARY}>{L('Log in', 'లాగిన్')}</button>
          </div>
        )}

        {loggedIn && (
          <SettingsGroup>
            <SettingsRow href="/consumer/intents" icon={<RequestIcon />} label={L('My crop requests', 'నా పంట అభ్యర్థనలు')} />
            <SettingsRow href="/consumer/complaints" icon={<HelpIcon size={20} />} label={L('My complaints', 'నా ఫిర్యాదులు')} />
          </SettingsGroup>
        )}

        <SettingsGroup>
          <div className={`${SETTINGS_ROW} text-gg-primary`}>
            <SettingsIcon><GlobeIcon /></SettingsIcon>
            <span className="flex-1">{L('Language', 'భాష')}</span>
            <LanguageToggle variant="light" />
          </div>
          {loggedIn && <div className="p-4"><DefaultDashboardSetting shop /></div>}
        </SettingsGroup>

        <SettingsGroup title={L('Switch role', 'పాత్ర మార్చండి')}>
          {sellerRole ? (
            <SettingsRow
              href={sellerDashboardPath(sellerRole)}
              icon={<ReturnIcon />}
              label={sellerRole === 'aggregator'
                ? L('Back to my aggregator dashboard', 'నా సమీకరణదారు డాష్‌బోర్డ్‌కు')
                : L('Back to my farm dashboard', 'నా వ్యవసాయ డాష్‌బోర్డ్‌కు')}
            />
          ) : (
            <>
              <SettingsRow href="/farmer/dashboard" icon={<LeafIcon />} label={L('Login as Farmer', 'రైతుగా లాగిన్')} />
              <SettingsRow href="/aggregator/login" icon={<StallIcon />} label={L('Login as Aggregator', 'సమీకరణదారుగా లాగిన్')} />
            </>
          )}
          <SettingsRow href="/rider" icon={<TruckIcon />} label={L('Login as Delivery', 'డెలివరీగా లాగిన్')} />
        </SettingsGroup>

        {/* Google Play: privacy policy and account deletion reachable in-app. */}
        <SettingsGroup>
          <SettingsRow href="/terms" icon={<ReceiptIcon size={20} />} label={L('Terms of use', 'వినియోగ నిబంధనలు')} />
          <SettingsRow href="/privacy" icon={<LockIcon size={20} />} label={L('Privacy policy', 'గోప్యతా విధానం')} />
          {loggedIn && <SettingsRow href="/delete-account?as=buyer" icon={<BinIcon />} label={L('Delete my account', 'నా ఖాతా తొలగించండి')} />}
        </SettingsGroup>

        {loggedIn && (
          <SettingsGroup>
            <button type="button" onClick={() => void logout()} className={`${SETTINGS_ROW} text-red-700 active:bg-red-50`}>
              <span aria-hidden className="w-6 flex items-center justify-center flex-shrink-0"><LogoutIcon /></span>
              {L('Log out', 'లాగౌట్')}
            </button>
          </SettingsGroup>
        )}
      </div>
    </main>
  )
}
