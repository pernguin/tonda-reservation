# 14 — Booking source: tagged links, a tag on each booking, a Sources page

Table reservations don't record where the customer came from. After this package, links carry a tag
(`?src=instagram`), the tag is saved on the reservation, staff see it on Manage Bookings and in the
new-booking banner, and a Sources page in admin counts bookings by source.

Approved design, including the differences allowed between Round and Tonda (section 8):
`tonda-reservation/docs/superpowers/specs/2026-12-24-booking-source-design.md`

Branches: `build/14-booking-source-db` (T1, merges and is pushed to the database first), then
`build/14-booking-source-app` (T2 and T3, stacked on it). **If the app goes live before the migration,
every booking fails.**

## Files

| Path | Change |
|---|---|
| `supabase/migrations/20261224100000_booking_source.sql` | new |
| `supabase/tests/pglite/booking_source.test.mjs` | new |
| `supabase/tests/pglite/harness.test.mjs` | nine-parameter signature |
| `src/lib/bookingSource.js`, `src/lib/bookingSource.test.js` | new, same file in both repos |
| `src/lib/sourceStats.js`, `src/lib/sourceStats.test.js` | new, same file in both repos |
| `src/components/admin/SourceTag.jsx`, `src/pages/admin/Sources.jsx` | new, same file in both repos |
| `src/main.jsx` | capture the tag before render |
| `src/pages/Reservations.jsx` | send `p_source` |
| `src/lib/bookingSummary.js`, `src/lib/bookingSummary.test.js` | source at the end of the banner text |
| `src/pages/admin/Bookings.jsx` | source tag on each reservation |
| `src/App.jsx`, `src/components/AdminNav.jsx` | `/admin/sources` route and "Sources" link after "Bookings" |
| `docs/build/14-booking-source.md`, `docs/build/README.md` | this brief and its index row |

## Tasks

### T1 — Database (branch `build/14-booking-source-db`)
**Do:** the migration in design section 4. The sources are `google`, `google_ads`, `instagram`,
`whatsapp`, `website`, `direct`, `other`. Name the check `reservations_source_known`. Copy the function
body from this repo's own `supabase/tests/pglite/live-schema.sql`; the only changes are the new last
parameter, a `v_source` value, and `source` in the insert. `booking_source_stats` returns
`(source text, bookings int, guests int, completed int, no_show int, cancelled int)`; `source` is null
for bookings with none recorded. Don't edit `live-schema.sql`.

**Verify:** `npm run test:sql` passes with new tests for every database row in design section 11.

### T2 — Booking app (branch `build/14-booking-source-app`)
**Do:** add the shared files; call `captureSource()` in `src/main.jsx` before `createRoot`; send
`p_source: currentSource()` after `p_pets`.

### T3 — Admin
**Do:** show `SourceTag` under the status badge on each reservation row. (It was first planned in the
guest tag row, but on phones it ran into the guest count.) Widen the admin menu to `max-w-7xl`, because
the extra link pushed Settings out of view on Tonda.
`describeBooking` appends the source label last, after any flags. Lazy-load Sources only if this repo
lazy-loads its other admin pages.

**Verify:** `npm test`, `npm run build`, no new lint problems.

## Out of scope

Event and off-site enquiries, spend by source, UMAI bookings, charts, staff alert emails.
