/**
 * The email signatures for The Anxious Patient Experience, shown at /email-signature/ to copy into Gmail (or Outlook
 * or Apple Mail), and written as files by scripts/signature-files.ts.
 *
 * v1.22.0: Lorna's own two signatures from her email of 1 Dec 2026, word for word: the generic APE signature (the
 * shared APE inbox) and her personal signature. Each comes in two layouts: Option 1, side by side (the logo, a thin
 * taupe line, the text), and Option 2, stacked (the logo on top). The v1.20.0 "Book Now" link is gone, and the
 * privacy line is off (SHOW_PRIVACY), because neither is in her brief.
 *
 * Email apps keep only simple HTML: inline styles, images from a public address, no classes, no web fonts (Georgia for
 * the names, Arial for the rest), no background images, no scripts, no tracking. The address, phone and website come
 * from Site Settings, and Instagram from Site Settings > Socials, so each is one value. The logo and the Instagram
 * glyph always load from the live domain, because the email app fetches them every time an email is opened.
 */
import { LIVE_HOSTS } from '@/lib/gtm'

/** The live address, never a vercel.app one: email apps load the images from here for as long as a signature is used. */
export const SIGNATURE_ORIGIN = `https://${LIVE_HOSTS[0]}`
/** v1.20.0's 320 px logo: kept, because signatures already pasted into Gmail still load it. */
export const SIGNATURE_LOGO_320 = `${SIGNATURE_ORIGIN}/email-signature/ape-signature-logo.png`
/** v1.22.0: the logo at 2x for 100 px (200 x 200, the same picture made smaller). */
export const SIGNATURE_LOGO = `${SIGNATURE_ORIGIN}/email-signature/ape-signature-logo-200.png`
export const LOGO_SIZE = 100
/** The Instagram glyph (a rounded square, a circle and a dot) in APE navy, at 2x. Meta's guidance allows any single
 *  solid colour, says never to show it smaller than 29 x 29 pixels and asks for clear space of half its size around it,
 *  so it shows at 29 with about 15 px to the handle and 12 px above. */
export const INSTAGRAM_ICON = `${SIGNATURE_ORIGIN}/email-signature/instagram.png`
export const ICON_SIZE = 29

/** The tagline, word for word from Lorna's email. */
export const TAGLINE = 'Dental care designed around your nervous system.'
/** Lorna's personal lines, word for word from her email of 1 Dec 2026 (her own title for the signature only). */
export const LORNA_NAME = 'Dr Lorna Gladwin'
export const LORNA_QUALIFICATIONS = 'BDS (Distinction), MFDS RCSEng, PGCert Clinical Education'
export const LORNA_ROLE = 'Founder & Dentist | The Anxious Patient Experience™'
export const HELD_AT = 'Experience held at:'

/** The v1.20.0 privacy line. Not in Lorna's brief, so it is off. Set SHOW_PRIVACY to true to put it back. */
export const PRIVACY_NOTE = 'This email may contain confidential information. If you received it by mistake, please let us know and delete it.'
export const SHOW_PRIVACY = false

export type SignatureDetails = {
  practiceName: string
  phone: string
  clinicName: string
  /** the street and suburb line, from Site Settings: one value, so a change of street number is made in one place */
  clinicAddress: string
  instagram: string
}
export type Kind = 'generic' | 'lorna'
export type Layout = 'side' | 'stacked'
/** Recommended first: side by side is compact and reads as a classic signature, and it drops neatly below the logo on a narrow phone screen. */
export const LAYOUTS: Layout[] = ['side', 'stacked']
export const RECOMMENDED: Layout = 'side'

/** The details from Site Settings (the same object the website and the booking emails use). */
export function detailsFrom(s: { practiceName: string; phone: string; clinic: { name: string; street: string; suburb: string; state: string; postcode: string }; socials?: { instagram?: string } }): SignatureDetails {
  const c = s.clinic
  return {
    practiceName: s.practiceName,
    phone: s.phone,
    clinicName: c.name,
    clinicAddress: [c.street, `${c.suburb} ${c.state} ${c.postcode}`.trim()].filter(Boolean).join(', '),
    instagram: String(s.socials?.instagram || ''),
  }
}

/** "@handle" from the Instagram address. */
export const handleOf = (url: string) => {
  const m = /instagram\.com\/([A-Za-z0-9._]+)/i.exec(url)
  return m ? `@${m[1]}` : ''
}
/** The website as Lorna wrote it: www.theanxiouspatientexperience.com.au */
export const SITE_LABEL = `www.${LIVE_HOSTS[0].replace(/^www\./, '')}`

