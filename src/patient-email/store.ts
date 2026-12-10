/**
 * v1.25.0: an email to one patient, written in the dashboard (Send an email). From Lorna, 10 Dec 2026: a blank email
 * to a patient in the system, for a post-treatment check-in or an update, with the APE header and footer already in
 * place, a body she writes, sent through the website.
 *
 * - One patient per email. "Patients in the system" are the bookings (online and phone bookings). A patient with
 *   more than one booking is one patient (matched on the email address); the newest booking is the one shown.
 * - Group sending is not built: no booking records consent to updates or marketing, and the privacy policy says
 *   marketing goes only to people who agreed to it, with an unsubscribe in every message (Spam Act). See
 *   docs/HOW-TO-SEND-A-PATIENT-EMAIL.md.
 * - The subject and the body are encrypted here (the treatment plan key, AES-256-GCM) before they reach the database,
 *   drafts and sent copies alike, and kept for the same time as the patient's plans. They are never written to the
 *   server log, the email log, the audit log or an error report. The audit log (ape_plan_log, read on Treatment plans
 *   > Audit log) records who, when and the booking reference.
 * - Saved messages are the practice's own wording (with merge fields), never a patient's details: plain text, like the
 *   plan paragraph library.
 * - The tables are created with IF NOT EXISTS (additive), so v1.24.0 still runs on the same database after a rollback
 *   and simply does not use them.
 */
import sanitizeHtml from 'sanitize-html'
import { db, type Db } from '@/booking/core'
import { seal, unseal, planKey, type Sealed } from '@/lib/crypto'
import { emailConfigured, siteOrigin } from '@/lib/email'
import { deliver } from '@/lib/mailer'
import { liveRecipients } from '@/lib/recipients'
import { getSettings } from '@/lib/site'
import { DEFAULTS } from '@/site.config'
import { retainUntil, fullName } from '@/booking/patient'
import { shell, esc, patientFooter, type Footer } from '@/email/layout'
import { phraseProblems, phraseMessage, type PhraseProblem } from '@/plans/phrases'
import * as plans from '@/plans/store'

export class MailError extends Error {
  constructor(public status: number, public code: string, message?: string) { super(message || code) }
}
const str = (v: unknown) => String(v ?? '').trim()

// ---------------------------------------------------------------- tables

const SCHEMA = `
CREATE TABLE IF NOT EXISTS ape_pm_messages (
  id serial PRIMARY KEY,
  name text NOT NULL,
  subject text NOT NULL DEFAULT '',
  body text NOT NULL DEFAULT '',
  sort integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text NOT NULL DEFAULT '',
  deleted_at timestamptz
);
CREATE TABLE IF NOT EXISTS ape_pm_emails (
  id serial PRIMARY KEY,
  booking_ref text NOT NULL,
  status text NOT NULL DEFAULT 'draft',
  sealed text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  created_by text NOT NULL DEFAULT '',
  updated_at timestamptz NOT NULL DEFAULT now(),
  updated_by text NOT NULL DEFAULT '',
  sent_at timestamptz,
  sent_by text NOT NULL DEFAULT '',
  provider_id text NOT NULL DEFAULT '',
  retain_until date
);
CREATE INDEX IF NOT EXISTS ape_pm_emails_ref ON ape_pm_emails (booking_ref)
`

let ready: Promise<void> | null = null
async function need(): Promise<Db> {
  const d = db()
  if (!d) throw new MailError(503, 'no_database')
  if (!ready) {
    ready = (async () => {
      await plans.ensurePlanSchema(d)
      for (const stmt of SCHEMA.split(';').map((x) => x.trim()).filter(Boolean)) await d.query(stmt)
    })().catch((err) => { ready = null; throw err })
  }
  await ready
  return d
}

/** The two starters Lorna asked for: a greeting and the sign-off of her welcome email, nothing else (her wording to write). */
export const STARTERS = [
  { name: 'Post-treatment check-in', subject: '', body: '<p>Hi {first_name},</p><p></p><p>Warm regards,<br>The Anxious Patient Experience team</p>' },
  { name: 'Practice update', subject: '', body: '<p>Hi {first_name},</p><p></p><p>Warm regards,<br>The Anxious Patient Experience team</p>' },
]

// ---------------------------------------------------------------- encryption

