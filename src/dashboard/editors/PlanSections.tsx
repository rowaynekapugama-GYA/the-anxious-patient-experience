'use client'
/**
 * v1.24.0: adding or removing sections in one patient's plan, without changing the form, a template or any other plan.
 *
 * On a draft, each section of the form has "Remove from this plan" (or a lock, with the reason, when every plan needs
 * it), and "Add a section" sits between sections and at the end, with three choices: a section of the form this plan
 * does not show, a paragraph from the library as its own section, or a new section for this patient only (a heading,
 * text and an optional list). Removed sections are listed at the bottom with "Put back", and anything typed in them
 * comes back too. A finalised plan shows only its own sections, in its own order.
 *
 * What is printed comes from the same rules on the server (effectiveForm in src/plans/form.ts), so the screen, the
 * PDF, Print and the patient's link always agree.
 */
import React, { useState } from 'react'
import { Modal, Notice } from '../ui/fields'
import { lockReason, planShape, sectionHasContent, fillText, ADDED_MAX, LIST_MAX, NO_LAYOUT, type AddedSection, type Answers, type FormDef, type Layout, type MergeContext, type Section, type ShapeEntry } from '@/plans/form'

export type PickedBlock = { id: number; name: string; body: string }

const LockIcon = () => (
  <svg className="plan-lock-icon" viewBox="0 0 16 16" width="14" height="14" aria-hidden="true" focusable="false">
    <path fill="currentColor" d="M8 1.5a3.5 3.5 0 0 0-3.5 3.5v2H4a1.5 1.5 0 0 0-1.5 1.5v5A1.5 1.5 0 0 0 4 15h8a1.5 1.5 0 0 0 1.5-1.5v-5A1.5 1.5 0 0 0 12 7h-.5V5A3.5 3.5 0 0 0 8 1.5Zm-2 3.5a2 2 0 1 1 4 0v2H6V5Z" />
  </svg>
)

const newId = (l: Layout) => { let n = l.added.length + 1; const have = new Set(l.added.map((a) => a.id)); while (have.has(`added_${n}`)) n++; return `added_${n}` }
/** where a section goes: the place of the "Add a section" button pressed (the number of visible sections above it) */
function insertAt(l: Layout, visible: string[], pos: number, key: string): string[] {
  const order = l.order.filter((k) => k !== key)
  if (pos >= visible.length) return [...order, key]
  const before = visible[pos]
  const at = order.indexOf(before)
  order.splice(at < 0 ? order.length : at, 0, key)
  return order
}
/** a form section put back goes after the one before it on the form */
function putBackForm(l: Layout, sid: string): Layout {
  return { ...l, removed: l.removed.filter((x) => x !== sid) }
}

