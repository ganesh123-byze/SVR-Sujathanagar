import { useEffect } from 'react'
import { useLocation } from 'react-router-dom'
import { useStoreSettings } from '../context/app'

declare global {
  interface Window { dataLayer?: unknown[]; gtag?: (...args: unknown[]) => void }
}

// Admin screens and pages with personal data or secret tokens in the address are never measured.
const PRIVATE = /^\/(admin|account|order|reset-password)(\/|$)/

/** Google Analytics 4, on only when a measurement ID is set in Admin → Settings. */
export default function GoogleAnalytics() {
  const { data } = useStoreSettings()
  const { pathname } = useLocation()
  const id = data?.ga_measurement_id

  useEffect(() => {
    if (!id) return
    const hidden = PRIVATE.test(pathname)
    ;(window as unknown as Record<string, unknown>)[`ga-disable-${id}`] = hidden
    if (hidden) return
    if (!window.gtag) {
      window.dataLayer = []
      // gtag.js expects the arguments object itself on the queue, not an array.
      window.gtag = function () {
        // eslint-disable-next-line prefer-rest-params
        window.dataLayer!.push(arguments)
      }
      const s = document.createElement('script')
      s.async = true
      s.src = `https://www.googletagmanager.com/gtag/js?id=${encodeURIComponent(id)}`
      document.head.appendChild(s)
      window.gtag('js', new Date())
      window.gtag('config', id, { send_page_view: false })
    }
    const page_location = window.location.origin + pathname // never the query string
    window.gtag('set', { page_location })
    window.gtag('event', 'page_view', { page_location })
  }, [id, pathname])
  return null
}
