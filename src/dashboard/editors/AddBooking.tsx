'use client'
/**
 * v1.21.0: Bookings > Add a booking, for a patient booked by phone. The same details as Book Now, a time from the
 * website's own times (or another time, with a warning), the price, the deposit, notes, and "Send the welcome pack
 * now". Saved in the same locked step as Book Now (src/booking/phone.ts), so the time disappears from Book Now at once.
 */
import React, { useMemo, useState } from 'react'
import { Modal, Notice, TextInput, TextArea } from '../ui/fields'
import { Icon } from '../ui/icons'
import type { BookingData } from './Bookings'

const APPT_MIN = 70
const FIELD_ERR: Record<string, Record<string, string>> = {
  firstName: { required: 'Please enter the first name.' },
  lastName: { required: 'Please enter the last name.' },
  email: { invalid: 'Please enter a valid email address.' },
  phone: { required: 'Please enter a mobile or phone number.', invalid: 'Please check the phone number (an Australian mobile or landline).' },
  dob: { required: 'Please enter the date of birth.', invalid: 'Please check the date of birth.', future: 'The date of birth is in the future.', too_old: 'Please check the year of birth.', under_min: 'Patients must be 15 or over at the appointment, the same as Book Now.' },
  guardian: { required: "The patient is under 18 at the appointment: please enter a parent or guardian's name." },
  day: { required: 'Please choose a day.' },
  time: { required: 'Please choose a time.', past: 'That time has already passed.', not_offered: 'That time is not one of the website times. Tick "Allow another time" to use it.' },
  special: { outside: 'The opening special is only for appointments inside its dates.' },
  deposit: { required: 'Please choose what happened with the deposit.' },
}
const ERR: Record<string, string> = {
  taken: 'That time is already booked (or overlaps a booking). Please choose another time.',
  blocked: 'That time is blocked on the Availability screen. Unblock it there first, or choose another time.',
  special_full: 'The opening special has no places left, so this booking can only be the standard fee.',
  no_database: 'The booking database is not connected, so nothing can be saved. Please contact GYA.',
  signed_out: 'Your session has ended. Please sign in again.',
}
const money = (n: number) => `$${Number(n).toLocaleString('en-AU')}`
const toMin = (hm: string) => { const [h, m] = hm.split(':').map(Number); return h * 60 + m }
const label12 = (hm: string) => { const [h, m] = hm.split(':').map(Number); return `${h % 12 || 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'am' : 'pm'}` }
const shortDay = (day: string) => { const [y, m, d] = day.split('-').map(Number); return new Intl.DateTimeFormat('en-AU', { timeZone: 'UTC', day: 'numeric', month: 'long' }).format(new Date(Date.UTC(y, m - 1, d))) }
const weekday = (day: string) => { const [y, m, d] = day.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d)).getUTCDay() }

export type AddResult = { ref: string; welcome?: { sent: boolean; reason?: string }; name: string; email: string }