export function PlanSections({ form, answers, layout, locked, ctx, renderSection, onLayout, pickLibrary }: {
  form: FormDef
  answers: Answers
  layout: Layout | null
  /** a finalised plan: shown as printed, nothing can change */
  locked: boolean
  ctx: MergeContext
  /** the inside of a form section (fixed wording, fields, added paragraphs), as the editor already shows it */
  renderSection: (sec: Section) => React.ReactNode
  /** now: a section taken out, put back, added or moved (saved straight away); otherwise typing (saved when it stops) */
  onLayout: (l: Layout, now?: boolean) => void
  pickLibrary: (then: (b: PickedBlock) => void) => void
}) {
  const [adding, setAdding] = useState<number | null>(null)
  const [confirm, setConfirm] = useState<ShapeEntry | null>(null)
  const l: Layout = layout || { ...NO_LAYOUT, order: form.sections.map((x) => x.id) }
  const shape = planShape(form, layout)
  const visible = shape.filter((e) => !e.removed)
  const removed = shape.filter((e) => e.removed)
  const keys = visible.map((e) => e.key)
  const full: Layout = { ...l, order: shape.map((e) => e.key) }

  const remove = (e: ShapeEntry) => {
    if (e.kind === 'form') onLayout({ ...full, removed: [...full.removed, e.key] }, true)
    else onLayout({ ...full, added: full.added.map((a) => (a.id === e.key ? { ...a, removed: true } : a)) }, true)
  }
  const ask = (e: ShapeEntry) => {
    const has = e.kind === 'form' ? sectionHasContent(e.section, answers) : !!(e.added.heading || e.added.text || (e.added.list || []).some(Boolean))
    if (has) setConfirm(e); else remove(e)
  }
  const putBack = (e: ShapeEntry) => {
    if (e.kind === 'form') onLayout(putBackForm(full, e.key), true)
    else onLayout({ ...full, added: full.added.map((a) => (a.id === e.key ? { ...a, removed: false } : a)) }, true)
  }
  const setAdded = (id: string, patch: Partial<AddedSection>) => onLayout({ ...full, added: full.added.map((a) => (a.id === id ? { ...a, ...patch } : a)) })
  const deleteAdded = (id: string) => onLayout({ ...full, added: full.added.filter((a) => a.id !== id), order: full.order.filter((k) => k !== id) }, true)
  const move = (id: string, dir: -1 | 1) => {
    const i = keys.indexOf(id)
    const j = i + dir
    if (j < 0 || j >= keys.length) return
    const order = full.order.filter((k) => k !== id)
    const at = order.indexOf(keys[j])
    order.splice(dir < 0 ? at : at + 1, 0, id)
    onLayout({ ...full, order }, true)
  }
  const addNew = (pos: number, a: Omit<AddedSection, 'id'>) => {
    const id = newId(full)
    onLayout({ ...full, added: [...full.added, { ...a, id }], order: insertAt(full, keys, pos, id) }, true)
    setAdding(null)
    setTimeout(() => document.querySelector<HTMLInputElement>(`[data-added="${id}"] input`)?.focus(), 50)
  }
  const liveAdded = full.added.filter((a) => !a.removed).length

  const addButton = (pos: number) => locked ? null : (
    <div className="plan-add-between">
      <button type="button" className="btn ghost small" onClick={() => setAdding(pos)} disabled={full.added.length >= ADDED_MAX} data-add-section={pos}>+ Add a section</button>
    </div>
  )

  return (
    <>
      {!locked ? <p className="plan-only-note" data-plan-only-note><b>Changes here are for this patient&apos;s plan only.</b> Removing or adding a section never changes your form, your templates or anyone else&apos;s plan.</p> : null}
      {visible.map((e, n) => (
        <React.Fragment key={e.key}>
          {addButton(n)}
          {e.kind === 'form' ? (
            <section className="panel plan-section" data-section={e.key}>
              <div className="plan-sec-head">
                {e.section.heading ? <h2>{fillText(e.section.heading, ctx)}</h2> : <h2 className="plan-sec-untitled">Untitled section</h2>}
                {locked ? null : (() => {
                  const why = lockReason(form, e.key, answers)
                  return why
                    ? <span className="plan-lock" title={`Every plan needs this section: ${why}.`} data-locked={e.key}><LockIcon /><span>Every plan needs this section<span className="plan-lock-why">: {why}</span></span></span>
                    : <button type="button" className="btn ghost small" onClick={() => ask(e)} data-remove-section={e.key}>Remove from this plan</button>
                })()}
              </div>
              {renderSection(e.section)}
            </section>
          ) : (
            <AddedEditor a={e.added} locked={locked} ctx={ctx} first={n === 0} last={n === visible.length - 1}
              onChange={(p) => setAdded(e.key, p)} onMove={(d) => move(e.key, d)} onRemove={() => ask(e)} />
          )}
        </React.Fragment>
      ))}
      {addButton(visible.length)}

      {!locked && removed.length ? (
        <div className="panel plan-removed" data-removed={removed.length}>
          <h2>Removed from this plan</h2>
          <p className="help" style={{ marginTop: 0 }}>Not on this patient&apos;s plan, its PDF or their link. Put one back and anything typed in it comes back too. Once the plan is finalised, removed sections and anything typed in them are left out for good.</p>
          <ul className="list-plain">{removed.map((e) => (
            <li key={e.key} data-removed-section={e.key}>
              <span className="grow"><b>{e.kind === 'form' ? fillText(e.section.heading || 'Untitled section', ctx) : e.added.heading || 'Untitled section'}</b><br /><span className="help">{e.kind === 'form' ? 'From your form' : e.added.from === 'library' ? 'From your paragraph library' : 'Written for this patient'}</span></span>
              <button type="button" className="btn small" onClick={() => putBack(e)} data-put-back={e.key}>Put back</button>
              {e.kind === 'added' ? <button type="button" className="btn small ghost" onClick={() => deleteAdded(e.key)}>Delete</button> : null}
            </li>
          ))}</ul>
        </div>
      ) : null}

      {adding !== null ? (
        <AddSectionModal removedForm={removed.filter((e): e is Extract<ShapeEntry, { kind: 'form' }> => e.kind === 'form')} ctx={ctx} full={liveAdded >= ADDED_MAX}
          onClose={() => setAdding(null)}
          onForm={(sid) => { onLayout(putBackForm(full, sid), true); setAdding(null) }}
          onLibrary={() => { const pos = adding; setAdding(null); pickLibrary((b) => addNew(pos, { from: 'library', blockId: b.id, heading: b.name, text: b.body })) }}
          onNew={() => addNew(adding, { from: 'new', heading: '', text: '' })} />
      ) : null}

      {confirm ? (
        <Modal title="Remove this section?" narrow onClose={() => setConfirm(null)} footer={<><button className="btn" onClick={() => setConfirm(null)}>Cancel</button><button className="btn primary" onClick={() => { remove(confirm); setConfirm(null) }} data-confirm-remove>Remove from this plan</button></>}>
          <p>This section has text in it. Remove it from this plan?</p>
          <p className="help">It stays with the draft under &quot;Removed from this plan&quot;, and Put back brings it back with what you typed.</p>
        </Modal>
      ) : null}
    </>
  )
}

