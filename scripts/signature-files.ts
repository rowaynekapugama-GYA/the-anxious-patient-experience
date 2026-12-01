/**
 * The email signature pack (v1.20.0; v1.22.0 Lorna's two signatures; v1.23.0 one file per signature, for the zip that
 * replaces the public /email-signature/ page).
 *   npm run signature:files -- <folder>
 * Writes one HTML file per signature and layout, each with a Copy signature button that works when the file is opened
 * in a browser, and a plain-text phone version of each signature. The details come from Site Settings
 * (content/site-settings.json). The images in the signatures load from the live domain, as they will in every email.
 */
import fs from 'node:fs'
import path from 'node:path'
import { getSettings } from '../src/lib/site'
import { detailsFrom, signatureHtml, signatureText, RECOMMENDED, type Kind, type Layout } from '../src/signature/signature'

const out = path.resolve(process.argv[2] || 'signature-files')
fs.mkdirSync(out, { recursive: true })
const d = detailsFrom(getSettings())
const esc = (v: string) => v.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')

const NAME: Record<Kind, string> = { generic: 'The APE signature (for the shared APE inbox)', lorna: "Lorna's signature" }
const LAYOUT: Record<Layout, string> = { side: 'Option 1: side by side', stacked: 'Option 2: stacked' }
const files: { n: number; kind: Kind; layout: Layout; file: string }[] = [
  { n: 1, kind: 'generic', layout: 'side', file: '1-APE-signature-side-by-side.html' },
  { n: 2, kind: 'generic', layout: 'stacked', file: '2-APE-signature-stacked.html' },
  { n: 3, kind: 'lorna', layout: 'side', file: '3-Lorna-signature-side-by-side.html' },
  { n: 4, kind: 'lorna', layout: 'stacked', file: '4-Lorna-signature-stacked.html' },
]

// The page's own copy button (not part of the signature): copies the signature as formatted text, or selects it.
const SCRIPT = `function copySig(){var el=document.getElementById('sig');var msg=document.getElementById('msg');
function done(t){msg.textContent=t}
function sel(){var r=document.createRange();r.selectNodeContents(el);var s=window.getSelection();s.removeAllRanges();s.addRange(r);var ok=false;try{ok=document.execCommand('copy')}catch(e){}s.removeAllRanges();done(ok?'Copied. Now paste it into your email signature settings.':'Select the signature in the white box, copy it, then paste it into your email signature settings.')}
try{if(window.ClipboardItem&&navigator.clipboard&&navigator.clipboard.write){navigator.clipboard.write([new ClipboardItem({'text/html':new Blob([el.innerHTML],{type:'text/html'}),'text/plain':new Blob([el.innerText],{type:'text/plain'})})]).then(function(){done('Copied. Now paste it into your email signature settings.')},sel)}else{sel()}}catch(e){sel()}}`

for (const f of files) {
  const page = `<!doctype html>
<html lang="en-AU">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex, nofollow">
<title>${esc(`${NAME[f.kind]}, ${LAYOUT[f.layout]}`)}</title>
</head>
<body style="margin:0;padding:28px 16px;background:#F6F3EE;font-family:Arial, Helvetica, sans-serif;color:#1F2D3A;">
<div style="max-width:620px;margin:0 auto;">
<p style="font-size:12px;letter-spacing:1px;text-transform:uppercase;color:#7E6548;margin:0 0 6px;font-weight:bold;">The Anxious Patient Experience email signatures</p>
<p style="font-size:20px;line-height:26px;margin:0 0 4px;font-family:Georgia, serif;color:#284858;">${esc(NAME[f.kind])}</p>
<p style="font-size:14px;line-height:20px;margin:0 0 16px;">${esc(LAYOUT[f.layout])}${f.layout === RECOMMENDED ? ' <span style="font-size:11px;letter-spacing:1px;text-transform:uppercase;background:#E9E1D4;color:#7E6548;border-radius:999px;padding:2px 8px;">Recommended</span>' : ''}</p>
<p style="font-size:14px;line-height:21px;margin:0 0 14px;">Press <strong>Copy signature</strong>, then paste it into your email app's signature settings. The steps for Gmail, Outlook and Apple Mail are in <strong>START HERE</strong> in the same folder.</p>
<div style="background:#ffffff;border:1px solid #D9D0C3;border-radius:10px;padding:22px;overflow-x:auto;">
<div id="sig">${signatureHtml(f.kind, f.layout, d)}</div>
</div>
<p style="margin:16px 0 0;"><button type="button" onclick="copySig()" style="font:bold 15px Arial, sans-serif;background:#284858;color:#ffffff;border:0;border-radius:999px;padding:11px 22px;cursor:pointer;">Copy signature</button> <span id="msg" role="status" style="font-size:14px;color:#284858;margin-left:8px;"></span></p>
<p style="font-size:12px;line-height:18px;color:#6B7780;margin:18px 0 0;">The logo and the Instagram icon load from theanxiouspatientexperience.com.au, so you need to be online when you copy and paste. If the button doesn't work, drag across everything in the white box to select it, copy (Command C on a Mac, Ctrl C on Windows), and paste.</p>
</div>
<script>${SCRIPT}</script>
</body>
</html>
`
  fs.writeFileSync(path.join(out, f.file), page)
  console.log(`${f.file}: ${Buffer.byteLength(signatureHtml(f.kind, f.layout, d))} bytes of signature`)
}
for (const [kind, file] of [['generic', 'APE-signature-phone-version.txt'], ['lorna', 'Lorna-signature-phone-version.txt']] as [Kind, string][]) {
  fs.writeFileSync(path.join(out, file), signatureText(kind, d) + '\n')
  console.log(`${file}: plain text`)
}
