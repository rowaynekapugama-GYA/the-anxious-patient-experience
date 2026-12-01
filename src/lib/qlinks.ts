/**
 * v1.21.0: more ways for a patient to reach their private questionnaire link, for Lorna's text reminders.
 *
 * 1. /questionnaire/ (one link for everyone, for Core Practice text templates). The patient enters the email they
 *    booked with and their date of birth. If those match an upcoming booking whose questionnaire is not yet sent back,
 *    their private link is EMAILED to that address. The page always shows the same message, whether or not anything
 *    matched, and never shows the questionnaire, answers, a name or an appointment. Limited by IP and by email.
 * 2. Copy questionnaire link (Bookings, for a one-off personal text): a short link, /q/ABCD234567, for one patient.
 *
 * Both make an EXTRA link for the booking's questionnaire (ape_q_links), so the link in the welcome email keeps working.
 * Every link works until the questionnaire is sent back, or 7 days after the appointment, like the emailed one.
 * Saved answers are kept: they belong to the questionnaire, not to a link. Only hashes of links are stored; a short
 * code keeps its full link sealed with QUESTIONNAIRE_ENCRYPTION_KEY, so only the server can open it.
 */
import crypto from 'node:crypto'
import type { Payload } from 'payload'
import { newToken, hashToken, seal, unseal, encryptionReady, type Sealed } from './crypto'
import { siteOrigin } from './email'
import { deliver, allow } from './mailer'
import { DEFAULTS } from '@/site.config'
import * as core from '@/booking/core'
import { FORM_ID } from './ape-questionnaire'
import { shell, paragraphs, button, small, patientFooter } from '@/email/layout'

const TZ = 'Australia/Sydney'
const LINK_GRACE_DAYS = 7
/** The short code's letters: no 0, 1, I or O, so it is easy to read in a text. 10 of them is about 50 bits. */
const SHORT_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ'
export const SHORT_LENGTH = 10
export const SHORT_RE = new RegExp(`^[${SHORT_ALPHABET}]{${SHORT_LENGTH}}$`)
/** Requests on /questionnaire/: at most this many per IP, and per email address, in the window. */
export const REQUEST_LIMIT = 5
export const REQUEST_WINDOW_MIN = 15

const origin = () => siteOrigin(DEFAULTS.siteUrl)
export const shortUrl = (code: string) => `${origin()}/q/${code}`
export const fullUrl = (token: string) => `${origin()}/questionnaire/${token}`

export function newShortCode(): string {
  let s = ''
  for (let i = 0; i < SHORT_LENGTH; i++) s += SHORT_ALPHABET[crypto.randomInt(SHORT_ALPHABET.length)]
  return s
}
/** Upper case, without spaces or dashes (a code typed from a text message). */
export const cleanShort = (v: unknown) => String(v ?? '').toUpperCase().replace(/[\s-]+/g, '')

/** A one-way, keyed hash for counting repeats in the logs (never the email or date of birth itself). */
export const logHash = (v: string) => crypto.createHmac('sha256', String(process.env.PAYLOAD_SECRET || 'ape')).update(v.toLowerCase()).digest('hex').slice(0, 12)

type Booking = { ref: string; name: string; first_name: string; email: string; slot_start: string | Date; status: string }

/** The booking's questionnaire row, made (or its dates brought up to date) if needed. Saved answers are never touched. */
async function questionnaireFor(payload: Payload, b: Booking): Promise<Record<string, any>> {
  const start = new Date(b.slot_start)
  const expires = new Date(start.getTime() + LINK_GRACE_DAYS * 86400000)
  const found = await payload.find({ collection: 'questionnaires', where: { and: [{ bookingRef: { equals: b.ref } }, { test: { not_equals: true } }] }, limit: 1, overrideAccess: true, depth: 0 })
  const row = found.docs[0] as Record<string, any> | undefined
  if (row) {
    // a booking moved to a later time keeps its questionnaire: the dates follow the booking
    if (row.status !== 'submitted' && new Date(row.expiresAt).getTime() !== expires.getTime()) {
      return await payload.update({ collection: 'questionnaires', id: row.id, overrideAccess: true, data: { appointmentAt: start.toISOString(), expiresAt: expires.toISOString(), status: 'sent' } }) as Record<string, any>
    }
    return row
  }
  // No welcome email yet: a row of its own. Its main token is never sent anywhere (the welcome email replaces it).
  return await payload.create({
    collection: 'questionnaires', overrideAccess: true,
    data: { bookingRef: b.ref, patientName: b.name, appointmentAt: start.toISOString(), tokenHash: hashToken(newToken()), expiresAt: expires.toISOString(), status: 'sent', sentAt: new Date().toISOString(), sentCount: 0, form: FORM_ID },
  }) as Record<string, any>
}

