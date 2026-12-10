import Link from 'next/link'
import { requireUser } from '@/dashboard/lib/server'
import { PatientEmailComposer } from '@/dashboard/editors/PatientEmail'

/** v1.25.0: writing an email to one patient (the booking reference is not health information; nothing else is in the address). */
export const dynamic = 'force-dynamic'
export const metadata = { title: 'Send an email' }

export default async function SendEmailTo({ params }: { params: Promise<{ ref: string }> }) {
  await requireUser()
  const { ref } = await params
  return (
    <>
      <div className="pd-head">
        <div className="grow"><h1>Send an email</h1></div>
        <div className="actions"><Link className="btn" href="/admin/send-email">Choose another patient</Link></div>
      </div>
      <PatientEmailComposer bookingRef={decodeURIComponent(ref).toUpperCase().slice(0, 20)} />
    </>
  )
}
