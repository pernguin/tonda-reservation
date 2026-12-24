const COUNTS = ['bookings', 'guests', 'completed', 'no_show', 'cancelled']

// rows: booking_source_stats output. Adds each row's share of bookings, sorts most first, and totals.
export function summariseSources(rows) {
  const total = Object.fromEntries(COUNTS.map(c => [c, rows.reduce((sum, r) => sum + r[c], 0)]))
  const sorted = [...rows]
    .sort((a, b) => b.bookings - a.bookings)
    .map(r => ({ ...r, share: Math.round((r.bookings / total.bookings) * 100) }))
  return { rows: sorted, total }
}