function AddedEditor({ a, locked, ctx, first, last, onChange, onMove, onRemove }: {
  a: AddedSection; locked: boolean; ctx: MergeContext; first: boolean; last: boolean
  onChange: (p: Partial<AddedSection>) => void; onMove: (d: -1 | 1) => void; onRemove: () => void
}) {
  const tag = a.from === 'library' ? 'From your paragraph library' : 'For this patient only'
  if (locked) {
    return (
      <section className="panel plan-section plan-added" data-added={a.id}>
        <div className="plan-sec-head"><h2>{fillText(a.heading, ctx)}</h2><span className="chip grey">Added: {tag.toLowerCase()}</span></div>
        {a.text ? <div className="plan-fixed paragraph"><p>{fillText(a.text, ctx)}</p></div> : null}
        {(a.list || []).filter(Boolean).length ? <ul className="plan-added-list">{(a.list || []).filter(Boolean).map((x, n) => <li key={n}>{fillText(x, ctx)}</li>)}</ul> : null}
      </section>
    )
  }
  const list = a.list
  return (
    <section className="panel plan-section plan-added" data-added={a.id}>
      <div className="plan-sec-head">
        <span className="chip grey">Added: {tag.toLowerCase()}</span>
        <div className="actions plan-added-actions">
          <button type="button" className="btn ghost small" onClick={() => onMove(-1)} disabled={first} data-move-up={a.id}>Up</button>
          <button type="button" className="btn ghost small" onClick={() => onMove(1)} disabled={last} data-move-down={a.id}>Down</button>
          <button type="button" className="btn ghost small" onClick={onRemove} data-remove-section={a.id}>Remove from this plan</button>
        </div>
      </div>
      <div className="field">
        <label className="lab" htmlFor={`${a.id}-h`}>Heading <span className="req" aria-hidden="true">*</span></label>
        <input id={`${a.id}-h`} className="input plan-added-heading" value={a.heading} maxLength={160} onChange={(e) => onChange({ heading: e.target.value })} placeholder="For example: Looking after your new crown" />
      </div>
      <div className="field">
        <label className="lab" htmlFor={`${a.id}-t`}>Text</label>
        <textarea id={`${a.id}-t`} className="textarea" rows={5} value={a.text} onChange={(e) => onChange({ text: e.target.value })} />
        <div className="help">Printed as you write it. A blank line starts a new paragraph. {'{first_name}'}, {'{appointment_date}'} and {'{dentist}'} are filled in.</div>
      </div>
      {list ? (
        <fieldset className="plan-added-listedit" data-list={list.length}>
          <legend className="lab">List</legend>
          {list.map((x, n) => (
            <div key={n} className="plan-added-item">
              <input className="input" aria-label={`List item ${n + 1}`} value={x} maxLength={400} onChange={(e) => onChange({ list: list.map((y, i) => (i === n ? e.target.value : y)) })} />
              <button type="button" className="btn ghost small" onClick={() => onChange({ list: list.filter((_, i) => i !== n) })} aria-label={`Remove list item ${n + 1}`}>Remove</button>
            </div>
          ))}
          <div className="actions">
            <button type="button" className="btn small" onClick={() => onChange({ list: [...list, ''] })} disabled={list.length >= LIST_MAX}>Add a list item</button>
            {!list.length ? <button type="button" className="btn ghost small" onClick={() => onChange({ list: undefined })}>No list</button> : null}
          </div>
        </fieldset>
      ) : <div className="actions"><button type="button" className="btn ghost small" onClick={() => onChange({ list: [''] })} data-add-list={a.id}>Add a list</button></div>}
    </section>
  )
}

