'use client'
/**
 * v1.20.0: copies the signature as formatted text (what Gmail's signature box needs), or as plain text for the phone.
 * v1.23.0: moved from the public /email-signature/ page into the dashboard (Email signatures).
 * It selects the signature on the page and copies the selection, which every browser supports and which pastes into
 * Gmail with the logo, the colours and the links. The newer clipboard call is tried first.
 */
import React, { useState } from 'react'

export function SignatureCopy({ target, plain = false, label }: { target: string; plain?: boolean; label: string }) {
  const [done, setDone] = useState('')
  async function copy() {
    const el = document.getElementById(target)
    if (!el) return
    try {
      if (plain) {
        await navigator.clipboard.writeText(el.innerText)
      } else if (typeof ClipboardItem !== 'undefined' && navigator.clipboard?.write) {
        await navigator.clipboard.write([new ClipboardItem({
          'text/html': new Blob([el.innerHTML], { type: 'text/html' }),
          'text/plain': new Blob([el.innerText], { type: 'text/plain' }),
        })])
      } else throw new Error('no clipboard')
      setDone('Copied. Now paste it into your email signature settings.')
    } catch {
      const r = document.createRange()
      r.selectNodeContents(el)
      const sel = window.getSelection()
      sel?.removeAllRanges(); sel?.addRange(r)
      const ok = document.execCommand('copy')
      sel?.removeAllRanges()
      setDone(ok ? 'Copied. Now paste it into your email signature settings.' : 'Select the signature above, copy it (Command C), then paste it into your email signature settings.')
    }
    setTimeout(() => setDone(''), 6000)
  }
  return (
    <p className="sig-copy">
      <button type="button" className="btn primary" onClick={copy} data-copy={target}>{label}</button>
      <span role="status" aria-live="polite" className="sig-done">{done}</span>
    </p>
  )
}
