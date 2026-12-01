/**
 * The booking emails (v1.8.3): built from the saved booking, so they can be sent again at any time (a retry a minute
 * after a failure, or Resend in the dashboard), and every attempt is logged (src/lib/mailer.ts).
 *
 *   to the team     "New booking request APE-XXXXXX, <time>"  Reply-To: the patient
 *   to the patient  "We have received your booking request"  Reply-To: the APE inbox
 *   to GYA          a delivery check: reference, time and which emails went out. No patient details.
 *
 * A booking's email_patient and email_team columns say how it went: sent, retry (failed once, tried again after a
 * minute) or failed (failed twice: the amber "Email not sent" flag in Bookings).
 */
import * as core from '@/booking/core'
import * as deposit from '@/booking/deposit'
import { deliver, type Kind, type Result } from '@/lib/mailer'
import { liveRecipients, type Live } from '@/lib/recipients'
import { paypalConfigured, METHOD_LABEL } from '@/lib/paypal'
import { siteOrigin } from '@/lib/email'
import { DEFAULTS } from '@/site.config'
import { fullName, fmtDob, ageOn, sydneyToday } from './patient'
import { policyReminder } from './terms'
import * as tpl from '@/email/patient'
import { shell, panel as box, paragraphs, note, button, status, subhead, steps, deliveries, small, TEAM_FOOTER, GYA_FOOTER } from '@/email/layout'
import { sourceLabel } from './source'
import { ageRule, GUARDIAN_REQUIRED_UNDER } from './age'

const { TM } = core
export const RETRY_SECONDS = 60

export type BookingRow = {
  ref: string; slot_start: string | Date; name: string; email: string; phone: string; notes: string
  price: number | string; special: boolean; status: string; created_at: string | Date; deposit_status?: string
  email_patient?: string; email_team?: string
  deposit_amount?: string | number | null; deposit_paid_at?: string | Date | null; deposit_method?: string; paypal_capture_id?: string | null
  // v1.10.0 (blank or null on bookings made before v1.10.0)
  first_name?: string; last_name?: string; dob?: string | Date | null
  guardian_name?: string | null
  terms_version?: string; terms_consent_at?: string | Date | null; terms_read_at?: string | Date | null
  source?: string
  /** v1.21.0: who added a phone booking in the dashboard */
  added_by?: string; deposit_note?: string
}

/** "YYYY-MM-DD" from a date column (pg gives a Date at local midnight) or a string. */
export function dobIso(v: unknown): string | null {
  if (!v) return null
  if (v instanceof Date) return `${v.getFullYear()}-${String(v.getMonth() + 1).padStart(2, '0')}-${String(v.getDate()).padStart(2, '0')}`
  const m = /^(\d{4}-\d{2}-\d{2})/.exec(String(v))
  return m ? m[1] : null
}
/** The patient's name: first and last since v1.10.0, the single name before that. */
export const nameOf = (b: Pick<BookingRow, 'name' | 'first_name' | 'last_name'>) => (b.first_name ? fullName(b.first_name, b.last_name || '') : b.name)
export const firstOf = (b: Pick<BookingRow, 'name' | 'first_name'>) => (b.first_name || String(b.name || '').split(' ')[0] || 'there')
export const termsUrl = () => `${siteOrigin(DEFAULTS.siteUrl)}/book-now/terms/`

function facts(cfg: core.Cfg, b: BookingRow) {
  const tz = cfg.booking.timeZone
  const start = new Date(b.slot_start)
  const price = Number(b.price)
  return {
    start,
    when: `${core.fmtDateTime(start, tz, true)} (Sydney time)`,
    short: core.fmtDateTime(start, tz, false),
    submitted: `${core.fmtDateTime(new Date(b.created_at), tz, true)} (Sydney time), ${new Date(b.created_at).toISOString()}`,
    clinicLine: `${cfg.clinic.name}, ${cfg.clinic.street}, ${cfg.clinic.suburb}`,
    fee: b.special
      ? `${core.money(price)} opening special (normally ${core.money(cfg.pricing.appointment)}). Health fund rebates available.`
      : `${core.money(price)}. Health fund rebates available.`,
  }
}

