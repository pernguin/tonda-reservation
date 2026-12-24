import assert from 'node:assert/strict'

const MIGRATION = '20261224100000_booking_source.sql'

const OLD = `select * from public.create_reservation_atomic($1,'19:00','weekday',2,null,null,0,false)`
const CREATE = `select * from public.create_reservation_atomic($1,'19:00','weekday',2,null,null,0,false,$2)`
const STATS = 'select * from public.booking_source_stats($1,$2)'

export default async function ({ db, q, expectError, readMigration }) {
  const asRole = async (role, fn) => {
    await db.exec(`set role ${role}`)
    try {
      return await fn()
    } finally {
      await db.exec('reset role')
    }
  }
  // one Monday per booking, so capacity never runs out
  let week = 0
  const nextMonday = () => new Date(Date.UTC(2030, 0, 7 + 7 * week++)).toJSON().slice(0, 10)

  // the old eight-argument call, by position and by name (what the live app sends)
  const [positional] = await q(OLD, [nextMonday()])
  assert.equal(positional.status, 'confirmed')
  assert.equal(positional.source, null)
  const [named] = await q(
    `select * from public.create_reservation_atomic(
       p_reservation_date => $1, p_reservation_time => '19:00', p_day_type => 'weekday', p_guest_count => 2,
       p_customer_id => null, p_notes => null, p_baby_chairs => 0, p_pets => false)`,
    [nextMonday()]
  )
  assert.equal(named.status, 'confirmed')
  assert.equal(named.source, null)

  // exactly one version of the function, and the migration can be applied again
  await db.exec(await readMigration(MIGRATION))
  const [procs] = await q(
    `select count(*)::int as n from pg_proc
     where proname = 'create_reservation_atomic' and pronamespace = 'public'::regnamespace`
  )
  assert.equal(procs.n, 1)

  // permissions: the public can book but cannot read the stats
  await asRole('anon', async () => {
    const [r] = await q(CREATE, [nextMonday(), 'instagram'])
    assert.equal(r.status, 'confirmed')
    await expectError(STATS, ['2030-01-01', '2030-01-31'], /permission denied/)
  })
  await asRole('authenticated', async () => {
    const [r] = await q(CREATE, [nextMonday(), 'whatsapp'])
    assert.equal(r.source, 'whatsapp')
    assert.ok(Array.isArray(await q(STATS, ['2030-01-01', '2030-01-31'])))
  })

  // saved value per tag
  const cases = [
    ...['google', 'google_ads', 'instagram', 'whatsapp', 'website', 'direct', 'other'].map((s) => [s, s]),
    ['  Google_Ads ', 'google_ads'],
    ['INSTAGRAM\t', 'instagram'],
    ['', null],
    ['   ', null],
    [null, null],
    ['instagrm', 'other'],
  ]
  for (const [sent, saved] of cases) {
    const [r] = await q(CREATE, [nextMonday(), sent])
    assert.equal(r.source, saved, `source for ${JSON.stringify(sent)}`)
  }

  // amending keeps the source
  const [original] = await q(CREATE, [nextMonday(), 'google'])
  const [amended] = await q(`select * from public.amend_reservation_atomic($1,$2,'19:30',3,'window')`, [
    original.id,
    nextMonday(),
  ])
  assert.equal(amended.guest_count, 3)
  assert.equal(amended.source, 'google')

  // stats: Malaysian days (UTC+8), both end dates included. created_at of everything above is today.
  const add = (createdAt, source, guests, status) =>
    q(
      `insert into public.reservations (status, reservation_date, reservation_time, guest_count, source, created_at)
       values ($1, '2030-06-03', '19:00', $2, $3, $4)`,
      [status, guests, source, createdAt]
    )
  await add('2030-03-09T23:59:59+08:00', 'other', 9, 'confirmed') // day before the range
  await add('2030-03-10T00:00:00+08:00', 'google', 2, 'completed') // first minute of the range
  await add('2030-03-10T12:00:00+08:00', 'google', 3, 'no_show')
  await add('2030-03-11T12:00:00+08:00', 'google', 4, 'cancelled')
  await add('2030-03-12T23:59:59+08:00', 'google', 5, 'confirmed') // last second of the range
  await add('2030-03-11T12:00:00+08:00', null, 6, 'completed')
  await add('2030-03-13T00:00:00+08:00', 'other', 9, 'confirmed') // day after the range

  const stats = await asRole('authenticated', () => q(`${STATS} order by source nulls last`, ['2030-03-10', '2030-03-12']))
  assert.deepEqual(stats, [
    { source: 'google', bookings: 4, guests: 14, completed: 1, no_show: 1, cancelled: 1 },
    { source: null, bookings: 1, guests: 6, completed: 1, no_show: 0, cancelled: 0 },
  ])
  const oneDay = await q(STATS, ['2030-03-09', '2030-03-09'])
  assert.deepEqual(oneDay, [{ source: 'other', bookings: 1, guests: 9, completed: 0, no_show: 0, cancelled: 0 }])

  // the column itself refuses junk
  await expectError(
    `insert into public.reservations (reservation_date, reservation_time, guest_count, source)
     values ('2030-06-03', '19:00', 2, 'junk')`,
    [],
    /reservations_source_known/
  )
}
