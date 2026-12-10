'use client'

import { useEffect, useState } from 'react'
import { useLang } from '@/lib/LanguageContext'
import { farmerFetch, requireFarmerSession } from '@/lib/farmer-auth-client'
import BackButton from '@/components/BackButton'
import QuickEditTable from '@/components/QuickEditTable'

// Quick edit (2026-12-10): price + stock of every produce on one screen.
export default function FarmerQuickEditPage() {
  const { L } = useLang()
  const [ready, setReady] = useState(false)

  useEffect(() => {
    void requireFarmerSession().then((id) => { if (id) setReady(true) })
  }, [])

  return (
    <main className="min-h-screen bg-gray-50">
      <div className="bg-green-800 px-4 pt-4 pb-5 flex items-center gap-3">
        <BackButton fallback="/farmer/dashboard" tone="light" />
        <div>
          <h1 className="text-white text-lg font-extrabold">{L('Quick edit', 'త్వరిత సవరణ')}</h1>
          <p className="text-green-100 text-xs">{L('Update price and stock of all produce at once', 'అన్ని ఉత్పత్తుల ధర, స్టాక్ ఒకేసారి మార్చండి')}</p>
        </div>
      </div>
      <div className="max-w-2xl mx-auto px-4 pt-4">
        {ready && <QuickEditTable endpoint="/api/farmer/quick-edit" fetcher={farmerFetch} />}
      </div>
    </main>
  )
}
