/**
 * v1.25.0: Send an email (an email to one patient, written in the dashboard), with SMTP2GO replaced by a local
 * stand-in. Needs a TEST database (DATABASE_URL) that has been migrated: it adds logins and bookings marked UNIT-PM
 * and removes them again. Never run it against the live database. A throwaway encryption key is made in memory.
 *
 *   DATABASE_URL=<a test database> PAYLOAD_SECRET=<any> npm run test:patient-email
 */
import './load-env'
import http from 'node:http'
import crypto from 'node:crypto'
import type { AddressInfo } from 'node:net'

type Sent = { to: string[]; subject: string; text: string; html: string; attachments: number; headers: { header: string; value: string }[]; sender: string }
const sent: Sent[] = []
let failNext = false
const server = http.createServer((q, r) => {
  let b = ''
  q.on('data', (c) => (b += c))
  q.on('end', () => {
    const body = JSON.parse(b || '{}')
    r.setHeader('content-type', 'application/json')
    if (failNext) { failNext = false; r.end(JSON.stringify({ data: { succeeded: 0, failed: 1, error: 'unit test failure' } })); return }
    sent.push({ to: body.to || [], subject: body.subject, text: body.text_body, html: body.html_body, attachments: (body.attachments || []).length, headers: body.custom_headers || [], sender: body.sender })
    r.end(JSON.stringify({ data: { succeeded: 1, failed: 0, email_id: `unit-${sent.length}` } }))
  })
})

let failures = 0
let passes = 0
function check(name: string, ok: boolean, extra = '') {
  console.log(`${ok ? 'PASS' : 'FAIL'}  ${name}${extra ? `  (${extra})` : ''}`)
  if (ok) passes++; else failures++
}
const logged: string[] = []
function capture<T>(fn: () => Promise<T>): Promise<T> {
  const orig = { log: console.log, error: console.error, warn: console.warn, info: console.info }
  const grab = (...a: unknown[]) => { logged.push(a.map((x) => (x instanceof Error ? `${x.message} ${x.stack}` : typeof x === 'string' ? x : JSON.stringify(x))).join(' ')) }
  console.error = grab; console.warn = grab; console.info = grab
  return fn().finally(() => Object.assign(console, orig))
}