export function teamEmail(cfg: core.Cfg, b: BookingRow, live: Pick<Live, 'team' | 'bcc'>, o: { test?: boolean } = {}): core.Email {
  if (String(b.source || '') === 'phone') return phoneTeamEmail(cfg, b, live, o)
  const f = facts(cfg, b)
  const paypal = paypalConfigured()
  const depositAmt = cfg.pricing.deposit
  const dob = dobIso(b.dob)
  const tz = cfg.booking.timeZone
  const tick = (v: unknown) => (v ? `${core.fmtDateTime(new Date(v as string), tz, true)} (Sydney time)` : '')
  // v1.12.0: with pay to book, this email goes once the deposit is paid, so it says so
  const paid = deposit.isPaid(String(b.deposit_status || 'unpaid'))
  const how = (METHOD_LABEL as Record<string, string>)[String(b.deposit_method || '')] || ''
  const paidLine = `${core.money(Number(b.deposit_amount) || depositAmt)}: paid online${how ? ` (${how})` : ''}${b.deposit_paid_at ? `, ${tick(b.deposit_paid_at)}` : ''}${b.paypal_capture_id ? `. PayPal transaction ${b.paypal_capture_id}` : ''}`
  // v1.17.0: the same rows as before, in three groups so the email reads at a glance
  const appt: [string, string][] = [
    ['Reference', b.ref],
    ['Requested time', f.when],
    ['Appointment', `${TM}: New Patient Appointment (70 minutes)`],
    ['Fee', f.fee],
    ['Deposit', paid ? paidLine : paypal ? `${core.money(depositAmt)}: not paid yet. The patient pays through PayPal on the website; you will get a "Deposit received" email and the dashboard ticks itself.` : `${core.money(depositAmt)}: no online payment set up yet, send deposit details with the confirmation`],
    ['Location', f.clinicLine],
  ]
  const person: [string, string][] = [
    ...(b.first_name ? [['First name', b.first_name], ['Last name', b.last_name || '']] as [string, string][] : [['Name', b.name]] as [string, string][]),
    ['Date of birth', dob ? `${fmtDob(dob)} (age ${ageOn(dob, sydneyToday())})` : 'Not given'],
    ['Age at appointment', dob ? String(ageRule(dob, new Date(b.slot_start)).age) : 'Not given'],
    ...(b.guardian_name ? [['Parent or guardian', b.guardian_name]] as [string, string][] : []),
    ['Email', b.email],
    ['Phone', b.phone || 'Not provided'],
    ['Note from patient', b.notes || 'None'],
  ]
  const record: [string, string][] = [
    ['Deposit policy', b.terms_consent_at ? `Agreed ${tick(b.terms_consent_at)}${b.terms_version ? `, version ${b.terms_version}` : ''}` : 'Read and accepted'],
    ['Where they came from', sourceLabel(b.source)],
    ['Collection notice', 'Agreed'],
    ['Submitted', f.submitted],
  ]
  const rows = [...appt, ...person, ...record]
  const nextStep = 'Next step: block this time in Core Practice, reply to the patient to confirm and send the new patient information pack, then mark it confirmed under Bookings in the website dashboard (/admin).'
  const intro = `${o.test ? 'TEST EMAIL with sample details, no booking was made. ' : ''}New booking request for ${TM}.${paid ? ' The deposit has been paid online.' : ''} This time is held on the website but not yet confirmed.`
  const heading = `${o.test ? '[TEST] ' : ''}New booking request ${b.ref}`
  return {
    to: live.team.list,
    ...(live.bcc.length && !o.test ? { bcc: live.bcc } : {}),
    reply_to: b.email,
    subject: `${o.test ? '[TEST] ' : ''}New booking request ${b.ref}, ${f.short}${b.special ? ' [opening special]' : ''}`,
    text: `${intro}\n\n` + rows.map(([k, v]) => `${k}: ${v}`).join('\n') + `\n\n${nextStep}\nReplying to this email replies to the patient.`,
    // v1.17.0: laid out for a quick read (status, grouped details, numbered next steps, a button to the booking).
    // The wording and the text version are unchanged.
    html: shell({
      origin: emailOrigin(), variant: 'team', subject: heading, footer: TEAM_FOOTER,
      preheader: `${nameOf(b)}, ${f.short}. ${paid ? 'Deposit paid. ' : ''}Not yet confirmed.`,
      eyebrow: `${o.test ? 'Test: ' : ''}New booking request ${b.ref}`,
      heading: `${nameOf(b)}, ${f.short}`,
      sections: [
        ...(o.test ? [status('test', 'TEST EMAIL with sample details', 'No booking was made.')] : []),
        paid ? status('ok', 'Deposit paid online', 'This time is held on the website but not yet confirmed.') : status('info', 'Deposit not paid yet', 'This time is held on the website but not yet confirmed.'),
        subhead('Appointment'), box(appt),
        subhead('Patient'), box(person),
        subhead('Next steps'),
        steps(['Block this time in Core Practice.', 'Reply to the patient to confirm and send the new patient information pack.', 'Mark it confirmed under Bookings in the website dashboard.']),
        button(o.test ? 'Open Bookings' : 'Open this booking', o.test ? `${emailOrigin()}/admin/bookings` : bookingLink(b.ref)),
        small('Replying to this email replies to the patient.'),
        subhead('Records'), box(record),
      ],
    }).html,
  }
}

