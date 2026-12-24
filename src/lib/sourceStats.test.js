import { describe, expect, it } from 'vitest'
import { summariseSources } from './sourceStats'

const row = (source, bookings) => ({ source, bookings, guests: bookings * 2, completed: 1, no_show: 0, cancelled: 1 })

describe('summariseSources', () => {
  it('sorts by bookings, adds share, and totals every count', () => {
    const { rows, total } = summariseSources([row('direct', 1), row('google', 3)])
    expect(rows.map(r => [r.source, r.share])).toEqual([['google', 75], ['direct', 25]])
    expect(total).toEqual({ bookings: 4, guests: 8, completed: 2, no_show: 0, cancelled: 2 })
  })
  it('keeps bookings with no recorded source', () => {
    expect(summariseSources([row(null, 2)]).rows[0]).toMatchObject({ source: null, share: 100 })
  })
  it('handles no bookings', () => {
    expect(summariseSources([])).toEqual({ rows: [], total: { bookings: 0, guests: 0, completed: 0, no_show: 0, cancelled: 0 } })
  })
})
