import { requireUser } from '@/dashboard/lib/server'
import { PatientSearch } from '@/dashboard/editors/PatientEmail'

/** v1.25.0: Send an email. Choose a patient, then write to them (src/dashboard/editors/PatientEmail.tsx). */
export const dynamic = 'force-dynamic'
export const metadata = { title: 'Send an email' }

export default async function SendEmailPage() {
  await requireUser()
  return (
    <>
      <div className="pd-head"><div className="grow"><h1>Send an email</h1><p className="sub">Email one patient, for example a check-in after treatment or a practice update. The header and footer are already in place.</p></div></div>
      <PatientSearch />
    </>
  )
}