export function AddBooking({ data, onClose, onSaved }: { data: BookingData; onClose: () => void; onSaved: (r: AddResult) => void }) {
  const now = Date.now()
  const [f, setF] = useState({ firstName: '', lastName: '', email: '', phone: '', dd: '', mm: '', yyyy: '', guardian: '', day: '', time: '', other: false, oDay: '', oTime: '', special: false, deposit: '', depositNote: '', notes: '', welcome: true })
  const set = (p: Partial<typeof f>) => setF((x) => ({ ...x, ...p }))
  const [fields, setFields] = useState<Record<string, string>>({})
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  // the website's own days and times from now on (inside the 24-hour notice too: the team can book those)
  const days = useMemo(() => data.schedule.filter((d) => !d.blocked && d.slots.some((s) => new Date(s.start).getTime() > now)), [data, now])
  const chosenDay = days.find((d) => d.day === f.day)
  const sp = data.special
  const placesLeft = Math.max(0, sp.max - sp.used)
  const specialDay = f.other ? (f.oDay >= sp.from && f.oDay <= sp.to) : !!chosenDay?.special
  const specialOpen = sp.enabled && placesLeft > 0 && specialDay
  // another time: which website times on that day it overlaps (70 minutes each), for the warning
  const overlapped = f.other && f.oDay && /^\d\d:\d\d$/.test(f.oTime) && data.booking.days.includes(weekday(f.oDay))
    ? data.booking.startTimes.filter((t) => Math.abs(toMin(t) - toMin(f.oTime)) < APPT_MIN && t !== f.oTime) : []
  const onGrid = f.other && f.oDay && data.booking.days.includes(weekday(f.oDay)) && data.booking.startTimes.includes(f.oTime)
  const err = (k: string) => (fields[k] ? <div className="help" style={{ color: '#a3352b' }} role="alert">{FIELD_ERR[k]?.[fields[k]] || 'Please check this.'}</div> : null)

  async function save() {
    setSaving(true); setError(''); setFields({})
    try {
      const res = await fetch('/api/dashboard/bookings', {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action: 'add', firstName: f.firstName, lastName: f.lastName, email: f.email, phone: f.phone,
          dob: { day: f.dd, month: f.mm, year: f.yyyy }, guardianName: f.guardian,
          day: f.other ? f.oDay : f.day, time: f.other ? f.oTime : f.time, otherTime: f.other,
          special: specialOpen && f.special, deposit: f.deposit, depositNote: f.depositNote, notes: f.notes,
          sendWelcome: data.questionnaire?.welcome ? f.welcome : false,
        }),
      })
      const j = await res.json().catch(() => ({}))
      if (!res.ok || !j.ok) {
        if (j.fields && Object.keys(j.fields).length) { setFields(j.fields); setError('Please check the highlighted details.') }
        else setError(ERR[j.error] || 'Something went wrong. Please try again, or contact GYA if it keeps happening.')
        return
      }
      onSaved({ ref: j.ref, welcome: j.welcome, name: `${f.firstName} ${f.lastName}`.trim(), email: f.email })
    } finally {
      setSaving(false)
    }
  }

  return (
    <Modal title="Add a booking" onClose={onClose} footer={<>
      <button className="btn" onClick={onClose}>Back</button>
      <button className="btn primary" data-add-save disabled={saving} onClick={save}>{saving ? 'Saving...' : 'Add booking'}</button>
    </>}>
      <p className="help" style={{ marginTop: 0 }}>For a patient booked by phone. The booking is confirmed straight away and the time disappears from Book Now. <b>To hold a time without a patient&apos;s details, use <a href="/admin/availability">Availability</a> &gt; Block a time.</b></p>

      <h3 style={{ margin: '14px 0 6px' }}>Patient</h3>
      <div className="add-grid">
        <div><TextInput label="First name" value={f.firstName} onChange={(v) => set({ firstName: v })} maxLength={80} autoComplete="off" />{err('firstName')}</div>
        <div><TextInput label="Last name" value={f.lastName} onChange={(v) => set({ lastName: v })} maxLength={80} autoComplete="off" />{err('lastName')}</div>
        <div><TextInput label="Email" type="email" value={f.email} onChange={(v) => set({ email: v })} maxLength={200} autoComplete="off" />{err('email')}</div>
        <div><TextInput label="Mobile" type="tel" value={f.phone} onChange={(v) => set({ phone: v })} maxLength={30} autoComplete="off" />{err('phone')}</div>
      </div>
      <div className="field">
        <label>Date of birth</label>
        <div className="dob-row">
          <input className="input" aria-label="Day of birth" inputMode="numeric" placeholder="DD" maxLength={2} value={f.dd} onChange={(e) => set({ dd: e.target.value })} />
          <input className="input" aria-label="Month of birth" inputMode="numeric" placeholder="MM" maxLength={2} value={f.mm} onChange={(e) => set({ mm: e.target.value })} />
          <input className="input" aria-label="Year of birth" inputMode="numeric" placeholder="YYYY" maxLength={4} value={f.yyyy} onChange={(e) => set({ yyyy: e.target.value })} />
        </div>
        {err('dob')}
      </div>
      {fields.guardian || f.guardian ? <div><TextInput label="Parent or guardian's name (under 18)" value={f.guardian} onChange={(v) => set({ guardian: v })} maxLength={120} />{err('guardian')}</div> : null}

      <h3 style={{ margin: '14px 0 6px' }}>Appointment</h3>
      {!f.other ? (
        <div className="add-grid">
          <div className="field"><label htmlFor="add-day">Day</label>
            <select id="add-day" className="input" value={f.day} onChange={(e) => set({ day: e.target.value, time: '', special: false })}>
              <option value="">Choose a day</option>
              {days.map((d) => <option key={d.day} value={d.day}>{d.label}{d.special ? ' (opening special dates)' : ''}</option>)}
            </select>{err('day')}
          </div>
          <div className="field"><label htmlFor="add-time">Time</label>
            <select id="add-time" className="input" value={f.time} disabled={!chosenDay} onChange={(e) => set({ time: e.target.value })}>
              <option value="">{chosenDay ? 'Choose a time' : 'Choose a day first'}</option>
              {(chosenDay?.slots || []).filter((s) => new Date(s.start).getTime() > now).map((s) => {
                const free = s.status === 'open' || s.status === 'closed'
                return <option key={s.time} value={s.time} disabled={!free}>{s.label}{s.status === 'booked' ? ' (booked)' : s.status === 'blocked' ? ' (blocked)' : s.status === 'closed' ? ' (inside the 24-hour notice: the website no longer offers it)' : ''}</option>
              })}
            </select>{err('time')}
          </div>
        </div>
      ) : (
        <div className="add-grid">
          <div><TextInput label="Date" type="date" value={f.oDay} onChange={(v) => set({ oDay: v, special: false })} />{err('day')}</div>
          <div><TextInput label="Start time" type="time" value={f.oTime} onChange={(v) => set({ oTime: v })} />{err('time')}</div>
        </div>
      )}
      <label className="check-line"><input type="checkbox" checked={f.other} onChange={(e) => set({ other: e.target.checked, special: false })} /> Allow another time</label>
      {f.other && f.oDay && f.oTime && !onGrid ? (
        <Notice tone="warn" icon={Icon.warn()}>
          <p data-other-warning>{overlapped.length
            ? `This time isn't one the website offers. It overlaps ${overlapped.map(label12).join(' and ')} on the website, so ${overlapped.length === 1 ? 'that time' : 'those times'} will be blocked too.`
            : "This time isn't one the website offers. It won't block any website time."}</p>
        </Notice>
      ) : null}

      <h3 style={{ margin: '14px 0 6px' }}>Fee</h3>
      <label className="check-line"><input type="radio" name="add-fee" checked={!f.special} onChange={() => set({ special: false })} /> {money(data.pricing.appointment)} (the standard fee)</label>
      <label className="check-line" style={{ opacity: specialOpen ? 1 : 0.55 }}><input type="radio" name="add-fee" data-add-special disabled={!specialOpen} checked={f.special} onChange={() => set({ special: true })} /> {money(sp.price)} opening special
        {' '}<span className="muted">{!sp.enabled ? '(switched off)' : placesLeft <= 0 ? '(no places left)' : !specialDay ? `(only for appointments from ${shortDay(sp.from)} to ${shortDay(sp.to)})` : `(${placesLeft} of ${sp.max} places left)`}</span></label>
      {err('special')}
      <p className="help">A phone booking at the opening special takes one of its {sp.max} places, exactly like a website booking.</p>

      <h3 style={{ margin: '14px 0 6px' }}>Deposit ({money(data.pricing.deposit)})</h3>
      {([['practice', 'Deposit taken in practice'], ['none', 'No deposit for this booking'], ['unpaid', 'Not paid yet']] as [string, string][]).map(([k, l]) => (
        <label key={k} className="check-line"><input type="radio" name="add-deposit" value={k} checked={f.deposit === k} onChange={() => set({ deposit: k })} /> {l}</label>
      ))}
      {err('deposit')}
      {f.deposit ? <TextInput label={f.deposit === 'unpaid' ? 'Note (optional), for example how they will pay' : 'Note (optional), for example how it was paid or why there is no deposit'} value={f.depositNote} onChange={(v) => set({ depositNote: v })} maxLength={200} /> : null}
      {f.deposit === 'unpaid' ? <p className="help">No payment link is sent from here. When it is paid, press <b>Mark received manually</b> on the booking.</p> : null}

      <TextArea label="Notes (optional, the booking's note)" value={f.notes} onChange={(v) => set({ notes: v })} rows={2} />

      <h3 style={{ margin: '14px 0 6px' }}>Welcome pack</h3>
      {data.questionnaire?.welcome ? (
        <label className="check-line"><input type="checkbox" data-add-welcome checked={f.welcome} onChange={(e) => set({ welcome: e.target.checked })} /> Send the welcome pack now{f.email ? <> to <b>{f.email}</b></> : null}</label>
      ) : <p className="help">The welcome email is switched off (Site Settings &gt; Welcome pack), so nothing is sent.</p>}
      <p className="help">Phone bookings didn&apos;t tick the online terms, so the booking records &quot;Terms: not accepted online (booked by phone)&quot;. The welcome email links to the booking terms and the privacy policy.</p>

      {error ? <Notice tone="bad" icon={Icon.warn()}><p>{error}</p></Notice> : null}
    </Modal>
  )
}