/**
 * v1.21.0: the team email for a booking added in the dashboard (a phone booking). The same details, marked "added by
 * the team", already confirmed, with who added it. Nothing to block or confirm: the team has done that.
 */
function phoneTeamEmail(cfg: core.Cfg, b: BookingRow, live: Pick<Live, 'team' | 'bcc'>, o: { test?: boolean } = {}): core.Email {
  const f = facts(cfg, b)
  const dob = dobIso(b.dob)
  const ds = String(b.deposit_status || 'unpaid')
  const depositLine = ds === 'manual' ? `${core.money(Number(b.deposit_amount) || cfg.pricing.deposit)}: taken in practice`
    : ds === 'waived' ? 'No deposit for this booking' : `${core.money(cfg.pricing.deposit)}: not paid yet`
  const noteText = String(b.deposit_note || '').trim()
  const addedBy = String(b.added_by || '').replace(/\s*<[^>]*>\s*$/, '').trim() || String(b.added_by || '').replace(/[<>]/g, '')
  const appt: [string, string][] = [
    ['Reference', b.ref],
    ['Appointment', f.when],
    ['Booked', `${TM}: New Patient Appointment (70 minutes)`],
    ['Fee', f.fee],
    // the note says what was chosen and by whom ("Taken in practice: EFTPOS (marked by ...)"), so it is shown as it is
    ['Deposit', ds === 'manual' || ds === 'waived' ? (noteText || depositLine) : `${depositLine}${noteText ? ` (${noteText})` : ''}`],
    ['Location', f.clinicLine],
  ]
  const person: [string, string][] = [
    ['First name', b.first_name || b.name], ['Last name', b.last_name || ''],
    ['Date of birth', dob ? `${fmtDob(dob)} (age ${ageOn(dob, sydneyToday())})` : 'Not given'],
    ['Age at appointment', dob ? String(ageRule(dob, new Date(b.slot_start)).age) : 'Not given'],
    ...(b.guardian_name ? [['Parent or guardian', b.guardian_name]] as [string, string][] : []),
    ['Email', b.email],
    ['Phone', b.phone || 'Not provided'],
    ['Note', b.notes || 'None'],
  ]
  const record: [string, string][] = [
    ['Added by', addedBy || 'the team'],
    ['Terms', 'Not accepted online (booked by phone)'],
    ['Where they came from', 'Added by the team (phone)'],
    ['Added', f.submitted],
  ]
  const rows = [...appt, ...person, ...record]
  const intro = `${o.test ? 'TEST EMAIL with sample details, no booking was made. ' : ''}Booking added by the team (phone) for ${TM}. It is confirmed, and the time is blocked on the website.`
  const heading = `${o.test ? '[TEST] ' : ''}Booking added by the team ${b.ref}`
  return {
    to: live.team.list,
    ...(live.bcc.length && !o.test ? { bcc: live.bcc } : {}),
    reply_to: b.email,
    subject: `${o.test ? '[TEST] ' : ''}Booking added by the team ${b.ref}, ${f.short}${b.special ? ' [opening special]' : ''}`,
    text: `${intro}\n\n` + rows.map(([k, v]) => `${k}: ${v}`).join('\n') + '\n\nReplying to this email replies to the patient.',
    html: shell({
      origin: emailOrigin(), variant: 'team', subject: heading, footer: TEAM_FOOTER,
      preheader: `${nameOf(b)}, ${f.short}. Added by the team, confirmed.`,
      eyebrow: `${o.test ? 'Test: ' : ''}Booking added by the team ${b.ref}`,
      heading: `${nameOf(b)}, ${f.short}`,
      sections: [
        ...(o.test ? [status('test', 'TEST EMAIL with sample details', 'No booking was made.')] : []),
        status('ok', 'Added by the team (phone), confirmed', 'The time is blocked on the website.'),
        subhead('Appointment'), box(appt),
        subhead('Patient'), box(person),
        button(o.test ? 'Open Bookings' : 'Open this booking', o.test ? `${emailOrigin()}/admin/bookings` : bookingLink(b.ref)),
        small('Replying to this email replies to the patient.'),
        subhead('Records'), box(record),
      ],
    }).html,
  }
}

