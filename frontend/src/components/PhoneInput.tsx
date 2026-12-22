import { useState } from 'react'
import { formatMobile, phoneError, sanitizePhoneInput } from '../lib/phone'

/**
 * Indian mobile field: fixed +91 prefix, digits only, spaced as 98765 43210. The value it reports
 * is plain digits (no spaces, no country code), which is what the server expects.
 */
export default function PhoneInput({ id, value, onChange, error, label = 'Mobile number', showError, required = true }: {
  id: string
  value: string
  onChange: (digits: string) => void
  /** Error from the server or a parent form, shown in addition to our own checks. */
  error?: string
  label?: string
  /** Force the validation message to show (e.g. after a failed submit). */
  showError?: boolean
  required?: boolean
}) {
  const [blurred, setBlurred] = useState(false)
  const own = value || required ? phoneError(value) : undefined
  const message = error || ((blurred || showError) ? own : undefined)
  const valid = !own && !!value
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <div className="phone-wrap">
        <span className="phone-prefix" aria-hidden>+91</span>
        <input id={id} className="input phone-input" type="tel" inputMode="numeric" autoComplete="tel-national"
          placeholder="98765 43210" value={formatMobile(value)} aria-invalid={!!message}
          aria-describedby={`${id}-msg`} required={required}
          onChange={(e) => onChange(sanitizePhoneInput(e.target.value))} onBlur={() => setBlurred(true)} />
        {valid && <span className="phone-ok" aria-hidden>✓</span>}
      </div>
      <span id={`${id}-msg`} className={message ? 'field-error' : 'small muted'}>
        {message || 'We send order updates on this number'}
      </span>
    </div>
  )
}