type Content = { subject: string; body: string; to?: string }
function sealContent(c: Content): string {
  const key = planKey()
  if (!key) throw new MailError(503, 'no_key')
  return JSON.stringify(seal(JSON.stringify(c), key))
}
function openContent(sealed: string): Content {
  const key = planKey()
  if (!key) throw new MailError(503, 'no_key')
  return JSON.parse(unseal(JSON.parse(sealed) as Sealed, key)) as Content
}

// ---------------------------------------------------------------- the body: what the editor may produce

/** Paragraphs, bold, italics, bulleted and numbered lists, and links. Nothing else survives. */
export function cleanBody(html: unknown): string {
  return sanitizeHtml(String(html ?? '').slice(0, 40000), {
    allowedTags: ['p', 'br', 'strong', 'b', 'em', 'i', 'ul', 'ol', 'li', 'a'],
    allowedAttributes: { a: ['href'] },
    allowedSchemes: ['http', 'https', 'mailto', 'tel'],
    allowProtocolRelative: false,
    transformTags: { b: 'strong', i: 'em' },
  })
    .replace(/<li>\s*<p>([\s\S]*?)<\/p>\s*<\/li>/g, '<li>$1</li>')
    .replace(/[\u2013\u2014]/g, ', ')
    .replace(/\s*\/>/g, '>')
    .trim()
}
export const cleanSubject = (v: unknown) => str(v).replace(/\s+/g, ' ').replace(/\s*[\u2013\u2014]\s*/g, ', ').slice(0, 150)
const decode = (s: string) => s.replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
/** The body as plain text (the text part of the email, and what the wording checks read). */
export function bodyText(html: string): string {
  let n = 0
  return decode(html
    .replace(/<ol>/g, () => { n = 0; return '\n' }).replace(/<\/ol>/g, '\n')
    .replace(/<ul>/g, '\n').replace(/<\/ul>/g, '\n')
    .replace(/<li>/g, (m, off, all: string) => { const inOl = all.lastIndexOf('<ol>', off) > all.lastIndexOf('</ol>', off); return inOl ? `${++n}. ` : '- ' })
    .replace(/<\/li>/g, '\n')
    .replace(/<a href="([^"]*)">([\s\S]*?)<\/a>/g, (_m, href: string, label: string) => (label.replace(/<[^>]+>/g, '') === href ? href : `${label} (${href})`))
    .replace(/<br>/g, '\n').replace(/<\/p>/g, '\n\n').replace(/<[^>]+>/g, ''))
    .replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim()
}

// ---------------------------------------------------------------- merge fields

export const MERGE = [
  { key: '{first_name}', label: "Patient's first name" },
  { key: '{appointment_date}', label: 'Their next appointment, or their last one' },
  { key: '{dentist}', label: 'The dentist (Treatment plans > Settings)' },
  { key: '{practice_phone}', label: 'The practice phone number' },
] as const
export const PLAN_LINK = '{plan_link}'
export type Merge = { firstName: string; appointmentDate: string; dentist: string; phone: string; planLink?: string }

/** Fill the merge fields. A missing value never leaves braces behind; any other {word} is taken out. */
export function fill(s: string, m: Merge, o: { html: boolean }): string {
  const v = (x: string) => (o.html ? esc(x) : x)
  const link = m.planLink ? (o.html ? `<a href="${esc(m.planLink)}">${esc(m.planLink)}</a>` : m.planLink) : ''
  return s
    .split('{first_name}').join(v(m.firstName || 'there'))
    .split('{appointment_date}').join(v(m.appointmentDate || 'your appointment'))
    .split('{dentist}').join(v(m.dentist || 'your dentist'))
    .split('{practice_phone}').join(v(m.phone || ''))
    .split(PLAN_LINK).join(link)
    .replace(/\{[a-z_]{2,30}\}/g, '')
}

// ---------------------------------------------------------------- the email itself

