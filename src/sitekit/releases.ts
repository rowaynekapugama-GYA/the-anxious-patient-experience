/**
 * Content changes made by GYA in a release, applied to a dashboard that already holds the website.
 *
 * Once the website has been imported into the dashboard, the build pulls the pages from the database, so a page
 * changed in content/ would never reach the live site on its own. Each update here copies one change from the
 * repository into the database, and only while the database still has the old version: if the practice has already
 * changed that part in the dashboard, it is left alone. They run on every build (scripts/content-updates.ts) and do
 * nothing once applied, so they are safe to run again.
 */
import fs from 'node:fs'
import path from 'node:path'
import type { Payload } from 'payload'
import type { Page } from '@/lib/parts'
import { partToSectionDoc, pageToDoc, type FieldDoc, type SectionDoc } from '@/sitekit/sync'
import { DEFAULTS } from '@/site.config'
import { gtmIdOf } from '@/lib/gtm'

type Doc = { id: number | string; sections?: (SectionDoc & { id?: string })[]; meta?: Record<string, unknown>; order?: unknown }

const repoPage = (slug: string): Page =>
  JSON.parse(fs.readFileSync(path.join(process.cwd(), 'content', 'pages', `${slug}.json`), 'utf8')) as Page

async function pageDoc(payload: Payload, slug: string): Promise<Doc | null> {
  const r = await payload.find({ collection: 'pages', where: { pageSlug: { equals: slug } }, limit: 1, depth: 0, overrideAccess: true })
  return (r.docs[0] as unknown as Doc) ?? null
}

const relId = (v: unknown) => (v && typeof v === 'object' ? (v as { id?: unknown }).id ?? null : v ?? null)
const plainRows = (rows: FieldDoc[]) => rows.map((c) => ({ ...c, image: relId(c.image) as never }))

/** v1.26.0: the spot GYA left in "You deserve to feel heard" for genuine practice photos. */
const RESERVED = /<!--\s*CRONULLA CLINIC PHOTOS[\s\S]*?-->/
/** v1.26.0: the start of the Book Now appointment card before the entrance photo. */
const CARD_OLD = '<div class="appt-card reveal"><div>'
/** v1.26.0, re-centred in v1.26.1: the practice photos for the Media Library (the largest size of each), with their descriptions. */
const PRACTICE_PHOTOS: [string, string][] = [
  ['ape-scenic-hallway-1348.webp', 'A quiet timber hallway inside The Cronulla Dentists, with soft light and a living plant wall at the end'],
  ['ape-scenic-shopfront-1400.webp', 'The white shopfront of The Cronulla Dentists on Cronulla Street, where APE appointments take place'],
  ['ape-scenic-door-sign-980.webp', 'The front door of The Cronulla Dentists, with the practice name on the glass'],
  ['ape-scenic-plant-wall-1400.webp', 'The living plant wall inside the practice, with green and deep pink leaves'],
  ['ape-scenic-desk-1280.webp', 'A team member working at a desk in a calm, light-filled room, seen from behind'],
]
/** v1.26.1: the v1.26.0 photo paths, sizes and one description, and what replaces each (re-centred crops, 15 Dec 2026). */
const RECENTRED: Record<string, string> = {
  "/images/ape-practice-hallway.jpg": "/images/ape-scenic-hallway.jpg",
  "/images/ape-practice-hallway-800.webp 800w, /images/ape-practice-hallway-1400.webp 1400w, /images/ape-practice-hallway-1720.webp 1720w": "/images/ape-scenic-hallway-800.webp 800w, /images/ape-scenic-hallway-1348.webp 1348w",
  "/images/ape-practice-street-front.jpg": "/images/ape-scenic-shopfront.jpg",
  "/images/ape-practice-street-front-400.webp 400w, /images/ape-practice-street-front-800.webp 800w, /images/ape-practice-street-front-1260.webp 1260w": "/images/ape-scenic-shopfront-400.webp 400w, /images/ape-scenic-shopfront-800.webp 800w, /images/ape-scenic-shopfront-1400.webp 1400w",
  "The white shopfront and open doors of The Cronulla Dentists on Cronulla Street, where APE appointments take place": "The white shopfront of The Cronulla Dentists on Cronulla Street, where APE appointments take place",
  "/images/ape-practice-front-door.jpg": "/images/ape-scenic-door.jpg",
  "/images/ape-practice-front-door-400.webp 400w, /images/ape-practice-front-door-800.webp 800w, /images/ape-practice-front-door-1105.webp 1105w": "/images/ape-scenic-door-400.webp 400w, /images/ape-scenic-door-800.webp 800w, /images/ape-scenic-door-1153.webp 1153w",
  "/images/ape-practice-plant-wall.jpg": "/images/ape-scenic-plant-wall.jpg",
  "/images/ape-practice-plant-wall-400.webp 400w, /images/ape-practice-plant-wall-800.webp 800w, /images/ape-practice-plant-wall-1366.webp 1366w": "/images/ape-scenic-plant-wall-400.webp 400w, /images/ape-scenic-plant-wall-800.webp 800w, /images/ape-scenic-plant-wall-1400.webp 1400w",
  "/images/ape-practice-desk.jpg": "/images/ape-scenic-desk.jpg",
  "/images/ape-practice-desk-400.webp 400w, /images/ape-practice-desk-800.webp 800w, /images/ape-practice-desk-1200.webp 1200w": "/images/ape-scenic-desk-400.webp 400w, /images/ape-scenic-desk-800.webp 800w, /images/ape-scenic-desk-1280.webp 1280w",
  "/images/ape-practice-entrance.jpg": "/images/ape-scenic-shopfront.jpg",
  "/images/ape-practice-entrance-400.webp 400w, /images/ape-practice-entrance-800.webp 800w, /images/ape-practice-entrance-1400.webp 1400w": "/images/ape-scenic-shopfront-400.webp 400w, /images/ape-scenic-shopfront-800.webp 800w, /images/ape-scenic-shopfront-1400.webp 1400w",
}
/** v1.26.2: tile 2 of "Where you'll be" as v1.26.1 left it, and the crop that shows the sign on the door (Lorna, 16 Dec 2026). */
const DOOR_SIGN: Record<string, string> = {
  "/images/ape-scenic-door.jpg": "/images/ape-scenic-door-sign.jpg",
  "/images/ape-scenic-door-400.webp 400w, /images/ape-scenic-door-800.webp 800w, /images/ape-scenic-door-1153.webp 1153w": "/images/ape-scenic-door-sign-400.webp 400w, /images/ape-scenic-door-sign-800.webp 800w, /images/ape-scenic-door-sign-980.webp 980w",
  "The front door open onto a calm waiting area with a cushioned bench and timber floors": "The front door of The Cronulla Dentists, with the practice name on the glass",
}
const parseOrderJson = (v: unknown): string[] => {
  if (Array.isArray(v)) return v.map(String)
  try { const a = JSON.parse(String(v ?? '[]')); return Array.isArray(a) ? a.map(String) : [] } catch { return [] }
}

