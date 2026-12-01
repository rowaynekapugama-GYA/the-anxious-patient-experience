import type { Metadata } from 'next'
import { getSettings } from '@/lib/site'
import { signatureHtml, signatureText, detailsFrom, LAYOUTS, RECOMMENDED, SIGNATURE_ORIGIN, type Kind, type Layout } from '@/signature/signature'
import { CopyButton } from './CopyButton'

/**
 * The email signatures for The Anxious Patient Experience, to copy into Gmail, Outlook or Apple Mail. v1.22.0:
 * Lorna's generic APE signature and her personal one, each in two layouts. Not linked from the site, not indexed
 * (noindex here and in next.config.mjs, disallowed in robots.txt, not in the sitemap), and, like every page under
 * src/app/(site), it has no Tag Manager, analytics or Meta Pixel. It holds no patient or private information.
 */
export const dynamic = 'force-static'
export const metadata: Metadata = {
  title: 'Email signatures | The Anxious Patient Experience™',
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
}

const KINDS: { kind: Kind; title: string; lead: string }[] = [
  { kind: 'generic', title: 'The APE signature', lead: 'For the shared APE inbox.' },
  { kind: 'lorna', title: 'Lorna\'s signature', lead: 'For Dr Lorna Gladwin.' },
]
const LAYOUT_TITLE: Record<Layout, string> = { side: 'Option 1: side by side', stacked: 'Option 2: stacked' }

export default function EmailSignature() {
  const d = detailsFrom(getSettings())
  return (
    <section className="qn-page">
      <link rel="stylesheet" href={`/assets/questionnaire.css?v=${encodeURIComponent(String(process.env.npm_package_version || '1'))}`} precedence="default" />
      <div className="wrap qn-wrap sig-wrap">
        <header className="qn-top">
          <p className="qn-brand">The Anxious Patient Experience</p>
          <h1>Email signatures</h1>
          <p className="qn-strap">Copy one, then paste it into your email</p>
        </header>
        <div className="qn-intro">
          <ol className="sig-steps">
            <li>Choose a signature and a layout below and press <b>Copy signature</b>.</li>
            <li>In Gmail on the computer: the cog, <b>See all settings</b>, <b>General</b>, <b>Signature</b>, <b>Create new</b>. Name it and paste.</li>
            <li>Under <b>Signature defaults</b>, choose it for new emails and for replies, then scroll down and press <b>Save Changes</b>.</li>
          </ol>
          <p><b>Outlook:</b> Settings, <b>Signatures</b> (in Outlook on the web: Settings, Mail, <b>Compose and reply</b>), then paste into the signature box and save. <b>Apple Mail:</b> Settings, <b>Signatures</b>, add one, then paste. Untick &quot;Always match my default message font&quot; so the colours stay.</p>
          <p>The Gmail phone app only keeps plain text, so each signature has a phone version too (Gmail app, Settings, the account, Mobile signature).</p>
        </div>
        {KINDS.map((k) => (
          <section key={k.kind} className="sig-group" data-kind={k.kind}>
            <h2 className="sig-group-h">{k.title}</h2>
            <p className="sig-lead">{k.lead}</p>
            {LAYOUTS.map((layout) => {
              const id = `sig-${k.kind}-${layout}`
              return (
                <article key={id} className="sig-card" data-layout={layout}>
                  <h3>{LAYOUT_TITLE[layout]}{layout === RECOMMENDED ? <span className="sig-rec">Recommended</span> : null}</h3>
                  <div className="sig-preview" id={id} dangerouslySetInnerHTML={{ __html: signatureHtml(k.kind, layout, d) }} />
                  <CopyButton target={id} label="Copy signature" />
                </article>
              )
            })}
            <details className="sig-phone sig-card">
              <summary>Phone version (plain text)</summary>
              <pre id={`sig-${k.kind}-text`}>{signatureText(k.kind, d)}</pre>
              <CopyButton target={`sig-${k.kind}-text`} plain label="Copy phone version" />
            </details>
          </section>
        ))}
        <p className="qn-confidential">The logo and the Instagram icon load from {SIGNATURE_ORIGIN.replace(/^https:\/\//, '')}, so they keep working in every email. The address, phone and Instagram come from Site Settings in the dashboard.</p>
      </div>
      <style>{'.sig-wrap{max-width:760px}.sig-steps{margin:0 0 12px;padding-left:22px}.sig-steps li{margin:0 0 6px}.sig-group{margin:0 0 30px}.sig-group-h{font-size:24px;margin:0 0 2px}.sig-lead{margin:0 0 14px;color:var(--muted,#6B7780)}.sig-card{background:#fff;border:1px solid var(--line);border-radius:18px;padding:22px;margin:0 0 18px}.sig-card h3{font-size:18px;margin:0 0 14px;display:flex;gap:10px;align-items:center;flex-wrap:wrap}.sig-rec{font-family:Arial,sans-serif;font-size:12px;letter-spacing:.06em;text-transform:uppercase;background:#F3EEE7;color:#7E6548;border-radius:999px;padding:3px 10px}.sig-preview{padding:16px;border:1px dashed var(--line);border-radius:12px;background:#fff;overflow-x:auto}.sig-copy{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin:14px 0 6px}.sig-done{font-size:15px;color:var(--navy)}.sig-phone summary{cursor:pointer;font-size:15px;color:var(--navy)}.sig-phone pre{white-space:pre-wrap;font-family:Arial,sans-serif;font-size:14px;background:#faf8f5;border-radius:10px;padding:12px;margin:10px 0 0}@media (max-width:480px){.sig-card{padding:14px}.sig-preview{padding:10px}}'}</style>
    </section>
  )
}
