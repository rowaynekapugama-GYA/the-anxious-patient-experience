/**
 * v1.21.0: a booking the team adds by hand in the dashboard (Bookings > Add a booking), for a patient booked by phone.
 *
 * It is a real booking, saved the same way as one from Book Now: in one locked step (the same lock as Book Now), so a
 * time can never be doubled and the opening special can never go past its limit. It is Confirmed straight away, its
 * source is "phone" and it records who added it. The time disappears from Book Now at once, and Cancel frees it.
 *
 * - The time: one of the website's times (the same days and start times as Book Now, any time from now on, including
 *   inside the 24-hour notice), or another time if "Allow another time" is ticked. Either way it blocks every website
 *   time it overlaps (70 minutes).
 * - The price: $350, or the opening special only while it is open (switched on, the appointment inside its dates and
 *   places left). A special-priced phone booking takes one of the special's places, exactly like a website booking.
 * - The deposit: taken in practice (marked received by hand, with a note), no deposit for this booking (with a
 *   note), or not paid yet. No PayPal link is sent from here (see the v1.21.0 report).
 * - The terms: a phone booking did not tick the online terms, so none are recorded ("not accepted online").
 */
import crypto from 'node:crypto'
import * as core from './core'
import { checkDetails, fullName } from './patient'
import { ageRule, cleanGuardian, guardianOk } from './age'

export const PHONE_SOURCE = 'phone'
export const PHONE_LABEL = 'Added by the team (phone)'
export const TERMS_NOT_ONLINE = 'Terms: not accepted online (booked by phone)'
export type DepositChoice = 'practice' | 'none' | 'unpaid'

export type PhoneInput = {
  firstName?: unknown; lastName?: unknown; email?: unknown; phone?: unknown; dob?: unknown; guardianName?: unknown
  day?: unknown; time?: unknown; otherTime?: unknown
  special?: unknown; deposit?: unknown; depositNote?: unknown; notes?: unknown
}
export type Who = { email: string; name: string }
export type PhoneResult =
  | { ok: true; ref: string; slotStart: string; price: number; special: boolean; offGrid: boolean; overlapsWebsite: string[] }
  | { ok: false; status: number; error: string; fields?: Record<string, string> }

/** The website times an appointment at `start` overlaps (HH:MM on that day), for the warning on another time. */
export function websiteTimesOverlapped(cfg: core.Cfg, day: string, start: Date): string[] {
  if (!cfg.booking.days.includes(core.weekdayOf(day))) return []
  return cfg.booking.startTimes.filter((t) => core.overlaps(core.slotStart(cfg, day, t).getTime(), [start.getTime()]))
}

/** Is the opening special open for an appointment on this day (switched on, inside its dates, places left)? */
export const specialOpenFor = (cfg: core.Cfg, day: string, used: number) => core.inSpecialWindow(cfg, day) && used < cfg.openingSpecial.maxBookings