const esc = (v: unknown) => String(v ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
const telOf = (phone: string) => { const d = phone.replace(/[^\d+]/g, ''); return d.startsWith('+') ? d : d.startsWith('0') ? `+61${d.slice(1)}` : d }
export const C = { navy: '#284858', taupe: '#8F7455', ink: '#1F2D3A', soft: '#6B7780', line: '#D9C7AE' }
const SANS = 'Arial, Helvetica, sans-serif'
const SERIF = 'Georgia, \'Times New Roman\', serif'

/** The text lines of a signature, for the HTML and the plain-text versions. */
function lines(kind: Kind, d: SignatureDetails, html: boolean) {
  const t = (s: string) => (html ? esc(s) : s)
  const link = (href: string, text: string) => (html ? `<a href="${esc(href)}" style="color:${C.ink};text-decoration:none;">${esc(text)}</a>` : text)
  const web = `W: ${link(`${SIGNATURE_ORIGIN}/`, SITE_LABEL)}`
  const handle = handleOf(d.instagram)
  return { t, link, web, handle, phone: `P: ${link(`tel:${telOf(d.phone)}`, d.phone)}` }
}

/** One signature as email-safe HTML: one table, inline styles, readable at 320 px. */
export function signatureHtml(kind: Kind, layout: Layout, d: SignatureDetails, o: { privacy?: boolean } = {}): string {
  const { t, web, handle, phone } = lines(kind, d, true)
  const p = (inner: string, style = '') => `<p style="margin:0;font-family:${SANS};font-size:13px;line-height:20px;color:${C.ink};${style}">${inner}</p>`
  const gap = (px: number) => `<p style="margin:0;font-size:${px}px;line-height:${px}px;">&nbsp;</p>`
  const tagline = p(t(TAGLINE), `font-style:italic;color:${C.soft};`)
  const insta = d.instagram && handle
    ? `<p style="margin:0;font-family:${SANS};font-size:13px;line-height:${ICON_SIZE}px;color:${C.ink};"><a href="${esc(d.instagram)}" style="color:${C.ink};text-decoration:none;"><img src="${esc(INSTAGRAM_ICON)}" width="${ICON_SIZE}" height="${ICON_SIZE}" alt="Instagram" style="display:inline-block;width:${ICON_SIZE}px;height:${ICON_SIZE}px;border:0;outline:none;vertical-align:middle;margin:0 15px 0 0;"><span style="vertical-align:middle;">${esc(handle)}</span></a></p>`
    : ''
  const text = kind === 'generic'
    ? [
      `<p style="margin:0;font-family:${SERIF};font-size:18px;line-height:24px;color:${C.navy};font-weight:bold;">${t(d.practiceName)}</p>`,
      tagline, gap(8),
      p(t(HELD_AT), `color:${C.taupe};`),
      p(t(d.clinicName)), p(t(d.clinicAddress)), gap(8),
      p(phone), p(web), gap(12), insta,
    ]
    : [
      `<p style="margin:0;font-family:${SERIF};font-size:18px;line-height:24px;color:${C.navy};font-weight:bold;">${t(LORNA_NAME)}</p>`,
      p(t(LORNA_QUALIFICATIONS), `font-size:12px;line-height:18px;color:${C.soft};`),
      p(t(LORNA_ROLE), `color:${C.navy};padding-top:2px;`),
      tagline, gap(8),
      p(web), gap(12), insta,
    ]
  const privacy = (o.privacy ?? SHOW_PRIVACY) && PRIVACY_NOTE
    ? `<p style="margin:12px 0 0;padding-top:8px;border-top:1px solid ${C.line};font-family:${SANS};font-size:11px;line-height:15px;color:${C.soft};max-width:420px;">${esc(PRIVACY_NOTE)}</p>` : ''
  const logo = `<img src="${esc(SIGNATURE_LOGO)}" width="${LOGO_SIZE}" height="${LOGO_SIZE}" alt="${esc(d.practiceName)}" style="display:block;width:${LOGO_SIZE}px;height:${LOGO_SIZE}px;border:0;outline:none;">`
  if (layout === 'side') {
    // Option 1: the logo, then the text with a thin taupe line on its left. Both are inline blocks, so on a narrow
    // screen the text drops neatly below the logo instead of making the email scroll sideways.
    return `<table cellpadding="0" cellspacing="0" border="0" role="presentation" style="border-collapse:collapse;max-width:480px;"><tr><td style="padding:0;font-family:${SANS};font-size:13px;line-height:20px;">`
      + `<div style="display:inline-block;vertical-align:top;width:${LOGO_SIZE}px;padding:2px 14px 10px 0;">${logo}</div>`
      + `<div style="display:inline-block;vertical-align:top;max-width:352px;padding:0 0 0 14px;border-left:1px solid ${C.taupe};">${text.join('')}</div>`
      + privacy + `</td></tr></table>`
  }
  // Option 2: the logo on top, then the text, left-aligned, with a thin taupe line between them
  return `<table cellpadding="0" cellspacing="0" border="0" role="presentation" style="border-collapse:collapse;max-width:420px;"><tr><td style="padding:0;font-family:${SANS};font-size:13px;line-height:20px;">`
    + `<div style="padding:0 0 12px;">${logo}</div>`
    + `<div style="padding:12px 0 0;border-top:1px solid ${C.taupe};max-width:340px;">${text.join('')}</div>`
    + privacy + `</td></tr></table>`
}

/** The same signature as plain text, for the Gmail phone app (which only keeps plain text). Lorna's lines as she wrote them. */
export function signatureText(kind: Kind, d: SignatureDetails): string {
  const handle = handleOf(d.instagram)
  const insta = d.instagram && handle ? [`Instagram: ${handle}`, d.instagram] : []
  const web = `W: ${SITE_LABEL}`
  return (kind === 'generic'
    ? [d.practiceName, TAGLINE, HELD_AT, d.clinicName, d.clinicAddress, `P: ${d.phone}`, web, ...insta]
    : [LORNA_NAME, LORNA_QUALIFICATIONS, LORNA_ROLE, TAGLINE, web, ...insta]
  ).join('\n')
}

/** Lorna's lines from her email of 1 Dec 2026, word for word, to check the signatures against (tests). */
export const LORNA_EMAIL = {
  generic: ['The Anxious Patient Experience™', 'Dental care designed around your nervous system.', 'Experience held at:', 'The Cronulla Dentists', '13 Cronulla Street, Cronulla NSW 2230', 'P: (02) 8599 9815', 'W: www.theanxiouspatientexperience.com.au', 'Instagram: @theanxiouspatientexperience'],
  lorna: ['Dr Lorna Gladwin', 'BDS (Distinction), MFDS RCSEng, PGCert Clinical Education', 'Founder & Dentist | The Anxious Patient Experience™', 'Dental care designed around your nervous system.', 'W: www.theanxiouspatientexperience.com.au', 'Instagram: @theanxiouspatientexperience'],
}
