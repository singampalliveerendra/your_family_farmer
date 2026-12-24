/** WhatsApp link asking the farmer for a visit, or null with no usable number.
 *  wa.me needs the country code; a bare 10-digit number opens the wrong chat. */
export function visitLink(phone: string | null | undefined, name: string | null | undefined, message: string): string | null {
  const digits = (phone ?? '').replace(/\D/g, '').slice(-10)
  if (digits.length !== 10) return null
  return `https://wa.me/91${digits}?text=${encodeURIComponent(message.replace('{name}', name ?? ''))}`
}