/** v1.13.0: one line for patients under 18 at the appointment (content/booking.json under18GuardianLine, default on). NEW COPY for Lorna. */
export const UNDER_18_LINE = 'As you\'re under 18, please bring your parent or guardian to your first visit.'
export function under18(cfg: core.Cfg, b: Pick<BookingRow, 'dob' | 'slot_start'>): boolean {
  if (cfg.booking.under18GuardianLine === false) return false
  const dob = dobIso(b.dob)
  const r = dob ? ageRule(dob, new Date(b.slot_start)) : null
  return !!r && r.age !== null && r.age < GUARDIAN_REQUIRED_UNDER
}

/** v1.14.0: the website address used for every link and image in an email. */
export const emailOrigin = () => siteOrigin(DEFAULTS.siteUrl)
/** v1.17.0: Bookings in the dashboard, opened on one booking (sign in needed). */
export const bookingLink = (ref: string) => `${emailOrigin()}/admin/bookings?ref=${encodeURIComponent(ref)}`

/** What the merge fields become for one booking. */
export function mergeFor(cfg: core.Cfg, b: Pick<BookingRow, 'ref' | 'slot_start' | 'name' | 'first_name' | 'deposit_amount'>, apeInbox: string, extra: Partial<Record<tpl.FieldKey, string>> = {}): Partial<Record<tpl.FieldKey, string>> {
  const tz = cfg.booking.timeZone
  const start = new Date(b.slot_start)
  return {
    first_name: firstOf(b),
    reference: b.ref,
    appointment_date: core.fmtDay(start, tz, true),
    appointment_time: core.fmtTime(start, tz),
    appointment_length: '70 minutes',
    location: `${cfg.clinic.name}, ${cfg.clinic.street}, ${cfg.clinic.suburb}`,
    deposit_amount: core.money(Number(b.deposit_amount) || cfg.pricing.deposit),
    contact_phone: cfg.contact.phone,
    contact_email: apeInbox,
    ...extra,
  }
}

