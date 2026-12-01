/**
 * /q/ABCD234567 (v1.21.0): a short private questionnaire link for a text message, made with Copy questionnaire link
 * in Bookings. It opens the patient's full private link. A wrong or old code goes to the same "This link is no longer
 * active" page as a wrong full link. Limited to 30 opens per IP in 15 minutes (counted in the database), so codes
 * (10 letters from 32, about 50 bits) cannot be guessed.
 */
import { resolveShort } from '@/lib/qlinks'
import { allow } from '@/lib/mailer'

export const runtime = 'nodejs'
export const dynamic = 'force-dynamic'

const HEADERS = { 'Cache-Control': 'no-store', 'Referrer-Policy': 'no-referrer', 'X-Robots-Tag': 'noindex, nofollow, noarchive' }
/** a made-up address that never matches, so it shows the same page as any wrong or expired link */
const INACTIVE = '/questionnaire/link-not-active'
const go = (to: string) => new Response(null, { status: 303, headers: { ...HEADERS, Location: to } })

export async function GET(req: Request, { params }: { params: Promise<{ code: string }> }) {
  const { code } = await params
  const ip = (req.headers.get('x-forwarded-for') || req.headers.get('x-real-ip') || 'unknown').split(',')[0].trim()
  if (!(await allow(`qshort:${ip}`, 30, 15))) return go(INACTIVE)
  const token = await resolveShort(code).catch(() => null)
  return go(token ? `/questionnaire/${token}` : INACTIVE)
}
