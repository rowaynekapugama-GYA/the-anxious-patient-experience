'use client'
/**
 * v1.25.0: Send an email. Lorna writes an email to one patient (a post-treatment check-in, an update) between the
 * APE header and footer, which are already in place and can't be changed here. Saved messages hold wording she reuses;
 * merge fields fill in the patient's details; Preview shows exactly what goes; Send a test goes to her own inbox first.
 * The server checks the wording again and keeps an encrypted copy (src/patient-email/store.ts).
 */
import React, { useCallback, useEffect, useRef, useState } from 'react'
import Link from 'next/link'
import { EditorContent, useEditor, type Editor } from '@tiptap/react'
import StarterKit from '@tiptap/starter-kit'
import { Placeholder } from '@tiptap/extensions'
import { useToast } from '../ui/Toast'
import { Modal, Notice, TextInput } from '../ui/fields'
import { phraseProblems, type PhraseProblem } from '@/plans/phrases'

const API = '/api/dashboard/patient-email'
type Patient = { ref: string; firstName: string; lastName: string; name: string; email: string; appointment: string; bookings: number }
type Message = { id: number; name: string; subject: string; body: string; updatedAt: string; updatedBy: string }
type History = { id: number; ref: string; status: 'sent' | 'failed'; at: string; by: string; subject: string; to: string }
type Data = {
  patient: Patient; draft: { id: number; subject: string; body: string; updatedAt: string; updatedBy: string } | null; history: History[]; messages: Message[]
  frame: { eyebrow: string; footer: string[] }; me: { email: string; name: string }; plan: { available: boolean; reason: string }
  ready: { key: boolean; email: boolean }; mergeFields: { key: string; label: string }[]
}
const ERR: Record<string, string> = {
  no_booking: 'That booking could not be found.',
  no_address: 'This booking has no email address.',
  no_key: 'Sending emails to patients needs the treatment plan encryption key in Vercel (TREATMENT_PLAN_ENCRYPTION_KEY). Please contact GYA.',
  no_email: 'Email is not set up for the website yet.',
  address_changed: 'The email address on the booking changed. Please check it and send again.',
  confirm: 'Please confirm before sending.',
  no_permission: 'Adding a treatment plan link needs "Can create and view treatment plans".',
  off: 'Treatment plans are switched off, so a plan link can\'t be added.',
}
const msg = (e: unknown) => { const m = (e as Error).message || ''; return ERR[m] || m || 'Something went wrong. Please try again.' }
const when = (iso: string | null) => (iso ? new Date(iso).toLocaleString('en-AU', { timeZone: 'Australia/Sydney', day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }) : '')
async function call<T = any>(body: unknown): Promise<T> {
  const res = await fetch(API, { method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) })
  const j = await res.json().catch(() => ({ ok: false, error: 'server_error' }))
  if (res.status === 401) { window.location.href = '/admin/login'; throw new Error('Please sign in again.') }
  if (!res.ok || j.ok === false) throw new Error(j.message || j.error || 'server_error')
  return j as T
}
async function get<T = any>(qs: string): Promise<T> {
  const res = await fetch(`${API}?${qs}`, { credentials: 'include', cache: 'no-store' })
  const j = await res.json().catch(() => ({ ok: false, error: 'server_error' }))
  if (res.status === 401) { window.location.href = '/admin/login'; throw new Error('Please sign in again.') }
  if (!res.ok || j.ok === false) throw new Error(j.error || 'server_error')
  return j as T
}
const isEmptyBody = (html: string) => !html.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').trim()
const editorHtml = (e: Editor) => e.getHTML().replace(/<li><p>([\s\S]*?)<\/p><\/li>/g, '<li>$1</li>')

