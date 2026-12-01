import type { Metadata } from 'next'
import { getPayload } from 'payload'
import config from '@payload-config'
import { packSwitches } from '@/lib/questionnaire'
import { REQUEST_HEADING, REQUEST_LEAD } from '@/lib/qlinks'
import { getSettings } from '@/lib/site'
import { RequestForm } from './RequestForm'

export const dynamic = 'force-dynamic'
export const metadata: Metadata = { title: 'Your pre-appointment questionnaire | The Anxious Patient Experience™', robots: { index: false, follow: false } }

const css = <link rel="stylesheet" href={`/assets/questionnaire.css?v=${encodeURIComponent(String(process.env.npm_package_version || '1'))}`} precedence="default" />

/**
 * v1.21.0: /questionnaire/, one link for everyone (for Core Practice text reminders). The patient enters the email
 * they booked with and their date of birth, and their private link is emailed to them (src/lib/qlinks.ts). This page
 * never shows a questionnaire, answers, a name or an appointment, and says the same thing whatever was entered.
 */
export default async function QuestionnaireRequestPage() {
  const s = getSettings()
  const payload = await getPayload({ config })
  const online = (await packSwitches(payload)).online
  return (
    <section className="qn-page qn-request">
      {css}
      <style>{'.qn-request-lead{max-width:560px;margin:14px auto 0;font-size:1.06rem;line-height:1.6;text-align:center}.qn-request .qn-card{max-width:640px;margin-left:auto;margin-right:auto}'}</style>
      <div className="wrap qn-wrap">
        <header className="qn-top">
          <p className="qn-brand">The Anxious Patient Experience</p>
          <h1>{REQUEST_HEADING}</h1>
          {online ? <p className="qn-request-lead">{REQUEST_LEAD}</p> : null}
        </header>
        {online
          ? <RequestForm phone={s.phone} />
          : <div className="qn-thanks" role="status"><h2>The online questionnaire isn&apos;t available yet.</h2>
              <p>Please contact the team and we&apos;ll help you with your questionnaire. You can call the clinic on {s.phone}, or reply to your booking email.</p></div>}
      </div>
    </section>
  )
}
