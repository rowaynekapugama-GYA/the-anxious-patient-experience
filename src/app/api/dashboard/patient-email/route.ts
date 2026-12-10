/**
 * v1.25.0: Send an email (an email to one patient, written in the dashboard). Signed-in users only, like Bookings.
 * The plan link ({plan_link}) also needs "Can create and view treatment plans" and treatment plans switched on.
 *
 *   GET ?q=                   patients matching a name, email or booking reference (one line per email address)
 *   GET ?ref=APE-XXXXXX       the patient, their draft, their history, the saved messages, the header and footer
 *   GET ?copy=ID              one sent email, as it went
 *   POST {action:'draft', ref, subject, body}         save the draft
 *   POST {action:'discard', ref}                      delete the draft
 *   POST {action:'preview', ref, subject, body}       the whole email for this patient, and any wording problems
 *   POST {action:'test', ref, subject, body}          to the signed-in person, "TEST:" in the subject
 *   POST {action:'send', ref, subject, body, to, confirm:true}   to the patient (to: the address confirmed on screen)
 *   POST {action:'message', id?, name, subject, body, ref?}      save wording to reuse
 *   POST {action:'message-delete', id}
 * Nothing in a subject or a body is ever written to the server log: errors are logged by their code only.
 */
import { routeUser, json } from '@/dashboard/lib/routeAuth'
import * as pm from '@/patient-email/store'
import * as plans from '@/plans/store'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'
export const maxDuration = 60

function fail(err: unknown) {
  const e = err as pm.MailError
  if (err instanceof pm.MailError || err instanceof plans.PlanError) return json(e.status, { ok: false, error: e.code, message: e.message !== e.code ? e.message : undefined })
  console.error('patient-email: error', (err as Error)?.name || 'unknown')
  return json(500, { ok: false, error: 'server_error' })
}

export async function GET(req: Request) {
  const { payload, user } = await routeUser(req)
  if (!user) return json(401, { ok: false, error: 'signed_out' })
  const url = new URL(req.url)
  try {
    const copy = Number(url.searchParams.get('copy'))
    if (copy) return json(200, { ok: true, copy: await pm.sentCopy(copy) })
    const ref = String(url.searchParams.get('ref') || '').trim().toUpperCase()
    if (ref) {
      const p = await pm.patient(ref)
      const u = await plans.planUser(payload, user)
      const sw = await plans.switches(payload).catch(() => null)
      const plan = await pm.planFor(p)
      const f = pm.frame()
      return json(200, {
        ok: true, patient: { ref: p.ref, firstName: p.firstName, lastName: p.lastName, name: p.name, email: p.email, appointment: p.appointmentLabel, bookings: p.bookings },
        merge: await pm.mergeFor(p), draft: await pm.draftFor(p.ref), history: await pm.history(p), messages: await pm.listMessages(),
        frame: { eyebrow: f.eyebrow, footer: f.footerLines }, me: { email: String(user.email), name: String(user.name || '') },
        plan: { available: !!plan && !!u?.canPlans && !!sw?.on, reason: !plan ? 'This patient has no finalised treatment plan.' : !u?.canPlans ? 'Needs "Can create and view treatment plans".' : !sw?.on ? 'Treatment plans are switched off.' : '' },
        ready: pm.readiness(), mergeFields: pm.MERGE,
      })
    }
    return json(200, { ok: true, patients: await pm.searchPatients(String(url.searchParams.get('q') || '')), ready: pm.readiness() })
  } catch (err) { return fail(err) }
}

export async function POST(req: Request) {
  const { payload, user } = await routeUser(req)
  if (!user) return json(401, { ok: false, error: 'signed_out' })
  let b: Record<string, any>
  try { b = await req.json() } catch { return json(400, { ok: false, error: 'invalid' }) }
  const by = String(user.email)
  const action = String(b.action || '')
  try {
    switch (action) {
      case 'draft': return json(200, { ok: true, draft: await pm.saveDraft(by, String(b.ref || ''), b.subject, b.body) })
      case 'discard': await pm.discardDraft(by, String(b.ref || '')); return json(200, { ok: true })
      case 'preview': {
        const p = await pm.patient(String(b.ref || ''))
        const m = await pm.mergeFor(p)
        const body = String(b.body ?? '')
        const origin = new URL(req.url).origin
        const e = pm.buildEmail({ origin, subject: String(b.subject ?? ''), body, merge: { ...m, planLink: body.includes(pm.PLAN_LINK) ? `${origin}/plan/(a-new-secure-link-is-made-when-you-send)/` : '' } })
        return json(200, { ok: true, subject: e.subject, html: e.html, text: e.text, problems: pm.wordingProblems(String(b.subject ?? ''), body) })
      }
      case 'test': { const r = await pm.sendTest({ email: by }, String(b.ref || ''), b.subject, b.body); return json(r.ok ? 200 : 502, r) }
      case 'send': {
        if (b.confirm !== true) return json(400, { ok: false, error: 'confirm' })
        const u = await plans.planUser(payload, user)
        if (!u) return json(401, { ok: false, error: 'signed_out' })
        if (String(b.body ?? '').includes(pm.PLAN_LINK)) await plans.guard(payload, u, 'plan link in a patient email')
        const r = await pm.send(u, String(b.ref || ''), b.subject, b.body, String(b.to || ''))
        return json(r.ok ? 200 : 502, r)
      }
      case 'message': return json(200, { ok: true, message: await pm.saveMessage(by, { id: Number(b.id) || undefined, name: b.name, subject: b.subject, body: b.body, ref: b.ref ? String(b.ref) : undefined }) })
      case 'message-delete': await pm.deleteMessage(by, Number(b.id)); return json(200, { ok: true })
      default: return json(400, { ok: false, error: 'unknown_action' })
    }
  } catch (err) { return fail(err) }
}