export type Update = { id: string; describe: string; apply: (payload: Payload) => Promise<string> }

/**
 * v1.24.0: privacy policy section 14, paragraph 1, as it was published in v1.7.0 (and still is, unless the practice has
 * changed it in the dashboard). Compared with quotes and spaces evened out.
 */
const S14_OLD = 'Before your first appointment we may email you a welcome pack and a private link to an online new patient questionnaire. The link is unique to your booking, works once and stops working a week after your appointment. The questionnaire asks for health information and about your experience of dental care, so that we can plan your visit safely and make it as comfortable as possible. Answering is voluntary: you can leave any question blank and talk it through with us in person instead.'
const S14_DATE_OLD = 'Last updated: 25 November 2026'
const evenOut = (v: unknown) => String(v ?? '').replace(/<[^>]+>/g, '').replace(/[\u2018\u2019]/g, "'").replace(/[\u201c\u201d]/g, '"').replace(/\s+/g, ' ').trim()

/** v1.19.0: who the release's treatment plan changes are logged as. */
const GYA_1190 = { id: 0, email: 'GYA (release v1.19.0)', role: 'admin', practiceOwner: false, canPlans: false }

/**
 * v1.15.0: the Tag Manager container ID goes into Site Settings > Tracking, so GYA sees it in the dashboard.
 * Only a blank field is filled. A different ID typed in the dashboard, or "off", is kept. Returns one line for the
 * build log.
 */
export async function applyGtmContainer(payload: Payload): Promise<string> {
  const want = gtmIdOf(DEFAULTS.tracking)
  if (!want) return 'no default container in site.config.ts, nothing to do'
  const g = (await payload.findGlobal({ slug: 'site-settings', depth: 0, overrideAccess: true })) as { tracking?: { ga4?: string | null; metaPixel?: string | null; gtm?: string | null } }
  const have = String(g.tracking?.gtm || '').trim()
  if (have) return /^off$/i.test(have) ? 'Tag Manager is switched off in the dashboard, left alone' : `the dashboard already has ${have}, left alone`
  await payload.updateGlobal({
    slug: 'site-settings', depth: 0, overrideAccess: true,
    data: { tracking: { ga4: g.tracking?.ga4 ?? '', metaPixel: g.tracking?.metaPixel ?? '', gtm: want } } as never,
  })
  return `Google Tag Manager ID set to ${want} (the field was blank)`
}