function AddSectionModal({ removedForm, ctx, full, onClose, onForm, onLibrary, onNew }: {
  removedForm: Extract<ShapeEntry, { kind: 'form' }>[]; ctx: MergeContext; full: boolean
  onClose: () => void; onForm: (sid: string) => void; onLibrary: () => void; onNew: () => void
}) {
  return (
    <Modal title="Add a section to this plan" onClose={onClose} footer={<button className="btn" onClick={onClose}>Cancel</button>}>
      <p className="help" style={{ marginTop: 0 }}>Only this patient&apos;s plan changes. Your form and templates stay as they are.</p>
      <div className="plan-add-choices">
        <div className="plan-add-choice" data-add-choice="form">
          <h3>A section from your form</h3>
          {removedForm.length ? <>
            <p className="help">One this plan does not show. It goes back in its usual place on the form, with anything typed in it.</p>
            <ul className="list-plain">{removedForm.map((e) => (
              <li key={e.key}><span className="grow">{fillText(e.section.heading || 'Untitled section', ctx)}</span><button type="button" className="btn small" onClick={() => onForm(e.key)} data-add-form={e.key}>Add</button></li>
            ))}</ul>
          </> : <p className="help">Every section of your form is already in this plan.</p>}
        </div>
        <div className="plan-add-choice" data-add-choice="library">
          <h3>From your paragraph library</h3>
          <p className="help">A paragraph as its own section. The heading starts as the paragraph&apos;s name in your library; change it to suit.</p>
          <button type="button" className="btn small" onClick={onLibrary} disabled={full} data-add-library>Choose a paragraph</button>
        </div>
        <div className="plan-add-choice" data-add-choice="new">
          <h3>A new section for this patient only</h3>
          <p className="help">A heading and your own text, with a list if you want one. It is not saved anywhere else.</p>
          <button type="button" className="btn small primary" onClick={onNew} disabled={full} data-add-new>Write a new section</button>
        </div>
      </div>
      {full ? <Notice tone="info">This plan already has {ADDED_MAX} added sections, the most one plan can have.</Notice> : null}
    </Modal>
  )
}

/** v1.24.0: the Templates screen shows a template's sections as they will start on a plan (changed on a plan, then saved as a template). */
export function TemplateShapeNote({ form, layout }: { form: FormDef; layout: Layout | null }) {
  if (!layout) return null
  const shape = planShape(form, layout)
  const out = shape.filter((e) => e.removed && e.kind === 'form')
  const added = shape.filter((e) => !e.removed && e.kind === 'added')
  if (!out.length && !added.length) return null
  return (
    <Notice tone="info"><div data-template-shape>
      <b>Plans started from this template have their own sections:</b>
      <ul>
        {out.length ? <li>Taken out: {out.map((e) => (e.kind === 'form' ? e.section.heading : '')).join(', ')}</li> : null}
        {added.length ? <li>Added: {added.map((e) => (e.kind === 'added' ? e.added.heading || 'an untitled section' : '')).join(', ')}</li> : null}
      </ul>
      To change them, start a plan from this template, add or remove sections there, and use Save as a new template.
    </div></Notice>
  )
}
