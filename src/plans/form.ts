/**
 * v1.18.0: treatment plans. The form a plan is written on, as data the dashboard can edit (Treatment plans > Form).
 *
 * A form has a title and sections. A section has a heading and items. An item is either something the clinician
 * fills in (a field) or fixed wording printed on every plan (a paragraph or a boxed note). Field types: short text,
 * long text, date, number, currency amount, tick box, choice list (one, or several) and rows (a small table, such as
 * the recommended treatments, with an optional total for a currency column).
 *
 * Every saved change to the form becomes a new numbered version. A plan keeps the version it was written on, so a
 * plan never changes shape after it has been sent. This file has no server code: the dashboard and the PDF both use it.
 */

export type ColumnType = 'text' | 'number' | 'currency'
export type Column = { id: string; label: string; type: ColumnType }
export type FieldType = 'text' | 'textarea' | 'date' | 'number' | 'currency' | 'checkbox' | 'choice' | 'rows'
export type ItemType = FieldType | 'paragraph' | 'callout'

export type Item = {
  id: string
  type: ItemType
  /** the field's label, or a boxed note's heading */
  label: string
  /** help under the field in the dashboard (never printed) */
  help?: string
  /** fixed wording: a paragraph's text, a boxed note's text. {first_name} becomes the patient's first name */
  text?: string
  required?: boolean
  /** choice: the options; multiple: tick several */
  options?: string[]
  multiple?: boolean
  /** rows: the columns, and whether a currency column is totalled */
  columns?: Column[]
  total?: boolean
}
export type Section = { id: string; heading: string; items: Item[] }
export type FormDef = {
  title: string
  subtitle?: string
  /** true for the placeholder GYA shipped: every page of the plan and its PDF says so */
  placeholder?: boolean
  sections: Section[]
}

export const FIELD_TYPES: { type: ItemType; label: string }[] = [
  { type: 'text', label: 'Short text' },
  { type: 'textarea', label: 'Long text' },
  { type: 'date', label: 'Date' },
  { type: 'number', label: 'Number' },
  { type: 'currency', label: 'Currency amount' },
  { type: 'checkbox', label: 'Tick box' },
  { type: 'choice', label: 'Choice list' },
  { type: 'rows', label: 'Rows (a small table)' },
  { type: 'paragraph', label: 'Fixed paragraph (printed as written)' },
  { type: 'callout', label: 'Boxed note (printed as written)' },
]
export const isField = (t: ItemType) => t !== 'paragraph' && t !== 'callout'

/**
 * The placeholder GYA ships, until Lorna's own form is loaded. Plain headings any treatment plan would have, each
 * marked as a placeholder. No clinical wording, treatments, fees or item numbers.
 */
export const PLACEHOLDER_FORM: FormDef = {
  title: 'Your treatment plan',
  subtitle: 'PLACEHOLDER FORM: not approved wording',
  placeholder: true,
  sections: [
    { id: 's1', heading: 'Placeholder: about this plan', items: [
      { id: 'p1', type: 'paragraph', label: 'Opening', text: 'Placeholder text. The practice\'s own opening wording goes here once the form is loaded.' },
    ] },
    { id: 's2', heading: 'Placeholder: what we found', items: [
      { id: 'f1', type: 'textarea', label: 'Placeholder: findings', help: 'Placeholder field.' },
    ] },
    { id: 's3', heading: 'Placeholder: recommended treatment', items: [
      { id: 'f2', type: 'rows', label: 'Placeholder: treatment', total: true, columns: [
        { id: 'c1', label: 'Placeholder: item', type: 'text' },
        { id: 'c2', label: 'Placeholder: notes', type: 'text' },
        { id: 'c3', label: 'Placeholder: fee', type: 'currency' },
      ] },
    ] },
    { id: 's4', heading: 'Placeholder: comfort and pacing', items: [
      { id: 'f3', type: 'choice', label: 'Placeholder: options', multiple: true, options: ['Placeholder option A', 'Placeholder option B'] },
      { id: 'f4', type: 'textarea', label: 'Placeholder: notes' },
    ] },
    { id: 's5', heading: 'Placeholder: next steps', items: [
      { id: 'f5', type: 'date', label: 'Placeholder: date' },
      { id: 'f6', type: 'checkbox', label: 'Placeholder: tick box' },
      { id: 'f7', type: 'text', label: 'Placeholder: short text' },
      { id: 'f8', type: 'number', label: 'Placeholder: number' },
      { id: 'f9', type: 'currency', label: 'Placeholder: amount' },
      { id: 'c1', type: 'callout', label: 'Placeholder: a boxed note', text: 'Placeholder text for a boxed note.' },
    ] },
  ],
}

