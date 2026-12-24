// Where a booking came from. Links carry ?src=<key>; the key is saved on the reservation.
// The database has the same list: create_reservation_atomic and the reservations_source_known check.
export const BOOKING_SOURCES = [
  { key: 'google', label: 'Google', className: 'border-blue-300 text-blue-700' },
  { key: 'google_ads', label: 'Google Ads', className: 'border-amber-300 text-amber-700' },
  { key: 'instagram', label: 'Instagram', className: 'border-pink-300 text-pink-700' },
  { key: 'whatsapp', label: 'WhatsApp', className: 'border-green-300 text-green-700' },
  { key: 'website', label: 'Website', className: 'border-gray-300 text-gray-600' },
  { key: 'direct', label: 'Direct', className: 'border-gray-300 text-gray-600' },
  { key: 'other', label: 'Other', className: 'border-gray-300 text-gray-600' },
]

const STORAGE_KEY = 'booking_source'
let remembered = null // used when the browser blocks sessionStorage

export function normaliseSource(raw) {
  const key = String(raw ?? '').trim().toLowerCase()
  if (!key) return null
  return BOOKING_SOURCES.some(s => s.key === key) ? key : 'other'
}

// null for bookings made before sources were recorded.
export function sourceInfo(source) {
  const key = normaliseSource(source)
  return key ? BOOKING_SOURCES.find(s => s.key === key) : null
}

// Call once before the app renders, on any landing page. The latest tagged link in this tab wins.
export function captureSource(win = window) {
  const url = new URL(win.location.href)
  if (!url.searchParams.has('src')) return
  // Google Ads can add its tag to a link that already has one, so the last tag counts.
  const source = url.searchParams.getAll('src').map(normaliseSource).filter(Boolean).at(-1)
  if (source) {
    remembered = source
    try { win.sessionStorage.setItem(STORAGE_KEY, source) } catch { /* storage blocked: memory only */ }
  }
  // Drop the tag from the address bar so a copied link doesn't pass it on.
  url.searchParams.delete('src')
  // Full address: a bare path starting with // would be read as another site and throw.
  win.history.replaceState(win.history.state, '', url.href)
}

export function currentSource(win = window) {
  let stored = null
  try { stored = win.sessionStorage.getItem(STORAGE_KEY) } catch { /* storage blocked: memory only */ }
  return normaliseSource(stored) ?? remembered ?? 'direct'
}
