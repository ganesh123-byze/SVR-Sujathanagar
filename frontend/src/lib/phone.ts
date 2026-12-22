/**
 * Indian mobile number rules (TRAI numbering plan), used for checkout, sign-up and profile.
 *
 * - Exactly 10 digits, and the first digit must be 6, 7, 8 or 9 (series 0-5 are not mobile numbers).
 * - A leading country code (+91 / 91 / 0091) or trunk prefix (0) is accepted and removed.
 * - Obvious placeholders are refused: one repeated digit (9999999999), or numbers made of fewer than
 *   three different digits (9090909090).
 * Landlines are not accepted: we send SMS and WhatsApp updates to this number.
 */
export type PhoneCheck = { ok: true; value: string } | { ok: false; error: string }

/** Keep only what a person could sensibly type, and turn a pasted "+91 98765 43210" into 10 digits. */
export function sanitizePhoneInput(raw: string): string {
  let d = raw.replace(/\D/g, '')
  if (d.startsWith('0091')) d = d.slice(4)
  else if (d.length > 10 && d.startsWith('91')) d = d.slice(2)
  else if (d.length > 10 && d.startsWith('0')) d = d.slice(1)
  return d.slice(0, 10)
}

export function checkIndianMobile(raw: string): PhoneCheck {
  const text = raw.trim()
  if (!text) return { ok: false, error: 'Please enter your mobile number' }
  if (/[^\d\s\-+()]/.test(text)) return { ok: false, error: 'Use digits only, for example 98765 43210' }
  let d = text.replace(/\D/g, '')
  if (d.startsWith('0091')) d = d.slice(4)
  else if (d.length === 12 && d.startsWith('91')) d = d.slice(2)
  else if (d.length === 11 && d.startsWith('0')) d = d.slice(1)
  if (d.length < 10) return { ok: false, error: `Mobile number needs 10 digits (you entered ${d.length})` }
  if (d.length > 10) return { ok: false, error: 'Mobile number has too many digits. Enter 10 digits without the country code' }
  if (!/^[6-9]/.test(d)) return { ok: false, error: 'Indian mobile numbers start with 6, 7, 8 or 9' }
  if (new Set(d).size < 3) return { ok: false, error: 'Please enter a real mobile number' }
  return { ok: true, value: d }
}

export function phoneError(raw: string): string | undefined {
  const r = checkIndianMobile(raw)
  return r.ok ? undefined : r.error
}

/** "9876543210" -> "98765 43210" for display. */
export function formatMobile(d: string): string {
  return d.length > 5 ? `${d.slice(0, 5)} ${d.slice(5)}` : d
}