export const UPDATES: Update[] = [
  {
    id: 'v1.6.0-privacy-policy',
    describe: 'The privacy policy replaces the "to be supplied" placeholder',
    async apply(payload) {
      const doc = await pageDoc(payload, 'privacy-policy')
      if (!doc) return 'no privacy page in the dashboard'
      const words = JSON.stringify(doc.sections ?? [])
      if (!/Privacy policy to be supplied/i.test(words)) return 'already has its own wording, left alone'
      const repo = repoPage('privacy-policy')
      await payload.update({
        collection: 'pages', id: doc.id, depth: 0, overrideAccess: true,
        data: {
          sections: repo.sections.map(partToSectionDoc),
          order: JSON.stringify(repo.order),
          meta: {
            ...(doc.meta ?? {}),
            ogImage: relId(doc.meta?.ogImage),
            title: repo.meta.title ?? '',
            description: repo.meta.description ?? '',
            noindex: !!repo.meta.noindex,
          },
        } as never,
      })
      return 'applied'
    },
  },
  {
    id: 'v1.6.0-lauren-photo',
    describe: "Lauren's photo replaces the monogram on the homepage team card",
    async apply(payload) {
      const doc = await pageDoc(payload, 'home')
      const rows = doc?.sections ?? []
      const i = rows.findIndex((s) => s.key === 'team')
      if (!doc || i < 0) return 'no team section in the dashboard'
      const row = rows[i]
      const photo = (row.content ?? []).find((c) => c.fieldId === 'f21')
      if (!photo || relId(photo.image) || photo.builtIn !== '/images/team-lauren-bright.jpg' || !row.template.includes('<!-- LAUREN')) {
        return 'photo already changed, left alone'
      }
      const repo = repoPage('home').sections.find((s) => s.key === 'team')!
      const fresh = partToSectionDoc(repo).content
      const have = new Map((row.content ?? []).map((c) => [c.fieldId, c]))
      // every word the practice may have changed is kept; only the photo and its new sizes come from the release
      const content = fresh.map((c) => {
        if (c.fieldId === 'f21' || c.fieldId === 'f60') return c
        return have.get(c.fieldId) ?? c
      })
      const sections = rows.map((s, n) => (n === i
        ? { ...s, template: repo.template, content: plainRows(content) }
        : { ...s, content: plainRows(s.content ?? []) }))
      await payload.update({ collection: 'pages', id: doc.id, depth: 0, overrideAccess: true, data: { sections } as never })
      return 'applied'
    },
  },
  {
    id: 'v1.7.0-review-page',
    describe: 'The Google review page (/review/) is added to the dashboard',
    async apply(payload) {
      if (await pageDoc(payload, 'review')) return 'already there, left alone'
      const repo = repoPage('review')
      await payload.create({ collection: 'pages', depth: 0, overrideAccess: true, data: pageToDoc(repo, { title: repo.name, sortOrder: 2 }) as never })
      return 'applied'
    },
  },
  {
    id: 'v1.7.0-privacy-questionnaire',
    describe: 'The privacy policy gains a section on the new patient questionnaire (for Lorna to approve)',
    async apply(payload) {
      const doc = await pageDoc(payload, 'privacy-policy')
      const rows = doc?.sections ?? []
      const i = rows.findIndex((r) => (r.content ?? []).some((c) => c.fieldId === 'f60'))
      if (!doc || i < 0) return 'no privacy policy section in the dashboard'
      const row = rows[i]
      if (row.template.includes('{{f64}}') || (row.content ?? []).some((c) => c.fieldId === 'f64')) return 'already has the questionnaire section, left alone'
      if (!row.template.includes('<h2>{{f60}}</h2>')) return 'the policy has been restructured, left alone (add the section by hand)'
      const repo = repoPage('privacy-policy').sections[0]
      const fresh = partToSectionDoc(repo).content
      const added = fresh.filter((c) => ['f64', 'f65', 'f66', 'f67'].includes(c.fieldId))
      const content = (row.content ?? []).map((c) => {
        // the contact section moves from 14 to 15, only if its heading is still the standard one
        if (c.fieldId === 'f60' && /^14\. Changes to this policy/.test(String(c.text ?? ''))) return { ...c, ...(fresh.find((f) => f.fieldId === 'f60') ?? {}) }
        if (c.fieldId === 'f2') return { ...c, ...(fresh.find((f) => f.fieldId === 'f2') ?? {}) }
        return c
      })
      const sections = rows.map((r, n) => (n === i
        ? { ...r, template: r.template.replace('<h2>{{f60}}</h2>', '<h2>{{f64}}</h2><p>{{f65}}</p><p>{{f66}}</p><p>{{f67}}</p><h2>{{f60}}</h2>'), content: plainRows([...content, ...added]) }
        : { ...r, content: plainRows(r.content ?? []) }))
      await payload.update({ collection: 'pages', id: doc.id, depth: 0, overrideAccess: true, data: { sections } as never })
      return 'applied'
    },
  },
  {
    id: 'v1.8.3-booking-recipients',
    describe: 'Who receives booking emails shows the address that gets them today, so the practice can see and change it',
    async apply(payload) {
      const core = await import('@/booking/core')
      const { resolveTeam } = await import('@/lib/recipients')
      const d = core.db()
      if (!d) return 'no database'
      await core.ensureSchema(d, core.loadConfig())
      // once only: if the practice later empties the list on purpose, it stays empty
      const first = await d.query(`INSERT INTO ape_meta (key, value) VALUES ('release:v1.8.3-booking-recipients', $1) ON CONFLICT DO NOTHING RETURNING key`, [new Date().toISOString()])
      if (!first.length) return 'already applied'
      const s = await payload.findGlobal({ slug: 'site-settings', depth: 0, overrideAccess: true }) as { bookingRecipients?: { address?: string }[] }
      if ((s.bookingRecipients ?? []).some((r) => r?.address)) return 'already has a list, left alone'
      const today = resolveTeam([]).list
      await payload.updateGlobal({ slug: 'site-settings', depth: 0, overrideAccess: true, context: { noPublishNeeded: true }, data: { bookingRecipients: today.map((address) => ({ address })) } as never })
      return `set to ${today.join(', ')} (the address booking emails already go to)`
    },
  },
  {
    id: 'v1.8.4-qr-media',
    describe: 'The website QR code (PNG and A4 PDF) in the Media Library, so the team can download it',
    async apply(payload) {
      const core = await import('@/booking/core')
      const d = core.db()
      if (!d) return 'no database'
      await core.ensureSchema(d, core.loadConfig())
      // once only (the Media Library may store the PNG under another name, so a name check is not enough)
      const first = await d.query(`INSERT INTO ape_meta (key, value) VALUES ('release:v1.8.4-qr-media', $1) ON CONFLICT DO NOTHING RETURNING key`, [new Date().toISOString()])
      if (!first.length) return 'already applied'
      const out: string[] = []
      for (const [file, alt] of [
        ['ape-website-qr.png', 'QR code for theanxiouspatientexperience.com.au'],
        ['ape-website-qr.pdf', 'QR code for theanxiouspatientexperience.com.au, A4 ready to print'],
      ] as const) {
        const have = await payload.find({ collection: 'media', where: { filename: { equals: file } }, limit: 1, depth: 0, overrideAccess: true })
        if (have.docs.length) { out.push(`${file} already there`); continue }
        try {
          await payload.create({ collection: 'media', overrideAccess: true, depth: 0, filePath: path.join(process.cwd(), 'public', 'qr', file), data: { alt } as never })
          out.push(`${file} added`)
        } catch (err) {
          out.push(`${file} not added (${(err as Error).message}); it is still at /qr/${file}`)
        }
      }
      return out.join('; ')
    },
  },
  {
    id: 'v1.10.0-book-now-steps',
    describe: 'v1.10.0 changed "four simple steps" to five; v1.11.0 went back to four steps, so this no longer does anything',
    async apply() {
      return 'superseded by v1.11.0, nothing to do'
    },
  },
  {
    id: 'v1.11.0-book-now-steps',
    describe: 'Book Now is back to four steps (the terms step became a pop-up), so the introduction says four again',
    async apply(payload) {
      const OLD = 'Book your first appointment and pay your deposit online in five simple steps.'
      const NEW = 'Book your first appointment and pay your deposit online in four simple steps.'
      const doc = await pageDoc(payload, 'book-now')
      if (!doc) return 'no Book Now page in the dashboard'
      let changed = false
      const sections = (doc.sections ?? []).map((r) => ({
        ...r,
        content: plainRows((r.content ?? []).map((c) => {
          // only while it still says five: if the practice has changed it since, it is left alone
          if (String(c.text ?? '').trim() === OLD) { changed = true; return { ...c, text: NEW } }
          return c
        })),
      }))
      if (!changed) return 'not "five simple steps", left alone'
      await payload.update({ collection: 'pages', id: doc.id, depth: 0, overrideAccess: true, data: { sections } as never })
      return 'applied'
    },
  },
  {
    id: 'v1.11.0-deposit-policy',
    describe: "Lorna's deposit policy (her email of 18 Nov 2026) replaces the v1.10.0 draft terms, marked approved by her",
    async apply(payload) {
      const terms = await import('@/booking/terms')
      const s = await payload.findGlobal({ slug: 'site-settings', depth: 0, overrideAccess: true }) as { bookingTerms?: Record<string, any> }
      const cur = s.bookingTerms || {}
      const text = String(cur.text || '').trim()
      // nothing saved: the default is already Lorna's wording. Saved and changed from the v1.10.0 draft: left alone.
      if (!text) return "nothing saved, Lorna's wording is the default"
      if (text !== terms.V1_DRAFT_TERMS.trim()) return 'the practice has its own wording, left alone'
      const label = String(cur.consentLabel || '').trim()
      await payload.updateGlobal({
        slug: 'site-settings', depth: 0, overrideAccess: true, context: { noPublishNeeded: true },
        data: {
          bookingTerms: {
            ...cur,
            text: terms.LORNA_V2_TERMS,
            consentLabel: !label || label === terms.V1_CONSENT ? terms.DEFAULT_CONSENT : label,
            version: Math.max(1, Number(cur.version) || 1) + 1,
            changedAt: '2026-11-18T00:00:00.000Z',
            changedBy: 'v1.11.0 release',
            approvedBy: terms.APPROVED_BY_LORNA,
            approvedAt: '2026-11-18T00:00:00.000Z',
          },
        } as never,
      })
      return "applied (Lorna's wording, approved)"
    },
  },
  {
    id: 'v1.12.0-welcome-email-on',
    describe: 'The welcome email is switched on once (it is the patient\'s confirmation on Mark confirmed; Lorna agreed on her call of 18 Nov 2026)',
    async apply(payload) {
      const core = await import('@/booking/core')
      const d = core.db()
      if (!d) return 'no database'
      // once only: if someone switches it off in the dashboard afterwards, that stays
      await d.query(`CREATE TABLE IF NOT EXISTS ape_meta (key text PRIMARY KEY, value text NOT NULL DEFAULT '')`)
      const first = await d.query(`INSERT INTO ape_meta (key, value) VALUES ('release:v1.12.0-welcome-email-on', now()::text) ON CONFLICT DO NOTHING RETURNING key`)
      if (!first.length) return 'already applied once, the dashboard setting is kept'
      const s = await payload.findGlobal({ slug: 'site-settings', depth: 0, overrideAccess: true }) as { questionnaire?: Record<string, any> }
      const q = s.questionnaire || {}
      if (q.welcomeEmailOn) return 'already on'
      await payload.updateGlobal({ slug: 'site-settings', depth: 0, overrideAccess: true, context: { noPublishNeeded: true }, data: { questionnaire: { ...q, welcomeEmailOn: true } } as never })
      return 'switched on (sent when a booking is marked confirmed; the online questionnaire stays as it is)'
    },
  },
  {
    id: 'v1.12.0-welcome-subject',
    describe: 'The welcome email says the appointment is confirmed: subject "Your APE appointment is confirmed" and its first line (only where unchanged)',
    async apply(payload) {
      const qn = await import('@/lib/questionnaire')
      const g = await payload.findGlobal({ slug: 'questionnaire', depth: 0, overrideAccess: true }).catch(() => null) as Record<string, any> | null
      const subject = String(g?.welcomeSubject || '').trim()
      const body = String(g?.welcomeBody || '')
      const data: Record<string, string> = {}
      if (subject === qn.OLD_SUBJECT) data.welcomeSubject = qn.DEFAULT_SUBJECT
      if (body.includes(qn.OLD_FIRST_LINE)) data.welcomeBody = body.split(qn.OLD_FIRST_LINE).join(qn.NEW_FIRST_LINE)
      if (!Object.keys(data).length) return subject || body ? 'nothing to change (new wording already, or the practice has its own)' : 'nothing saved, the new wording is the default'
      await payload.updateGlobal({ slug: 'questionnaire', depth: 0, overrideAccess: true, context: { noPublishNeeded: true }, data: data as never })
      return `applied (${Object.keys(data).join(', ')})`
    },
  },
  {
    id: 'v1.13.0-deposit-policy-age',
    describe: "The deposit policy becomes version 3: Lorna's version 2 plus the age rule (15 and over; under 18 needs a parent or guardian's name), waiting for her approval",
    async apply(payload) {
      const terms = await import('@/booking/terms')
      const s = await payload.findGlobal({ slug: 'site-settings', depth: 0, overrideAccess: true }) as { bookingTerms?: Record<string, any> }
      const cur = s.bookingTerms || {}
      const text = String(cur.text || '').trim()
      if (!text) return 'nothing saved, version 3 is the default'
      if (text !== terms.LORNA_V2_TERMS.trim()) return 'the practice has its own wording, left alone (add the age sentence by hand if wanted)'
      await payload.updateGlobal({
        slug: 'site-settings', depth: 0, overrideAccess: true, context: { noPublishNeeded: true },
        data: { bookingTerms: { ...cur, text: terms.DEFAULT_TERMS, version: Math.max(1, Number(cur.version) || 1) + 1, changedAt: '2026-11-19T00:00:00.000Z', changedBy: 'v1.13.0 release', approvedBy: '', approvedAt: null } } as never,
      })
      return 'applied (version 3, waiting for Lorna\'s approval of the age sentence)'
    },
  },
  {
    id: 'v1.13.0-questionnaire-optional-line',
    describe: 'The questionnaire collection notice gets Lorna\'s line: "Every question is optional, but we kindly request you fill out as much as possible..."',
    async apply(payload) {
      const qn = await import('@/lib/questionnaire')
      const g = await payload.findGlobal({ slug: 'questionnaire', depth: 0, overrideAccess: true }).catch(() => null) as Record<string, any> | null
      const notice = String(g?.collectionNotice || '')
      if (!notice.trim()) return 'nothing saved, the new wording is the default'
      if (!notice.includes(qn.OLD_OPTIONAL_SENTENCE)) return notice.includes('we kindly request') ? 'already has the line' : 'the practice has its own wording, left alone'
      await payload.updateGlobal({ slug: 'questionnaire', depth: 0, overrideAccess: true, context: { noPublishNeeded: true }, data: { collectionNotice: notice.split(qn.OLD_OPTIONAL_SENTENCE).join(qn.NEW_OPTIONAL_SENTENCE) } as never })
      return 'applied'
    },
  },
  {
    id: 'v1.13.0-questionnaire-approved',
    describe: 'Lorna approved the questionnaire wording, the collection notice and privacy section 14 (email of 19 Nov 2026): recorded, and the online questionnaire switched on (it only runs once QUESTIONNAIRE_ENCRYPTION_KEY is set)',
    async apply(payload) {
      const core = await import('@/booking/core')
      const qn = await import('@/lib/questionnaire')
      const d = core.db()
      if (!d) return 'no database'
      // once only: switching it off later in Site Settings > Welcome pack stays off
      await d.query(`CREATE TABLE IF NOT EXISTS ape_meta (key text PRIMARY KEY, value text NOT NULL DEFAULT '')`)
      const first = await d.query(`INSERT INTO ape_meta (key, value) VALUES ('release:v1.13.0-questionnaire-approved', now()::text) ON CONFLICT DO NOTHING RETURNING key`)
      if (!first.length) return 'already applied once, the dashboard settings are kept'
      const s = await payload.findGlobal({ slug: 'site-settings', depth: 0, overrideAccess: true }) as { questionnaire?: Record<string, any> }
      const q = s.questionnaire || {}
      await payload.updateGlobal({
        slug: 'site-settings', depth: 0, overrideAccess: true, context: { noPublishNeeded: true },
        data: { questionnaire: { ...q, noticeApproved: true, noticeApprovedBy: qn.APPROVED_BY_LORNA_QN, noticeApprovedAt: '2026-11-19T03:35:00.000Z', onlineOn: true } } as never,
      })
      return qn.encryptionKeySet() ? 'approved and switched on (the encryption key is set)' : 'approved and switched on; it stays off until QUESTIONNAIRE_ENCRYPTION_KEY is set in Vercel'
    },
  },
  {
    id: 'v1.13.0-privacy-guardian',
    describe: "The privacy policy says a parent or guardian's name is collected for patients under 18 (for Lorna to approve)",
    async apply(payload) {
      const doc = await pageDoc(payload, 'privacy-policy')
      const SENTENCE = " If the patient is under 18 at the appointment, we also collect a parent or guardian's name, so we know who is responsible for the booking."
      const rows = doc?.sections ?? []
      let found = false
      let changed = false
      const sections = rows.map((r) => ({
        ...r,
        content: plainRows((r.content ?? []).map((c) => {
          const t = String((c as { text?: unknown }).text ?? '')
          if (!/When you book online or contact us/.test(t)) return c
          found = true
          if (/guardian/i.test(t)) return c
          changed = true
          return { ...c, text: t.replace(/\s*$/, '') + SENTENCE }
        })),
      }))
      if (!doc || !found) return 'no booking paragraph in the privacy policy, left alone (add it by hand)'
      if (!changed) return 'already mentions a parent or guardian, left alone'
      await payload.update({ collection: 'pages', id: doc.id, depth: 0, overrideAccess: true, data: { sections } as never })
      return 'applied'
    },
  },
  {
    id: 'v1.13.0-hands-photo',
    describe: 'The homepage hands photo (it shows six fingers) is replaced by Lorna\'s napkin photo, with its own description',
    async apply(payload) {
      const doc = await pageDoc(payload, 'home')
      const rows = doc?.sections ?? []
      const i = rows.findIndex((r) => (r.content ?? []).some((c) => c.builtIn === '/images/ape-hands-comfort.jpg' || String(c.text ?? '').includes('ape-hands-comfort')))
      if (!doc || i < 0) return 'the hands photo is not on the homepage any more, left alone'
      const row = rows[i]
      const photo = (row.content ?? []).find((c) => c.builtIn === '/images/ape-hands-comfort.jpg')
      if (photo && relId(photo.image)) return 'a photo from the Media Library is in that spot, left alone'
      const repo = repoPage('home').sections.find((r) => r.key === row.key)
      if (!repo) return 'section not found in the release, left alone'
      const fresh = new Map(partToSectionDoc(repo).content.map((c) => [c.fieldId, c]))
      // only the photo, its description and its sizes change; every word the practice edited is kept
      const content = (row.content ?? []).map((c) => {
        const isPhoto = c.builtIn === '/images/ape-hands-comfort.jpg' || String(c.text ?? '').includes('ape-hands-comfort') || /One hand resting gently on another/.test(String(c.text ?? ''))
        return isPhoto ? (fresh.get(c.fieldId) ?? c) : c
      })
      const sections = rows.map((r, n) => (n === i ? { ...r, content: plainRows(content) } : { ...r, content: plainRows(r.content ?? []) }))
      await payload.update({ collection: 'pages', id: doc.id, depth: 0, overrideAccess: true, data: { sections } as never })
      return 'applied'
    },
  },
  {
    id: 'v1.15.0-gtm-container',
    describe: 'Site Settings > Tracking gets the Google Tag Manager ID, if the field is blank',
    apply: applyGtmContainer,
  },
  {
    id: 'v1.18.1-privacy-treatment-plans',
    describe: 'The privacy policy gains section 15, "Your treatment plan"; "Changes to this policy" becomes 16',
    async apply(payload) {
      const doc = await pageDoc(payload, 'privacy-policy')
      const rows = doc?.sections ?? []
      const i = rows.findIndex((r) => (r.content ?? []).some((c) => c.fieldId === 'f60'))
      if (!doc || i < 0) return 'no privacy policy section in the dashboard'
      const row = rows[i]
      if (row.template.includes('{{f68}}') || (row.content ?? []).some((c) => c.fieldId === 'f68')) return 'already has the treatment plan section, left alone'
      if (/\b\d{1,2}\.\s+(your\s+)?treatment\s+plans?\b/i.test(JSON.stringify(rows))) return 'already has a numbered treatment plan section, left alone'
      if (!row.template.includes('<h2>{{f60}}</h2>')) return 'the policy has been restructured, left alone (add the section by hand)'
      const repo = repoPage('privacy-policy').sections[0]
      const fresh = partToSectionDoc(repo).content
      const added = fresh.filter((c) => ['f68', 'f69', 'f70', 'f71', 'f72'].includes(c.fieldId))
      const content = (row.content ?? []).map((c) => {
        // the contact section moves from 15 to 16, and the date at the top changes, only if they are still the standard wording
        if (c.fieldId === 'f60' && /^15\. Changes to this policy/.test(String(c.text ?? ''))) return { ...c, ...(fresh.find((f) => f.fieldId === 'f60') ?? {}) }
        if (c.fieldId === 'f2' && /^Last updated:/.test(String(c.text ?? ''))) return { ...c, ...(fresh.find((f) => f.fieldId === 'f2') ?? {}) }
        return c
      })
      const sections = rows.map((r, n) => (n === i
        ? { ...r, template: r.template.replace('<h2>{{f60}}</h2>', '<h2>{{f68}}</h2><p>{{f69}}</p><p>{{f70}}</p><p>{{f71}}</p><p>{{f72}}</p><h2>{{f60}}</h2>'), content: plainRows([...content, ...added]) }
        : { ...r, content: plainRows(r.content ?? []) }))
      await payload.update({ collection: 'pages', id: doc.id, depth: 0, overrideAccess: true, data: { sections } as never })
      return 'applied'
    },
  },
  {
    id: 'v1.18.1-plan-form',
    describe: "Treatment plans: Lorna's own form (her template, with GYA's suggested wording) replaces the placeholder, waiting for her approval",
    async apply() {
      const plans = await import('@/plans/store')
      const cur = await plans.currentForm()
      if (!cur.placeholder) return `form version ${cur.version} is already the practice's own, left alone`
      const form = JSON.parse(fs.readFileSync(path.join(process.cwd(), 'content', 'plans', 'lornas-treatment-plan-form.json'), 'utf8'))
      const saved = await plans.saveForm({ id: 0, email: 'GYA (release v1.18.1)', role: 'admin', practiceOwner: false, canPlans: false }, form)
      return `saved as form version ${saved.version}; Lorna's approval still to be recorded (Treatment plans > Form > Record approval)`
    },
  },
  {
    id: 'v1.18.1-plan-privacy-line',
    describe: 'Treatment plans: the privacy line in the patient email, if it is blank',
    async apply() {
      const core = await import('@/booking/core')
      const d = core.db()
      if (!d) return 'no database'
      await core.ensureSchema(d, core.loadConfig())
      // once only: if the practice later empties the line on purpose, it stays empty
      const first = await d.query(`INSERT INTO ape_meta (key, value) VALUES ('release:v1.18.1-plan-privacy-line', $1) ON CONFLICT DO NOTHING RETURNING key`, [new Date().toISOString()])
      if (!first.length) return 'already applied'
      const plans = await import('@/plans/store')
      const s = await plans.readSettings()
      if (s.privacyLine) return 'already has a line, left alone'
      await plans.saveSettings({ id: 0, email: 'GYA (release v1.18.1)', role: 'admin', practiceOwner: false, canPlans: false }, { privacyLine: plans.PRIVACY_LINE })
      return 'set'
    },
  },
  {
    id: 'v1.19.0-plan-form-approved',
    describe: "Treatment plans: Lorna's written approval of form version 2 (her email of 27 Nov 2026), if it is still the one GYA loaded and not yet approved",
    async apply() {
      const plans = await import('@/plans/store')
      const cur = await plans.currentForm()
      if (cur.approvedAt) return `form version ${cur.version} is already approved, left alone`
      if (cur.placeholder || cur.createdBy !== 'GYA (release v1.18.1)') return `form version ${cur.version} is not the one GYA loaded, left alone (record the approval on Treatment plans > Form)`
      await plans.approveForm(GYA_1190, cur.version, 'Dr Lorna Gladwin, email of 27 Nov 2026 ("Ok looks great")')
      return `form version ${cur.version} approved`
    },
  },
  {
    id: 'v1.19.0-plan-link-dob',
    describe: 'Treatment plans: sent by secure link that asks for the date of birth (Lorna, 27 Nov 2026)',
    async apply() {
      const core = await import('@/booking/core')
      const d = core.db()
      if (!d) return 'no database'
      await core.ensureSchema(d, core.loadConfig())
      const first = await d.query(`INSERT INTO ape_meta (key, value) VALUES ('release:v1.19.0-plan-link-dob', $1) ON CONFLICT DO NOTHING RETURNING key`, [new Date().toISOString()])
      if (!first.length) return 'already applied'
      const plans = await import('@/plans/store')
      await plans.saveSettings(GYA_1190, { sendMode: 'link', askDob: true })
      return 'set: secure link, date of birth asked'
    },
  },
  {
    id: 'v1.19.0-plan-practice-details',
    describe: 'Treatment plans: the practice details at the bottom of every plan, from Site Settings, if they are blank',
    async apply() {
      const core = await import('@/booking/core')
      const d = core.db()
      if (!d) return 'no database'
      await core.ensureSchema(d, core.loadConfig())
      const first = await d.query(`INSERT INTO ape_meta (key, value) VALUES ('release:v1.19.0-plan-practice-details', $1) ON CONFLICT DO NOTHING RETURNING key`, [new Date().toISOString()])
      if (!first.length) return 'already applied'
      const plans = await import('@/plans/store')
      const cur = await plans.readSettings()
      if (plans.practiceLines(cur.practice).length) return 'already has practice details, left alone'
      const { getSettings } = await import('@/lib/site')
      const s = getSettings() as unknown as { practiceName?: string; apeEmail?: string; receptionEmail?: string; clinic?: { name?: string; street?: string; suburb?: string; state?: string; postcode?: string } }
      const c = s.clinic || {}
      const practice = {
        apeName: String(s.practiceName || ''), apeEmail: String(s.apeEmail || ''),
        clinicName: String(c.name || ''), clinicAddress: [c.street, [c.suburb, c.state, c.postcode].filter(Boolean).join(' ')].filter(Boolean).join(', '), clinicEmail: String(s.receptionEmail || ''),
      }
      await plans.saveSettings(GYA_1190, { practice })
      return `set from Site Settings: ${plans.practiceLines((await plans.readSettings()).practice).join(' / ')}`
    },
  },
  {
    id: 'v1.19.0-plan-permission-all',
    describe: 'Treatment plans: "Can create and view treatment plans" for every login (Lorna, 27 Nov 2026: "All users can create and view plans")',
    async apply() {
      const core = await import('@/booking/core')
      const d = core.db()
      if (!d) return 'no database'
      await core.ensureSchema(d, core.loadConfig())
      // once only: anyone the practice later takes the permission away from keeps it off
      const first = await d.query(`INSERT INTO ape_meta (key, value) VALUES ('release:v1.19.0-plan-permission-all', $1) ON CONFLICT DO NOTHING RETURNING key`, [new Date().toISOString()])
      if (!first.length) return 'already applied'
      const r = await d.query<{ email: string }>(`UPDATE users SET can_treatment_plans = true WHERE coalesce(can_treatment_plans, false) = false RETURNING email`)
      const { logAccess } = await import('@/lib/access')
      for (const x of r) await logAccess({ by: GYA_1190.email, for: x.email, change: 'treatment plans: given', note: 'all users, at the practice owner\'s request (27 Nov 2026)' })
      const plans = await import('@/plans/store')
      await plans.logPlan({ by: GYA_1190.email, action: 'access given to all users', note: `${r.length} login${r.length === 1 ? '' : 's'}, at the practice owner's request (27 Nov 2026)` })
      return `given to ${r.length} login${r.length === 1 ? '' : 's'}`
    },
  },
  {
    id: 'v1.24.0-privacy-questionnaire-link',
    describe: "Privacy policy section 14: the paragraph on asking for the questionnaire link and text messages (Lorna approved the wording, 6 Dec 2026), only if it still has the old wording",
    async apply(payload) {
      const doc = await pageDoc(payload, 'privacy-policy')
      const rows = doc?.sections ?? []
      const i = rows.findIndex((r) => (r.content ?? []).some((c) => c.fieldId === 'f65'))
      if (!doc || i < 0) return 'no section 14 in the dashboard, left alone'
      const row = rows[i]
      const cur = (row.content ?? []).find((c) => c.fieldId === 'f65')
      const fresh = partToSectionDoc(repoPage('privacy-policy').sections[0]).content
      const want = fresh.find((f) => f.fieldId === 'f65')
      if (!want) return 'the repository has no section 14 paragraph, left alone'
      if (evenOut(cur?.text) === evenOut(want.text)) return 'already has the approved wording'
      if (evenOut(cur?.text) !== evenOut(S14_OLD)) return 'section 14 has been changed in the dashboard, left alone (change it by hand if it should match)'
      const date = fresh.find((f) => f.fieldId === 'f2')
      // the "Last updated" line moves on too, but only if it is still the date GYA set
      const content = (row.content ?? []).map((c) => (c.fieldId === 'f65' ? { ...c, text: want.text } : c.fieldId === 'f2' && date && evenOut(c.text) === S14_DATE_OLD ? { ...c, text: date.text } : c))
      const sections = rows.map((r, n) => (n === i ? { ...r, content: plainRows(content) } : { ...r, content: plainRows(r.content ?? []) }))
      await payload.update({ collection: 'pages', id: doc.id, depth: 0, overrideAccess: true, data: { sections } as never })
      return 'applied'
    },
  },
  {
    id: 'v1.26.0-practice-photos',
    describe: "The practice's scenic photos: the hallway in \"You deserve to feel heard\", a new \"Where you'll be\" strip before the FAQs, and the entrance beside the Book Now details. Only where the page still has GYA's layout",
    async apply(payload) {
      const out: string[] = []
      const home = await pageDoc(payload, 'home')
      if (!home) return 'no homepage in the dashboard'
      let rows = home.sections ?? []
      let order = parseOrderJson(home.order)
      let changed = false
      const repoHome = repoPage('home')

      // 1. the wide hallway photo, in the spot GYA reserved for practice photos
      const mi = rows.findIndex((r) => r.key === 'meet-the-team')
      const meet = rows[mi]
      const repoMeet = repoHome.sections.find((r) => r.key === 'meet-the-team')
      const frame = repoMeet?.template.match(/<div class="frame wide hero-banner practice-banner[\s\S]*?<\/picture><\/div>/)?.[0]
      if (mi < 0 || !meet) out.push('no "You deserve to feel heard" section, hallway photo left out')
      else if (meet.template.includes('{{f4}}') || (meet.content ?? []).some((c) => c.fieldId === 'f4')) out.push('hallway photo spot already used, left alone')
      else if (!RESERVED.test(meet.template) || !frame || !repoMeet) out.push('"You deserve to feel heard" has been changed, hallway photo left out (add it by hand)')
      else {
        const fresh = partToSectionDoc(repoMeet).content.filter((c) => ['f4', 'f5', 'f6'].includes(c.fieldId))
        rows = rows.map((r, n) => (n === mi ? { ...r, template: r.template.replace(RESERVED, frame), content: [...(r.content ?? []), ...fresh] } : r))
        changed = true
        out.push('hallway photo added')
      }

      // 2. the new "Where you'll be" section, just before the FAQs
      const repoWhere = repoHome.sections.find((r) => r.key === 'where-youll-be')
      if (rows.some((r) => r.key === 'where-youll-be')) out.push('"Where you\'ll be" already there, left alone')
      else if (!repoWhere) out.push('the release has no "Where you\'ll be" section')
      else {
        let at = rows.findIndex((r) => r.key === 'faqs')
        if (at < 0) at = rows.findIndex((r) => r.key === 'book')
        if (at < 0) out.push('no FAQs or booking section to place "Where you\'ll be" before, left out (add it by hand)')
        else {
          rows = [...rows.slice(0, at), partToSectionDoc(repoWhere), ...rows.slice(at)]
          // the order points at sections by position: everything from the FAQs on moves down one
          const shifted: string[] = []
          for (const step of order) {
            const m = /^section:(\d+)$/.exec(step)
            if (m && Number(m[1]) === at) shifted.push(`section:${at}`)
            shifted.push(m && Number(m[1]) >= at ? `section:${Number(m[1]) + 1}` : step)
          }
          if (!shifted.includes(`section:${at}`)) shifted.push(`section:${at}`)
          order = shifted
          changed = true
          out.push('"Where you\'ll be" added before the FAQs')
        }
      }
      if (changed) {
        const sections = rows.map((r) => ({ ...r, content: plainRows(r.content ?? []) }))
        await payload.update({ collection: 'pages', id: home.id, depth: 0, overrideAccess: true, data: { sections, order: JSON.stringify(order) } as never })
      }

      // 3. the entrance photo beside the appointment details on Book Now
      const book = await pageDoc(payload, 'book-now')
      const bi = (book?.sections ?? []).findIndex((r) => r.key === 's2')
      const brow = book?.sections?.[bi]
      const repoBook = repoPage('book-now').sections.find((r) => r.key === 's2')
      if (!book || !brow || !repoBook) out.push('no Book Now appointment card, entrance photo left out')
      else if (brow.template.includes('{{f12}}') || (brow.content ?? []).some((c) => c.fieldId === 'f12')) out.push('Book Now photo already there, left alone')
      else if (!brow.template.includes(CARD_OLD)) out.push('the Book Now card has been changed, entrance photo left out (add it by hand)')
      else {
        const photo = repoBook.template.match(/<div class="appt-photo">[\s\S]*?<\/picture><\/div><\/div>/)?.[0]
        if (!photo) out.push('the release has no Book Now photo')
        else {
          const fresh = partToSectionDoc(repoBook).content.filter((c) => ['f12', 'f13', 'f14'].includes(c.fieldId))
          const sections = (book.sections ?? []).map((r, n) => (n === bi
            ? { ...r, template: r.template.replace(CARD_OLD, `<div class="appt-card has-photo reveal">${photo}<div>`), content: plainRows([...(r.content ?? []), ...fresh]) }
            : { ...r, content: plainRows(r.content ?? []) }))
          await payload.update({ collection: 'pages', id: book.id, depth: 0, overrideAccess: true, data: { sections } as never })
          out.push('Book Now entrance photo added')
        }
      }

      // 4. the photos in the Media Library, once (the practice may later rename or delete them)
      const core = await import('@/booking/core')
      const d = core.db()
      if (!d) return [...out, 'no database for the Media Library step'].join('; ')
      await core.ensureSchema(d, core.loadConfig())
      const first = await d.query(`INSERT INTO ape_meta (key, value) VALUES ('release:v1.26.0-practice-photos-media', $1) ON CONFLICT DO NOTHING RETURNING key`, [new Date().toISOString()])
      if (!first.length) return [...out, 'Media Library photos already added'].join('; ')
      for (const [file, alt] of PRACTICE_PHOTOS) {
        const have = await payload.find({ collection: 'media', where: { filename: { equals: file } }, limit: 1, depth: 0, overrideAccess: true })
        if (have.docs.length) { out.push(`${file} already in the Media Library`); continue }
        try {
          await payload.create({ collection: 'media', overrideAccess: true, depth: 0, filePath: path.join(process.cwd(), 'public', 'images', file), data: { alt } as never })
          out.push(`${file} added to the Media Library`)
        } catch (err) {
          out.push(`${file} not added to the Media Library (${(err as Error).message}); the site still uses /images/${file}`)
        }
      }
      return out.join('; ')
    },
  },
  {
    id: 'v1.26.1-practice-photos-recentred',
    describe: "The practice photos re-centred (Rowayne, 15 Dec 2026): new crops of the hallway, shopfront, door, plant wall and desk, only where a photo is still the one v1.26.0 put there",
    async apply(payload) {
      const out: string[] = []
      for (const slug of ['home', 'book-now']) {
        const doc = await pageDoc(payload, slug)
        if (!doc) { out.push(`${slug}: not in the dashboard`); continue }
        let n = 0
        const sections = (doc.sections ?? []).map((r) => {
          const rows = r.content ?? []
          // a photo is swapped only while it is still GYA's v1.26.0 file and not a Media Library pick; then its sizes and description follow
          const swap = new Set(rows.filter((c) => c.kind === 'image' && !relId(c.image) && RECENTRED[String(c.builtIn ?? '')]).map((c) => c.fieldId))
          const near = (id: string) => { const k = Number(id.slice(1)); return [`f${k - 1}`, `f${k - 2}`].some((x) => swap.has(x)) }
          const content = rows.map((c) => {
            if (swap.has(c.fieldId)) { n++; return { ...c, builtIn: RECENTRED[String(c.builtIn)] } }
            const t = String(c.text ?? '')
            if ((c.kind === 'srcset' && c.of && swap.has(c.of)) || (c.kind === 'alt' && near(c.fieldId))) {
              if (RECENTRED[t]) { n++; return { ...c, text: RECENTRED[t] } }
            }
            return c
          })
          return { ...r, content: plainRows(content) }
        })
        if (!n) { out.push(`${slug}: nothing to change (already re-centred, or changed in the dashboard)`); continue }
        await payload.update({ collection: 'pages', id: doc.id, depth: 0, overrideAccess: true, data: { sections } as never })
        out.push(`${slug}: ${n} photo field${n === 1 ? '' : 's'} updated`)
      }
      const core = await import('@/booking/core')
      const d = core.db()
      if (!d) return [...out, 'no database for the Media Library step'].join('; ')
      await core.ensureSchema(d, core.loadConfig())
      const first = await d.query(`INSERT INTO ape_meta (key, value) VALUES ('release:v1.26.1-practice-photos-media', $1) ON CONFLICT DO NOTHING RETURNING key`, [new Date().toISOString()])
      if (!first.length) return [...out, 'Media Library photos already added'].join('; ')
      for (const [file, alt] of PRACTICE_PHOTOS) {
        // the Media Library may have stored it under a changed size number (ape-scenic-door-1156.webp), so match on the photo's name
        const have = await payload.find({ collection: 'media', where: { filename: { like: file.replace(/-\d+\.webp$/, '') } }, limit: 1, depth: 0, overrideAccess: true })
        if (have.docs.length) { out.push(`${file} already in the Media Library`); continue }
        try {
          await payload.create({ collection: 'media', overrideAccess: true, depth: 0, filePath: path.join(process.cwd(), 'public', 'images', file), data: { alt } as never })
          out.push(`${file} added to the Media Library`)
        } catch (err) {
          out.push(`${file} not added to the Media Library (${(err as Error).message}); the site still uses /images/${file}`)
        }
      }
      return out.join('; ')
    },
  },
  {
    id: 'v1.26.2-front-door-sign',
    describe: "\"Where you'll be\" tile 2: the front door photo centred on the sign (Lorna, 16 Dec 2026), only while the tile still holds the v1.26.1 photo",
    async apply(payload) {
      const out: string[] = []
      const doc = await pageDoc(payload, 'home')
      const rows = doc?.sections ?? []
      const i = rows.findIndex((r) => r.key === 'where-youll-be')
      if (!doc || i < 0) return 'no "Where you\'ll be" section in the dashboard, left alone'
      const content = rows[i].content ?? []
      const photo = content.find((c) => c.kind === 'image' && !relId(c.image) && DOOR_SIGN[String(c.builtIn ?? '')])
      if (!photo) out.push('tile 2 is not the v1.26.1 door photo (already changed, or changed in the dashboard), left alone')
      else {
        const k = Number(photo.fieldId.slice(1))
        const next = content.map((c) => {
          if (c.fieldId === photo.fieldId) return { ...c, builtIn: DOOR_SIGN[String(c.builtIn)] }
          const t = String(c.text ?? '')
          if (((c.kind === 'srcset' && c.of === photo.fieldId) || (c.kind === 'alt' && c.fieldId === `f${k + 1}`)) && DOOR_SIGN[t]) return { ...c, text: DOOR_SIGN[t] }
          return c
        })
        const sections = rows.map((r, n) => ({ ...r, content: plainRows(n === i ? next : (r.content ?? [])) }))
        await payload.update({ collection: 'pages', id: doc.id, depth: 0, overrideAccess: true, data: { sections } as never })
        out.push('tile 2 now shows the door with its sign')
      }
      const core = await import('@/booking/core')
      const d = core.db()
      if (!d) return [...out, 'no database for the Media Library step'].join('; ')
      await core.ensureSchema(d, core.loadConfig())
      const first = await d.query(`INSERT INTO ape_meta (key, value) VALUES ('release:v1.26.2-front-door-sign-media', $1) ON CONFLICT DO NOTHING RETURNING key`, [new Date().toISOString()])
      if (!first.length) return [...out, 'Media Library photo already added'].join('; ')
      const file = 'ape-scenic-door-sign-980.webp'
      const have = await payload.find({ collection: 'media', where: { filename: { like: 'ape-scenic-door-sign' } }, limit: 1, depth: 0, overrideAccess: true })
      if (have.docs.length) return [...out, `${file} already in the Media Library`].join('; ')
      try {
        await payload.create({ collection: 'media', overrideAccess: true, depth: 0, filePath: path.join(process.cwd(), 'public', 'images', file), data: { alt: DOOR_SIGN['The front door open onto a calm waiting area with a cushioned bench and timber floors'] } as never })
        out.push(`${file} added to the Media Library`)
      } catch (err) {
        out.push(`${file} not added to the Media Library (${(err as Error).message}); the site still uses /images/${file}`)
      }
      return out.join('; ')
    },
  },
]
