/**
 * v1.20.0: writes the two email signatures as files, for sending to the practice.
 *   npm run signature:files -- <folder>
 * Each file opens in any browser: select the signature, copy, and paste it into Gmail. The details come from Site
 * Settings (content/site-settings.json), the same as the /email-signature/ page.
 */
import fs from 'node:fs'
import path from 'node:path'
import { getSettings } from '../src/lib/site'
import { detailsFrom, signatureHtml, signatureText, type Version } from '../src/signature/signature'

const out = path.resolve(process.argv[2] || 'signature-files')
fs.mkdirSync(out, { recursive: true })
const d = detailsFrom(getSettings())
const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const files: { v: Version; name: string; title: string }[] = [
  { v: 'lorna', name: 'APE-email-signature-A-Lorna.html', title: 'Version A: from Lorna' },
  { v: 'team', name: 'APE-email-signature-B-team.html', title: 'Version B: from the APE team' },
]
for (const f of files) {
  const page = `<!doctype html>
<html lang="en-AU">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>APE email signature, ${esc(f.title)}</title>
</head>
<body style="margin:0;padding:24px 16px;background:#F6F3EE;font-family:Arial, Helvetica, sans-serif;color:#1F2D3A;">
<div style="max-width:560px;margin:0 auto;">
<p style="font-size:14px;line-height:20px;margin:0 0 6px;"><strong>${esc(f.title)}</strong></p>
<p style="font-size:13px;line-height:19px;margin:0 0 16px;color:#6B7780;">Select everything in the white box (drag from the name to the last line), copy it, then paste it into Gmail: the cog, See all settings, General, Signature, Create new. The easier way is the Copy signature button at theanxiouspatientexperience.com.au/email-signature/</p>
<div style="background:#ffffff;border:1px solid #D9D0C3;border-radius:8px;padding:20px;">
<!-- signature starts -->
${signatureHtml(f.v, d)}
<!-- signature ends -->
</div>
<p style="font-size:13px;line-height:19px;margin:20px 0 6px;"><strong>Phone version (plain text)</strong>, for the Gmail app's Mobile signature:</p>
<pre style="font-family:Arial, Helvetica, sans-serif;font-size:13px;line-height:19px;background:#ffffff;border:1px solid #D9D0C3;border-radius:8px;padding:12px 16px;white-space:pre-wrap;margin:0;">${esc(signatureText(f.v, d))}</pre>
</div>
</body>
</html>
`
  fs.writeFileSync(path.join(out, f.name), page)
  console.log(`${f.name}: ${Buffer.byteLength(signatureHtml(f.v, d))} bytes of signature HTML`)
}