/**
 * "We have received your booking request" (v1.14.0: branded, wording from Patient emails). The details box, the
 * deposit line, Lorna's deposit policy line and the under-18 line are added here and cannot be edited.
 */
export function patientEmail(cfg: core.Cfg, b: BookingRow, apeInbox: string, o: { payLink?: string; test?: boolean; template?: tpl.Template; policyText?: string | null } = {}): core.Email {
  const f = facts(cfg, b)
  const depositAmt = cfg.pricing.deposit
  const depositLine = deposit.isPaid(String(b.deposit_status || 'unpaid'))
    ? `Your ${core.money(Number(b.deposit_amount) || depositAmt)} deposit has been received, so your time is secured. It comes off the cost of your appointment on the day.${b.paypal_capture_id ? ` PayPal transaction: ${b.paypal_capture_id}.` : ''}`
    : o.payLink
    ? `A ${core.money(depositAmt)} deposit secures your appointment. If you have not already paid it on the website, you can pay it here (PayPal or card): ${o.payLink}`
    : `A ${core.money(depositAmt)} deposit secures your appointment. Deposit details will be sent with your confirmation.`
  const reminder = policyReminder(o.policyText, { phone: cfg.contact.phone, deposit: core.money(depositAmt) })
  const ctx: tpl.Context = {
    origin: emailOrigin(),
    test: o.test,
    merge: mergeFor(cfg, b, apeInbox),
    panel: [['Requested time', f.when], ['Location', f.clinicLine], ['Fee', f.fee], ['Reference', b.ref]],
    system: [note(depositLine), note(`${reminder} You can read the full deposit policy here: ${termsUrl()}`), ...(under18(cfg, b) ? [note(UNDER_18_LINE)] : [])],
    markers: {},
    footer: { clinicLine: f.clinicLine, email: apeInbox, phone: cfg.contact.phone },
  }
  const m = tpl.render('booking-patient', o.template ?? tpl.defaultTemplate('booking-patient'), ctx)
  return { to: [b.email], reply_to: apeInbox, subject: m.subject, text: m.text, html: m.html }
}

export type Outcome = { label: string; ok: boolean; id: string; error: string; retrying?: boolean }

