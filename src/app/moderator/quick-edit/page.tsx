'use client'

import { useEffect, useState } from 'react'
import ModeratorShell, { useModeratorAuth } from '../ModeratorShell'
import QuickEditTable from '@/components/QuickEditTable'
import ExcelImport from '@/components/ExcelImport'

// Quick edit for a moderator (parity with /farmer/dashboard/quick-edit):
// pick a farmer of the zone, then change price + stock of all their produce.
type Farmer = { id: string; name: string | null; village: string | null }

export default function ModeratorQuickEditPage() {
  const { zone, checked } = useModeratorAuth()
  const [farmers, setFarmers] = useState<Farmer[]>([])
  const [farmerId, setFarmerId] = useState('')
  const [version, setVersion] = useState(0)

  useEffect(() => {
    if (!checked) return
    fetch('/api/moderator/farmers', { credentials: 'same-origin' })
      .then((r) => r.json())
      .then((j) => setFarmers(((j?.farmers ?? []) as Farmer[]).sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''))))
      .catch(() => setFarmers([]))
  }, [checked])

  if (!checked || !zone) return null
  return (
    <ModeratorShell title="Quick edit" subtitle="Update price and stock of all produce of one farmer at once" zone={zone}>
      <select
        value={farmerId}
        onChange={(e) => setFarmerId(e.target.value)}
        className="w-full border rounded-xl px-3 py-2 text-sm mb-4 bg-white"
      >
        <option value="">Choose a farmer / aggregator</option>
        {farmers.map((f) => (
          <option key={f.id} value={f.id}>{f.name ?? 'Unnamed'}{f.village ? ` · ${f.village}` : ''}</option>
        ))}
      </select>
      {farmerId && (
        <>
          <ExcelImport
            key={`x-${farmerId}`}
            endpoint={`/api/moderator/quick-edit?farmerId=${farmerId}`}
            excelEndpoint={`/api/moderator/quick-edit/excel?farmerId=${farmerId}`}
            onSaved={() => setVersion((v) => v + 1)}
          />
          <QuickEditTable key={`${farmerId}-${version}`} endpoint={`/api/moderator/quick-edit?farmerId=${farmerId}`} />
        </>
      )}
    </ModeratorShell>
  )
}
