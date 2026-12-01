/**
 * v1.21.0: Bookings > Add a booking (phone bookings), with SMTP2GO replaced by a local stand-in. Needs a TEST
 * database (DATABASE_URL) that has been migrated: it adds logins and bookings marked UNIT and removes them again.
 * Never run it against the live database.
 *
 *   DATABASE_URL=<a test database> PAYLOAD_SECRET=<any> npm run test:phone
 *
 * Checks: a phone booking takes the time (Book Now no longer offers it, and a website booking for it is refused);
 * two phone bookings for the same time at once (one refused); Cancel frees the time; another time blocks the website
 * times it overlaps; a blocked time is refused; the opening special's places (a phone booking counts, and is refused
 * when none are left); the deposit choices; the terms record; the team email ("added by the team"); the welcome pack
 * (sent and logged, with the terms and privacy links); the booking shows everywhere a website booking does.
 */
import './load-env'
import http from 'node:http'
import crypto from 'node:crypto'
import type { AddressInfo } from 'node:net'

type Sent = { to: string[]; subject: string; text: string; html: string; attachments: number }
const sent: Sent[] = []
const server = http.createServer((q, r) => {
  let b = ''
  q.on('data', (c) => (b += c))
  q.on('end', () => {
    const body = JSON.parse(b || '{}')
    sent.push({ to: body.to || [], subject: body.subject, text: body.text_body, html: body.html_body, attachments: (body.attachments || []).length })
    r.setHeader('content-type', 'application/json')
    r.end(JSON.stringify({ data: { succeeded: 1, failed: 0, email_id: `unit-${sent.length}` } }))
  })
})

