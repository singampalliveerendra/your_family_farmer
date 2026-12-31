import TermsContent from './TermsContent'

// Public. Google Play: people accept these before they post anything, so the
// page must open without a login and never move.
export const metadata = {
  title: 'Terms of use · Go Grameen',
  description: 'The simple rules for buying, selling and posting on Go Grameen.',
}

export default function TermsPage() {
  return <TermsContent />
}