/** An extra private link for this questionnaire, optionally with a short code. Returns the token and the code. */
async function extraLink(d: core.Db, row: Record<string, any>, kind: 'copy' | 'request', by: string, short: boolean): Promise<{ token: string; code: string | null }> {
  const token = newToken()
  for (let attempt = 0; attempt < 5; attempt++) {
    const code = short ? newShortCode() : null
    try {
      await d.query(`INSERT INTO ape_q_links (questionnaire_id, booking_ref, token_hash, short_hash, sealed_token, kind, expires_at, created_by) VALUES ($1, $2, $3, $4, $5, $6, $7::timestamptz, $8)`,
        [String(row.id), String(row.bookingRef), hashToken(token), code ? hashToken(code) : null, code ? JSON.stringify(seal(token)) : null, kind, new Date(row.expiresAt).toISOString(), by])
      return { token, code }
    } catch (err) {
      if (!(short && /unique|duplicate/i.test((err as Error).message))) throw err
    }
  }
  throw new Error('could not make a short code')
}

/** For lookupToken: an extra link's questionnaire, or null. The link's own expiry applies. */
export async function extraLinkRow(payload: Payload, token: string): Promise<{ row: Record<string, any>; expiresAt: string } | null> {
  const d = core.db()
  if (!d) return null
  await core.ensureSchema(d, core.loadConfig())
  const r = await d.query<{ questionnaire_id: string; expires_at: string }>(`SELECT questionnaire_id, expires_at FROM ape_q_links WHERE token_hash = $1`, [hashToken(token)]).catch(() => [])
  if (!r[0]) return null
  const row = await payload.findByID({ collection: 'questionnaires', id: r[0].questionnaire_id, overrideAccess: true, depth: 0 }).catch(() => null) as Record<string, any> | null
  if (!row || row.test) return null
  return { row, expiresAt: new Date(r[0].expires_at).toISOString() }
}

/** /q/CODE: the full private link the code stands for, or null (wrong, expired, or the key is not set). */
export async function resolveShort(code: string): Promise<string | null> {
  const c = cleanShort(code)
  if (!SHORT_RE.test(c) || !encryptionReady()) return null
  const d = core.db()
  if (!d) return null
  await core.ensureSchema(d, core.loadConfig())
  const r = await d.query<{ sealed_token: string; expires_at: string }>(`SELECT sealed_token, expires_at FROM ape_q_links WHERE short_hash = $1`, [hashToken(c)]).catch(() => [])
  if (!r[0]?.sealed_token) return null
  try {
    return unseal(JSON.parse(r[0].sealed_token) as Sealed)
  } catch {
    return null
  }
}

// ---------------------------------------------------------------- Copy questionnaire link (Bookings)

export type CopyResult =
  | { ok: true; url: string; fullUrl: string; expiresAt: string }
  | { ok: false; reason: 'off' | 'not_found' | 'cancelled' | 'past' | 'submitted' | 'no_permission' }

/**
 * A short private link for one patient, to paste into a text. Only for people with "Can view patient questionnaires"
 * (the link opens the patient's saved answers). Each copy is a new link, recorded with who made it and when (the
 * link itself is never recorded). The emailed link keeps working.
 */
export async function copyLink(payload: Payload, ref: string, user: { id: string | number; email: string; name?: string; canViewQuestionnaires?: boolean }): Promise<CopyResult> {
  if (!user.canViewQuestionnaires) return { ok: false, reason: 'no_permission' }
  const { packSwitches, log } = await import('./questionnaire')
  if (!(await packSwitches(payload)).online) return { ok: false, reason: 'off' }
  const d = core.db()
  if (!d) return { ok: false, reason: 'not_found' }
  await core.ensureSchema(d, core.loadConfig())
  const r = await d.query<Booking>(`SELECT ref, name, first_name, email, slot_start, status FROM ape_bookings WHERE ref = $1`, [ref])
  const b = r[0]
  if (!b) return { ok: false, reason: 'not_found' }
  if (b.status === 'cancelled') return { ok: false, reason: 'cancelled' }
  if (new Date(b.slot_start).getTime() + LINK_GRACE_DAYS * 86400000 < Date.now()) return { ok: false, reason: 'past' }
  const row = await questionnaireFor(payload, b)
  if (row.status === 'submitted') return { ok: false, reason: 'submitted' }
  const { token, code } = await extraLink(d, row, 'copy', String(user.email), true)
  await log(payload, { userEmail: String(user.email), userId: user.id, action: 'resent', bookingRef: b.ref, questionnaire: row.id, note: 'Copy questionnaire link (a new short link)' })
  return { ok: true, url: shortUrl(code!), fullUrl: fullUrl(token), expiresAt: new Date(row.expiresAt).toISOString() }
}

// ---------------------------------------------------------------- /questionnaire/ (one link for everyone)

