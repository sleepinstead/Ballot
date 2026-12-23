/**
 * Confirmation for destructive and irreversible operations.
 *
 * Two strengths, chosen by how bad a mistake is: one press for something that can
 * be undone, and typing a word for something that destroys records, where a stray
 * press must not be enough.
 *
 * `useConfirm()` returns a function, so a panel reads as a sentence:
 *
 *     const answer = await confirm({ title, body, confirmLabel })
 *     if (!answer) return
 *
 * Nothing here is an authorisation. The server demands its own proof and writes an
 * audit entry for every action that can be confirmed here.
 */

import { createContext, useCallback, useContext, useRef, useState, type ReactNode } from 'react'
import { Dialog, DialogClose, Field, Notice, TextArea, TextInput } from '../../ui/kit'

export type ConfirmOptions = {
  title: string
  /** What is about to happen, in the operator's terms. */
  body: ReactNode
  confirmLabel: string
  tone?: 'default' | 'danger'
  /** The operator must type this exact text to enable the button. */
  requireTyped?: string
  /** Asks for a reason, which the server writes to the audit trail. */
  reason?: { label: string; hint?: string; required?: boolean }
  footnote?: ReactNode
}

export type ConfirmAnswer = { reason?: string }
type Ask = (options: ConfirmOptions) => Promise<ConfirmAnswer | null>

const ConfirmContext = createContext<Ask | null>(null)

export function useConfirm(): Ask {
  const ask = useContext(ConfirmContext)
  if (!ask) throw new Error('useConfirm must be used inside a ConfirmProvider')
  return ask
}

export function ConfirmProvider({ children }: { children: ReactNode }) {
  const [pending, setPending] = useState<{ options: ConfirmOptions; settle: (answer: ConfirmAnswer | null) => void } | null>(null)

  const ask = useCallback<Ask>((options) => new Promise((resolve) => setPending({ options, settle: resolve })), [])

  return (
    <ConfirmContext.Provider value={ask}>
      {children}
      {pending && (
        <ConfirmDialog
          options={pending.options}
          onSettled={(answer) => {
            setPending(null)
            pending.settle(answer)
          }}
        />
      )}
    </ConfirmContext.Provider>
  )
}

function ConfirmDialog({ options, onSettled }: { options: ConfirmOptions; onSettled: (answer: ConfirmAnswer | null) => void }) {
  const [typed, setTyped] = useState('')
  const [reason, setReason] = useState('')
  const answer = useRef<ConfirmAnswer | null>(null)
  const danger = options.tone === 'danger'
  const ready =
    (!options.requireTyped || typed.trim() === options.requireTyped) &&
    (!options.reason?.required || reason.trim().length > 0)

  return (
    <Dialog
      title={options.title}
      onClose={() => onSettled(answer.current)}
      footer={
        <>
          <DialogClose>Cancel</DialogClose>
          <DialogClose
            variant={danger ? 'danger' : 'primary'}
            disabled={!ready}
            onClick={() => {
              answer.current = { reason: reason.trim() || undefined }
            }}
          >
            {options.confirmLabel}
          </DialogClose>
        </>
      }
    >
      <div className="prose">{options.body}</div>
      {options.reason && (
        <Field label={options.reason.label} hint={options.reason.hint} optional={!options.reason.required}>
          <TextArea rows={2} maxLength={400} value={reason} onChange={(event) => setReason(event.target.value)} />
        </Field>
      )}
      {options.requireTyped && (
        <Field
          label={
            <>
              Type <code>{options.requireTyped}</code> to continue
            </>
          }
        >
          <TextInput autoComplete="off" spellCheck={false} value={typed} onChange={(event) => setTyped(event.target.value)} />
        </Field>
      )}
      {options.footnote && (danger ? <Notice tone="stop">{options.footnote}</Notice> : <p className="muted">{options.footnote}</p>)}
    </Dialog>
  )
}