const P = 'margin:0 0 16px;font-family:Figtree,Arial,Helvetica,sans-serif;font-size:16px;line-height:1.6;color:#284858;'
const LI = 'margin:0 0 8px;font-family:Figtree,Arial,Helvetica,sans-serif;font-size:16px;line-height:1.6;color:#284858;'
const A = 'color:#284858;text-decoration:underline;'
/** The cleaned body with the inline styles every email app needs. */
function styled(html: string): string {
  return html
    .replace(/<p>(\s*)<\/p>/g, '')
    .replace(/<p>/g, `<p class="t" style="${P}">`)
    .replace(/<ul>/g, `<ul style="margin:0 0 16px;padding-left:22px;">`)
    .replace(/<ol>/g, `<ol style="margin:0 0 16px;padding-left:22px;">`)
    .replace(/<li>/g, `<li class="t" style="${LI}">`)
    .replace(/<a href=/g, `<a style="${A}" href=`)
}

export type PatientInfo = { ref: string; firstName: string; lastName: string; name: string; email: string; appointmentLabel: string; bookings: number; dob: string | null; appointmentAt: string | null }

/** The header and footer every patient email has (the same as the welcome pack), as lines for the compose screen. */
export function frame(): { eyebrow: string; footer: Footer; footerLines: string[] } {
  const s = getSettings()
  const footer = patientFooter({ clinicLine: `${s.clinic.name}, ${s.clinic.street}, ${s.clinic.suburb} ${s.clinic.state} ${s.clinic.postcode}`, email: s.apeEmail, phone: s.phone })
  const o = siteOrigin(DEFAULTS.siteUrl)
  return {
    eyebrow: 'The Anxious Patient Experience',
    footer,
    footerLines: ['The Anxious Patient Experience™', footer.location || '', [footer.email, footer.phone].filter(Boolean).join(' | '), `${o.replace(/^https?:\/\//, '')} | Privacy policy`, footer.reason].filter(Boolean),
  }
}

export function buildEmail(o: { origin: string; subject: string; body: string; merge: Merge; test?: boolean }): { subject: string; html: string; text: string } {
  const f = frame()
  const subject = `${o.test ? 'TEST: ' : ''}${fill(cleanSubject(o.subject), o.merge, { html: false })}`
  const body = fill(cleanBody(o.body), o.merge, { html: true })
  const text = bodyText(body)
  const testNote = o.test ? [{ html: `<p class="t" style="${P}font-weight:bold;">TEST EMAIL. Nothing was sent to the patient.</p>`, text: 'TEST EMAIL. Nothing was sent to the patient.' }] : []
  const out = shell({
    origin: o.origin, variant: 'patient', subject, preheader: text.replace(/\s+/g, ' ').slice(0, 90), eyebrow: f.eyebrow,
    sections: [...testNote, { html: styled(body), text }], footer: f.footer,
  })
  return { subject, html: out.html, text: out.text }
}

// ---------------------------------------------------------------- the wording checks

/** The same checks as a treatment plan: the AHPRA words, no long dashes, and sedation needs the risks line. */
export function wordingProblems(subject: string, body: string): PhraseProblem[] {
  const text = bodyText(cleanBody(body))
  return phraseProblems([{ where: 'the subject', text: cleanSubject(subject) }, { where: 'the message', text }], `${subject}\n${text}`)
}

// ---------------------------------------------------------------- patients

