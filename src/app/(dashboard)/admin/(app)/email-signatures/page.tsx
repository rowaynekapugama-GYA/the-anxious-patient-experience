import { payloadClient, requireUser } from '@/dashboard/lib/server'
import { mergeSettings } from '@/lib/site'
import { signatureHtml, signatureText, detailsFrom, LAYOUTS, RECOMMENDED, type Kind, type Layout } from '@/signature/signature'
import { SignatureCopy } from '@/dashboard/editors/SignatureCopy'

/**
 * v1.23.0: the email signatures, for signed-in users only (moved from the public /email-signature/ page, which is
 * gone). Lorna's generic APE signature and her personal one, each in two layouts, with Copy signature and a
 * plain-text phone version, and the steps for Gmail, Outlook and Apple Mail. The details come from Site Settings as
 * saved now, so a change there shows here straight away. The logo and the Instagram icon stay public files on the
 * live domain (/email-signature/*.png), because every email that uses the signature loads them from there.
 */
export const dynamic = 'force-dynamic'
export const metadata = { title: 'Email signatures' }

const KINDS: { kind: Kind; title: string; lead: string }[] = [
  { kind: 'generic', title: 'The APE signature', lead: 'For the shared APE inbox.' },
  { kind: 'lorna', title: 'Lorna\'s signature', lead: 'For Dr Lorna Gladwin.' },
]
const LAYOUT_TITLE: Record<Layout, string> = { side: 'Option 1: side by side', stacked: 'Option 2: stacked' }

export default async function EmailSignaturesPage() {
  await requireUser()
  const payload = await payloadClient()
  const g = await payload.findGlobal({ slug: 'site-settings', depth: 0, overrideAccess: true }) as Record<string, any>
  const s = mergeSettings(JSON.parse(JSON.stringify(g, (_k, v) => (v === null || v === '' ? undefined : v)))) as Parameters<typeof detailsFrom>[0]
  const d = detailsFrom(s)
  return (
    <>
      <div className="pd-head">
        <div className="grow"><h1>Email signatures</h1><p className="pd-sub">Copy a signature, then paste it into your email app&apos;s signature settings. Only people signed in to the dashboard can see this screen.</p></div>
      </div>

      <section className="panel sig-how">
        <h2>How to add one</h2>
        <ol className="steps-help">
          <li>Choose a signature and a layout below and press <b>Copy signature</b>. We recommend Option 1, side by side.</li>
          <li><b>Gmail (on a computer):</b> the cog, <b>See all settings</b>, <b>General</b>, then <b>Signature</b> and <b>Create new</b>. Name it and paste. Under <b>Signature defaults</b>, choose it for new emails and for replies, then press <b>Save Changes</b> at the bottom.</li>
          <li><b>Outlook:</b> Settings, then <b>Signatures</b> (in Outlook on the web and Hotmail: Settings, Mail, <b>Compose and reply</b>). Paste into the signature box, choose it for new messages and replies, and save.</li>
          <li><b>Apple Mail (Mac):</b> Mail, Settings, <b>Signatures</b>. Choose the account, press +, untick &quot;Always match my default message font&quot;, then paste.</li>
          <li><b>Phones:</b> the Gmail app, the iPhone Mail app and the Outlook app keep plain text only. Use <b>Phone version</b> below and paste it into the app&apos;s signature setting.</li>
        </ol>
        <p className="help" style={{ margin: 0 }}>Send yourself a test email afterwards to check the logo, the Instagram icon and the links. The address, phone and Instagram come from <a href="/admin/settings">Site Settings</a>.</p>
      </section>

      {KINDS.map((k) => (
        <section key={k.kind} className="panel" data-kind={k.kind}>
          <h2>{k.title}</h2>
          <p className="help" style={{ marginTop: -6 }}>{k.lead}</p>
          {LAYOUTS.map((layout) => {
            const id = `sig-${k.kind}-${layout}`
            return (
              <div key={id} className="sig-card" data-layout={layout}>
                <h3>{LAYOUT_TITLE[layout]}{layout === RECOMMENDED ? <span className="chip blue" style={{ marginLeft: 8 }}>Recommended</span> : null}</h3>
                <div className="sig-preview" id={id} dangerouslySetInnerHTML={{ __html: signatureHtml(k.kind, layout, d) }} />
                <SignatureCopy target={id} label="Copy signature" />
              </div>
            )
          })}
          <details className="sig-phone">
            <summary>Phone version (plain text)</summary>
            <pre id={`sig-${k.kind}-text`}>{signatureText(k.kind, d)}</pre>
            <SignatureCopy target={`sig-${k.kind}-text`} plain label="Copy phone version" />
          </details>
        </section>
      ))}
    </>
  )
}