/** Checks the form and saves the booking. Sends nothing (the route sends the emails and the welcome pack). */
export async function addPhoneBooking(d: core.Db, cfg: core.Cfg, input: PhoneInput, who: Who, now = Date.now()): Promise<PhoneResult> {
  const body = input as Record<string, unknown>
  const checked = checkDetails(body, new Date(now))
  const fields: Record<string, string> = checked.ok ? {} : { ...checked.fields }

  // the time
  const day = core.clean(body.day, 10)
  const time = core.clean(body.time, 5)
  const offGrid = body.otherTime === true
  if (!core.isDay(day)) fields.day = 'required'
  if (!core.isTime(time)) fields.time = 'required'
  let start: Date | null = null
  if (!fields.day && !fields.time) {
    start = core.slotStart(cfg, day, time)
    if (start.getTime() <= now) fields.time = 'past'
    else if (!offGrid && !(cfg.booking.days.includes(core.weekdayOf(day)) && cfg.booking.startTimes.includes(time))) fields.time = 'not_offered'
  }
  const wantSpecial = body.special === true
  if (wantSpecial && !fields.day && !core.inSpecialWindow(cfg, day)) fields.special = 'outside'

  const choice = (['practice', 'none', 'unpaid'] as DepositChoice[]).includes(body.deposit as DepositChoice) ? body.deposit as DepositChoice : null
  if (!choice) fields.deposit = 'required'
  const depositNote = core.oneLine(core.clean(body.depositNote, 200))
  const notes = core.clean(body.notes, 2000)

  if (Object.keys(fields).length || !checked.ok || !start) return { ok: false, status: 400, error: 'invalid', fields }
  const { firstName, lastName, email, phone, dob } = checked.details

  // the same age rule as Book Now: 15 and over, and a parent or guardian's name under 18
  const ages = ageRule(dob, start)
  if (ages.status === 'under_min') return { ok: false, status: 400, error: 'invalid', fields: { dob: 'under_min' } }
  const guardianName = ages.status === 'guardian' ? cleanGuardian(body.guardianName) : ''
  if (ages.status === 'guardian' && !guardianOk(guardianName)) return { ok: false, status: 400, error: 'invalid', fields: { guardian: 'required' } }

  // another time: a blocked website time it overlaps holds it back too (blocked times hold a time without a patient)
  if (offGrid) {
    const held = await d.query<{ time: string }>(`SELECT time FROM ape_blocks WHERE day = $1::date AND time IS NOT NULL`, [day])
    if (held.some((b) => core.isTime(b.time) && core.overlaps(core.slotStart(cfg, day, b.time).getTime(), [start!.getTime()]))) return { ok: false, status: 409, error: 'blocked' }
  }

  const ref = 'APE-' + crypto.randomBytes(3).toString('hex').toUpperCase()
  const name = fullName(firstName, lastName)
  const addedBy = `${who.name ? `${who.name} ` : ''}<${who.email}>`.trim()
  const o = cfg.openingSpecial
  const iso = start.toISOString()
  const minutes = String(core.APPOINTMENT_MINUTES)
  // Locked like Book Now (the same advisory lock), then: not blocked (a website time only), not overlapping any
  // booking, and the special only while it has places. Status confirmed, source phone, no terms ticks.
  const INSERT = `
    INSERT INTO ape_bookings (ref, slot_start, name, email, phone, notes, price, special, status, first_name, last_name, dob, source, source_medium, guardian_name, added_by)
    SELECT $1, $2::timestamptz, $3, $4, $5, $6, CASE WHEN $7::boolean THEN $8::int ELSE $9::int END, $7::boolean, 'confirmed', $10, $11, $12::date, '${PHONE_SOURCE}', 'team', NULLIF($13, ''), $14
    WHERE NOT EXISTS (SELECT 1 FROM ape_blocks b WHERE b.day = $16::date AND (b.time IS NULL OR (NOT $15::boolean AND b.time = $17)))
      AND NOT EXISTS (SELECT 1 FROM ape_bookings x WHERE x.status <> 'cancelled' AND x.slot_start > $2::timestamptz - ($18 || ' minutes')::interval AND x.slot_start < $2::timestamptz + ($18 || ' minutes')::interval)
      AND (NOT $7::boolean OR (SELECT count(*) FROM ape_bookings WHERE special AND status <> 'cancelled') < $19::int)
    ON CONFLICT DO NOTHING
    RETURNING ref, price, special`
  let saved: Record<string, any> | undefined
  try {
    const r = await d.tx([
      ['SELECT pg_advisory_xact_lock(4242001)', []],
      [INSERT, [ref, iso, name, email, phone, notes, wantSpecial, o.price, cfg.pricing.appointment, firstName, lastName, dob, guardianName, addedBy, offGrid, day, time, minutes, o.maxBookings]],
    ])
    saved = r[1][0]
  } catch (err) {
    if (/unique|duplicate/i.test((err as Error).message)) return { ok: false, status: 409, error: 'taken' }
    throw err
  }
  if (!saved) {
    // say why: the special is full, the time is blocked, or it is taken (or overlaps a booking)
    if (wantSpecial) {
      const used = await d.query(`SELECT count(*)::int AS n FROM ape_bookings WHERE special AND status <> 'cancelled'`)
      if ((Number(used[0]?.n) || 0) >= o.maxBookings) return { ok: false, status: 409, error: 'special_full' }
    }
    const blocked = await d.query(`SELECT 1 FROM ape_blocks WHERE day = $1::date AND (time IS NULL OR (NOT $3::boolean AND time = $2)) LIMIT 1`, [day, time, offGrid])
    if (blocked.length) return { ok: false, status: 409, error: 'blocked' }
    return { ok: false, status: 409, error: 'taken' }
  }

  // the deposit, as chosen (who did it is kept in the note, like Mark received manually)
  const by = who.email
  if (choice === 'practice') {
    await d.query(`UPDATE ape_bookings SET deposit_status = 'manual', deposit_paid = true, deposit_paid_at = now(), deposit_amount = $2, deposit_note = $3, updated_at = now() WHERE ref = $1`,
      [ref, cfg.pricing.deposit, `Taken in practice${depositNote ? `: ${depositNote}` : ''} (marked by ${by})`])
  } else if (choice === 'none') {
    await d.query(`UPDATE ape_bookings SET deposit_status = 'waived', deposit_note = $2, updated_at = now() WHERE ref = $1`,
      [ref, `No deposit for this booking${depositNote ? `: ${depositNote}` : ''} (marked by ${by})`])
  } else if (depositNote) {
    await d.query(`UPDATE ape_bookings SET deposit_note = $2, updated_at = now() WHERE ref = $1`, [ref, `${depositNote} (noted by ${by})`])
  }

  return {
    ok: true, ref, slotStart: iso, price: Number(saved.price), special: !!saved.special, offGrid,
    overlapsWebsite: offGrid ? websiteTimesOverlapped(cfg, day, start) : [],
  }
}

/** Was this booking added by the team? */
export const isPhone = (row: { source?: unknown }) => String(row.source || '') === PHONE_SOURCE
