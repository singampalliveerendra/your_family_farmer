import PrivacyContent from './PrivacyContent'

// Public privacy policy. Google Play needs its URL in the store listing and in
// the Data safety form, so this path must never move or need a login.
export const metadata = {
  title: 'Privacy Policy · Go Grameen',
  description: 'What Go Grameen collects, why, who it is shared with, and how to delete your account.',
}

export default function PrivacyPage() {
  return <PrivacyContent />
}
