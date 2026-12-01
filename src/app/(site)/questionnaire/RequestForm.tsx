'use client'
/** v1.21.0: the /questionnaire/ form. It sends the email and date of birth and always shows the same answer. */
import React, { useState } from 'react'

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December']

export function RequestForm({ phone }: { phone: string }) {
  const [email, setEmail] = useState('')
  const [dob, setDob] = useState({ d: '', m: '', y: '' })
  const [website, setWebsite] = useState('')
  const [busy, setBusy] = useState(false)
  const [errs, setErrs] = useState<{ email?: string; dob?: string; form?: string }>({})
  const [done, setDone] = useState('')

  async function send(e: React.FormEvent) {
    e.preventDefault()
    const bad: typeof errs = {}
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) bad.email = 'Please enter the email address you booked with.'
    if (!dob.d || !dob.m || !/^\d{4}$/.test(dob.y)) bad.dob = 'Please enter your date of birth (day, month and a 4-digit year).'
    setErrs(bad)
    if (Object.keys(bad).length) return
    setBusy(true)
    try {
      const res = await fetch('/api/questionnaire/request', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, referrerPolicy: 'no-referrer',
        body: JSON.stringify({ email: email.trim(), dob: { day: dob.d, month: dob.m, year: dob.y }, website }),
      })
      const j = await res.json().catch(() => ({}))
      if (res.ok && j.ok) { setDone(j.message); return }
      if (res.status === 429) { setErrs({ form: j.message || 'Please try again in a few minutes.' }); return }
      if (j.fields?.dob) { setErrs({ dob: 'Please check your date of birth.' }); return }
      if (j.fields?.email) { setErrs({ email: 'Please check the email address.' }); return }
      setErrs({ form: `Something went wrong. Please try again, or call the clinic on ${phone}.` })
    } catch {
      setErrs({ form: `Something went wrong. Please try again, or call the clinic on ${phone}.` })
    } finally {
      setBusy(false)
    }
  }

  if (done) {
    return (
      <div className="qn-thanks" role="status" data-request-done>
        <h2>Please check your email</h2>
        <p>{done}</p>
        <p className="qn-small">If nothing arrives within a few minutes, please reply to your booking email or call the clinic on {phone}.</p>
      </div>
    )
  }
  return (
    <form className="qn-form qn-card" onSubmit={send} noValidate>
      <div className="qn-field">
        <label className="qn-label" htmlFor="r-email">The email address you booked with</label>
        <input id="r-email" className="qn-input" type="email" autoComplete="email" maxLength={200} value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={errs.email ? true : undefined} aria-describedby={errs.email ? 'r-email-err' : undefined} />
        {errs.email ? <p className="qn-err" id="r-email-err" role="alert">{errs.email}</p> : null}
      </div>
      <fieldset className="qn-field qn-dob" aria-describedby={errs.dob ? 'r-dob-err' : undefined}>
        <legend className="qn-label">Your date of birth</legend>
        <div className="qn-dob-parts">
          <label><span>Day</span>
            <select id="r-dob-day" className="qn-input" autoComplete="bday-day" value={dob.d} onChange={(e) => setDob({ ...dob, d: e.target.value })}>
              <option value="">Day</option>{Array.from({ length: 31 }, (_, i) => <option key={i} value={String(i + 1)}>{i + 1}</option>)}
            </select></label>
          <label><span>Month</span>
            <select id="r-dob-month" className="qn-input" autoComplete="bday-month" value={dob.m} onChange={(e) => setDob({ ...dob, m: e.target.value })}>
              <option value="">Month</option>{MONTHS.map((mo, i) => <option key={mo} value={String(i + 1)}>{mo}</option>)}
            </select></label>
          <label><span>Year (4 digits)</span>
            <input id="r-dob-year" className="qn-input" inputMode="numeric" pattern="[0-9]*" maxLength={4} autoComplete="bday-year" value={dob.y} onChange={(e) => setDob({ ...dob, y: e.target.value.replace(/\D/g, '') })} /></label>
        </div>
        {errs.dob ? <p className="qn-err" id="r-dob-err" role="alert">{errs.dob}</p> : null}
      </fieldset>
      {/* a field people never see: anything typed here is ignored */}
      <div aria-hidden="true" style={{ position: 'absolute', left: '-9999px', width: 1, height: 1, overflow: 'hidden' }}>
        <label htmlFor="r-website">Leave this empty</label>
        <input id="r-website" tabIndex={-1} autoComplete="off" value={website} onChange={(e) => setWebsite(e.target.value)} />
      </div>
      {errs.form ? <p className="qn-err" role="alert">{errs.form}</p> : null}
      <div className="qn-actions">
        <button type="submit" className="btn" disabled={busy}>{busy ? 'Sending...' : 'Email me my link'}</button>
      </div>
      <p className="qn-small">Your link goes only to the email address on your booking. For your privacy, this page doesn&apos;t show your questionnaire or your booking.</p>
    </form>
  )
}
