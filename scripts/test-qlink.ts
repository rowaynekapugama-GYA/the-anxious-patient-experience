/**
 * v1.21.0: the questionnaire link for text reminders, with SMTP2GO replaced by a local stand-in. Needs a TEST database
 * (DATABASE_URL) that has been migrated: it adds logins, bookings and questionnaires marked UNIT and removes them.
 * Never run it against the live database.
 *
 *   DATABASE_URL=<a test database> PAYLOAD_SECRET=<any> npm run test:qlink
 *
 * Checks: /questionnaire/ emails the private link only for a matching upcoming booking whose questionnaire is not yet
 * sent back, and says exactly the same thing for a wrong email or date of birth, a cancelled, past or sent one; its
 * limits (per IP and per email); nothing personal in the logs; the honeypot. Copy questionnaire link: who can, the
 * short /q/ link opens the right questionnaire, the welcome email's link keeps working, saved answers are kept, an
 * expired link is replaced by a fresh one, a wrong short code shows the "no longer active" page, every copy is logged
 * without the link.
 */
import './load-env'
import http from 'node:http'
import crypto from 'node:crypto'
import type { AddressInfo } from 'node:net'

type Sent = { to: string[]; subject: string; text: string; html: string }
const sent: Sent[] = []
const server = http.createServer((q, r) => {
  let b = ''
  q.on('data', (c) => (b += c))
  q.on('end', () => {
    const body = JSON.parse(b || '{}')
    sent.push({ to: body.to || [], subject: body.subject, text: body.text_body, html: body.html_body })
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
  if (!process.env.DATABASE_URL) { console.log('test:qlink needs a TEST database in DATABASE_URL'); process.exit(1) }
  await new Promise<void>((res) => server.listen(0, '127.0.0.1', res))
  const port = (server.address() as AddressInfo).port
  process.env.SMTP2GO_API_KEY = 'unit-test'
  process.env.SMTP2GO_ENDPOINT = `http://127.0.0.1:${port}/v3/email/send`
  process.env.BOOKING_FROM = 'The Anxious Patient Experience <bookings@example.com>'
  process.env.NEXT_PUBLIC_SERVER_URL = 'https://theanxiouspatientexperience.com.au'
  delete process.env.RESEND_API_KEY
  delete process.env.QUESTIONNAIRE_ENABLED
  if (!process.env.QUESTIONNAIRE_ENCRYPTION_KEY) process.env.QUESTIONNAIRE_ENCRYPTION_KEY = crypto.randomBytes(32).toString('base64')

  const core = await import('../src/booking/core')
  const qn = await import('../src/lib/questionnaire')
  const ql = await import('../src/lib/qlinks')
  const { getPayload } = await import('payload')
  const config = (await import('../src/payload.config')).default
  const payload = await getPayload({ config })
  const d = core.db()!
  await core.ensureSchema(d, core.loadConfig())

  const clean = async () => {
    const refs = (await d.query(`SELECT ref FROM ape_bookings WHERE ref LIKE 'APE-UQL%'`)).map((r) => r.ref)
    if (refs.length) {
      await payload.delete({ collection: 'questionnaires', where: { bookingRef: { in: refs } }, overrideAccess: true }).catch(() => {})
      await payload.delete({ collection: 'questionnaire-log', where: { bookingRef: { in: refs } }, overrideAccess: true }).catch(() => {})
      await d.query(`DELETE FROM ape_q_links WHERE booking_ref = ANY($1)`, [refs])
    }
    await d.query(`DELETE FROM ape_bookings WHERE ref LIKE 'APE-UQL%'`)
  }
  await clean()
  await d.query(`DELETE FROM ape_rate`)
  const settings = await payload.findGlobal({ slug: 'site-settings', depth: 0, overrideAccess: true }) as Record<string, any>
  const qBefore = settings.questionnaire || {}
  const setQ = (q: Record<string, unknown>) => payload.updateGlobal({ slug: 'site-settings', depth: 0, overrideAccess: true, context: { noPublishNeeded: true }, data: { questionnaire: { ...qBefore, ...q } } as never })
  await setQ({ welcomeEmailOn: true, sendWhen: 'confirmed', onlineOn: true, noticeApproved: true })
  check('the online questionnaire is on for the test', (await qn.packSwitches(payload)).online)

  // bookings: upcoming (A), a second patient (B), cancelled (C), past (P), questionnaire already sent back (S)
  const DOB = '1985-07-21'
  const add = (ref: string, email: string, days: number, status = 'confirmed', dob = DOB) => d.query(
    `INSERT INTO ape_bookings (ref, slot_start, name, email, phone, notes, price, status, first_name, last_name, dob, deposit_status, deposit_paid)
     VALUES ($1, date_trunc('minute', now()) + ($2 || ' days')::interval + ($6 || ' minutes')::interval, 'Unitq Patient', $3, '0499 111 222', '', 350, $4, 'Unitq', 'Patient', $5::date, 'paid', true)`,
    [ref, String(days), email, status, dob, String(Math.floor(Math.random() * 1000))])
  await add('APE-UQLA01', 'Unit-QL-A@example.com', 10)
  await add('APE-UQLB01', 'unit-ql-b@example.com', 12)
  await add('APE-UQLC01', 'unit-ql-c@example.com', 14, 'cancelled')
  await add('APE-UQLP01', 'unit-ql-p@example.com', -3)
  await add('APE-UQLS01', 'unit-ql-s@example.com', 16)
  const row = async (ref: string) => (await d.query(`SELECT ref, name, email, slot_start, dob FROM ape_bookings WHERE ref = $1`, [ref]))[0]

  // the welcome pack for A (its emailed link), and S's questionnaire sent back
  const wA = await qn.sendWelcome(payload, await row('APE-UQLA01') as any, { manual: true, by: 'unit' })
  const emailedA = /\/questionnaire\/([A-Za-z0-9_-]{43})/.exec(sent.find((m) => m.to.includes('Unit-QL-A@example.com'))?.text || '')?.[1] || ''
  check('the welcome pack gave A a private link', wA.sent && emailedA.length === 43)
  await qn.sendWelcome(payload, await row('APE-UQLS01') as any, { manual: true, by: 'unit' })
  const sRow = (await payload.find({ collection: 'questionnaires', where: { bookingRef: { equals: 'APE-UQLS01' } }, overrideAccess: true, depth: 0 })).docs[0] as any
  await payload.update({ collection: 'questionnaires', id: sRow.id, overrideAccess: true, data: { status: 'submitted', submittedAt: new Date().toISOString() } })

  // ------------------------------------------------------------ /questionnaire/ (the request route)
  const RQ = await import('../src/app/api/questionnaire/request/route')
  const logs: string[] = []
  const keepLog = console.log, keepErr = console.error
  const capture = () => { console.log = (...a: unknown[]) => { logs.push(a.map(String).join(' ')) }; console.error = (...a: unknown[]) => { logs.push(a.map(String).join(' ')) } }
  const restore = () => { console.log = keepLog; console.error = keepErr }
  let ipN = 0
  const ask = async (email: string, dob: string, o: { ip?: string; website?: string } = {}) => {
    const [y, m, dd] = dob.split('-')
    capture()
    try {
      const r = await RQ.POST(new Request('http://localhost/api/questionnaire/request', { method: 'POST', headers: { 'content-type': 'application/json', 'x-forwarded-for': o.ip || `10.0.0.${++ipN}` }, body: JSON.stringify({ email, dob: { day: String(Number(dd)), month: String(Number(m)), year: y }, website: o.website || '' }) }))
      return { status: r.status, j: await r.json() as any, referrer: r.headers.get('referrer-policy') }
    } finally { restore() }
  }
  const linksFor = (email: string) => sent.filter((m) => m.to.map((t) => t.toLowerCase()).includes(email.toLowerCase()) && /questionnaire link/i.test(m.subject))

  const ok1 = await ask('unit-ql-a@EXAMPLE.com', DOB)
  const mailA = linksFor('Unit-QL-A@example.com')
  check('a matching upcoming booking gets the email (email in any case)', ok1.status === 200 && mailA.length === 1, `${ok1.status} ${mailA.length}`)
  const reqToken = /\/questionnaire\/([A-Za-z0-9_-]{43})/.exec(mailA[0]?.text || '')?.[1] || ''
  check('the email has the private link, the appointment date and the expiry, and no health details', !!reqToken && /for your appointment on \w+day \d{1,2} \w+ \d{4} at \d{1,2}:\d{2}/.test(mailA[0].text) && /works until/.test(mailA[0].text) && !/answer:|medical|anxiety/i.test(mailA[0].text))
  const lookedUp = await qn.lookupToken(payload, reqToken)
  check('the emailed link opens A\'s questionnaire', lookedUp.state === 'ok' && lookedUp.row?.bookingRef === 'APE-UQLA01')
  check('the link in the welcome email still works', (await qn.lookupToken(payload, emailedA)).state === 'ok')
  const same = ok1.j.message
  check('the page says the same thing every time', same === ql.REQUEST_DONE)
  check('the answer is sent with no referrer', ok1.referrer === 'no-referrer')

  const before = sent.length
  const wrongDob = await ask('unit-ql-a@example.com', '1985-07-22')
  const wrongEmail = await ask('nobody-unit@example.com', DOB)
  const cancelled = await ask('unit-ql-c@example.com', DOB)
  const past = await ask('unit-ql-p@example.com', DOB)
  const done = await ask('unit-ql-s@example.com', DOB)
  const answers = [wrongDob, wrongEmail, cancelled, past, done]
  check('a wrong date of birth, a wrong email, a cancelled, a past and a sent one all show exactly the same message', answers.every((a) => a.status === 200 && a.j.message === same && JSON.stringify(a.j) === JSON.stringify(ok1.j)))
  check('and none of them sends anything', sent.length === before, `${sent.length - before} sent`)
  const trap = await ask('unit-ql-b@example.com', DOB, { website: 'http://spam.example' })
  check('the hidden honeypot field: the same answer, nothing sent', trap.status === 200 && trap.j.message === same && sent.length === before)
  const badIn = await ask('not-an-email', DOB)
  check('a mistyped email is asked to be checked (nothing looked up)', badIn.status === 400 && badIn.j.fields?.email === 'invalid')

  // limits: 5 per IP and 5 per email in 15 minutes
  await d.query(`DELETE FROM ape_rate`)
  const fromOne: number[] = []
  for (let i = 0; i < 6; i++) fromOne.push((await ask(`unit-ql-limit${i}@example.com`, DOB, { ip: '10.9.9.9' })).status)
  check('the 6th try from one IP in 15 minutes is limited', fromOne.slice(0, 5).every((s) => s === 200) && fromOne[5] === 429, fromOne.join(','))
  const forOne: number[] = []
  for (let i = 0; i < 6; i++) forOne.push((await ask('unit-ql-b@example.com', '1990-01-0' + (i + 1), { ip: `10.8.8.${i}` })).status)
  check('the 6th try for one email in 15 minutes is limited, from any IP', forOne.slice(0, 5).every((s) => s === 200) && forOne[5] === 429, forOne.join(','))
  const limited = await ask('unit-ql-b@example.com', DOB, { ip: '10.7.7.7' })
  check('a limited try says "Please try again in a few minutes" and sends nothing', limited.status === 429 && limited.j.message === ql.REQUEST_BUSY && !linksFor('unit-ql-b@example.com').length)
  const rateRows = await d.query(`SELECT key FROM ape_rate`)
  check('the limits are stored as hashes only', rateRows.length > 0 && rateRows.every((r) => /^[0-9a-f]{64}$/.test(r.key)))
  const joined = logs.join('\n')
  check('nothing personal appears in the logs (no email, date of birth or link)', logs.length > 0 && !/@example\.com|1985|07-21|21\/07|\/questionnaire\/[A-Za-z0-9_-]{20,}/i.test(joined), logs.slice(0, 3).join(' | '))

  // switched off: the same message, nothing sent
  await d.query(`DELETE FROM ape_rate`)
  await setQ({ welcomeEmailOn: true, onlineOn: false })
  const offAsk = await ask('unit-ql-b@example.com', DOB)
  check('with the online questionnaire off: the same message and nothing sent', offAsk.j.message === same && !linksFor('unit-ql-b@example.com').length)
  await setQ({ welcomeEmailOn: true, sendWhen: 'confirmed', onlineOn: true, noticeApproved: true })

  // ------------------------------------------------------------ Copy questionnaire link
  const PW = 'unit-test-Password-1'
  const mk = async (email: string, extra: Record<string, unknown>) => {
    await payload.delete({ collection: 'users', where: { email: { equals: email } }, overrideAccess: true }).catch(() => {})
    const u = await payload.create({ collection: 'users', data: { email, password: PW, role: 'editor', name: 'QL Unit', mustChangePassword: false, ...extra } as any, overrideAccess: true })
    const r = await payload.login({ collection: 'users', data: { email, password: PW } })
    return { id: u.id, email, h: { Authorization: `JWT ${r.token}` } }
  }
  const reader = await mk('unit-ql-reader@example.com', { canViewQuestionnaires: true })
  const other = await mk('unit-ql-other@example.com', { canViewQuestionnaires: false })
  const R = await import('../src/app/api/dashboard/bookings/route')
  const post = async (body: unknown, h: Record<string, string>) => { const r = await R.POST(new Request('http://localhost/api/dashboard/bookings', { method: 'POST', headers: { 'content-type': 'application/json', ...h }, body: JSON.stringify(body) })); return { status: r.status, j: await r.json() as any } }

  const denied = await post({ action: 'q-link', ref: 'APE-UQLA01' }, other.h)
  check('without "Can view patient questionnaires", Copy questionnaire link is refused', denied.status === 403 && denied.j.error === 'q_no_permission')
  const c1 = await post({ action: 'q-link', ref: 'APE-UQLA01' }, reader.h)
  const code = /\/q\/([A-Z0-9]+)$/.exec(c1.j.url || '')?.[1] || ''
  check('it gives a short link: /q/ and 10 letters (no 0, 1, I or O)', c1.status === 200 && ql.SHORT_RE.test(code) && c1.j.url.startsWith('https://theanxiouspatientexperience.com.au/q/'))
  const Q = await import('../src/app/(site)/q/[code]/route')
  const open = async (c: string) => { const r = await Q.GET(new Request(`http://localhost/q/${c}`, { headers: { 'x-forwarded-for': '10.6.6.6' } }), { params: Promise.resolve({ code: c }) }); return { status: r.status, to: r.headers.get('location') || '', ref: r.headers.get('referrer-policy'), robots: r.headers.get('x-robots-tag') } }
  const o1 = await open(code)
  const shortToken = /^\/questionnaire\/([A-Za-z0-9_-]{43})$/.exec(o1.to)?.[1] || ''
  check('the short link opens the full private link (no referrer, noindex)', o1.status === 303 && !!shortToken && o1.ref === 'no-referrer' && /noindex/.test(o1.robots || ''))
  const viaShort = await qn.lookupToken(payload, shortToken)
  check('which opens the right questionnaire', viaShort.state === 'ok' && viaShort.row?.bookingRef === 'APE-UQLA01')
  check('typed in lower case or with spaces, the code still works', (await open(code.toLowerCase().replace(/(.{5})/, '$1 '))).to === o1.to)
  check('the welcome email link and the requested link still work too', (await qn.lookupToken(payload, emailedA)).state === 'ok' && (await qn.lookupToken(payload, reqToken)).state === 'ok')
  const wrong = await open('ABCDE23456')
  check('a wrong short code goes to the existing "no longer active" page', wrong.to === '/questionnaire/link-not-active' && (await qn.lookupToken(payload, 'link-not-active')).state === 'invalid')

  // saved answers are kept across links
  const ID = (await import('../src/lib/ape-questionnaire')).ID
  const saved = await qn.saveDraft(payload, shortToken, { [ID.name]: 'Unitq Patient' })
  check('answers saved through the copied link', saved.ok === true)
  const viaEmail = await qn.lookupToken(payload, emailedA)
  check('show on the emailed link too (they belong to the questionnaire)', qn.readDraft(viaEmail.row!)[ID.name] === 'Unitq Patient')

  // an expired link: it stops; a fresh copy works and keeps the answers
  await d.query(`UPDATE ape_q_links SET expires_at = now() - interval '1 minute' WHERE token_hash = $1`, [crypto.createHash('sha256').update(shortToken).digest('hex')])
  check('an expired copied link shows as expired', (await qn.lookupToken(payload, shortToken)).state === 'expired')
  const qRow = (await payload.find({ collection: 'questionnaires', where: { bookingRef: { equals: 'APE-UQLA01' } }, overrideAccess: true, depth: 0 })).docs[0] as any
  await payload.update({ collection: 'questionnaires', id: qRow.id, overrideAccess: true, data: { expiresAt: new Date(Date.now() - 60000).toISOString() } })
  const c2 = await post({ action: 'q-link', ref: 'APE-UQLA01' }, reader.h)
  const t2 = /^\/questionnaire\/([A-Za-z0-9_-]{43})$/.exec((await open(/\/q\/([A-Z0-9]+)$/.exec(c2.j.url || '')?.[1] || '')).to)?.[1] || ''
  const fresh = await qn.lookupToken(payload, t2)
  check('copying again makes a fresh link that works, for an upcoming appointment', c2.status === 200 && fresh.state === 'ok')
  check('and the saved answers are still there', fresh.row ? qn.readDraft(fresh.row)[ID.name] === 'Unitq Patient' : false)

  // a copy for a booking that has had no welcome pack yet (B), a sent one, a cancelled one, a past one
  const cB = await post({ action: 'q-link', ref: 'APE-UQLB01' }, reader.h)
  const tB = /^\/questionnaire\/([A-Za-z0-9_-]{43})$/.exec((await open(/\/q\/([A-Z0-9]+)$/.exec(cB.j.url || '')?.[1] || '')).to)?.[1] || ''
  check('a booking with no welcome pack yet still gets a working link', cB.status === 200 && (await qn.lookupToken(payload, tB)).row?.bookingRef === 'APE-UQLB01')
  const cS = await post({ action: 'q-link', ref: 'APE-UQLS01' }, reader.h)
  const cC = await post({ action: 'q-link', ref: 'APE-UQLC01' }, reader.h)
  check('a questionnaire already sent back, or a cancelled booking: it says so instead', cS.j.error === 'q_submitted' && cC.j.error === 'q_cancelled')
  await d.query(`UPDATE ape_bookings SET slot_start = now() - interval '9 days' WHERE ref = 'APE-UQLP01'`)
  const cP = await post({ action: 'q-link', ref: 'APE-UQLP01' }, reader.h)
  check('an appointment more than a week ago: it says the link has expired', cP.j.error === 'q_past')

  // every copy is logged: who and when, never the link
  const logRows = (await payload.find({ collection: 'questionnaire-log', where: { bookingRef: { equals: 'APE-UQLA01' } }, overrideAccess: true, depth: 0 })).docs as any[]
  const linkRows = await d.query(`SELECT kind, created_by, short_hash, sealed_token FROM ape_q_links WHERE booking_ref = 'APE-UQLA01' AND kind = 'copy'`)
  check('each copy is logged with who and when', logRows.filter((l) => /Copy questionnaire link/.test(l.note || '') && l.userEmail === reader.email).length === 2 && linkRows.length === 2 && linkRows.every((l) => l.created_by === reader.email))
  check('the log and the link table never hold the link or the code', !JSON.stringify(logRows).includes(code) && !JSON.stringify(linkRows).includes(code) && !JSON.stringify(linkRows).includes(shortToken))

  // ------------------------------------------------------------ the short link can't be guessed endlessly
  await d.query(`DELETE FROM ape_rate`)
  const tries: string[] = []
  for (let i = 0; i < 31; i++) tries.push((await open(code)).to)
  check('after 30 opens from one IP in 15 minutes, even a right code shows the "no longer active" page', tries.slice(0, 30).every((t) => t.startsWith('/questionnaire/') && t !== '/questionnaire/link-not-active') && tries[30] === '/questionnaire/link-not-active')

  // ------------------------------------------------------------ tidy up
  await clean()
  await d.query(`DELETE FROM ape_rate`)
  await payload.delete({ collection: 'users', where: { email: { like: 'unit-ql-' } }, overrideAccess: true }).catch(() => {})
  await setQ({})
  console.log(`\n${passes} passed, ${failures} failed`)
  server.close()
  process.exit(failures ? 1 : 0)
}

main().catch((err) => { console.error(err); process.exit(1) })