// ---------------------------------------------------------------- cleaning a form definition

const s = (v: unknown, max: number) => String(v ?? '').replace(/\r\n?/g, '\n').replace(/\s*[\u2013\u2014]\s*/g, ', ').replace(/[^\S\n]+\n/g, '\n').trim().slice(0, max)
const one = (v: unknown, max: number) => s(v, max).replace(/\s*\n\s*/g, ' ')
const slug = (v: unknown, fallback: string) => (String(v ?? '').replace(/[^A-Za-z0-9_-]+/g, '').slice(0, 24) || fallback)
const TYPES = new Set<ItemType>(['text', 'textarea', 'date', 'number', 'currency', 'checkbox', 'choice', 'rows', 'paragraph', 'callout'])

/** A form definition from the dashboard, made safe and checked. Throws a plain message if it cannot be used. */
export function cleanForm(raw: unknown): FormDef {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>
  const title = one(r.title, 120)
  if (!title) throw new Error('The form needs a title.')
  const ids = new Set<string>()
  const unique = (id: string) => { let x = id, n = 2; while (ids.has(x)) x = `${id}_${n++}`; ids.add(x); return x }
  const sections: Section[] = (Array.isArray(r.sections) ? r.sections : []).slice(0, 30).map((sec: any, si: number) => {
    const items: Item[] = (Array.isArray(sec?.items) ? sec.items : []).slice(0, 60).map((it: any, ii: number) => {
      const type = (TYPES.has(it?.type) ? it.type : 'text') as ItemType
      const item: Item = { id: unique(slug(it?.id, `i${si + 1}_${ii + 1}`)), type, label: one(it?.label, 200) }
      if (it?.help) item.help = one(it.help, 300)
      if (type === 'paragraph' || type === 'callout') item.text = s(it?.text, 3000)
      if (isField(type) && it?.required) item.required = true
      if (type === 'choice') {
        item.options = [...new Set<string>((Array.isArray(it?.options) ? it.options : []).map((o: unknown) => one(o, 200)).filter(Boolean))].slice(0, 30)
        if (!item.options.length) throw new Error(`"${item.label || 'A choice list'}" needs at least one option.`)
        if (it?.multiple) item.multiple = true
      }
      if (type === 'rows') {
        const cids = new Set<string>()
        item.columns = (Array.isArray(it?.columns) ? it.columns : []).slice(0, 6).map((c: any, ci: number) => {
          let id = slug(c?.id, `c${ci + 1}`); while (cids.has(id)) id += 'x'; cids.add(id)
          return { id, label: one(c?.label, 80), type: (['text', 'number', 'currency'].includes(c?.type) ? c.type : 'text') as ColumnType }
        })
        if (!item.columns!.length) throw new Error(`"${item.label || 'A rows field'}" needs at least one column.`)
        if (it?.total && item.columns!.some((c) => c.type === 'currency')) item.total = true
      }
      if (isField(type) && !item.label) throw new Error('Every field needs a label.')
      if (type === 'paragraph' && !item.text) throw new Error('A fixed paragraph needs its text.')
      return item
    })
    return { id: unique(slug(sec?.id, `s${si + 1}`)), heading: one(sec?.heading, 160), items }
  })
  if (!sections.length) throw new Error('The form needs at least one section.')
  if (!sections.some((x) => x.items.some((i) => isField(i.type)))) throw new Error('The form needs at least one field to fill in.')
  const out: FormDef = { title, sections }
  const sub = one(r.subtitle, 160)
  if (sub) out.subtitle = sub
  if (r.placeholder) out.placeholder = true
  return out
}