/** The GYA delivery check: reference, time and outcomes only. Never the patient's name, phone, email or note. */
export function gyaNoticeEmail(cfg: core.Cfg, b: Pick<BookingRow, 'ref' | 'slot_start'>, outcomes: Outcome[], to: string, o: { test?: boolean } = {}): core.Email {
  const short = core.fmtDateTime(new Date(b.slot_start), cfg.booking.timeZone, false)
  const failed = outcomes.filter((x) => !x.ok)
  const lines = [
    ...(o.test ? ['TEST EMAIL, no booking was made.'] : []),
    `APE booking ${b.ref}, appointment ${short} (Sydney time).`,
    ...outcomes.map((x) => `${x.label}: ${x.ok ? `accepted by SMTP2GO${x.id ? ` (${x.id})` : ''}` : `FAILED${x.retrying ? ', trying again in a minute' : ''}: ${x.error}`}`),
    failed.length ? 'The booking is saved. If a retry also fails, it shows "Email not sent" in Bookings with Resend buttons.' : 'Nothing to do.',
    'No patient details are included in this notice.',
  ]
  const subject = `${o.test ? '[TEST] ' : ''}${failed.length ? 'CHECK ' : ''}APE delivery check ${b.ref}: ${failed.length ? `${failed.length} email${failed.length > 1 ? 's' : ''} failed` : 'all emails accepted'}`
  return {
    to: [to],
    subject,
    text: lines.join('\n\n'),
    // v1.17.0: the branded layout. Still only the reference, the appointment time and the send results.
    html: shell({
      origin: emailOrigin(), variant: 'team', subject, footer: GYA_FOOTER,
      preheader: failed.length ? `${failed.length} email${failed.length > 1 ? 's' : ''} failed for ${b.ref}. The booking is saved.` : `Every email for ${b.ref} was accepted. Nothing to do.`,
      eyebrow: `${o.test ? 'Test: ' : ''}GYA delivery check`,
      heading: `Booking ${b.ref}`,
      sections: [
        ...(o.test ? [status('test', 'TEST EMAIL', 'No booking was made.')] : []),
        failed.length
          ? status('warn', `${failed.length} email${failed.length > 1 ? 's' : ''} failed`, 'The booking is saved. If a retry also fails, it shows "Email not sent" in Bookings with Resend buttons.')
          : status('ok', 'All emails accepted', 'Nothing to do.'),
        box([['Reference', b.ref], ['Appointment', `${short} (Sydney time)`]]),
        subhead('Emails sent'),
        deliveries(outcomes.map((x) => ({ ok: x.ok, label: x.label, detail: x.ok ? 'Accepted by SMTP2GO' : `Failed${x.retrying ? ', trying again in a minute' : ''}: ${x.error}`, id: x.ok ? x.id : '' }))),
        ...(failed.length ? [button('Open the email check', `${emailOrigin()}/admin/settings/email`)] : []),
        small('No patient details are included in this notice.'),
        small('To stop these notices: Site Settings > Send GYA a delivery check for each booking.'),
      ],
    }).html,
  }
}

/** A short alert to GYA when an email fails for good (no patient details). */
export async function alertGya(what: string, ref?: string | null, live?: Live): Promise<void> {
  const l = live ?? await liveRecipients()
  const lines = [
    `An email from The Anxious Patient Experience website could not be sent: ${what}${ref ? ` (booking ${ref})` : ''}.`,
    'Details are on the dashboard: Site Settings > Email (GYA only). No patient details are included in this alert.',
  ]
  const subject = `APE email failed: ${what}${ref ? ` ${ref}` : ''}`
  await deliver('alert', { to: [l.gya.to], subject, text: lines.join('\n\n'), html: alertHtml(subject, what, ref) }, { ref })
}

const cap = (x: string) => x.charAt(0).toUpperCase() + x.slice(1)

/** v1.17.0: the failure alert in the branded layout (no patient details). */
export function alertHtml(subject: string, what: string, ref?: string | null, o: { test?: boolean } = {}): string {
  return shell({
    origin: emailOrigin(), variant: 'team', subject, footer: GYA_FOOTER,
    preheader: `Could not be sent: ${what}${ref ? ` (booking ${ref})` : ''}.`,
    eyebrow: 'GYA alert', heading: 'An email was not sent',
    sections: [
      ...(o.test ? [status('test', 'TEST EMAIL', 'Nothing failed.')] : []),
      status('warn', 'An email from The Anxious Patient Experience website could not be sent', `${cap(what)}${ref ? ` (booking ${ref})` : ''}.`),
      box([['Email', cap(what)], ...(ref ? [['Booking', ref]] as [string, string][] : [])]),
      paragraphs('Details are on the dashboard: Site Settings > Email (GYA only).', { size: 15 }),
      button('Open the email check', `${emailOrigin()}/admin/settings/email`),
      small('No patient details are included in this alert.'),
    ],
  }).html
}

async function bookingRow(d: core.Db, ref: string): Promise<BookingRow | null> {
  const r = await d.query<BookingRow>(`SELECT * FROM ape_bookings WHERE ref = $1`, [ref])
  return r[0] ?? null
}