async function main() {
  if (!process.env.DATABASE_URL) { console.log('test:patient-email needs a TEST database in DATABASE_URL'); process.exit(1) }
  await new Promise<void>((res) => server.listen(0, '127.0.0.1', res))
  const port = (server.address() as AddressInfo).port
  process.env.SMTP2GO_API_KEY = 'unit-test'
  process.env.SMTP2GO_ENDPOINT = `http://127.0.0.1:${port}/v3/email/send`
  process.env.BOOKING_FROM = 'The Anxious Patient Experience <bookings@example.com>'
  process.env.NEXT_PUBLIC_SERVER_URL = 'https://theanxiouspatientexperience.com.au'
  delete process.env.RESEND_API_KEY
  process.env.TREATMENT_PLAN_ENCRYPTION_KEY = crypto.randomBytes(32).toString('base64')
  delete process.env.TREATMENT_PLANS_ENABLED

  const core = await import('../src/booking/core')
  const plans = await import('../src/plans/store')
  const pm = await import('../src/patient-email/store')
  const recipients = await import('../src/lib/recipients')
  const { getPayload } = await import('payload')
  const config = (await import('../src/payload.config')).default
  const payload = await getPayload({ config })
  const d = core.db()!
  await core.ensureSchema(d, core.loadConfig())
  await plans.ensurePlanSchema(d)

  const clean = async () => {
    await d.query(`DELETE FROM ape_pm_emails WHERE booking_ref LIKE 'APE-UPM%'`).catch(() => {})
    await d.query(`DELETE FROM ape_plans WHERE booking_ref LIKE 'APE-UPM%'`)
    await d.query(`DELETE FROM ape_plan_log WHERE booking_ref LIKE 'APE-UPM%' OR by_email LIKE 'unit-pm-%'`)
    await d.query(`DELETE FROM ape_bookings WHERE ref LIKE 'APE-UPM%'`)
    await d.query(`DELETE FROM ape_pm_messages WHERE created_by LIKE 'unit-pm-%'`).catch(() => {})
    await d.query(`DELETE FROM ape_rate`)
  }
  await clean()

  const PW = 'unit-test-Password-1'
  const mk = async (email: string, role: 'admin' | 'editor', name: string, extra: Record<string, unknown> = {}) => {
    await payload.delete({ collection: 'users', where: { email: { equals: email } }, overrideAccess: true }).catch(() => {})
    const u = await payload.create({ collection: 'users', data: { email, password: PW, role, name, mustChangePassword: false, ...extra } as any, overrideAccess: true })
    const r = await payload.login({ collection: 'users', data: { email, password: PW } })
    return { id: u.id, email, h: { Authorization: `JWT ${r.token}` } }
  }
  const alex = await mk('unit-pm-alex@example.com', 'editor', 'Alex Unit', { canTreatmentPlans: true, practiceOwner: true })
  const sam = await mk('unit-pm-sam@example.com', 'editor', 'Sam Unit', { canTreatmentPlans: false })

  const PT = { first: 'Zelda', last: 'Quartermaine', email: 'unit-pm-patient@example.com' }
  const add = (ref: string, days: number, email = PT.email, first = PT.first, last = PT.last, status = 'confirmed') => d.query(`INSERT INTO ape_bookings (ref, slot_start, name, email, phone, notes, price, status, first_name, last_name, dob, deposit_status, deposit_paid)
    VALUES ($1, now() + ($2 || ' days')::interval, $3, $4, '0499 111 222', 'UNIT-PM', 350, $5, $6, $7, '1990-03-14', 'paid', true)`, [ref, String(days), `${first} ${last}`, email, status, first, last])
  await add('APE-UPM001', -20)          // her last appointment
  await add('APE-UPM002', 9)            // her next appointment (the same patient: same email)
  await add('APE-UPM003', 5, 'unit-pm-other@example.com', 'Otto', 'Other')
  await add('APE-UPM004', -3, 'unit-pm-nofirst@example.com', '', '')

  const R = await import('../src/app/api/dashboard/patient-email/route')
  const post = async (h: Record<string, string> | null, body: unknown) => { const r = await R.POST(new Request('http://localhost/api/dashboard/patient-email', { method: 'POST', headers: { 'content-type': 'application/json', ...(h || {}) }, body: JSON.stringify(body) })); return { status: r.status, j: await r.json().catch(() => ({})) as any } }
  const get = async (h: Record<string, string> | null, qs: string) => { const r = await R.GET(new Request(`http://localhost/api/dashboard/patient-email?${qs}`, { headers: h || {} })); return { status: r.status, j: await r.json().catch(() => ({})) as any } }

  const BODY = '<p>Hi {first_name},</p><p>Just checking in after your visit. Your next appointment is {appointment_date}, with {dentist}. Call us on {practice_phone} any time.</p><ul><li><strong>Rest</strong> today</li><li><em>Drink</em> water</li></ul><p><a href="https://example.com/care">Aftercare page</a></p><p>Warm regards,<br>The Anxious Patient Experience team</p>'
  const MARK = 'UNIT-PM-BODY-6613'
  const BAD = ['pain', 'less'].join('')

  await capture(async () => {
    // ---------------------------------------------------------- 1. access, the patient, the frame
    check('signed out: refused (401)', (await get(null, 'q=')).status === 401 && (await post(null, { action: 'draft', ref: 'APE-UPM001' })).status === 401)
    const search = await get(sam.h, 'q=Quartermaine')
    check('search finds the patient once, though she has two bookings (matched on email)', search.status === 200 && search.j.patients.filter((x: any) => x.email === PT.email).length === 1 && search.j.patients.find((x: any) => x.email === PT.email).bookings === 2)
    check('search by booking reference and by email', (await get(sam.h, 'q=APE-UPM003')).j.patients.some((x: any) => x.ref === 'APE-UPM003') && (await get(sam.h, 'q=unit-pm-other')).j.patients.length === 1)
    const g = await get(alex.h, 'ref=APE-UPM001')
    check('the compose data: the patient, the header and the footer (fixed), the merge fields, two starter messages', g.status === 200 && g.j.patient.email === PT.email && g.j.frame.eyebrow === 'The Anxious Patient Experience' && g.j.frame.footer.some((l: string) => /Appointments are held at/.test(l)) && g.j.frame.footer.some((l: string) => /receiving this because you made a booking/.test(l)) && g.j.mergeFields.length === 4)
    const starters = g.j.messages.filter((m: any) => ['Post-treatment check-in', 'Practice update'].includes(m.name))
    check('the two starters hold only the greeting and the sign-off (no clinical or marketing wording)', starters.length === 2 && starters.every((m: any) => pm.bodyText(m.body) === 'Hi {first_name},\n\nWarm regards,\nThe Anxious Patient Experience team'))
    check('{appointment_date} is the next appointment when there is one', /^\w+day \d{1,2} \w+ \d{4}$/.test(g.j.patient.appointment) && g.j.merge.appointmentDate === g.j.patient.appointment)

    // ---------------------------------------------------------- 2. merge fields, the body, the frame can't be changed
    const m = await pm.mergeFor(await pm.patient('APE-UPM001'))
    const filled = pm.fill('Hi {first_name}, see you {appointment_date} with {dentist}. {practice_phone}. {unknown_field}', m, { html: false })
    check('merge fields fill in', filled.startsWith('Hi Zelda, see you ') && filled.includes(m.dentist) && filled.includes(m.phone) && !/[{}]/.test(filled))
    const none = pm.fill('Hi {first_name}, {appointment_date} with {dentist}.', { firstName: '', appointmentDate: '', dentist: '', phone: '' }, { html: false })
    check('a missing value leaves no stray braces', none === 'Hi there, your appointment with your dentist.' && !/[{}]/.test(none))
    const evil = '<p>Hi</p><img src="https://evil.example/x.png"><script>alert(1)</script><style>body{display:none}</style><h1>Big</h1><p style="color:red" onclick="x()">Red</p><a href="javascript:alert(1)">bad</a><table><tr><td>t</td></tr></table>'
    const cb = pm.cleanBody(evil)
    check('the body keeps paragraphs, bold, italics, lists and links only (no images, scripts, styles, colours)', !/<img|<script|<style|<h1|style=|onclick|javascript:|<table/.test(cb) && cb.includes('<p>Hi</p>'))
    const built = pm.buildEmail({ origin: 'https://theanxiouspatientexperience.com.au', subject: 'Checking in', body: `${evil}${BODY}`, merge: m })
    check('the header and footer are always the APE ones, whatever is in the body', built.html.includes('https://theanxiouspatientexperience.com.au/email/ape-logo-320.png') && built.html.includes("You&#39;re receiving this because you made a booking") && built.html.includes('/privacy-policy/') && !built.html.includes('evil.example') && !/<script/.test(built.html))
    check('the email has the formatting she used, with inline styles, and a plain-text part', /<strong>Rest<\/strong>/.test(built.html) && /<em>Drink<\/em>/.test(built.html) && /<ul style=/.test(built.html) && /<li class="t" style=/.test(built.html) && /<a style="[^"]+" href="https:\/\/example.com\/care">/.test(built.html) && built.text.includes('- Rest today') && built.text.includes('Aftercare page (https://example.com/care)'))

    // ---------------------------------------------------------- 3. drafts, preview
    const dr = await post(alex.h, { action: 'draft', ref: 'APE-UPM001', subject: 'Checking in, {first_name}', body: `${BODY}<p>${MARK}</p>` })
    check('a draft saves against the patient', dr.status === 200 && (await get(alex.h, 'ref=APE-UPM001')).j.draft.body.includes(MARK))
    const row = JSON.stringify(await d.query(`SELECT * FROM ape_pm_emails WHERE booking_ref = 'APE-UPM001'`))
    check('the draft is encrypted at rest (subject and body)', !row.includes(MARK) && !row.includes('Checking in'))
    const pv = await post(alex.h, { action: 'preview', ref: 'APE-UPM001', subject: 'Checking in, {first_name}', body: `${BODY}<p>${MARK}</p>` })
    check('preview: the whole email, merge fields filled for this patient', pv.status === 200 && pv.j.subject === 'Checking in, Zelda' && pv.j.html.includes('Hi Zelda,') && pv.j.html.includes(MARK) && !pv.j.problems.length)

    // ---------------------------------------------------------- 4. test and send
    sent.length = 0
    const t = await post(alex.h, { action: 'test', ref: 'APE-UPM001', subject: 'Checking in, {first_name}', body: `${BODY}<p>${MARK}</p>` })
    check('send a test: only to the signed-in person, "TEST:" in the subject', t.status === 200 && sent.length === 1 && sent[0].to.join() === alex.email && sent[0].subject === 'TEST: Checking in, Zelda' && /TEST EMAIL/.test(sent[0].text))
    // the preview loads the logo and fonts from the dashboard's own address; the email uses the live domain
    const fromPreview = pv.j.html.split('http://localhost').join('https://theanxiouspatientexperience.com.au').split('>localhost</a>').join('>theanxiouspatientexperience.com.au</a>')
    const fromTest = sent[0].html.replace(/<p class="t" style="[^"]*">TEST EMAIL\. Nothing was sent to the patient\.<\/p>\n?/, '').replace('<title>TEST: ', '<title>')
    check('the test matches the preview exactly (apart from the test line)', fromPreview === fromTest)
    check('the test needs no confirmation and sends nothing to the patient', !sent.some((x) => x.to.includes(PT.email)))
    check('send without confirming: refused', (await post(alex.h, { action: 'send', ref: 'APE-UPM001', subject: 'x', body: BODY, to: PT.email })).status === 400)
    check('send to an address that is not the booking\'s: refused', (await post(alex.h, { action: 'send', ref: 'APE-UPM001', subject: 'x', body: BODY, to: 'someone-else@example.com', confirm: true })).j.error === 'address_changed')
    sent.length = 0
    const s = await post(alex.h, { action: 'send', ref: 'APE-UPM001', subject: 'Checking in, {first_name}', body: `${BODY}<p>${MARK}</p>`, to: PT.email, confirm: true })
    const live = await recipients.liveRecipients()
    check('send: to that one patient only, through the existing service, from the booking address, replies to the APE inbox', s.status === 200 && s.j.ok && sent.length === 1 && sent[0].to.length === 1 && sent[0].to[0] === PT.email && /bookings@example\.com/.test(sent[0].sender) && sent[0].headers.some((h) => h.header === 'Reply-To' && h.value === live.apeInbox))
    check('no attachment, no CC or BCC', sent[0].attachments === 0 && !/cc/i.test(JSON.stringify(sent[0].headers)))
    const after = (await get(alex.h, 'ref=APE-UPM001')).j
    check('after sending: no draft, and a history entry (Sent, who, when)', !after.draft && after.history.length === 1 && after.history[0].status === 'sent' && after.history[0].by === alex.email && after.history[0].subject === 'Checking in, Zelda')
    check('the history covers the patient\'s other booking too', (await get(alex.h, 'ref=APE-UPM002')).j.history.length === 1)
    const copy = (await get(alex.h, `copy=${after.history[0].id}`)).j.copy
    check('the sent copy is kept as it went', copy.body.includes('Hi Zelda,') && copy.body.includes(MARK) && copy.to === PT.email)
    const row2 = JSON.stringify(await d.query(`SELECT * FROM ape_pm_emails WHERE booking_ref = 'APE-UPM001'`))
    check('the sent copy is encrypted at rest, kept as long as plans', !row2.includes(MARK) && !row2.includes('Zelda') && /"retain_until"/.test(row2))
    const elog = JSON.stringify(await d.query(`SELECT * FROM ape_email_log WHERE ref = 'APE-UPM001'`))
    check('the email log has the kind, the address and the reference, never the subject or body', elog.includes('patient-email') && !elog.includes(MARK) && !elog.includes('Checking in'))

    // ---------------------------------------------------------- 5. failure keeps the draft
    sent.length = 0
    failNext = true
    const f = await post(alex.h, { action: 'send', ref: 'APE-UPM003', subject: 'Hello {first_name}', body: `<p>Hi {first_name},</p><p>${MARK} update.</p>`, to: 'unit-pm-other@example.com', confirm: true })
    const fo = (await get(alex.h, 'ref=APE-UPM003')).j
    check('a failed send: a plain error, the draft stays, and it is recorded as not sent', f.status === 502 && !f.j.ok && /still here as a draft/.test(f.j.error) && fo.draft?.body.includes(MARK) && fo.history[0]?.status === 'failed')

    // ---------------------------------------------------------- 6. the wording checks
    const bad = await post(alex.h, { action: 'send', ref: 'APE-UPM003', subject: 'Hello', body: `<p>Your filling will be ${BAD}.</p>`, to: 'unit-pm-other@example.com', confirm: true })
    check('an AHPRA phrase in the body blocks sending', bad.status === 400 && bad.j.error === 'wording' && bad.j.message.includes(BAD))
    const badS = await post(alex.h, { action: 'test', ref: 'APE-UPM003', subject: `The ${['be', 'st'].join('')} care`, body: '<p>Hi</p>' })
    check('an AHPRA phrase in the subject blocks a test too', badS.status === 400 && badS.j.error === 'wording')
    const sed = await post(alex.h, { action: 'send', ref: 'APE-UPM003', subject: 'Next visit', body: '<p>We can use happy gas next time.</p>', to: 'unit-pm-other@example.com', confirm: true })
    check('sedation without the risks line blocks sending', sed.status === 400 && sed.j.error === 'wording' && /risks/.test(sed.j.message))
    sent.length = 0
    const sedOk = await post(alex.h, { action: 'send', ref: 'APE-UPM003', subject: 'Next visit', body: '<p>We can use happy gas next time. We will talk through how it works and its risks before you decide.</p>', to: 'unit-pm-other@example.com', confirm: true })
    check('with the risks line it sends', sedOk.status === 200 && sent.length === 1)
    check('an empty subject or message is refused', (await post(alex.h, { action: 'send', ref: 'APE-UPM003', subject: '', body: '<p>Hi</p>', to: 'unit-pm-other@example.com', confirm: true })).j.error === 'subject' && (await post(alex.h, { action: 'send', ref: 'APE-UPM003', subject: 'x', body: '<p>{first_name}</p>', to: 'unit-pm-other@example.com', confirm: true })).j.error === 'body')

    // ---------------------------------------------------------- 7. the treatment plan link
    // treatment plans on: Lorna's approved form in this test database, a key, and a login with the permission
    const sw = await plans.switches(payload)
    if (!sw.on) { check('treatment plans are on in the test database (form approved, privacy section, a login with the permission)', false, JSON.stringify(sw.conditions.map((c) => [c.key, c.ok]))) }
    const u = (await plans.planUser(payload, { id: alex.id }))!
    const pid = await plans.createPlan(u, 'APE-UPM001')
    await plans.saveDraft(u, pid, { recommended: [{ where: 'Upper left', what: 'Small filling' }] })
    await plans.finalise(u, pid)
    const pinfo = (await get(alex.h, 'ref=APE-UPM001')).j.plan
    check('Insert treatment plan link is offered when the patient has a finalised plan', pinfo.available === true)
    check('and not for a patient without a plan', (await get(alex.h, 'ref=APE-UPM003')).j.plan.available === false)
    sent.length = 0
    const withLink = await post(alex.h, { action: 'send', ref: 'APE-UPM002', subject: 'Your plan', body: '<p>Hi {first_name},</p><p>Your plan: {plan_link}</p>', to: PT.email, confirm: true })
    const tk = /\/plan\/([A-Za-z0-9_-]{30,60})\//.exec(sent[0]?.text || '')?.[1] || ''
    check('the plan link is a working secure link to her plan, and no PDF is attached', withLink.status === 200 && !!tk && (await plans.lookupLink(payload, tk)).state === 'ok' && sent[0].attachments === 0)
    const kept = (await get(alex.h, `copy=${(await get(alex.h, 'ref=APE-UPM002')).j.history[0].id}`)).j.copy
    check('the kept copy does not hold the link itself', !kept.body.includes(tk) && kept.body.includes('[secure treatment plan link]'))
    check('the plan\'s own record shows it was sent', (await d.query(`SELECT 1 FROM ape_plan_sends s JOIN ape_plans p ON p.id = s.plan_id WHERE p.booking_ref = 'APE-UPM001'`)).length === 1)
    check('a login without "Can create and view treatment plans" cannot send a plan link', (await post(sam.h, { action: 'send', ref: 'APE-UPM002', subject: 'Your plan', body: '<p>{plan_link}</p>', to: PT.email, confirm: true })).status === 403)
    check('no plan: the plan link is refused', (await post(alex.h, { action: 'send', ref: 'APE-UPM003', subject: 'Plan', body: '<p>Hi {first_name}, {plan_link}</p>', to: 'unit-pm-other@example.com', confirm: true })).j.error === 'no_plan')

    // ---------------------------------------------------------- 8. saved messages
    const sm = await post(alex.h, { action: 'message', name: 'Unit check-in', subject: 'Checking in', body: '<p>Hi {first_name},</p><p>How are you feeling?</p>', ref: 'APE-UPM001' })
    check('save wording as a saved message', sm.status === 200 && sm.j.message.id > 0)
    const smBad = await post(alex.h, { action: 'message', name: 'Zelda note', subject: 'Hi', body: '<p>Hi Zelda,</p>', ref: 'APE-UPM001' })
    const smBad2 = await post(alex.h, { action: 'message', name: 'Note', subject: 'Hi', body: `<p>Write to ${PT.email}</p>`, ref: 'APE-UPM001' })
    check('a saved message can\'t hold the patient\'s name or email', smBad.j.error === 'patient_details' && smBad2.j.error === 'patient_details')
    check('a saved message gets the wording checks', (await post(alex.h, { action: 'message', name: 'Bad', subject: 'x', body: `<p>${BAD}</p>` })).j.error === 'wording')
    const ren = await post(alex.h, { action: 'message', id: sm.j.message.id, name: 'Unit check-in, renamed', subject: 'Checking in', body: '<p>Hi {first_name},</p><p>How are you feeling?</p>' })
    check('rename a saved message', ren.status === 200 && ren.j.message.name === 'Unit check-in, renamed')
    check('delete a saved message', (await post(alex.h, { action: 'message-delete', id: sm.j.message.id })).status === 200 && !(await pm.listMessages()).some((x) => x.id === sm.j.message.id))
    const msgRows = JSON.stringify(await d.query(`SELECT * FROM ape_pm_messages`))
    check('no saved message holds a patient\'s details', !msgRows.includes('Zelda') && !msgRows.includes(PT.email) && !msgRows.includes('Quartermaine'))

    // ---------------------------------------------------------- 9. the audit log and the server log
    const acts = new Set((await d.query(`SELECT action FROM ape_plan_log WHERE by_email = $1`, [alex.email])).map((x) => x.action))
    check('the audit log: email sent, failed, draft saved, saved message created, edited and deleted', ['patient email sent', 'patient email failed', 'patient email draft saved', 'saved message created', 'saved message edited', 'saved message deleted'].every((a) => acts.has(a)), [...acts].join(', '))
    const plog = JSON.stringify(await d.query(`SELECT * FROM ape_plan_log WHERE booking_ref LIKE 'APE-UPM%' OR by_email LIKE 'unit-pm-%'`))
    const sentRows = await d.query(`SELECT booking_ref, note FROM ape_plan_log WHERE action = 'patient email sent' AND by_email = $1 ORDER BY id`, [alex.email])
    check('the audit log never holds a subject or a body; a sent email has the booking reference', !plog.includes(MARK) && !plog.includes('Checking in') && !plog.includes('How are you feeling') && sentRows[0]?.booking_ref === 'APE-UPM001' && sentRows[0]?.note === '')
    check('nothing typed reaches the server log', !logged.some((l) => l.includes(MARK) || l.includes('Checking in') || l.includes(BAD)))
    check('no patient: a plain 404', (await get(alex.h, 'ref=APE-NOPE99')).status === 404)
    check('discard a draft', (await post(alex.h, { action: 'discard', ref: 'APE-UPM003' })).status === 200 && !(await get(alex.h, 'ref=APE-UPM003')).j.draft)

    // ---------------------------------------------------------- 10. the tables set up twice, and a rollback
    const shape = async () => JSON.stringify(await d.query(`SELECT table_name, column_name, data_type FROM information_schema.columns WHERE table_name LIKE 'ape_pm_%' ORDER BY 1, 2`))
    const sh1 = await shape()
    core.setAdapter(null)
    const again = await import('../src/patient-email/store')
    await again.listMessages()
    check('the new tables set up a second time change nothing', sh1 === await shape() && sh1.includes('ape_pm_emails') && sh1.includes('ape_pm_messages'))
    const old = await d.query(`SELECT table_name FROM information_schema.tables WHERE table_name IN ('ape_bookings', 'ape_plans', 'ape_email_log', 'ape_plan_log') ORDER BY 1`)
    check('only new tables: the existing ones v1.24.0 uses are unchanged (checked against v1.24.0 separately)', old.length === 4)
  })

  await clean()
  for (const x of [alex, sam]) await payload.delete({ collection: 'users', where: { email: { equals: x.email } }, overrideAccess: true }).catch(() => {})
  server.close()
  console.log(`${passes} passed, ${failures} failed`)
  process.exit(failures ? 1 : 0)
}
main().catch((e) => { console.error(e); process.exit(1) })