/** The page's one answer, whatever happened. NEW COPY for Lorna to approve. */
export const REQUEST_DONE = "Thanks. If those details match a booking, we've emailed your link. Please check your inbox and junk folder."
export const REQUEST_BUSY = 'Please try again in a few minutes.'
/** The page's heading and line. NEW COPY for Lorna to approve. */
export const REQUEST_HEADING = 'Your pre-appointment questionnaire'
export const REQUEST_LEAD = "Enter the email address you booked with and your date of birth, and we'll send your private questionnaire link straight to your inbox."
/** The email it sends. NEW COPY for Lorna to approve. */
export const LINK_EMAIL = {
  subject: 'Your APE questionnaire link',
  heading: 'Your questionnaire link',
  main: "Hi {first},\n\nHere's your private link to the questionnaire for your appointment on {date}.",
  after: 'The link works until {expiry}. You can save your answers and come back to finish them later.',
  ignore: "If you didn't ask for this link, you can ignore this email. Your answers stay private either way.",
  button: 'Open my questionnaire',
}

export type RequestOutcome = 'sent' | 'no_match' | 'submitted' | 'off' | 'limited' | 'failed'

/** Finds the booking and emails its link. The page shows the same message whatever this returns (except 'limited'). */
/** The limits for /questionnaire/: 5 tries per IP and per email address in 15 minutes (counted in the database). */
export async function withinLimits(ip: string, email: string): Promise<boolean> {
  const ipOk = await allow(`qreq-ip:${ip}`, REQUEST_LIMIT, REQUEST_WINDOW_MIN)
  const emailOk = await allow(`qreq-email:${email.trim().toLowerCase()}`, REQUEST_LIMIT, REQUEST_WINDOW_MIN)
  return ipOk && emailOk
}

export async function requestLink(payload: Payload, input: { email: string; dob: string; ip: string }, o: { limitsChecked?: boolean } = {}): Promise<RequestOutcome> {
  const email = input.email.trim().toLowerCase()
  // limited first, so trying many emails or dates of birth from one place soon stops
  if (!o.limitsChecked && !(await withinLimits(input.ip, email))) return 'limited'
  const { packSwitches, place } = await import('./questionnaire')
  if (!(await packSwitches(payload)).online) return 'off'
  const d = core.db()
  if (!d) return 'failed'
  await core.ensureSchema(d, core.loadConfig())
  // an upcoming booking that is going ahead (not cancelled, not an unpaid hold), with this email and date of birth
  const r = await d.query<Booking>(
    `SELECT ref, name, first_name, email, slot_start, status FROM ape_bookings
      WHERE lower(email) = $1 AND dob = $2::date AND status <> 'cancelled' AND slot_start > now()
        AND NOT (status = 'requested' AND hold_until IS NOT NULL AND deposit_status = 'unpaid')
      ORDER BY slot_start LIMIT 1`, [email, input.dob]).catch(() => [])
  const b = r[0]
  if (!b) return 'no_match'
  const row = await questionnaireFor(payload, b)
  if (row.status === 'submitted') return 'submitted'
  const { token } = await extraLink(d, row, 'request', 'patient (questionnaire page)', false)
  const where = await place(payload)
  const m = linkEmail({ first: b.first_name || String(b.name || '').split(' ')[0] || 'there', slotStart: new Date(b.slot_start), expiresAt: new Date(row.expiresAt), url: fullUrl(token), where })
  const sent = await deliver('questionnaire-link', { to: [b.email], reply_to: where.apeEmail, subject: m.subject, text: m.text, html: m.html }, { ref: b.ref })
  return sent.ok ? 'sent' : 'failed'
}

/** The email with the private link: the appointment date and the link, nothing else (no health details). */
export function linkEmail(o: { first: string; slotStart: Date; expiresAt: Date; url: string; where: { clinic: string; address: string; apeEmail: string; phone: string }; test?: boolean }): { subject: string; text: string; html: string } {
  const date = `${core.fmtDay(o.slotStart, TZ, true)} at ${core.fmtTime(o.slotStart, TZ)}`
  const expiry = core.fmtDay(o.expiresAt, TZ, true)
  const main = LINK_EMAIL.main.replace('{first}', o.first).replace('{date}', date)
  const after = LINK_EMAIL.after.replace('{expiry}', expiry)
  const subject = `${o.test ? '[TEST] ' : ''}${LINK_EMAIL.subject}`
  const location = [o.where.clinic, o.where.address].filter(Boolean).join(', ')
  const r = shell({
    origin: origin(), variant: 'patient', subject, heading: LINK_EMAIL.heading,
    preheader: `Your private questionnaire link for ${date}.`,
    sections: [paragraphs(main), button(LINK_EMAIL.button, o.url), paragraphs(after), small(LINK_EMAIL.ignore)],
    footer: patientFooter({ clinicLine: location, email: o.where.apeEmail, phone: o.where.phone }),
  })
  const text = `${main}\n\n${o.url}\n\n${after}\n\n${LINK_EMAIL.ignore}\n\nThe Anxious Patient Experience™\n${location}\n${o.where.apeEmail} | ${o.where.phone}`
  return { subject, text, html: r.html }
}