/** A fresh pay link for the patient copy, while the deposit is still unpaid and PayPal is set up. */
async function payLinkFor(d: core.Db, b: BookingRow): Promise<string> {
  if (!paypalConfigured() || deposit.isPaid(String(b.deposit_status || 'unpaid')) || b.deposit_status === 'waived' || b.status === 'cancelled') return ''
  const token = await deposit.issuePayToken(d, b.ref).catch(() => '')
  return token ? deposit.payLinkFor(token) : ''
}

/** The deposit policy text saved in Site Settings (null: the default policy is in use, or it cannot be read). */
export async function currentPolicyText(d: core.Db): Promise<string | null> {
  const r = await d.query<{ t: string | null }>(`SELECT booking_terms_text AS t FROM site_settings LIMIT 1`).catch(() => [])
  return r[0]?.t ? String(r[0].t) : null
}

type Which = 'patient' | 'team'
const COL: Record<Which, string> = { patient: 'email_patient', team: 'email_team' }
const KIND: Record<Which, Kind> = { patient: 'booking-patient', team: 'booking-team' }

/**
 * Send the booking's patient and/or team email and record how it went on the booking.
 * mode 'first': a failure becomes 'retry' (tried again after a minute); 'final': a failure becomes 'failed'.
 */
export async function sendBookingEmails(d: core.Db, cfg: core.Cfg, ref: string, which: Which[], mode: 'first' | 'final', o: { payLink?: string; live?: Live } = {}): Promise<Partial<Record<Which, Result>>> {
  const b = await bookingRow(d, ref)
  if (!b) return {}
  const live = o.live ?? await liveRecipients()
  // v1.14.0: the patient email's wording (Patient emails) and the deposit policy in use, read at send time
  const template = which.includes('patient') ? await tpl.loadTemplate('booking-patient') : undefined
  const policyText = which.includes('patient') ? await currentPolicyText(d) : null
  const out: Partial<Record<Which, Result>> = {}
  for (const w of which) {
    const msg = w === 'team' ? teamEmail(cfg, b, live) : patientEmail(cfg, b, live.apeInbox, { payLink: o.payLink ?? await payLinkFor(d, b), template, policyText })
    const r = await deliver(KIND[w], msg, { ref, failStatus: mode === 'first' ? 'retrying' : 'failed' })
    out[w] = r
    const state = r.ok ? 'sent' : mode === 'first' ? 'retry' : 'failed'
    await d.query(`UPDATE ape_bookings SET ${COL[w]} = $2, email_retry_at = CASE WHEN $2 = 'retry' THEN now() + ($3 || ' seconds')::interval ELSE email_retry_at END, updated_at = now() WHERE ref = $1`, [ref, state, String(RETRY_SECONDS)])
  }
  return out
}

/**
 * Try again any booking email that failed once and has waited a minute. Claims each booking first, so two
 * instances never send the same email twice. Runs after a failed booking, and whenever Bookings or the email
 * screen is opened.
 */
export async function retryDue(d: core.Db, cfg: core.Cfg, onlyRef?: string): Promise<number> {
  const due = await d.query<{ ref: string; email_patient: string; email_team: string }>(
    `UPDATE ape_bookings SET email_retry_at = now() + interval '5 minutes'
      WHERE (email_patient = 'retry' OR email_team = 'retry') AND email_retry_at <= now() ${onlyRef ? 'AND ref = $1' : ''}
      RETURNING ref, email_patient, email_team`, onlyRef ? [onlyRef] : []).catch(() => [])
  if (!due.length) return 0
  const live = await liveRecipients()
  for (const r of due) {
    const which = (['patient', 'team'] as Which[]).filter((w) => (w === 'patient' ? r.email_patient : r.email_team) === 'retry')
    const res = await sendBookingEmails(d, cfg, r.ref, which, 'final', { live })
    const failed = which.filter((w) => !res[w]?.ok)
    if (failed.length) await alertGya(`${failed.map((w) => (w === 'team' ? 'new booking email to the team' : 'booking email to the patient')).join(' and ')} failed twice`, r.ref, live)
  }
  return due.length
}
