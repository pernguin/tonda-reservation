# Booking source: tagged links, a tag on each booking, and a stats page

Date: 2026-12-24 · Status: approved by Perng 2026-12-24, with Google Ads as its own source
Covers: `round-reservation` and `tonda-reservation` (same feature in both), plus one small change in
`round-tonda-site`, the marketing websites.

## 1. What this does

Today a table reservation does not record where the customer came from. After this:

1. Links on Google, Instagram, WhatsApp and our websites carry a tag, e.g. `?src=instagram`.
2. The tag is saved with the reservation. Customers see no extra question.
3. Staff see a coloured **Google / Google Ads / Instagram / WhatsApp / Website / Direct** tag on each reservation,
   like the ones UMAI shows.
4. A new admin page, **Sources**, shows how many bookings and guests each source brought in, and how
   many of those were completed, cancelled or no-shows.

**Success means:** a booking made through each tagged link shows the right tag in admin and is counted
in the right row on Sources, on both sites.

Asked for by Perng: tagged links, a tag like UMAI's, a stats page, and identical features on both sites.
The rest of the design was proposed by Claude and approved on 2026-12-24.

## 2. Current situation (checked 2026-12-24)

- **Round** is temporarily on UMAI. Its website's booking page links to UMAI, and Round's own booking
  app is live but unlinked. Round will therefore collect almost nothing until it switches back. UMAI
  bookings will not appear on Round's Sources page.
- **Tonda** is on its own app: the website links to `https://book.tondapizzaromana.com`. Tonda starts
  collecting as soon as this ships and the links are changed.
- That address opens the app's home page, and the customer then taps through to `/reservations`. The
  tag must survive that step.
- The November website plan has Instagram bios pointing at the website homepage, not the booking app.
  Without a change to the website, those bookings would lose their Instagram tag (§7).
- Both apps create reservations only through the database function `create_reservation_atomic`. There
  is no separate staff booking form.

## 3. Sources

| Saved value | Shown as | When |
|---|---|---|
| `google` | Google | link has `?src=google` (free Google clicks) |
| `google_ads` | Google Ads | link has `?src=google_ads` (paid clicks) |
| `instagram` | Instagram | link has `?src=instagram` |
| `whatsapp` | WhatsApp | link has `?src=whatsapp` |
| `website` | Website | came from our website with no earlier tag |
| `direct` | Direct | opened the booking app with no tag |
| `other` | Other | link has a tag we don't recognise, such as a typo |
| empty | no tag; "Not recorded" on Sources | booked before this feature, or from an old copy of the page |

"Direct" and "Not recorded" stay separate so that old bookings don't inflate Direct.

The list is fixed in the code and the database. Adding a source later needs a small migration and one
line in the app. Accepting any text was rejected because anyone could fill the stats with junk.

**Rule for several visits:** the latest tagged link in the same browser tab wins. An untagged visit does
not erase an earlier tag. If one link has two tags, the last counts: Google Ads may add its tag to a link
that already has one. Nothing is remembered after the tab is closed.

## 4. Database (the same change in each app's own Supabase project)

One migration per repo, `supabase/migrations/20261224100000_booking_source.sql`:

1. **Column:** `alter table public.reservations add column if not exists source text`, with a check that
   it is empty or one of the seven values in §3. No backfill.
2. **`create_reservation_atomic`:** add a last parameter, `p_source text default null`.
   - Start from that repo's **own** current function in `supabase/tests/pglite/live-schema.sql`. The two
     bodies differ (table names, weekend days, big-table rules), so never copy one over the other.
   - Drop the old eight-parameter version in the same migration. If both exist, a call without
     `p_source` matches both and fails.
   - Dropping it also removes its permissions, so grant execute again to `anon`, `authenticated` and
     `service_role`.
   - Trim and lowercase the value. An empty value is saved as empty, and an unknown one as `other`. A bad
     tag must never stop a booking.
   - Everything else in the function stays exactly as it is.
3. **`booking_source_stats(p_from date, p_to date)`:** returns one row per source with `bookings`,
   `guests`, `completed`, `no_show` and `cancelled`.
   - Uses the day the booking was **made** (`created_at` in `Asia/Kuala_Lumpur`), both dates included.
   - Runs with the caller's permissions (`security invoker`). Execute is granted to `authenticated` only
     and revoked from `public` and `anon`.
   - Counting in the database avoids Supabase's row limit on large date ranges.
4. `notify pgrst, 'reload schema'`, so the API sees the change at once.

`amend_reservation_atomic` is not changed: editing a booking keeps its source.

## 5. Booking app (identical code in both repos)

**New `src/lib/bookingSource.js`, with tests**

- The list of sources with their labels and tag styles.
- `captureSource()`: reads `src` from the address, normalises it, saves it in `sessionStorage`, then
  removes only `src` from the address bar. Removing it means a customer who copies the address to a
  friend doesn't pass on their own tag.
- `currentSource()`: returns the saved source, or `direct`.
- If the browser blocks `sessionStorage`, keep the value in memory. The tag may then be lost on a full
  page load, but booking still works.

**`src/main.jsx`:** call `captureSource()` before the app renders, so it works on every landing page.

**`src/pages/Reservations.jsx`:** send `p_source: currentSource()` when creating the booking.

## 6. Admin (identical in both repos)

**Tag on each reservation** in `Bookings.jsx`: on the right, under the status badge, as in UMAI. (First
planned beside the guest tags, but on phones it ran into the guest count.) It is an outlined pill, so it doesn't look like the filled status
badges: Google blue, Google Ads amber, Instagram pink, WhatsApp green, and the rest grey. These use Tailwind's standard
colours. This is a deliberate exception to the "no new admin colours" rule, based on the UMAI example.