// ---------------------------------------------------------------- the answers on a plan

export type Row = Record<string, string>
/** v1.19.0: paragraphs added to a plan from the library, per section id (kept under the answers key EXTRA) */
export type Extras = Record<string, string[]>
export type Value = string | boolean | string[] | Row[] | Extras
export type Answers = Record<string, Value>
/** v1.19.0: the answers key that holds the paragraphs added from the library, by section */
export const EXTRA = '_extra'
export const extrasOf = (a: Answers): Extras => {
  const x = a[EXTRA]
  return x && typeof x === 'object' && !Array.isArray(x) ? x as Extras : {}
}

const money = (v: unknown): string => {
  const t = String(v ?? '').replace(/[$,\s]/g, '')
  if (!t) return ''
  const n = Number(t)
  return Number.isFinite(n) && n >= 0 && n < 10_000_000 ? (Math.round(n * 100) / 100).toFixed(2) : ''
}
const num = (v: unknown): string => {
  const t = String(v ?? '').replace(/[,\s]/g, '')
  if (!t) return ''
  const n = Number(t)
  return Number.isFinite(n) && Math.abs(n) < 1e9 ? String(n) : ''
}
const day = (v: unknown): string => (/^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) ? String(v) : '')

/** The answers kept for a form: only its fields, each in its own shape. Anything else is dropped. */
export function cleanAnswers(form: FormDef, raw: unknown): Answers {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>
  const out: Answers = {}
  for (const sec of form.sections) for (const it of sec.items) {
    if (!isField(it.type)) continue
    const v = r[it.id]
    switch (it.type) {
      case 'text': { const x = one(v, 500); if (x) out[it.id] = x; break }
      case 'textarea': { const x = s(v, 8000); if (x) out[it.id] = x; break }
      case 'date': { const x = day(v); if (x) out[it.id] = x; break }
      case 'number': { const x = num(v); if (x) out[it.id] = x; break }
      case 'currency': { const x = money(v); if (x) out[it.id] = x; break }
      case 'checkbox': if (v === true || v === 'true' || v === 'on') out[it.id] = true; break
      case 'choice': {
        const opts = it.options || []
        if (it.multiple) { const x = (Array.isArray(v) ? v : []).map(String).filter((o) => opts.includes(o)); if (x.length) out[it.id] = [...new Set(x)] }
        else if (opts.includes(String(v ?? ''))) out[it.id] = String(v)
        break
      }
      case 'rows': {
        const cols = it.columns || []
        const rows: Row[] = (Array.isArray(v) ? v : []).slice(0, 40).map((row: any) => {
          const o: Row = {}
          for (const c of cols) {
            const x = c.type === 'currency' ? money(row?.[c.id]) : c.type === 'number' ? num(row?.[c.id]) : one(row?.[c.id], 400)
            if (x) o[c.id] = x
          }
          return o
        }).filter((o) => Object.keys(o).length)
        if (rows.length) out[it.id] = rows
        break
      }
    }
  }
  // v1.19.0: paragraphs from the library, only for sections on this form, up to 12 a section
  const ex = r[EXTRA] && typeof r[EXTRA] === 'object' && !Array.isArray(r[EXTRA]) ? r[EXTRA] as Record<string, unknown> : {}
  const extras: Extras = {}
  for (const sec of form.sections) {
    const list = (Array.isArray(ex[sec.id]) ? ex[sec.id] as unknown[] : []).map((x) => s(x, 4000)).filter(Boolean).slice(0, 12)
    if (list.length) extras[sec.id] = list
  }
  if (Object.keys(extras).length) out[EXTRA] = extras
  return out
}

/**
 * v1.19.0: answers reused for another patient.
 *  - 'template': a plan saved as a template keeps everything except dates (a template is the practice's own wording,
 *    which she can edit on the Templates screen).
 *  - 'previous': starting from an earlier plan keeps only the choices, the tick boxes and the paragraphs added from the
 *    library. Everything typed for that patient (text, notes, dates, numbers, amounts and table rows) is cleared.
 */
