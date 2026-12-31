/* Who runs Go Grameen — shown on /privacy, /terms and /delete-account.
 *
 * ⚠️ FILL BEFORE PRODUCTION / PLAY STORE. The client is sending the registered
 * business name, address and grievance officer (2026-12-22). Until then the
 * pages show "[to be added]", so a missing detail is visible, not hidden.
 * Indian law (IT Rules 2021, DPDP Act 2023) expects a named grievance officer
 * with a contact, and Google Play checks that the policy names the developer. */
export const LEGAL = {
  /** Registered business name, e.g. "Go Grameen Agri Pvt. Ltd." */
  businessName: '',
  /** Postal address of the business. */
  address: '',
  /** Person who answers privacy complaints. */
  grievanceOfficer: '',
  // Same address as the /home footer (switched there in 3fa4364a).
  email: 'GovuGrameenam@gmail.com',
  phone: '+91 96031 74271',
  /** Last time the policy text changed. */
  updated: '31 December 2026',
  /** Last time the Terms of use changed. */
  termsUpdated: '31 December 2026',
  termsUpdatedTe: '31 డిసెంబర్ 2026',
} as const

export const BRAND = 'Go Grameen'
export const SITE = 'www.gogrameen.in'

/** The value, or a visible placeholder while it is not filled. */
export function legalOr(value: string): string {
  return value.trim() || '[to be added]'
}

/** How long a moderator has to finish a deletion request (stated on the pages). */
export const DELETION_DAYS = 7