// ================================================================ the patient search (Dashboard > Send an email)
export function PatientSearch() {
  const [q, setQ] = useState('')
  const [rows, setRows] = useState<{ ref: string; name: string; email: string; appointment: string; bookings: number }[] | null>(null)
  const [err, setErr] = useState('')
  useEffect(() => {
    const t = setTimeout(() => { get<{ patients: typeof rows }>(`q=${encodeURIComponent(q)}`).then((j) => setRows(j.patients)).catch((e) => setErr(msg(e))) }, 250)
    return () => clearTimeout(t)
  }, [q])
  return (
    <div className="panel" data-patient-search>
      <p className="help" style={{ marginTop: 0 }}>Choose the patient to email. You can also press <b>Send an email</b> on a booking.</p>
      <input className="input search" aria-label="Search patients" placeholder="Search by name, email or booking reference" value={q} onChange={(e) => setQ(e.target.value)} />
      {err ? <Notice tone="bad">{err}</Notice> : null}
      {!rows ? <p className="empty">Loading...</p> : !rows.length ? <p className="empty">No patients match.</p> : (
        <ul className="list-plain pm-patients">{rows.map((r) => (
          <li key={r.email} data-patient={r.ref}>
            <span className="grow"><b>{r.name}</b> <span className="help">{r.ref}</span><br /><span className="help">{r.email}, appointment {new Date(r.appointment).toLocaleDateString('en-AU', { timeZone: 'Australia/Sydney', day: 'numeric', month: 'short', year: 'numeric' })}{r.bookings > 1 ? `, ${r.bookings} bookings` : ''}</span></span>
            <Link className="btn small primary" href={`/admin/send-email/${encodeURIComponent(r.ref)}`}>Write an email</Link>
          </li>
        ))}</ul>
      )}
    </div>
  )
}

// ================================================================ the editor
function Bar({ editor, fields, plan, onPlanLink }: { editor: Editor; fields: { key: string; label: string }[]; plan: { available: boolean; reason: string }; onPlanLink: () => void }) {
  const [open, setOpen] = useState(false)
  const b = (label: string, on: boolean, run: () => void, title?: string, data?: string) => (
    <button type="button" className={on ? 'on' : ''} title={title || label} aria-pressed={on} onMouseDown={(e) => e.preventDefault()} onClick={run} data-tool={data}>{label}</button>
  )
  return (
    <div className="tt-bar" role="toolbar" aria-label="Formatting">
      {b('B', editor.isActive('bold'), () => editor.chain().focus().toggleBold().run(), 'Bold', 'bold')}
      {b('I', editor.isActive('italic'), () => editor.chain().focus().toggleItalic().run(), 'Italic', 'italic')}
      {b('Link', editor.isActive('link'), () => {
        const prev = editor.getAttributes('link').href as string | undefined
        const url = window.prompt('Link address (starts with https://)', prev || 'https://')
        if (url === null) return
        if (!url.trim() || url.trim() === 'https://') editor.chain().focus().extendMarkRange('link').unsetLink().run()
        else editor.chain().focus().extendMarkRange('link').setLink({ href: url.trim() }).run()
      }, 'Link', 'link')}
      <span className="sep" />
      {b('Bullet list', editor.isActive('bulletList'), () => editor.chain().focus().toggleBulletList().run(), undefined, 'bullets')}
      {b('Numbered list', editor.isActive('orderedList'), () => editor.chain().focus().toggleOrderedList().run(), undefined, 'numbers')}
      <span className="sep" />
      <span className="pm-insert">
        {b('Insert', open, () => setOpen(!open), 'Insert the patient\'s details', 'insert')}
        {open ? <span className="pm-insert-menu" role="menu">
          {fields.map((f) => <button key={f.key} type="button" role="menuitem" onMouseDown={(e) => e.preventDefault()} onClick={() => { editor.chain().focus().insertContent(f.key).run(); setOpen(false) }} data-merge={f.key}>{f.label} <code>{f.key}</code></button>)}
          <button type="button" role="menuitem" disabled={!plan.available} title={plan.reason} onMouseDown={(e) => e.preventDefault()} onClick={() => { onPlanLink(); setOpen(false) }} data-merge="{plan_link}">Treatment plan link {plan.available ? '' : <span className="help">({plan.reason})</span>}</button>
        </span> : null}
      </span>
      <span className="sep" />
      {b('Undo', false, () => editor.chain().focus().undo().run())}
      {b('Redo', false, () => editor.chain().focus().redo().run())}
    </div>
  )
}

