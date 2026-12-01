/**
 * POST /api/questionnaire/request  {email, dob: {day, month, year}, website?}   (v1.21.0)
 * The /questionnaire/ page: emails the private questionnaire link if the email and date of birth match an upcoming
 * booking (src/lib/qlinks.ts). The answer is the same whether or not anything matched, and the email goes after the
 * answer, so neither the words nor the time taken say whether a booking exists. Limited to 5 tries per IP and per
 * email address in 15 minutes. Logged without the email or date of birth (a keyed one-way hash counts repeats).
 */
import { after } from 'next/server'
import { getPayload } from 'payload'
import config from '@payload-config'
import { readBody, send } from '@/booking/core'
import { parseDob } from '@/booking/patient'
import { requestLink, withinLimits, logHash, REQUEST_DONE, REQUEST_BUSY } from '@/lib/qlinks'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const NO_STORE = { 'Referrer-Policy': 'no-referrer' }

export async function POST(req: Request) {
  const ip = (req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || 'unknown').split(',')[0].trim()
  let body: Record<string, unknown>
  try { body = await readBody(req) } catch { return send(400, { ok: false, error: 'invalid' }, NO_STORE) }
  // the hidden field people never see: answer as usual and do nothing
  if (String(body.website ?? '').trim()) return send(200, { ok: true, message: REQUEST_DONE }, NO_STORE)
  const email = String(body.email ?? '').trim().slice(0, 200)
  const dob = parseDob(body.dob)
  const fields: Record<string, string> = {}
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) fields.email = 'invalid'
  if (!dob.ok) fields.dob = dob.error
  if (Object.keys(fields).length) return send(400, { ok: false, error: 'invalid', fields }, NO_STORE)
  if (!(await withinLimits(ip, email))) {
    console.log('questionnaire-request: limited', logHash(ip))
    return send(429, { ok: false, error: 'busy', message: REQUEST_BUSY }, NO_STORE)
  }
  const iso = (dob as { iso: string }).iso
  const work = async () => {
    try {
      const payload = await getPayload({ config })
      const outcome = await requestLink(payload, { email, dob: iso, ip }, { limitsChecked: true })
      console.log('questionnaire-request:', outcome, logHash(email))
    } catch (err) {
      console.error('questionnaire-request: failed', String((err as { code?: string }).code || (err as Error).name || 'error'))
    }
  }
  // after the answer is sent (outside a request, as in the tests, it simply runs first)
  try { after(work) } catch { await work() }
  return send(200, { ok: true, message: REQUEST_DONE }, NO_STORE)
}