let failures = 0
let passes = 0
function check(name: string, ok: boolean, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? `  (${extra})` : ''}`)
  if (ok) passes++; else failures++
}

async function main() {
  if (!process.env.DATABASE_URL) { console.log('test:phone needs a TEST database in DATABASE_URL'); process.exit(1) }
  await new Promise<void>((res) => server.listen(0, '127.0.0.1', res))
  const port = (server.address() as AddressInfo).port
  process.env.SMTP2GO_API_KEY = 'unit-test'
  process.env.SMTP2GO_ENDPOINT = `http://127.0.0.1:${port}/v3/email/send`
  process.env.BOOKING_FROM = 'The Anxious Patient Experience <bookings@example.com>'
  process.env.NEXT_PUBLIC_SERVER_URL = 'https://theanxiouspatientexperience.com.au'
  process.env.BOOKING_NOTIFY_EMAIL = 'team-unit@example.com'
  delete process.env.RESEND_API_KEY
  delete process.env.PAYPAL_CLIENT_ID
  delete process.env.PAYPAL_CLIENT_SECRET
  if (!process.env.QUESTIONNAIRE_ENCRYPTION_KEY) process.env.QUESTIONNAIRE_ENCRYPTION_KEY = crypto.randomBytes(32).toString('base64')

  const core = await import('../src/booking/core')
  const { getPayload } = await import('payload')
  const config = (await import('../src/payload.config')).default
  const payload = await getPayload({ config })
  const d = core.db()!
  await core.ensureSchema(d, core.loadConfig())

  // ------------------------------------------------------------ test rows, the welcome email on
  const clean = async () => {
    await d.query(`DELETE FROM ape_bookings WHERE email LIKE 'unit-phone-%' OR ref LIKE 'APE-UPH%'`)
    await d.query(`DELETE FROM ape_blocks WHERE note = 'UNIT-PHONE'`)
    await payload.delete({ collection: 'questionnaires', where: { patientName: { like: 'Unitphone' } }, overrideAccess: true }).catch(() => {})
  }
  await clean()
  await d.query(`DELETE FROM ape_rate`)
  const settings = await payload.findGlobal({ slug: 'site-settings', depth: 0, overrideAccess: true }) as Record<string, any>
  const qBefore = settings.questionnaire || {}
  await payload.updateGlobal({ slug: 'site-settings', depth: 0, overrideAccess: true, context: { noPublishNeeded: true }, data: { questionnaire: { ...qBefore, welcomeEmailOn: true, sendWhen: 'confirmed', onlineOn: true, noticeApproved: true } } as never })

  const PW = 'unit-test-Password-1'
  const mk = async (email: string, role: 'admin' | 'editor', name: string) => {
    await payload.delete({ collection: 'users', where: { email: { equals: email } }, overrideAccess: true }).catch(() => {})
    await payload.create({ collection: 'users', data: { email, password: PW, role, name, mustChangePassword: false } as any, overrideAccess: true })
    const r = await payload.login({ collection: 'users', data: { email, password: PW } })
    return { email, h: { Authorization: `JWT ${r.token}` } }
  }
  const alex = await mk('unit-phone-alex@example.com', 'editor', 'Alex Unit')
  const R = await import('../src/app/api/dashboard/bookings/route')
  const BOOK = await import('../src/app/api/booking/route')
  const post = async (body: unknown, h: Record<string, string> = alex.h) => {
    const r = await R.POST(new Request('http://localhost/api/dashboard/bookings', { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(body) }))
    return { status: r.status, j: await r.json() as any }
  }
  const list = async () => (await (await R.GET(new Request('http://localhost/api/dashboard/bookings', { headers: alex.h }))).json()) as any

  // ------------------------------------------------------------ free website times to use (no existing booking)
  const { cfg, state } = await core.readState()
  const now = Date.now()
  const open = core.availability(cfg, state, now).slots
  const later = open.filter((s) => !s.special && new Date(s.start).getTime() > now + 3 * 86400000)
  check('there are free website times to test with', later.length >= 5, String(later.length))
  const [A, B, C, Dd] = later
  const person = (n: string) => ({ firstName: 'Unitphone', lastName: `Tester${n}`, email: `unit-phone-${n}@example.com`, phone: '0412 345 678', dob: { day: '14', month: '3', year: '1990' } })
  const avail = async () => { const s = await core.readState(); return core.availability(s.cfg, s.state, Date.now()).slots.map((x) => x.start) }

  // ------------------------------------------------------------ the form's checks
  const bad = await post({ action: 'add', day: A.day, time: A.time, deposit: 'unpaid' })
  check('missing patient details are refused with the same checks as Book Now', bad.status === 400 && bad.j.fields?.firstName === 'required' && bad.j.fields?.email === 'invalid' && bad.j.fields?.dob === 'required', JSON.stringify(bad.j.fields))
  const noDep = await post({ action: 'add', ...person('a'), day: A.day, time: A.time })
  check('the deposit choice is required', noDep.status === 400 && noDep.j.fields?.deposit === 'required')
  const off = await post({ action: 'add', ...person('a'), day: A.day, time: '10:00', deposit: 'unpaid' })
  check('a time the website does not offer is refused unless "Allow another time" is ticked', off.status === 400 && off.j.fields?.time === 'not_offered')
  const young = await post({ action: 'add', ...person('a'), dob: { day: '1', month: '1', year: String(new Date().getFullYear() - 12) }, day: A.day, time: A.time, deposit: 'unpaid' })
  check('the age rule is the same as Book Now (under 15 refused)', young.status === 400 && young.j.fields?.dob === 'under_min')

  // ------------------------------------------------------------ a phone booking takes the time
  const sentBefore = sent.length
  const add = await post({ action: 'add', ...person('a'), day: A.day, time: A.time, deposit: 'practice', depositNote: 'EFTPOS at reception', notes: 'Prefers mornings', sendWelcome: true })
  check('a phone booking is saved', add.status === 200 && add.j.ok && /^APE-[0-9A-F]{6}$/.test(add.j.ref), JSON.stringify(add.j))
  const refA = add.j.ref as string
  const rowA = (await d.query(`SELECT * FROM ape_bookings WHERE ref = $1`, [refA]))[0]
  check('it is Confirmed, source phone, with who added it', rowA.status === 'confirmed' && rowA.source === 'phone' && /Alex Unit <unit-phone-alex@example\.com>/.test(rowA.added_by))
  check('no online terms are recorded for it', !rowA.terms_version && !rowA.terms_consent_at)
  check('"Deposit taken in practice" is a deposit received by hand, with the note and who', rowA.deposit_status === 'manual' && rowA.deposit_paid === true && /EFTPOS at reception/.test(rowA.deposit_note) && /unit-phone-alex@example\.com/.test(rowA.deposit_note))
  check('the time disappears from Book Now straight away', !(await avail()).includes(A.start))

  const web = await BOOK.POST(new Request('http://localhost/api/booking/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...person('web'), slotStart: A.start, consent: true, policyAgreed: true }) }))
  const wj = await web.json() as any
  check('a website booking for the same time is refused', web.status === 409 && wj.error === 'taken', `${web.status} ${JSON.stringify(wj)}`)

  // the emails: the team email marked "added by the team", the welcome pack (logged), no "request received" email
  const team = sent.slice(sentBefore).find((m) => /Booking added by the team/.test(m.subject))
  check('the team email is marked "added by the team"', !!team && team.to.length > 0 && !team.to.includes('unit-phone-a@example.com') && /Terms: Not accepted online \(booked by phone\)/.test(team.text) && /Deposit: Taken in practice: EFTPOS at reception/.test(team.text), team?.subject)
  const welcome = sent.slice(sentBefore).find((m) => m.to.includes('unit-phone-a@example.com') && /confirmed/i.test(m.subject))
  check('the welcome pack is emailed to the patient, with the attachments', !!welcome && welcome.attachments >= 1, `${welcome?.subject} ${welcome?.attachments}`)
  check('the welcome email links to the booking terms and the privacy policy', !!welcome && welcome.text.includes('/book-now/terms/') && welcome.text.includes('/privacy-policy/'))
  check('the welcome email has the questionnaire link', !!welcome && /\/questionnaire\/[A-Za-z0-9_-]{43}/.test(welcome.text))
  check('the patient gets no "booking request received" email', !sent.slice(sentBefore).some((m) => m.to.includes('unit-phone-a@example.com') && /received your booking request/i.test(m.subject)))
  const logged = await d.query(`SELECT kind, status FROM ape_email_log WHERE ref = $1`, [refA])
  check('the welcome email and the team email are logged like the others', logged.some((l) => l.kind === 'welcome' && l.status === 'accepted') && logged.some((l) => l.kind === 'booking-team' && l.status === 'accepted'), JSON.stringify(logged))
  const rowA2 = (await d.query(`SELECT welcome_status, welcome_by, email_team FROM ape_bookings WHERE ref = $1`, [refA]))[0]
  check('the booking records the welcome pack as sent, by whom', rowA2.welcome_status === 'sent' && rowA2.welcome_by === alex.email && rowA2.email_team === 'sent')

  // ------------------------------------------------------------ two phone bookings for one time at once
  const [p1, p2] = await Promise.all([
    post({ action: 'add', ...person('b'), day: B.day, time: B.time, deposit: 'unpaid' }),
    post({ action: 'add', ...person('c'), day: B.day, time: B.time, deposit: 'unpaid' }),
  ])
  check('two phone bookings for the same time at once: one is saved, one refused', [p1.status, p2.status].sort().join() === '200,409' && [p1.j.error, p2.j.error].includes('taken'), `${p1.status} ${p2.status}`)
  const refB = (p1.status === 200 ? p1 : p2).j.ref as string

  // ------------------------------------------------------------ Cancel frees the time
  const cancel = await post({ action: 'booking', ref: refB, status: 'cancelled' })
  check('Cancel works on a phone booking', cancel.status === 200)
  check('cancelling frees the time on Book Now again', (await avail()).includes(B.start))

  // ------------------------------------------------------------ "No deposit" and "Not paid yet"
  const none = await post({ action: 'add', ...person('d'), day: C.day, time: C.time, deposit: 'none', depositNote: 'Staff family' })
  const rowD = (await d.query(`SELECT deposit_status, deposit_paid, deposit_note FROM ape_bookings WHERE ref = $1`, [none.j.ref]))[0]
  check('"No deposit for this booking" is recorded with its note, and nothing is chased', none.status === 200 && rowD.deposit_status === 'waived' && /Staff family/.test(rowD.deposit_note))
  check('without the tick, no welcome pack is sent', !sent.some((m) => m.to.includes('unit-phone-d@example.com') && /confirmed/i.test(m.subject)))

  // ------------------------------------------------------------ another time blocks what it overlaps; blocked times
  // 40 minutes after website time Dd: it overlaps Dd (and the next website time, if within 70 minutes)
  const [hh, mm] = Dd.time.split(':').map(Number)
  const otherTime = `${String(hh + Math.floor((mm + 40) / 60)).padStart(2, '0')}:${String((mm + 40) % 60).padStart(2, '0')}`
  const other = await post({ action: 'add', ...person('e'), day: Dd.day, time: otherTime, otherTime: true, deposit: 'unpaid' })
  check('another time can be booked with "Allow another time"', other.status === 200 && other.j.offGrid === true, JSON.stringify(other.j))
  check('it reports the website times it overlaps', Array.isArray(other.j.overlapsWebsite) && other.j.overlapsWebsite.includes(Dd.time), JSON.stringify(other.j.overlapsWebsite))
  check('and Book Now no longer offers the overlapped website time', !(await avail()).includes(Dd.start))
  const webDd = await BOOK.POST(new Request('http://localhost/api/booking/', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ ...person('web2'), slotStart: Dd.start, consent: true, policyAgreed: true }) }))
  check('a website booking for an overlapped time is refused', webDd.status === 409)
  const overlapPhone = await post({ action: 'add', ...person('f'), day: Dd.day, time: Dd.time, deposit: 'unpaid' })
  check('a phone booking that overlaps another booking is refused', overlapPhone.status === 409 && overlapPhone.j.error === 'taken')

  const E = later[4]
  await d.query(`INSERT INTO ape_blocks (day, time, note) VALUES ($1::date, $2, 'UNIT-PHONE')`, [E.day, E.time])
  const blocked = await post({ action: 'add', ...person('g'), day: E.day, time: E.time, deposit: 'unpaid' })
  check('a blocked time is refused (unblock it on Availability first)', blocked.status === 409 && blocked.j.error === 'blocked')

  // ------------------------------------------------------------ the opening special
  const o = cfg.openingSpecial
  const specialDays = core.scheduleDays(cfg, now).filter((day) => core.inSpecialWindow(cfg, day))
  if (o.enabled && specialDays.length) {
    const used = Number((await d.query(`SELECT count(*)::int AS n FROM ape_bookings WHERE special AND status <> 'cancelled'`))[0].n)
    // fill the places to one short of the limit with old UNIT rows, so the test does not depend on the database
    for (let i = used; i < o.maxBookings - 1; i++) {
      await d.query(`INSERT INTO ape_bookings (ref, slot_start, name, email, price, special, status) VALUES ($1, '2020-01-01T00:00:00Z'::timestamptz + ($2 || ' hours')::interval, 'Unit Filler', 'unit-phone-filler@example.com', $3, true, 'confirmed')`, [`APE-UPH${String(i).padStart(3, '0')}`, String(i), o.price])
    }
    // a free time inside the special's dates: another time late in the day, which overlaps no website time
    const sday = specialDays[specialDays.length - 1]
    const sp1 = await post({ action: 'add', ...person('h'), day: sday, time: '16:30', otherTime: true, special: true, deposit: 'unpaid' })
    check('a phone booking at the opening special is saved while a place is left', sp1.status === 200 && sp1.j.special === true && sp1.j.price === o.price, JSON.stringify(sp1.j))
    const usedNow = Number((await d.query(`SELECT count(*)::int AS n FROM ape_bookings WHERE special AND status <> 'cancelled'`))[0].n)
    check('it takes one of the special\'s places, like a website booking', usedNow === o.maxBookings, `${usedNow} of ${o.maxBookings}`)
    const sp2 = await post({ action: 'add', ...person('i'), day: sday, time: '18:00', otherTime: true, special: true, deposit: 'unpaid' })
    check('another special-priced phone booking is refused once the places are used', sp2.status === 409 && sp2.j.error === 'special_full', JSON.stringify(sp2.j))
    const s2 = await core.readState()
    check('and Book Now no longer offers the special', !core.availability(s2.cfg, s2.state, Date.now()).slots.some((x) => x.special))
    const outside = await post({ action: 'add', ...person('j'), day: later[later.length - 1].day, time: later[later.length - 1].time, special: true, deposit: 'unpaid' })
    check('the special is refused outside its dates', outside.status === 400 && outside.j.fields?.special === 'outside')
  } else {
    check('the opening special (skipped: switched off or past its dates in this database)', true)
  }

  // ------------------------------------------------------------ it shows everywhere a website booking does
  const L = await list()
  const mine = (L.bookings as any[]).find((b) => b.ref === refA)
  check('the booking list shows it, labelled "Added by the team (phone)"', !!mine && mine.phoneBooking === true && mine.source.label === 'Added by the team (phone)' && /Alex Unit/.test(mine.addedBy))
  check('its terms line says "not accepted online (booked by phone)"', mine?.termsLine === 'Terms: not accepted online (booked by phone)')
  check('its welcome pack and deposit show as for any booking', mine?.welcome?.status === 'sent' && mine?.deposit?.status === 'manual' && mine?.depositPaid === true)
  const waived = (L.bookings as any[]).find((b) => b.ref === none.j.ref)
  check('"No deposit" counts as settled (not in Deposit not paid)', waived?.deposit?.status === 'waived' && waived?.depositPaid === true && waived?.deposit?.label === 'No deposit for this booking')
  const slot = (L.schedule as any[]).flatMap((dd) => dd.slots).find((s) => s.start === A.start)
  check('Availability shows the time as booked', slot?.status === 'booked' && slot?.booking?.ref === refA)
  const overl = (L.schedule as any[]).flatMap((dd) => dd.slots).find((s) => s.start === Dd.start)
  check('Availability shows an overlapped website time as booked too', overl?.status === 'booked' && overl?.booking?.ref === other.j.ref)
  check('its questionnaire status shows (the link went with the welcome pack)', !!L.questionnaire?.byRef?.[refA])
  const note = await post({ action: 'note-add', ref: refA, body: 'Called to confirm' })
  const ob = await post({ action: 'onboarding', ref: refA, done: true })
  check('notes and the Onboarding call work on it', note.status === 200 && ob.status === 200)
  const L2 = await list()
  const mine2 = (L2.bookings as any[]).find((b) => b.ref === refA)
  check('the Onboarding call tick and the note show on it', !!mine2?.onboarding?.doneAt && (mine2?.teamNotes || []).some((n: any) => /Called to confirm/.test(n.body)))
  const plans = await import('../src/plans/store')
  const em = await plans.bookingEmail(refA).catch(() => '')
  check('treatment plans find it like any booking (by its reference)', em === 'unit-phone-a@example.com', em)

  // ------------------------------------------------------------ restoring a cancelled booking that now overlaps
  await d.query(`UPDATE ape_bookings SET status = 'cancelled' WHERE ref = $1`, [other.j.ref])
  const back = await post({ action: 'add', ...person('k'), day: Dd.day, time: Dd.time, deposit: 'unpaid' })
  check('after cancelling, the website time is free for a phone booking', back.status === 200)
  const restore = await post({ action: 'booking', ref: other.j.ref, status: 'requested' })
  check('restoring a cancelled booking that would now overlap is refused', restore.status === 409 && restore.j.error === 'taken')

  // ------------------------------------------------------------ tidy up
  await clean()
  await payload.delete({ collection: 'users', where: { email: { like: 'unit-phone-' } }, overrideAccess: true }).catch(() => {})
  await payload.updateGlobal({ slug: 'site-settings', depth: 0, overrideAccess: true, context: { noPublishNeeded: true }, data: { questionnaire: qBefore } as never })
  console.log(`\n${passes} passed, ${failures} failed`)
  server.close()
  process.exit(failures ? 1 : 0)
}

main().catch((err) => { console.error(err); process.exit(1) })