type BookingRow = { ref: string; name: string; first_name: string; last_name: string; email: string; dob: string | Date | null; slot_start: string | Date; status: string }
const isoDay = (v: unknown): string | null => {
  if (!v) return null
  if (v instanceof Date) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(v)); return m ? m[1] : null
}
const sydneyDay = (d: Date) => new Intl.DateTimeFormat('en-AU', { timeZone: 'Australia/Sydney', weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(d)

/** Patients matching a search (name, email or booking reference), one line per email address, newest booking first. */
export async function searchPatients(q: string): Promise<{ ref: string; name: string; email: string; appointment: string; bookings: number }[]> {
  const d = await need()
  const t = str(q).slice(0, 80)
  const like = `%${t.replace(/[%_\\]/g, (c) => `\\${c}`)}%`
  const r = await d.query<BookingRow & { n: number }>(`
    SELECT DISTINCT ON (lower(b.email)) b.ref, b.name, b.first_name, b.last_name, b.email, b.slot_start, b.status,
      (SELECT count(*)::int FROM ape_bookings x WHERE lower(x.email) = lower(b.email)) AS n
    FROM ape_bookings b
    WHERE coalesce(b.email, '') <> '' ${t ? `AND (b.ref ILIKE $1 OR b.email ILIKE $1 OR b.name ILIKE $1 OR (coalesce(b.first_name, '') || ' ' || coalesce(b.last_name, '')) ILIKE $1)` : ''}
    ORDER BY lower(b.email), b.slot_start DESC LIMIT 400`, t ? [like] : [])
  return r.map((b) => ({ ref: b.ref, name: b.first_name ? fullName(b.first_name, b.last_name || '') : str(b.name), email: b.email, appointment: new Date(b.slot_start).toISOString(), bookings: Number(b.n) || 1 }))
    .sort((a, b) => (a.appointment < b.appointment ? 1 : -1)).slice(0, 60)
}

/** One patient, from a booking reference. The appointment for {appointment_date}: their next one, or else their last one. */
export async function patient(ref: string): Promise<PatientInfo> {
  const d = await need()
  const r = await d.query<BookingRow>(`SELECT ref, name, first_name, last_name, email, dob, slot_start, status FROM ape_bookings WHERE ref = $1`, [str(ref).toUpperCase()])
  const b = r[0]
  if (!b) throw new MailError(404, 'no_booking')
  if (!str(b.email)) throw new MailError(400, 'no_address')
  const all = await d.query<BookingRow>(`SELECT slot_start, status, dob FROM ape_bookings WHERE lower(email) = lower($1) AND status <> 'cancelled' ORDER BY slot_start`, [b.email])
  const now = Date.now()
  const next = all.find((x) => new Date(x.slot_start).getTime() >= now)
  const last = [...all].reverse().find((x) => new Date(x.slot_start).getTime() < now)
  const appt = next || last
  const name = b.first_name ? fullName(b.first_name, b.last_name || '') : str(b.name)
  return {
    ref: b.ref, firstName: str(b.first_name) || name.split(' ')[0] || '', lastName: str(b.last_name), name, email: str(b.email),
    appointmentLabel: appt ? sydneyDay(new Date(appt.slot_start)) : '', bookings: all.length || 1,
    dob: isoDay(b.dob), appointmentAt: new Date(b.slot_start).toISOString(),
  }
}
async function refsOf(d: Db, email: string): Promise<string[]> {
  return (await d.query<{ ref: string }>(`SELECT ref FROM ape_bookings WHERE lower(email) = lower($1)`, [email])).map((x) => x.ref)
}

export async function mergeFor(p: PatientInfo): Promise<Merge> {
  const s = await plans.readSettings().catch(() => null)
  return { firstName: p.firstName, appointmentDate: p.appointmentLabel, dentist: s?.clinician || '', phone: getSettings().phone }
}

/** The patient's newest finalised treatment plan, for Insert treatment plan link (any of their bookings). */
export async function planFor(p: PatientInfo): Promise<{ planNo: number; id: number; version: number } | null> {
  const d = await need()
  const refs = await refsOf(d, p.email)
  const r = await d.query(`SELECT id, plan_no, version FROM ape_plans WHERE booking_ref = ANY($1::text[]) AND status = 'final' ORDER BY finalised_at DESC NULLS LAST, version DESC LIMIT 1`, [refs]).catch(() => [])
  return r[0] ? { planNo: Number(r[0].plan_no), id: Number(r[0].id), version: Number(r[0].version) } : null
}

// ---------------------------------------------------------------- drafts, sent copies and history

export type Draft = { id: number; subject: string; body: string; updatedAt: string; updatedBy: string }
export type HistoryRow = { id: number; ref: string; status: 'sent' | 'failed'; at: string; by: string; subject: string; to: string }

export async function draftFor(ref: string): Promise<Draft | null> {
  const d = await need()
  const r = await d.query(`SELECT * FROM ape_pm_emails WHERE booking_ref = $1 AND status = 'draft' ORDER BY updated_at DESC LIMIT 1`, [ref])
  if (!r[0]) return null
  const c = openContent(r[0].sealed)
  return { id: r[0].id, subject: c.subject, body: c.body, updatedAt: new Date(r[0].updated_at).toISOString(), updatedBy: r[0].updated_by }
}
export async function history(p: PatientInfo): Promise<HistoryRow[]> {
  const d = await need()
  const refs = await refsOf(d, p.email)
  const r = await d.query(`SELECT * FROM ape_pm_emails WHERE booking_ref = ANY($1::text[]) AND status IN ('sent', 'failed') ORDER BY coalesce(sent_at, updated_at) DESC LIMIT 100`, [refs])
  return r.map((x) => { const c = openContent(x.sealed); return { id: x.id, ref: x.booking_ref, status: x.status, at: new Date(x.sent_at || x.updated_at).toISOString(), by: x.sent_by || x.updated_by, subject: c.subject, to: c.to || '' } })
}
/** One sent copy, as it went (the subject and body after the merge fields). */
export async function sentCopy(id: number): Promise<HistoryRow & { body: string }> {
  const d = await need()
  const r = await d.query(`SELECT * FROM ape_pm_emails WHERE id = $1 AND status IN ('sent', 'failed')`, [id])
  if (!r[0]) throw new MailError(404, 'not_found')
  const c = openContent(r[0].sealed)
  return { id: r[0].id, ref: r[0].booking_ref, status: r[0].status, at: new Date(r[0].sent_at || r[0].updated_at).toISOString(), by: r[0].sent_by || r[0].updated_by, subject: c.subject, to: c.to || '', body: c.body }
}

const retain = (p: PatientInfo) => retainUntil(p.appointmentAt ? new Date(p.appointmentAt) : new Date(), p.dob).toISOString().slice(0, 10)

/** Save the draft for this patient (one draft per booking; the editor saves as she goes). */
export async function saveDraft(by: string, ref: string, subject: unknown, body: unknown): Promise<Draft> {
  const d = await need()
  const p = await patient(ref)
  const c: Content = { subject: cleanSubject(subject), body: cleanBody(body) }
  const cur = await d.query(`SELECT id FROM ape_pm_emails WHERE booking_ref = $1 AND status = 'draft' ORDER BY updated_at DESC LIMIT 1`, [p.ref])
  const r = cur[0]
    ? await d.query(`UPDATE ape_pm_emails SET sealed = $2, updated_at = now(), updated_by = $3 WHERE id = $1 RETURNING *`, [cur[0].id, sealContent(c), by])
    : await d.query(`INSERT INTO ape_pm_emails (booking_ref, status, sealed, created_by, updated_by, retain_until) VALUES ($1, 'draft', $2, $3, $3, $4) RETURNING *`, [p.ref, sealContent(c), by, retain(p)])
  // one line per person and patient in 10 minutes, as "edited" is for plans
  const recent = await d.query(`SELECT 1 FROM ape_plan_log WHERE action = 'patient email draft saved' AND by_email = $1 AND booking_ref = $2 AND at > now() - interval '10 minutes' LIMIT 1`, [by, p.ref])
  if (!recent.length) await plans.logPlan({ by, action: 'patient email draft saved', ref: p.ref })
  return { id: r[0].id, subject: c.subject, body: c.body, updatedAt: new Date(r[0].updated_at).toISOString(), updatedBy: by }
}
export async function discardDraft(by: string, ref: string): Promise<void> {
  const d = await need()
  const r = await d.query(`DELETE FROM ape_pm_emails WHERE booking_ref = $1 AND status = 'draft' RETURNING id`, [str(ref).toUpperCase()])
  if (r.length) await plans.logPlan({ by, action: 'patient email draft deleted', ref: str(ref).toUpperCase() })
}

export type SendResult = { ok: boolean; to: string; at: string; error: string; planLink?: boolean }

/** A test to the signed-in person: "TEST:" in the subject, the patient's merge fields, nothing to the patient. */
export async function sendTest(u: { email: string }, ref: string, subject: unknown, body: unknown): Promise<SendResult> {
  if (!emailConfigured()) throw new MailError(503, 'no_email')
  const p = await patient(ref)
  check(subject, body)
  const m = await mergeFor(p)
  const msg = buildEmail({ origin: siteOrigin(DEFAULTS.siteUrl), subject: String(subject ?? ''), body: String(body ?? ''), merge: { ...m, planLink: String(body).includes(PLAN_LINK) ? `${siteOrigin(DEFAULTS.siteUrl)}/plan/(the patient's secure link goes here)/` : '' }, test: true })
  const r = await deliver('patient-email', { to: [u.email], ...msg }, { ref: p.ref, test: true })
  return { ok: r.ok, to: u.email, at: new Date().toISOString(), error: r.ok ? '' : 'The test could not be sent. Please try again in a minute.' }
}

function check(subject: unknown, body: unknown) {
  if (!cleanSubject(subject)) throw new MailError(400, 'subject', 'Please add a subject.')
  if (!bodyText(cleanBody(body)).replace(/\{[a-z_]+\}/g, '').trim()) throw new MailError(400, 'body', 'Please write the message.')
  const problems = wordingProblems(String(subject ?? ''), String(body ?? ''))
  if (problems.length) throw new MailError(400, 'wording', phraseMessage(problems))
}

/**
 * Send to the patient: the address on the booking, after she confirmed it on screen (expectTo). One email, to that one
 * address, through the same service and from address as the welcome emails; replies go to the APE inbox. Sent or not,
 * a copy is kept (encrypted); if it failed, the draft stays.
 * {plan_link}: a new secure link to their newest finalised plan is made when the email goes (links are kept only as
 * a hash, so an earlier one cannot be sent again), and any earlier link to that plan stops working, as with Send again.
 */
export async function send(u: plans.PlanUser, ref: string, subject: unknown, body: unknown, expectTo: string): Promise<SendResult> {
  if (!emailConfigured()) throw new MailError(503, 'no_email')
  const d = await need()
  const p = await patient(ref)
  if (p.email.toLowerCase() !== str(expectTo).toLowerCase()) throw new MailError(409, 'address_changed')
  check(subject, body)
  const m = await mergeFor(p)
  const origin = siteOrigin(DEFAULTS.siteUrl)
  let planLink = ''
  let plan: { planNo: number; id: number; version: number } | null = null
  if (String(body).includes(PLAN_LINK)) {
    plan = await planFor(p)
    if (!plan) throw new MailError(409, 'no_plan', 'This patient has no finalised treatment plan, so there is no plan link to send. Take the plan link out of the message.')
    const s = await plans.readSettings()
    await plans.revokeLinks(u, plan.planNo)
    const l = await plans.issueLink(u, plan.id, s.linkDays)
    planLink = `${origin}/plan/${l.token}/`
  }
  const msg = buildEmail({ origin, subject: String(subject ?? ''), body: String(body ?? ''), merge: { ...m, planLink } })
  const live = await liveRecipients()
  const r = await deliver('patient-email', { to: [p.email], reply_to: live.apeInbox, ...msg }, { ref: p.ref })
  // the copy kept: the subject and body as sent, with the plan link taken out (it is a key to the plan)
  const kept: Content = { subject: msg.subject, body: fill(cleanBody(body), { ...m, planLink: planLink ? '[secure treatment plan link]' : '' }, { html: true }), to: p.email }
  if (r.ok) {
    const cur = await d.query(`SELECT id FROM ape_pm_emails WHERE booking_ref = $1 AND status = 'draft' ORDER BY updated_at DESC LIMIT 1`, [p.ref])
    if (cur[0]) await d.query(`UPDATE ape_pm_emails SET status = 'sent', sealed = $2, sent_at = now(), sent_by = $3, provider_id = $4, updated_at = now(), updated_by = $3 WHERE id = $1`, [cur[0].id, sealContent(kept), u.email, r.id])
    else await d.query(`INSERT INTO ape_pm_emails (booking_ref, status, sealed, created_by, updated_by, sent_at, sent_by, provider_id, retain_until) VALUES ($1, 'sent', $2, $3, $3, now(), $3, $4, $5)`, [p.ref, sealContent(kept), u.email, r.id, retain(p)])
  } else {
    await saveDraft(u.email, p.ref, subject, body)
    await d.query(`INSERT INTO ape_pm_emails (booking_ref, status, sealed, created_by, updated_by, sent_by, retain_until) VALUES ($1, 'failed', $2, $3, $3, $3, $4)`, [p.ref, sealContent(kept), u.email, retain(p)])
  }
  await plans.logPlan({ by: u.email, action: r.ok ? 'patient email sent' : 'patient email failed', ref: p.ref, note: planLink ? 'with a secure treatment plan link' : '' })
  if (plan && r.ok) {
    await plans.recordSend({ planId: plan.id, by: u.email, to: p.email, method: 'link', version: plan.version, ok: true, id: r.id, error: '' })
    await plans.logPlan({ by: u.email, action: 'sent', planNo: plan.planNo, version: plan.version, ref: p.ref, note: 'secure link, in an email written in the dashboard' })
  }
  return { ok: r.ok, to: p.email, at: new Date().toISOString(), error: r.ok ? '' : 'The email could not be sent. Your message is still here as a draft. Please try again in a minute.', planLink: !!planLink }
}

// ---------------------------------------------------------------- saved messages

export type Message = { id: number; name: string; subject: string; body: string; updatedAt: string; updatedBy: string }
const msgRow = (x: Record<string, any>): Message => ({ id: x.id, name: x.name, subject: x.subject, body: x.body, updatedAt: new Date(x.updated_at).toISOString(), updatedBy: x.updated_by })

/** The saved messages. The first time, the two starters (a greeting and the sign-off only). */
export async function listMessages(): Promise<Message[]> {
  const d = await need()
  const first = await d.query(`INSERT INTO ape_meta (key, value) VALUES ('patient-email:starters', $1) ON CONFLICT DO NOTHING RETURNING key`, [new Date().toISOString()])
  if (first.length) {
    let n = 0
    for (const s of STARTERS) await d.query(`INSERT INTO ape_pm_messages (name, subject, body, sort, created_by, updated_by) VALUES ($1, $2, $3, $4, 'GYA (starter)', 'GYA (starter)')`, [s.name, s.subject, s.body, n++])
  }
  return (await d.query(`SELECT * FROM ape_pm_messages WHERE deleted_at IS NULL ORDER BY sort, lower(name)`)).map(msgRow)
}
/**
 * Save wording to reuse. Never a patient's details: if it is saved from a patient's email, their name and address are
 * refused (use {first_name}). The same wording checks as a send.
 */
export async function saveMessage(by: string, raw: { id?: number; name?: unknown; subject?: unknown; body?: unknown; ref?: string }): Promise<Message> {
  const d = await need()
  const name = str(raw.name).replace(/\s+/g, ' ').replace(/\s*[\u2013\u2014]\s*/g, ', ').slice(0, 80)
  if (!name) throw new MailError(400, 'name', 'Please give the saved message a name.')
  const subject = cleanSubject(raw.subject)
  const body = cleanBody(raw.body)
  if (raw.ref) {
    const p = await patient(raw.ref).catch(() => null)
    if (p) {
      const text = `${name}\n${subject}\n${bodyText(body)}`.toLowerCase()
      const hits = [p.email, p.firstName, p.lastName].map((x) => x.toLowerCase()).filter((x) => x.length >= 2)
        .filter((x) => new RegExp(`(^|[^a-z])${x.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}($|[^a-z])`).test(text))
      if (hits.length) throw new MailError(400, 'patient_details', 'A saved message can\'t include this patient\'s name or email address. Use {first_name} instead, then save it.')
    }
  }
  const problems = wordingProblems(subject, body)
  if (problems.length) throw new MailError(400, 'wording', phraseMessage(problems))
  const r = raw.id
    ? await d.query(`UPDATE ape_pm_messages SET name = $2, subject = $3, body = $4, updated_at = now(), updated_by = $5 WHERE id = $1 AND deleted_at IS NULL RETURNING *`, [raw.id, name, subject, body, by])
    : await d.query(`INSERT INTO ape_pm_messages (name, subject, body, sort, created_by, updated_by) VALUES ($1, $2, $3, (SELECT coalesce(max(sort), 0) + 1 FROM ape_pm_messages), $4, $4) RETURNING *`, [name, subject, body, by])
  if (!r[0]) throw new MailError(404, 'not_found')
  await plans.logPlan({ by, action: raw.id ? 'saved message edited' : 'saved message created', note: `"${name}"` })
  return msgRow(r[0])
}
export async function deleteMessage(by: string, id: number): Promise<void> {
  const d = await need()
  const r = await d.query(`UPDATE ape_pm_messages SET deleted_at = now(), updated_by = $2 WHERE id = $1 AND deleted_at IS NULL RETURNING name`, [id, by])
  if (!r[0]) throw new MailError(404, 'not_found')
  await plans.logPlan({ by, action: 'saved message deleted', note: `"${r[0].name}"` })
}

/** Is everything there to send? (The key for the copies, and email.) */
export function readiness(): { key: boolean; email: boolean } {
  return { key: !!planKey(), email: emailConfigured() }
}
