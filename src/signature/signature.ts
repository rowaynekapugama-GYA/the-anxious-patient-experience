/**
 * v1.20.0: the email signature for the APE Gmail account (theanxiouspatientexperience@gmail.com), shown at
 * /email-signature/ to copy into Gmail, and written as two downloadable files by scripts/signature-files.ts.
 *
 * Gmail keeps only simple HTML: tables, inline styles and images from a public address. So: no classes, no web fonts
 * (Georgia for the name, Arial for the rest), no background images, no scripts, no tracking. Every detail comes from
 * Site Settings (the address, phone, emails), so changing the address there changes it here too. The logo is always
 * loaded from the live domain, because Gmail fetches it every time an email is opened.
 */
import { LIVE_HOSTS } from '@/lib/gtm'

/** The live address, never a vercel.app one: Gmail loads the logo from here for as long as the signature is used. */
export const SIGNATURE_ORIGIN = `https://${LIVE_HOSTS[0]}`
export const SIGNATURE_LOGO = `${SIGNATURE_ORIGIN}/email-signature/ape-signature-logo.png`
/** The logo is square: its width (and height) in the signature, in pixels. The file is twice this, for sharp screens. */
export const LOGO_SIZE = 160

/** Lorna's line, word for word from the Meet the Team section of the home page (content/pages/home.json). */
export const LORNA_NAME = 'Dr Lorna Gladwin'
export const LORNA_TITLE = 'Creator of The Anxious Patient Experience™'
export const TEAM_NAME = 'The Anxious Patient Experience team'

/** The short privacy line under the signature. Set it to '' to leave it out. */
export const PRIVACY_NOTE = 'This email may contain confidential information. If you received it by mistake, please let us know and delete it.'

export type SignatureDetails = {
  practiceName: string
  phone: string
  apeEmail: string
  /** the clinic and its address, from Site Settings: one value, so a change of street number is made in one place */
  clinicName: string
  clinicAddress: string
}
export type Version = 'lorna' | 'team'

/** The details from Site Settings (the same object the website and the booking emails use). */
export function detailsFrom(s: { practiceName: string; phone: string; apeEmail: string; clinic: { name: string; street: string; suburb: string; state: string; postcode: string } }): SignatureDetails {
  const c = s.clinic
  return {
    practiceName: s.practiceName,
    phone: s.phone,
    apeEmail: s.apeEmail,
    clinicName: c.name,
    clinicAddress: [c.street, `${c.suburb} ${c.state} ${c.postcode}`.trim()].filter(Boolean).join(', '),
  }
}

const esc = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const telOf = (phone: string) => { const d = phone.replace(/[^\d+]/g, ''); return d.startsWith('+') ? d : d.startsWith('0') ? `+61${d.slice(1)}` : d }
const C = { navy: '#284858', taupe: '#8F7455', ink: '#1F2D3A', grey: '#6B7780', line: '#D9D0C3' }
const SANS = 'Arial, Helvetica, sans-serif'
const SERIF = 'Georgia, \'Times New Roman\', serif'

/** The signature as Gmail-safe HTML: one table, one column, readable at 320 px. */
export function signatureHtml(v: Version, d: SignatureDetails, o: { privacy?: boolean } = {}): string {
  const site = SIGNATURE_ORIGIN.replace(/^https:\/\//, '')
  const a = (href: string, text: string, extra = '') => `<a href="${esc(href)}" style="color:${C.navy};text-decoration:none;${extra}">${esc(text)}</a>`
  // the cell carries the same font size and line height as its text, so the spacing is the same in every email app
  const row = (inner: string, style = '', size = '13px;line-height:19px') => `<tr><td style="padding:0;font-family:${SANS};font-size:${size};${style}">${inner}</td></tr>`
  const text = (t: string, style: string) => `<span style="font-family:${SANS};font-size:13px;line-height:19px;color:${C.ink};${style}">${t}</span>`
  const rows = [
    v === 'lorna'
      ? row(`<span style="font-family:${SERIF};font-size:18px;line-height:24px;color:${C.navy};font-weight:bold;">${esc(LORNA_NAME)}</span>`)
        + row(text(esc(LORNA_TITLE), `color:${C.taupe};`), 'padding-bottom:10px;')
      : row(`<span style="font-family:${SERIF};font-size:18px;line-height:24px;color:${C.navy};font-weight:bold;">${esc(TEAM_NAME)}</span>`, 'padding-bottom:10px;'),
    row(`<img src="${esc(SIGNATURE_LOGO)}" width="${LOGO_SIZE}" height="${LOGO_SIZE}" alt="${esc(d.practiceName)}" style="display:block;width:${LOGO_SIZE}px;height:${LOGO_SIZE}px;border:0;outline:none;">`, 'padding-bottom:8px;'),
    row(`<span style="font-family:${SERIF};font-size:15px;line-height:21px;color:${C.navy};">${esc(d.practiceName)}</span>`, 'padding-bottom:4px;'),
    row(text(`${a(`tel:${telOf(d.phone)}`, d.phone)}`, '')),
    row(text(a(`mailto:${d.apeEmail}`, d.apeEmail), '')),
    row(text(a(`${SIGNATURE_ORIGIN}/`, site), '')),
    row(text(`At ${esc(d.clinicName)}, ${esc(d.clinicAddress)}`, `color:${C.grey};`), 'padding-top:4px;'),
    row(text(a(`${SIGNATURE_ORIGIN}/book-now/`, 'Book Now', 'font-weight:bold;text-decoration:underline;'), ''), 'padding-top:6px;'),
    o.privacy === false || !PRIVACY_NOTE ? '' : row(`<span style="font-family:${SANS};font-size:11px;line-height:15px;color:${C.grey};">${esc(PRIVACY_NOTE)}</span>`, `padding-top:10px;border-top:1px solid ${C.line};`, '11px;line-height:15px'),
  ].join('')
  return `<table cellpadding="0" cellspacing="0" border="0" role="presentation" style="border-collapse:collapse;max-width:420px;">${rows}</table>`
}

/** The same signature as plain text, for the Gmail phone app (which only keeps plain text). */
export function signatureText(v: Version, d: SignatureDetails): string {
  return [
    ...(v === 'lorna' ? [LORNA_NAME, LORNA_TITLE] : [TEAM_NAME]),
    d.practiceName,
    d.phone,
    d.apeEmail,
    SIGNATURE_ORIGIN.replace(/^https:\/\//, ''),
    `At ${d.clinicName}, ${d.clinicAddress}`,
  ].join('\n')
}
