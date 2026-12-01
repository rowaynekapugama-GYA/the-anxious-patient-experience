import type { Metadata } from 'next'
import { getSettings } from '@/lib/site'
import { signatureHtml, signatureText, detailsFrom, SIGNATURE_ORIGIN } from '@/signature/signature'
import { CopyButton } from './CopyButton'

/**
 * v1.20.0: the email signature for the APE Gmail account, to copy into Gmail. Not linked from the site, not indexed
 * (noindex here and in next.config.mjs, disallowed in robots.txt, not in the sitemap), and, like every page under
 * src/app/(site), it has no Tag Manager, analytics or Meta Pixel. It holds no patient or private information.
 */
export const dynamic = 'force-static'
export const metadata: Metadata = {
  title: 'Email signature | The Anxious Patient Experience™',
  robots: { index: false, follow: false, nocache: true, googleBot: { index: false, follow: false } },
}

export default function EmailSignature() {
  const d = detailsFrom(getSettings())
  const versions = [
    { id: 'sig-lorna', v: 'lorna' as const, title: 'Version A: from Lorna' },
    { id: 'sig-team', v: 'team' as const, title: 'Version B: from the APE team' },
  ]
  return (
    <section className="qn-page">
      <link rel="stylesheet" href={`/assets/questionnaire.css?v=${encodeURIComponent(String(process.env.npm_package_version || '1'))}`} precedence="default" />
      <div className="wrap qn-wrap sig-wrap">
        <header className="qn-top">
          <p className="qn-brand">The Anxious Patient Experience</p>
          <h1>Email signature</h1>
          <p className="qn-strap">For the APE Gmail account</p>
        </header>
        <div className="qn-intro">
          <ol className="sig-steps">
            <li>Choose a version below and press <b>Copy signature</b>.</li>
            <li>In Gmail on the computer: the cog, <b>See all settings</b>, <b>General</b>, <b>Signature</b>, <b>Create new</b>. Name it &quot;APE&quot; and paste.</li>
            <li>Under <b>Signature defaults</b>, choose it for new emails and for replies, then scroll down and press <b>Save Changes</b>.</li>
          </ol>
          <p>The Gmail phone app only keeps plain text, so each version has a phone version too (Gmail app, Settings, the account, Mobile signature).</p>
        </div>
        {versions.map((x) => (
          <article key={x.id} className="sig-card" data-version={x.v}>
            <h2>{x.title}</h2>
            <div className="sig-preview" id={x.id} dangerouslySetInnerHTML={{ __html: signatureHtml(x.v, d) }} />
            <CopyButton target={x.id} label="Copy signature" />
            <details className="sig-phone">
              <summary>Phone version (plain text)</summary>
              <pre id={`${x.id}-text`}>{signatureText(x.v, d)}</pre>
              <CopyButton target={`${x.id}-text`} plain label="Copy phone version" />
            </details>
          </article>
        ))}
        <p className="qn-confidential">The logo loads from {SIGNATURE_ORIGIN.replace(/^https:\/\//, '')}, so it keeps working in every email. The address, phone and email come from Site Settings in the dashboard.</p>
      </div>
      <style>{'.sig-wrap{max-width:720px}.sig-steps{margin:0 0 12px;padding-left:22px}.sig-steps li{margin:0 0 6px}.sig-card{background:#fff;border:1px solid var(--line);border-radius:18px;padding:22px;margin:0 0 22px}.sig-card h2{font-size:20px;margin:0 0 14px}.sig-preview{padding:16px;border:1px dashed var(--line);border-radius:12px;background:#fff;overflow-x:auto}.sig-copy{display:flex;flex-wrap:wrap;gap:12px;align-items:center;margin:14px 0 6px}.sig-done{font-size:15px;color:var(--navy)}.sig-phone summary{cursor:pointer;font-size:15px;color:var(--navy)}.sig-phone pre{white-space:pre-wrap;font-family:Arial,sans-serif;font-size:14px;background:#faf8f5;border-radius:10px;padding:12px;margin:10px 0 0}@media (max-width:480px){.sig-card{padding:14px}.sig-preview{padding:10px}}'}</style>
    </section>
  )
}
