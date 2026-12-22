import { Suspense } from 'react'
import DeleteAccountContent from './DeleteAccountContent'

// "Delete my account" — the in-app path (Settings links here) AND the public
// web page Google Play asks for in the Data safety form. Needs no login to
// open; what it offers depends on who is logged in.
export const metadata = {
  title: 'Delete my account · Go Grameen',
  description: 'Delete your Go Grameen account, or ask us to delete it.',
}

export default function DeleteAccountPage() {
  // Suspense: the content reads ?as= and ?done= with useSearchParams.
  return (
    <Suspense>
      <DeleteAccountContent />
    </Suspense>
  )
}