// ================================================================ writing the email
export function PatientEmailComposer({ bookingRef }: { bookingRef: string }) {
  const toast = useToast()
  const [data, setData] = useState<Data | null>(null)
  const [err, setErr] = useState('')
  const [subject, setSubject] = useState('')
  const [body, setBody] = useState('')
  const [saving, setSaving] = useState<'idle' | 'dirty' | 'saving' | 'saved'>('idle')
  const [savedAt, setSavedAt] = useState('')
  const [preview, setPreview] = useState<{ html: string; subject: string; problems: PhraseProblem[] } | null>(null)
  const [width, setWidth] = useState<'desktop' | 'phone'>('desktop')
  const [ask, setAsk] = useState<null | 'send' | 'save-message' | 'manage' | 'replace' | 'discard'>(null)
  const [pending, setPending] = useState<Message | null>(null)
  const [msgName, setMsgName] = useState('')
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState<{ at: string; to: string } | null>(null)
  const [copy, setCopy] = useState<(History & { body: string }) | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const latest = useRef({ subject: '', body: '' })

  const load = useCallback(async () => {
    try {
      const j = await get<Data>(`ref=${encodeURIComponent(bookingRef)}`)
      setData(j)
      return j
    } catch (e) { setErr(msg(e)); return null }
  }, [bookingRef])

  const editor = useEditor({
    immediatelyRender: false,
    extensions: [
      StarterKit.configure({
        heading: false, blockquote: false, codeBlock: false, code: false, horizontalRule: false, strike: false, underline: false,
        link: { openOnClick: false, autolink: true, HTMLAttributes: { target: null, rel: null, class: null } },
      }),
      Placeholder.configure({ placeholder: 'Write your message...' }),
    ],
    content: '',
    onUpdate: ({ editor: e }) => { const h = editorHtml(e); latest.current.body = h; setBody(h); dirty() },
  })
  useEffect(() => () => editor?.destroy(), [editor])
  useEffect(() => {
    if (!editor) return
    void load().then((j) => {
      if (!j) return
      const s = j.draft?.subject || ''
      const h = j.draft?.body || ''
      latest.current = { subject: s, body: h }
      setSubject(s); setBody(h); editor.commands.setContent(h || '', { emitUpdate: false })
      if (j.draft) { setSavedAt(j.draft.updatedAt); setSaving('saved') }
    })
  }, [editor, load])

  const save = useCallback(async () => {
    if (timer.current) { clearTimeout(timer.current); timer.current = null }
    setSaving('saving')
    try { const r = await call<{ draft: { updatedAt: string } }>({ action: 'draft', ref: bookingRef, ...latest.current }); setSavedAt(r.draft.updatedAt); setSaving('saved') } catch (e) { setSaving('dirty'); toast(msg(e), 'bad') }
  }, [bookingRef, toast])
  function dirty() {
    setSaving('dirty'); setSent(null)
    if (timer.current) clearTimeout(timer.current)
    timer.current = setTimeout(() => { void save() }, 2000)
  }
  useEffect(() => {
    const leave = (e: BeforeUnloadEvent) => { if (saving === 'dirty' || saving === 'saving') { e.preventDefault(); e.returnValue = '' } }
    window.addEventListener('beforeunload', leave)
    return () => window.removeEventListener('beforeunload', leave)
  }, [saving])

  if (!data || !editor) return <div className="panel"><p className="empty">{err || 'Loading...'}</p></div>
  const p = data.patient
  const text = editor.getText({ blockSeparator: '\n\n' })
  const problems = phraseProblems([{ where: 'the subject', text: subject }, { where: 'the message', text }], `${subject}\n${text}`)
  const empty = isEmptyBody(body.replace(/\{[a-z_]+\}/g, '').replace(/Hi\s*,/, ''))
  const notReady = !data.ready.key ? ERR.no_key : !data.ready.email ? ERR.no_email : ''
  const canSend = !notReady && !!subject.trim() && !isEmptyBody(body) && !problems.length

  function applyMessage(m: Message) {
    latest.current = { subject: m.subject || latest.current.subject, body: m.body }
    setSubject(latest.current.subject); setBody(m.body); editor!.commands.setContent(m.body || '', { emitUpdate: false })
    dirty(); toast(`Started from "${m.name}".`, 'good')
  }
  async function doPreview() {
    setBusy(true)
    try { const r = await call<{ html: string; subject: string; problems: PhraseProblem[] }>({ action: 'preview', ref: bookingRef, ...latest.current }); setPreview(r) } catch (e) { toast(msg(e), 'bad') } finally { setBusy(false) }
  }
  async function doTest() {
    setBusy(true)
    try { if (saving === 'dirty') await save(); const r = await call<{ to: string }>({ action: 'test', ref: bookingRef, ...latest.current }); toast(`Test sent to ${r.to}, with "TEST:" in the subject. Nothing went to the patient.`, 'good') } catch (e) { toast(msg(e), 'bad') } finally { setBusy(false) }
  }
  async function doSend() {
    setBusy(true)
    try {
      if (saving === 'dirty') await save()
      const r = await call<{ to: string; at: string }>({ action: 'send', ref: bookingRef, ...latest.current, to: p.email, confirm: true })
      setAsk(null); setSent({ at: r.at, to: r.to })
      latest.current = { subject: '', body: '' }; setSubject(''); setBody(''); editor!.commands.setContent('', { emitUpdate: false }); setSaving('idle')
      await load()
      toast(`Sent to ${r.to}.`, 'good')
    } catch (e) { setAsk(null); toast(msg(e), 'bad'); await load() } finally { setBusy(false) }
  }
  async function saveMessage() {
    setBusy(true)
    try { await call({ action: 'message', name: msgName, ref: bookingRef, ...latest.current }); toast(`Saved as "${msgName.trim()}".`, 'good'); setAsk(null); await load() } catch (e) { toast(msg(e), 'bad') } finally { setBusy(false) }
  }
  async function discard() {
    setBusy(true)
    try { await call({ action: 'discard', ref: bookingRef }); latest.current = { subject: '', body: '' }; setSubject(''); setBody(''); editor!.commands.setContent('', { emitUpdate: false }); setSaving('idle'); setAsk(null); toast('Draft deleted.', 'good') } catch (e) { toast(msg(e), 'bad') } finally { setBusy(false) }
  }

  return (
    <>
      <div className="panel pm-to" data-pm-to>
        <div className="pm-to-row"><span className="lab">To</span><span className="grow"><b data-pm-name>{p.name}</b> <span className="pm-addr" data-pm-email>{p.email}</span><br /><span className="help">Booking {p.ref}{p.appointment ? `, appointment ${p.appointment}` : ''}{p.bookings > 1 ? `, ${p.bookings} bookings` : ''}. One patient per email.</span></span></div>
      </div>
      {notReady ? <Notice tone="warn">{notReady}</Notice> : null}
      <Notice tone="info"><span data-pm-secure-note>Email isn&apos;t a secure channel. Please don&apos;t include detailed treatment or health information here. For treatment details, send the patient their treatment plan link instead.</span></Notice>

      <div className="panel">
        <div className="pm-tools">
          <label className="pm-start"><span className="lab">Start from a saved message</span>
            <select className="select" value="" onChange={(e) => { const m = data.messages.find((x) => String(x.id) === e.target.value); if (!m) return; if (isEmptyBody(latest.current.body)) applyMessage(m); else { setPending(m); setAsk('replace') } }} data-start-message>
              <option value="">Choose...</option>{data.messages.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
            </select>
          </label>
          <div className="actions">
            <button type="button" className="btn small" onClick={() => { setMsgName(''); setAsk('save-message') }} disabled={isEmptyBody(body)} data-save-message>Save as a saved message</button>
            <button type="button" className="btn small ghost" onClick={() => setAsk('manage')} data-manage-messages>Manage saved messages</button>
          </div>
        </div>
        <div className="field">
          <label className="lab" htmlFor="pm-subject">Subject</label>
          <input id="pm-subject" className="input" maxLength={150} value={subject} placeholder="A quick note from The Anxious Patient Experience" onChange={(e) => { setSubject(e.target.value); latest.current.subject = e.target.value; dirty() }} />
        </div>

        <div className="pm-email" data-pm-email-frame>
          <div className="pm-frame pm-head" aria-label="Header, already in place" data-pm-header>
            <img src="/email/ape-logo-320.png" alt="The Anxious Patient Experience" width={56} height={56} />
            <span className="pm-eyebrow">{data.frame.eyebrow}</span>
            <span className="pm-fixed">Header: already in place</span>
          </div>
          <div className="tt pm-editor" data-pm-editor>
            <Bar editor={editor} fields={data.mergeFields} plan={data.plan} onPlanLink={() => editor.chain().focus().insertContent('{plan_link}').run()} />
            <EditorContent editor={editor} />
          </div>
          <div className="pm-frame pm-foot" aria-label="Footer, already in place" data-pm-footer>
            {data.frame.footer.map((l, n) => <span key={n} className={n === 0 ? 'b' : ''}>{l}</span>)}
            <span className="pm-fixed">Footer: already in place</span>
          </div>
        </div>
        <p className="help">The patient&apos;s details fill in from their booking: {data.mergeFields.map((f) => f.key).join(', ')}. A treatment plan link is a new secure link, made when you send.</p>
        {problems.length ? <Notice tone="warn"><div data-pm-problems={problems.length}><b>Some wording needs changing before this can be sent:</b><ul>{problems.slice(0, 6).map((x, n) => <li key={n}>&quot;{x.found}&quot; in {x.where}: {x.why}.</li>)}</ul></div></Notice> : null}
        <div className="actions pm-actions">
          <span className="help grow" aria-live="polite" data-pm-save={saving}>{sent ? <b className="pm-sent" data-pm-sent>Sent {when(sent.at)} to {sent.to}</b> : saving === 'saving' ? 'Saving...' : saving === 'dirty' ? 'Changes not saved yet' : saving === 'saved' ? `Draft saved ${when(savedAt)}` : ''}</span>
          {saving !== 'idle' && !sent ? <button type="button" className="btn ghost small" onClick={() => setAsk('discard')}>Delete draft</button> : null}
          <button type="button" className="btn" disabled={busy || isEmptyBody(body)} onClick={doPreview} data-pm-preview>Preview</button>
          <button type="button" className="btn" disabled={busy || !canSend} onClick={doTest} data-pm-test>Send a test to myself</button>
          <button type="button" className="btn primary" disabled={busy || !canSend} onClick={() => setAsk('send')} data-pm-send>Send to {p.firstName || 'the patient'}</button>
        </div>
      </div>

      <div className="panel" data-pm-history={data.history.length}>
        <h2>Emails sent to {p.firstName || 'this patient'}</h2>
        {!data.history.length ? <p className="empty">None yet.</p> : <ul className="list-plain">{data.history.map((h) => (
          <li key={h.id} data-pm-history-row={h.status}>
            <span className="grow">{h.status === 'sent' ? <span className="chip good">Sent</span> : <span className="chip warn">Not sent</span>} <b>{h.subject}</b><br /><span className="help">{when(h.at)} by {h.by}{h.to ? `, to ${h.to}` : ''}</span></span>
            <button type="button" className="btn small" onClick={() => get<{ copy: History & { body: string } }>(`copy=${h.id}`).then((j) => setCopy(j.copy)).catch((e) => toast(msg(e), 'bad'))}>View</button>
          </li>
        ))}</ul>}
        <p className="help">A copy of each email is kept, encrypted, for as long as this patient&apos;s treatment plans.</p>
      </div>

      {preview ? <Modal title="Preview" onClose={() => setPreview(null)} footer={<><button className="btn" onClick={() => setPreview(null)}>Close</button><button className="btn primary" disabled={!canSend} onClick={() => { setPreview(null); setAsk('send') }}>Send to {p.firstName || 'the patient'}</button></>}>
        <div className="pm-preview-bar"><span><span className="lab">Subject</span> <b data-pm-preview-subject>{preview.subject}</b></span>
          <span className="pm-widths" role="group" aria-label="Width"><button type="button" className={`btn small ${width === 'desktop' ? 'primary' : ''}`} onClick={() => setWidth('desktop')}>Desktop</button><button type="button" className={`btn small ${width === 'phone' ? 'primary' : ''}`} onClick={() => setWidth('phone')} data-pm-phone-width>Phone</button></span></div>
        {preview.problems.length ? <Notice tone="warn">Some wording needs changing before this can be sent.</Notice> : null}
        <div className="pm-preview-wrap"><iframe title="Email preview" className={`pm-preview ${width}`} sandbox="" srcDoc={preview.html} data-pm-preview-frame /></div>
      </Modal> : null}

      {ask === 'send' ? <Modal title="Send this email?" narrow onClose={() => setAsk(null)} footer={<><button className="btn" onClick={() => setAsk(null)}>Cancel</button><button className="btn primary" disabled={busy || !canSend} onClick={doSend} data-pm-confirm>Send</button></>}>
        <p data-pm-confirm-text>Send this email to {p.firstName} {p.lastName} at {p.email}?</p>
        <p className="help">It goes from the website, like the welcome emails. Replies go to the APE inbox.</p>
      </Modal> : null}
      {ask === 'replace' && pending ? <Modal title="Replace what you've written?" narrow onClose={() => setAsk(null)} footer={<><button className="btn" onClick={() => setAsk(null)}>Cancel</button><button className="btn primary" onClick={() => { applyMessage(pending); setAsk(null) }}>Use &quot;{pending.name}&quot;</button></>}>
        <p>Starting from &quot;{pending.name}&quot; replaces the message you have written so far.</p>
      </Modal> : null}
      {ask === 'discard' ? <Modal title="Delete this draft?" narrow onClose={() => setAsk(null)} footer={<><button className="btn" onClick={() => setAsk(null)}>Cancel</button><button className="btn danger" disabled={busy} onClick={discard}>Delete draft</button></>}>
        <p>The subject and message you have written for {p.firstName || 'this patient'} are deleted. Nothing is sent.</p>
      </Modal> : null}
      {ask === 'save-message' ? <Modal title="Save as a saved message" narrow onClose={() => setAsk(null)} footer={<><button className="btn" onClick={() => setAsk(null)}>Cancel</button><button className="btn primary" disabled={busy || !msgName.trim()} onClick={saveMessage} data-pm-save-message-confirm>Save</button></>}>
        <p>Saves this subject and message as wording you can start from next time. Use {'{first_name}'} rather than the patient&apos;s name: a saved message never holds a patient&apos;s details.</p>
        <TextInput label="Name" value={msgName} onChange={setMsgName} maxLength={80} help='For example "Post-treatment check-in".' />
      </Modal> : null}
      {ask === 'manage' ? <ManageMessages messages={data.messages} onClose={() => setAsk(null)} onChanged={() => void load()} /> : null}
      {copy ? <Modal title={copy.status === 'sent' ? 'Sent email' : 'Email that was not sent'} onClose={() => setCopy(null)} footer={<button className="btn" onClick={() => setCopy(null)}>Close</button>}>
        <p className="help">{when(copy.at)} by {copy.by}, to {copy.to}</p>
        <p><b>{copy.subject}</b></p>
        <div className="pm-copy" dangerouslySetInnerHTML={{ __html: copy.body }} />
      </Modal> : null}
    </>
  )
}

function ManageMessages({ messages, onClose, onChanged }: { messages: Message[]; onClose: () => void; onChanged: () => void }) {
  const toast = useToast()
  const [editing, setEditing] = useState<{ id: number; name: string } | null>(null)
  const [deleting, setDeleting] = useState<Message | null>(null)
  async function rename() {
    if (!editing) return
    const m = messages.find((x) => x.id === editing.id)!
    try { await call({ action: 'message', id: m.id, name: editing.name, subject: m.subject, body: m.body }); setEditing(null); onChanged(); toast('Renamed.', 'good') } catch (e) { toast(msg(e), 'bad') }
  }
  async function remove() {
    if (!deleting) return
    try { await call({ action: 'message-delete', id: deleting.id }); setDeleting(null); onChanged(); toast('Deleted.', 'good') } catch (e) { toast(msg(e), 'bad') }
  }
  return (
    <Modal title="Saved messages" onClose={onClose} footer={<button className="btn" onClick={onClose}>Close</button>}>
      <p className="help" style={{ marginTop: 0 }}>Wording you reuse. To change the wording itself, start from it, edit, and save it again under the same or a new name.</p>
      {!messages.length ? <p className="empty">No saved messages.</p> : <ul className="list-plain">{messages.map((m) => (
        <li key={m.id} data-message={m.name}>
          {editing?.id === m.id
            ? <span className="grow"><input className="input" aria-label="New name" value={editing.name} maxLength={80} onChange={(e) => setEditing({ id: m.id, name: e.target.value })} /></span>
            : <span className="grow"><b>{m.name}</b><br /><span className="help">Changed {when(m.updatedAt)} by {m.updatedBy}</span></span>}
          {editing?.id === m.id
            ? <><button className="btn small primary" disabled={!editing.name.trim()} onClick={rename}>Save</button><button className="btn small ghost" onClick={() => setEditing(null)}>Cancel</button></>
            : <><button className="btn small" onClick={() => setEditing({ id: m.id, name: m.name })}>Rename</button><button className="btn small ghost" onClick={() => setDeleting(m)}>Delete</button></>}
        </li>
      ))}</ul>}
      {deleting ? <Notice tone="warn"><div>Delete &quot;{deleting.name}&quot;? Emails already sent are not changed. <button className="btn small danger" onClick={remove}>Delete</button> <button className="btn small ghost" onClick={() => setDeleting(null)}>Cancel</button></div></Notice> : null}
    </Modal>
  )
}