export function reuseAnswers(form: FormDef, a: Answers, mode: 'template' | 'previous'): Answers {
  const out: Answers = {}
  for (const sec of form.sections) for (const it of sec.items) {
    if (!isField(it.type) || a[it.id] === undefined) continue
    if (it.type === 'date') continue
    if (mode === 'previous' && it.type !== 'choice' && it.type !== 'checkbox') continue
    out[it.id] = a[it.id]
  }
  const ex = extrasOf(a)
  if (Object.keys(ex).length) out[EXTRA] = ex
  return cleanAnswers(form, out)
}

const filled = (v: Value | undefined) => v !== undefined && v !== '' && !(Array.isArray(v) && !v.length) && v !== false

/** Required fields still empty (labels), checked when the plan is finalised. */
export function missingRequired(form: FormDef, a: Answers): string[] {
  const out: string[] = []
  for (const sec of form.sections) for (const it of sec.items) if (isField(it.type) && it.required && !filled(a[it.id])) out.push(it.label)
  return out
}

/** The total of a rows field's currency column (cents, to avoid rounding drift), or null when it has none. */
export function rowsTotal(it: Item, rows: Row[] | undefined): number | null {
  if (it.type !== 'rows' || !it.total) return null
  const col = (it.columns || []).find((c) => c.type === 'currency')
  if (!col) return null
  return (rows || []).reduce((sum, r) => sum + Math.round(Number(r[col.id] || 0) * 100), 0) / 100
}