It is a new `SourceTag` component, separate from `getGuestPills`, because it describes the booking and
not the guest.

**New-booking banner:** `describeBooking` adds the source at the end, e.g.
`Jane · 2 pax · Fri 18 Dec 21:00 · Instagram`.

**New Sources page:** `src/pages/admin/Sources.jsx` at `/admin/sources`, behind the same sign-in check as
the other admin pages, with a "Sources" link after "Bookings" in the menu. The menu bar
is made wider so that every link still fits on a desktop screen.

- From and To dates, plus buttons for the last 7, 30 and 90 days. It opens on 30 days, including today.
  The dates are kept in the page address.
- One table, most bookings first, with a total row:

| Source | Bookings | Share | Guests | Completed | No-show | Cancelled |
|---|---|---|---|---|---|---|

- A note under it: "Counted by the day the booking was made. Table reservations only."
- Loading, empty and error messages follow the existing admin pages. An error must not look like zero
  bookings.

## 7. Marketing websites (`round-tonda-site`)

- In `content/tonda/site.yaml`, change the booking address to
  `https://book.tondapizzaromana.com/?src=website`.
- Add a small script that remembers a `?src=` tag from any page for that browser tab. When the visitor
  reaches a booking link that already has a `src`, it replaces `website` with the remembered tag.
- Without JavaScript the link still works and counts as Website.
- Links with no `src` are left alone, so Round's UMAI link is unaffected.

Both brands share this code. Round starts using it when its booking address is changed back.

## 8. Differences between the two sites

Anything not in this table should be identical.

| Area | Round | Tonda |
|---|---|---|
| Live bookings today | UMAI | Own app |
| Database | Round's Supabase project | Tonda's Supabase project |
| `create_reservation_atomic` body | Sat/Sun weekend, "Long Table", `closed_days` is `text[]` | Fri/Sat weekend, "BT" big table, `closed_days` is `jsonb` |
| `AdminNav.jsx` | Plain list of links | Also has a link to Round's feedback page and a Round sign-in warning |
| SQL test style | `node:test` files | Files exporting one function |
| Brand colours | `#8B1A1A` | `#E8420A` |
| Website booking address | Stays on UMAI until the switch back | `?src=website` added now |

Opening hours, holidays, menus and Grab are not involved.

## 9. Release order

The order matters: if the new app goes live before the database change, **every booking on that site
fails**. The old app works with the new database, so the database always goes first.

Each app gets two pull requests:

1. **Database PR:** the migration and its SQL tests. Perng merges it and runs `supabase db push`. Then
   refresh and commit `live-schema.sql`.
2. **App PR:** §5 and §6. Merge only once the new parameter is confirmed live.

Release Round first. Its app has no live traffic, so it is a safe rehearsal. Then Tonda, then the website
change, then the links.

**Undo:** revert the app PR. The database change can stay, because the old app works with it.

## 10. Links to change (Perng, after release)

| Place | Tonda, now |
|---|---|
| Google Business Profile booking link | `https://book.tondapizzaromana.com/reservations?src=google` |
| Google Business Profile website link | `https://tondapizzaromana.com/?src=google` |
| Google Ads, final URL suffix (account or campaign settings) | `src=google_ads` |
| Instagram bio | `https://tondapizzaromana.com/?src=instagram` |
| WhatsApp replies, saved messages | `https://book.tondapizzaromana.com/reservations?src=whatsapp` |

**When Round leaves UMAI:** set the same links with Round's addresses, and set Round's website booking
address to its own app with `?src=website`. No further code is needed for this feature.

## 11. Checks

| Must be true | Check |
|---|---|
| Old app still books after the database change | SQL test: call with the original eight values succeeds and source is empty |
| Only one version of the function exists | SQL test: count is 1; the public role can still call it |
| Each tag saves correctly; an unknown one becomes `other` | SQL test for each value, plus mixed case and spaces |
| Booking rules are unchanged | Existing SQL tests pass; update only the harness test that names the eight-parameter version |
| Editing a booking keeps its source | SQL test: create, amend, compare |
| Stats use Malaysian days | SQL test: bookings just before and after midnight in Malaysia land on the right days |
| The public cannot read stats | SQL test: `anon` is refused |
| Tag survives home page → reservations | Unit tests, then a browser test |
| Tag survives website → booking app | Browser test on the website |
| Blocked storage does not break booking | Unit test with storage that throws |
| The two sites match | Compare both changes against §8 |
| It works live | One test booking per tagged link on each app, then cancel them |

Test bookings send real emails and stay in the stats as cancelled.

## 12. Limits

- **It records the link used, not everything that influenced the customer.** Someone who sees an
  Instagram post and then searches Google counts as Google.
- **Bookings staff enter themselves count as Direct**, unless they open a tagged link first.
- **UMAI may be receiving bookings made inside Google itself.** If so, leaving UMAI could end that
  button, and tagged links would not replace it. Check this before Round switches back.
- Someone could edit the tag in the address. The risk is a slightly wrong count, nothing more.

## 13. Not included

- Event and off-site enquiries. They already ask "How Did You Hear About Us?", but the answer isn't shown
  in admin.
- Spend by source, importing UMAI history, charts, exports, and the source in staff alert emails.

## 14. Decisions (Perng, 2026-12-24)

- Design and the differences table in §8 approved.
- Google Ads is counted separately from free Google clicks.
