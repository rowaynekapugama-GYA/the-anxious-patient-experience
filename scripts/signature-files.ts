/**
 * The email signatures as files, for sending to the practice (v1.20.0; v1.22.0: Lorna's two signatures, two layouts).
 *   npm run signature:files -- <folder>
 * Each file opens in any browser and shows both layouts and the plain-text phone version: select a signature, copy
 * and paste it into the email app. The details come from Site Settings (content/site-settings.json), the same as the
 * /email-signature/ page.
 */
import fs from 'node:fs'
import path from 'node:path'
import { getSettings } from '../src/lib/site'
import { detailsFrom, signatureHtml, signatureText, LAYOUTS, RECOMMENDED, type Kind } from '../src/signature/signature'

const out = path.resolve(process.argv[2] || 'signature-files')
fs.mkdirSync(out, { recursive: true })
const d = detailsFrom(getSettings())
const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
const LAYOUT_TITLE = { side: 'Option 1: side by side', stacked: 'Option 2: stacked' }

const files: { kind: Kind; name: string; title: string }[] = [
  { kind: 'generic', name: 'APE-signature-generic.html', title: 'The APE signature (the shared APE inbox)' },
  { kind: 'lorna', name: 'APE-signature-Lorna.html', title: "Lorna's signature" },
]
for (const f of files) {
  const options = LAYOUTS.map((layout) => `
<p style="font-size:14px;line-height:20px;margin:22px 0 6px;"><strong>${LAYOUT_TITLE[layout]}</strong>${layout === RECOMMENDED ? ' <span style="font-size:11px;letter-spacing:1px;text-transform:uppercase;background:#F3EEE7;color:#7E6548;border-radius:999px;padding:2px 8px;">Recommended</span>' : ''}</p>
<div style="background:#ffffff;border:1px solid #D9D0C3;border-radius:8px;padding:20px;overflow-x:auto;">
<!-- signature starts -->
${signatureHtml(f.kind, layout, d)}
<!-- signature ends -->
</div>`).join('\n')
  const page = `<!doctype html>
<html lang="en-AU">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>APE email signature: ${esc(f.title)}</title>
</head>
<body style="margin:0;padding:24px 16px;background:#F6F3EE;font-family:Arial, Helvetica, sans-serif;color:#1F2D3A;">
<div style="max-width:600px;margin:0 auto;">
<p style="font-size:16px;line-height:22px;margin:0 0 6px;"><strong>${esc(f.title)}</strong></p>
<p style="font-size:13px;line-height:19px;margin:0 0 6px;color:#6B7780;">Select everything in one white box (drag from the logo to the last line), copy it, then paste it into your email app's signature settings. The easier way is the Copy signature button at theanxiouspatientexperience.com.au/email-signature/</p>
${options}
<p style="font-size:13px;line-height:19px;margin:22px 0 6px;"><strong>Phone version (plain text)</strong>, for the Gmail app's Mobile signature:</p>
<pre style="font-family:Arial, Helvetica, sans-serif;font-size:13px;line-height:19px;background:#ffffff;border:1px solid #D9D0C3;border-radius:8px;padding:12px 16px;white-space:pre-wrap;margin:0;">${esc(signatureText(f.kind, d))}</pre>
</div>
</body>
</html>
`
  fs.writeFileSync(path.join(out, f.name), page)
  console.log(`${f.name}: ${LAYOUTS.map((l) => `${l} ${Buffer.byteLength(signatureHtml(f.kind, l, d))} bytes`).join(', ')}`)
}
