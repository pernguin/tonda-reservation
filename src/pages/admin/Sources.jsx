import { useEffect, useState } from 'react'
import { supabase } from '../../supabase'
import { getLocalToday } from '../../lib/tableAvailability'
import { addDays } from '../../lib/experienceSeries'
import { useUrlStateBatch } from '../../lib/useUrlState'
import { summariseSources } from '../../lib/sourceStats'
import { BRAND } from '../../lib/adminTheme'
import AdminPage from '../../components/admin/AdminPage'
import FilterBar, { FilterField, FILTER_INPUT_CLASS } from '../../components/admin/FilterBar'
import SourceTag from '../../components/admin/SourceTag'
import { Loading, EmptyState } from '../../components/admin/States'

const RANGES = [7, 30, 90]
const HEAD = 'py-2 pl-4 text-xs tracking-widest uppercase text-gray-400 font-normal text-right'
const CELL = 'py-3 pl-4 text-sm text-gray-600 text-right'

export default function Sources() {
  const today = getLocalToday()
  const [range, setRange] = useUrlStateBatch({ from: '', to: '' })
  const to = range.to || today
  const from = range.from || addDays(to, -29)
  const key = `${from}|${to}`
  const [result, setResult] = useState({ key: null, rows: [], error: null })

  useEffect(() => {
    let active = true
    supabase.rpc('booking_source_stats', { p_from: from, p_to: to }).then(({ data, error }) => {
      if (active) setResult({ key: `${from}|${to}`, rows: data ?? [], error })
    })
    return () => { active = false }
  }, [from, to])

  const { rows, total } = summariseSources(result.rows)

  function renderStats() {
    if (from > to) return <EmptyState message="The From date is after the To date." />
    if (result.key !== key) return <Loading />
    if (result.error) return <p role="alert" className="text-sm text-red-600 py-10 text-center">Could not load sources: {result.error.message}</p>
    if (rows.length === 0) return <EmptyState message="No bookings were made in these dates." />
    return (
      <div className="overflow-x-auto">
        <table className="w-full">
          <thead>
            <tr className="border-b border-gray-200">
              <th className="py-2 text-xs tracking-widest uppercase text-gray-400 font-normal text-left">Source</th>
              <th className={HEAD}>Bookings</th>
              <th className={HEAD}>Share</th>
              <th className={HEAD}>Guests</th>
              <th className={HEAD}>Completed</th>
              <th className={HEAD}>No-show</th>
              <th className={HEAD}>Cancelled</th>
            </tr>
          </thead>
          <tbody>
            {rows.map(r => (
              <tr key={r.source ?? 'not_recorded'} className="border-b border-gray-100">
                <td className="py-3 whitespace-nowrap">
                  {r.source ? <SourceTag source={r.source} /> : <span className="text-xs text-gray-400">Not recorded</span>}
                </td>
                <td className={`${CELL} font-medium`} style={{ color: BRAND }}>{r.bookings}</td>
                <td className={CELL}>{r.share}%</td>
                <td className={CELL}>{r.guests}</td>
                <td className={CELL}>{r.completed}</td>
                <td className={CELL}>{r.no_show}</td>
                <td className={CELL}>{r.cancelled}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr className="font-medium">
              <td className="py-3 text-sm text-gray-900">Total</td>
              <td className={CELL}>{total.bookings}</td>
              <td className={CELL}></td>
              <td className={CELL}>{total.guests}</td>
              <td className={CELL}>{total.completed}</td>
              <td className={CELL}>{total.no_show}</td>
              <td className={CELL}>{total.cancelled}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    )
  }

  return (
    <AdminPage width="3xl" title="Sources" subtitle="Where your bookings come from" headerGap="6">
      <FilterBar>
        <FilterField label="From">
          <input type="date" value={from} max={to} onChange={e => setRange({ from: e.target.value, to })} className={FILTER_INPUT_CLASS} />
        </FilterField>
        <FilterField label="To">
          <input type="date" value={to} onChange={e => setRange({ from, to: e.target.value })} className={FILTER_INPUT_CLASS} />
        </FilterField>
        {RANGES.map(days => {
          const start = addDays(today, 1 - days)
          const selected = from === start && to === today
          return (
            <button key={days} type="button" onClick={() => setRange({ from: start, to: today })} aria-pressed={selected}
              className={`text-xs tracking-widest uppercase pb-2 transition-colors ${selected ? '' : 'text-gray-400 hover:text-gray-700'}`}
              style={selected ? { color: BRAND } : undefined}>
              {days} days
            </button>
          )
        })}
      </FilterBar>
      {renderStats()}
      <p className="text-xs text-gray-400 mt-6">Counted by the day the booking was made. Table reservations only.</p>
    </AdminPage>
  )
}
