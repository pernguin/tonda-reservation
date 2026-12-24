import { NavLink } from 'react-router-dom'
import { BRAND } from '../lib/adminTheme'
import { useRoundSession } from '../lib/useRoundSession'

export default function AdminNav({ unseenCount = 0, soundOn = false, onToggleSound }) {
  const hasRoundSession = useRoundSession()
  return (
    <>
    <nav className="bg-white border-b border-gray-100 py-0">
      <div className="max-w-7xl mx-auto px-4 md:px-6 flex items-center gap-1 overflow-x-auto whitespace-nowrap [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {[
          { to: '/admin', label: 'Dashboard' },
          { to: '/admin/bookings', label: 'Bookings' },
          { to: '/admin/sources', label: 'Sources' },
          { to: '/admin/experiences', label: 'Experiences' },
          { to: '/admin/tables', label: 'Floor Plan' },
          { to: '/admin/slot-rules', label: 'Slot Rules' },
          { to: '/admin/customers', label: 'Customers' },
          { to: '/admin/feedback', label: 'Feedback' },
          { href: 'https://round-reservation.vercel.app/admin/feedback', label: 'Feedback' },
          { to: '/admin/settings', label: 'Settings' },
        ].map(({ to, href, label }) =>
          href ? (
            <a
              key={href}
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="px-4 py-3 text-xs tracking-widest uppercase font-medium border-b-2 shrink-0 border-transparent text-gray-400 hover:text-gray-600 transition-colors"
            >
              {label}
            </a>
          ) : (
            <NavLink
              key={to}
              to={to}
              end={to === '/admin'}
              className={({ isActive }) =>
                `px-4 py-3 text-xs tracking-widest uppercase font-medium border-b-2 shrink-0 transition-colors ${
                  isActive
                    ? 'border-b-2'
                    : 'border-transparent text-gray-400 hover:text-gray-600'
                }`
              }
              style={({ isActive }) => isActive ? { borderColor: BRAND, color: BRAND } : {}}
            >
              {label}
              {to === '/admin/bookings' && unseenCount > 0 && (
                <span className="ml-1.5 inline-flex items-center justify-center min-w-4 h-4 px-1 rounded-full text-[10px] text-white"
                  style={{ backgroundColor: BRAND }}>
                  {unseenCount}
                </span>
              )}
            </NavLink>
          )
        )}
        {onToggleSound && (
          <button type="button" onClick={onToggleSound}
            className="ml-auto shrink-0 px-3 py-3 text-xs tracking-widest uppercase text-gray-400 hover:text-gray-600 transition-colors"
            title="Play a chime when a new reservation arrives">
            {soundOn ? '🔔 Sound on' : '🔕 Sound off'}
          </button>
        )}
      </div>
    </nav>
    {hasRoundSession === false && (
      <div role="status" className="px-6 py-2 text-xs bg-amber-100 text-amber-700">Customer data unavailable: no Round login for this account</div>
    )}
    </>
  )
}