export const fmtMoney = (n: number | string) => `$${Number(n).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
export const fmtDayLong = (iso: string) => { const [y, m, d] = iso.split('-').map(Number); return new Intl.DateTimeFormat('en-AU', { timeZone: 'UTC', day: 'numeric', month: 'long', year: 'numeric' }).format(new Date(Date.UTC(y, m - 1, d))) }
/** v1.19.0: what the merge fields in fixed wording and library paragraphs are filled with, from the booking and settings */
export type MergeContext = { firstName: string; appointmentDate?: string; dentist?: string }
export const MERGE_FIELDS = [
  { key: '{first_name}', label: "the patient's first name" },
  { key: '{appointment_date}', label: 'the appointment date' },
  { key: '{dentist}', label: 'the clinician on the plan' },
]
/** Fixed wording with the patient's first name (and, from v1.19.0, the appointment date and the dentist) filled in. */
export const fillText = (t: string, ctx: string | MergeContext) => {
  const c: MergeContext = typeof ctx === 'string' ? { firstName: ctx } : ctx
  return String(t || '')
    .split('{first_name}').join(c.firstName || 'there')
    .split('{appointment_date}').join(c.appointmentDate || 'your appointment')
    .split('{dentist}').join(c.dentist || 'your dentist')
}

// ---------------------------------------------------------------- v1.19.0: the wording checks before a plan is finalised
// (the words themselves are in ./phrases.ts, the one file the build's wording check skips because it names them)

/** All the wording on a plan as the patient reads it: fixed wording, chosen options, ticked boxes and everything typed. */
export function planContext(form: FormDef, a: Answers): string {
  const out: string[] = []
  const ex = extrasOf(a)
  for (const sec of form.sections) {
    out.push(sec.heading)
    for (const it of sec.items) {
      if (!isField(it.type)) { out.push(it.label, it.text || ''); continue }
      const v = a[it.id]
      if (typeof v === 'string') out.push(v)
      else if (v === true) out.push(it.label)
      else if (Array.isArray(v)) out.push(...(v as (string | Row)[]).map((x) => (typeof x === 'string' ? x : Object.values(x).join(' '))))
    }
    out.push(...(ex[sec.id] || []))
  }
  return out.join('\n')
}
/** Every piece of text typed or added for this plan, with where it is (fixed form wording was approved with the form). */
export function planTexts(form: FormDef, a: Answers): { where: string; text: string }[] {
  const out: { where: string; text: string }[] = []
  const ex = extrasOf(a)
  for (const sec of form.sections) {
    for (const it of sec.items) {
      if (!isField(it.type)) continue
      const v = a[it.id]
      if (typeof v === 'string' && (it.type === 'text' || it.type === 'textarea')) out.push({ where: it.label, text: v })
      if (it.type === 'rows' && Array.isArray(v)) (v as Row[]).forEach((r, n) => out.push({ where: `${it.label}, row ${n + 1}`, text: Object.values(r).join(' ') }))
    }
    ;(ex[sec.id] || []).forEach((p, n) => out.push({ where: `${sec.heading || 'Section'}, added paragraph ${n + 1}`, text: p }))
  }
  return out
}

/** The one line printed under a totalled table. */
export const ESTIMATE_LINE = 'This total is an estimate for your treatment as planned today, not an advertised price. It may change if your treatment changes.'

// ---------------------------------------------------------------- v1.24.0: sections added to or removed from one plan
/*
 * While writing one patient's plan, a section of the form can be taken out of that plan, and a section can be added
 * to it: one from the paragraph library (with a heading) or a new one for that patient only. None of this changes the
 * form, a template or any other plan. It is kept with the plan's own content (encrypted with the rest of it), as its
 * layout:
 *   removed  the form's sections taken out of this plan (by section id)
 *   added    the sections added to this plan, each with its heading, its text and an optional list
 *   order    where everything goes. The form's own sections always keep the form's order; added sections sit
 *            between them wherever they were put.
 * A plan without a layout is the whole form, as every plan was before v1.24.0.
 */

export type AddedSection = {
  id: string
  /** 'library': started from a paragraph in the library (blockId); 'new': written for this patient only */
  from: 'library' | 'new'
  blockId?: number
  heading: string
  text: string
  list?: string[]
  /** taken out again while the plan is a draft (it can be put back) */
  removed?: boolean
}
export type Layout = { removed: string[]; added: AddedSection[]; order: string[] }
export const NO_LAYOUT: Layout = { removed: [], added: [], order: [] }
export const ADDED_MAX = 12
export const LIST_MAX = 30

const addedId = (v: unknown) => { const x = String(v ?? '').replace(/[^A-Za-z0-9_]+/g, '').slice(0, 24); return /^added_[A-Za-z0-9_]+$/.test(x) ? x : '' }

/** The order of everything on the plan, removed sections included, with the form's sections in the form's order. */
function arrangeOrder(form: FormDef, added: AddedSection[], raw: unknown): string[] {
  const formIds = form.sections.map((x) => x.id)
  const known = new Set<string>([...formIds, ...added.map((a) => a.id)])
  const order: string[] = []
  for (const k of Array.isArray(raw) ? raw : []) { const x = String(k ?? ''); if (known.has(x) && !order.includes(x)) order.push(x) }
  // a form section the order does not know (new on the form, or no order yet) goes after the one before it on the form
  formIds.forEach((fid, n) => {
    if (order.includes(fid)) return
    const prev = formIds.slice(0, n).reverse().find((p) => order.includes(p))
    order.splice(prev ? order.indexOf(prev) + 1 : 0, 0, fid)
  })
  for (const a of added) if (!order.includes(a.id)) order.push(a.id)
  // the form's sections fill the places the form's sections hold, in the form's order
  const slots = order.map((k, n) => (formIds.includes(k) ? n : -1)).filter((n) => n >= 0)
  slots.forEach((slot, n) => { order[slot] = formIds[n] })
  return order
}

/**
 * Why a section of the form stays in every plan, or null if it can be taken out of one. Three reasons:
 *  - the first section opens the plan (on Lorna's form: "Dear {first_name}" and "This plan is yours ... We'll never
 *    pressure you");
 *  - it has a field the form marks as required (on Lorna's form: Recommended treatment);
 *  - it holds the wording about sedation and its risks, and that wording is on this plan (a fixed paragraph, or an
 *    option such as inhalation sedation that is ticked).
 * The patient details at the top, the practice details at the bottom, the footer on every page and the privacy line
 * in the email are not sections of the form: they are on every plan and cannot be taken out at all.
 */
export function lockReason(form: FormDef, secId: string, answers: Answers = {}): string | null {
  const n = form.sections.findIndex((x) => x.id === secId)
  if (n < 0) return null
  const sec = form.sections[n]
  if (n === 0) return 'it opens the plan'
  const req = sec.items.find((it) => isField(it.type) && it.required)
  if (req) return `${req.label} is required on every plan`
  for (const it of sec.items) {
    if (!isField(it.type) && SEDATION_WORDS.test(`${it.label} ${it.text || ''}`) && RISK_WORDS.test(`${it.label} ${it.text || ''}`)) return 'it has the wording about sedation and its risks'
    if (it.type === 'choice') {
      const v = answers[it.id]
      const ticked = Array.isArray(v) ? v as string[] : typeof v === 'string' ? [v] : []
      if (ticked.some((o) => SEDATION_WORDS.test(o) && RISK_WORDS.test(o))) return 'a ticked option has the wording about sedation and its risks'
    }
  }
  return null
}
/** Locks that do not depend on what is ticked (the first section and required fields): never removed, whatever is saved. */
const fixedLock = (form: FormDef, secId: string) => {
  const r = lockReason(form, secId, {})
  return r && !/sedation/.test(r) ? r : null
}
const SEDATION_WORDS = /\b(sedation|sedated|sedate|happy gas|nitrous|laughing gas|twilight)\b/i
const RISK_WORDS = /\brisks?\b/i

/** A plan's layout from the dashboard, made safe and fitted to the plan's form. Undefined when nothing is changed. */
export function cleanLayout(form: FormDef, raw: unknown): Layout | undefined {
  const r = (raw && typeof raw === 'object' ? raw : {}) as Record<string, any>
  const formIds = form.sections.map((x) => x.id)
  const removed = [...new Set<string>((Array.isArray(r.removed) ? r.removed : []).map(String))].filter((id) => formIds.includes(id) && !fixedLock(form, id))
  const seen = new Set<string>(formIds)
  const added: AddedSection[] = []
  for (const a of (Array.isArray(r.added) ? r.added : []).slice(0, ADDED_MAX)) {
    if (!a || typeof a !== 'object') continue
    let id = addedId(a.id)
    if (!id || seen.has(id)) { let n = added.length + 1; while (seen.has(`added_${n}`)) n++; id = `added_${n}` }
    seen.add(id)
    const x: AddedSection = { id, from: a.from === 'library' ? 'library' : 'new', heading: one(a.heading, 160), text: s(a.text, 8000) }
    if (x.from === 'library' && Number.isInteger(Number(a.blockId)) && Number(a.blockId) > 0) x.blockId = Number(a.blockId)
    const list = (Array.isArray(a.list) ? a.list : []).map((v: unknown) => one(v, 400)).slice(0, LIST_MAX)
    if (Array.isArray(a.list)) x.list = list
    if (a.removed) x.removed = true
    added.push(x)
  }
  if (!removed.length && !added.length) return undefined
  return { removed, added, order: arrangeOrder(form, added, r.order) }
}

export type ShapeEntry =
  | { key: string; kind: 'form'; section: Section; removed: boolean }
  | { key: string; kind: 'added'; added: AddedSection; removed: boolean }
/** Everything on the plan in order, removed sections included (marked), for the editor. */
export function planShape(form: FormDef, layout?: Layout | null): ShapeEntry[] {
  if (!layout) return form.sections.map((section) => ({ key: section.id, kind: 'form' as const, section, removed: false }))
  const byId = new Map(form.sections.map((x) => [x.id, x]))
  const addedById = new Map(layout.added.map((a) => [a.id, a]))
  return arrangeOrder(form, layout.added, layout.order).map((k): ShapeEntry => {
    const sec = byId.get(k)
    if (sec) return { key: k, kind: 'form', section: sec, removed: layout.removed.includes(k) }
    const a = addedById.get(k)!
    return { key: k, kind: 'added', added: a, removed: !!a.removed }
  })
}
const addedEmpty = (a: AddedSection) => !a.heading && !a.text && !(a.list || []).some(Boolean)
/** An added section as a section of the form: its text and its list printed as written (merge fields filled in). */
export function addedAsSection(a: AddedSection): Section {
  const items: Item[] = []
  if (a.text) items.push({ id: `${a.id}__text`, type: 'paragraph', label: '', text: a.text })
  const list = (a.list || []).filter(Boolean)
  if (list.length) items.push({ id: `${a.id}__list`, type: 'paragraph', label: '', text: list.map((x) => `• ${x}`).join('\n') })
  return { id: a.id, heading: a.heading, items }
}
/**
 * The plan as it is printed: the form's sections that are in this plan and the sections added to it, in order. The
 * PDF, Print, the patient's link, the email attachment and the wording checks all read this.
 */
export function effectiveForm(form: FormDef, layout?: Layout | null): FormDef {
  if (!layout) return form
  const sections = planShape(form, layout).filter((e) => !e.removed).flatMap((e) => (e.kind === 'form' ? [e.section] : addedEmpty(e.added) ? [] : [addedAsSection(e.added)]))
  return { ...form, sections }
}
/** The answers of the sections in the plan only (what a removed section had typed in it is left out). */
export function effectiveAnswers(form: FormDef, layout: Layout | null | undefined, a: Answers): Answers {
  if (!layout?.removed.length) return a
  const gone = new Set(layout.removed)
  const ids = new Set(form.sections.filter((x) => gone.has(x.id)).flatMap((x) => x.items.map((i) => i.id)))
  const out: Answers = {}
  for (const [k, v] of Object.entries(a)) if (k !== EXTRA && !ids.has(k)) out[k] = v
  const ex = Object.fromEntries(Object.entries(extrasOf(a)).filter(([k]) => !gone.has(k)))
  if (Object.keys(ex).length) out[EXTRA] = ex
  return out
}
/** Does a removed section still hold something typed or chosen (asked before taking it out)? */
export function sectionHasContent(sec: Section, a: Answers): boolean {
  if ((extrasOf(a)[sec.id] || []).some((p) => String(p).trim())) return true
  return sec.items.some((it) => isField(it.type) && filled(a[it.id]))
}
/**
 * v1.24.0: what the wording checks read. Everything typed or added for this plan (the added sections' headings, text
 * and lists included), the options ticked, and the plan as the patient reads it (removed sections left out), so the
 * sedation risks wording has to be on the plan itself.
 */
export function planWording(form: FormDef, a: Answers, layout?: Layout | null): { texts: { where: string; text: string }[]; context: string; chosen: { where: string; text: string }[] } {
  const f = effectiveForm(form, layout)
  const ans = effectiveAnswers(form, layout, a)
  const texts = planTexts(f, ans)
  for (const e of planShape(form, layout)) {
    if (e.kind !== 'added' || e.removed) continue
    const where = e.added.heading ? `the added section "${e.added.heading}"` : 'an added section'
    const body = [e.added.heading, e.added.text, ...(e.added.list || [])].filter(Boolean).join('\n')
    if (body) texts.push({ where, text: body })
  }
  // options ticked on this plan (checked for sedation without its risks line; see phraseProblems)
  const chosen: { where: string; text: string }[] = []
  for (const sec of f.sections) for (const it of sec.items) {
    if (it.type !== 'choice') continue
    const v = ans[it.id]
    for (const o of Array.isArray(v) ? v as string[] : typeof v === 'string' ? [v] : []) chosen.push({ where: `"${it.label}" (ticked)`, text: o })
  }
  return { texts, context: planContext(f, ans), chosen }
}
/** The layout reused for another plan: the same sections. From an earlier plan, a section written for that patient keeps its heading only. */
export function reuseLayout(form: FormDef, layout: Layout | null | undefined, mode: 'template' | 'previous'): Layout | undefined {
  if (!layout) return undefined
  const added = layout.added.filter((a) => !a.removed).map((a) => (mode === 'previous' && a.from === 'new' ? { ...a, text: '', list: a.list ? [] : undefined } : { ...a }))
  return cleanLayout(form, { removed: layout.removed, added, order: layout.order })
}
/** At finalising: removed sections are left out for good (nothing typed in them is kept), and added ones taken out again are dropped. */
export function settleLayout(form: FormDef, layout: Layout | null | undefined): Layout | undefined {
  if (!layout) return undefined
  return cleanLayout(form, { ...layout, added: layout.added.filter((a) => !a.removed && !addedEmpty(a)) })
}
