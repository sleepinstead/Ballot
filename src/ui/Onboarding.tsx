/**
 * First-run onboarding.
 *
 * A small card that rises into the corner of the screen the first time someone
 * reaches a surface, walks through three or four plain statements, and then stays
 * out of the way. It never blocks the page: there is no scrim, focus is not
 * trapped, and Escape or "Skip" dismisses it for good.
 *
 * Each surface owns its own copy and its own storage key, so a voter who has seen
 * the voter tour still gets the administrator one the first time they sign in to
 * the console. `replayOnboarding(id)` brings a tour back from a "Take the tour"
 * link without any shared state.
 */

import { useCallback, useEffect, useState } from 'react'
import { Button, IconButton, Mark } from './kit'

export type OnboardingStep = { title: string; body: string }

const KEY = (id: string) => `ballot.onboarding.${id}.v1`
const EVENT = 'ballot:onboarding'

function seen(id: string): boolean {
  try {
    return window.localStorage.getItem(KEY(id)) === 'done'
  } catch {
    // Storage blocked: show it once per page load rather than on every render.
    return false
  }
}

function remember(id: string) {
  try {
    window.localStorage.setItem(KEY(id), 'done')
  } catch {
    /* A browser that cannot store a preference simply asks again next visit. */
  }
}

/** Bring a tour back, from anywhere. */
export function replayOnboarding(id: string) {
  try {
    window.localStorage.removeItem(KEY(id))
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new CustomEvent(EVENT, { detail: id }))
}

export function Onboarding({
  id,
  steps,
  delayMs = 700,
  auto = true,
}: {
  id: string
  steps: OnboardingStep[]
  delayMs?: number
  /** Open by itself on a first visit. Off where a tour would cover the page's main action. */
  auto?: boolean
}) {
  const [open, setOpen] = useState(false)
  const [index, setIndex] = useState(0)

  useEffect(() => {
    if (seen(id)) return
    if (!auto) return
    const timer = window.setTimeout(() => setOpen(true), delayMs)
    return () => window.clearTimeout(timer)
  }, [id, delayMs, auto])

  useEffect(() => {
    const onReplay = (event: Event) => {
      if ((event as CustomEvent<string>).detail !== id) return
      setIndex(0)
      setOpen(true)
    }
    window.addEventListener(EVENT, onReplay)
    return () => window.removeEventListener(EVENT, onReplay)
  }, [id])

  const close = useCallback(() => {
    remember(id)
    setOpen(false)
  }, [id])

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') close()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, close])

  if (!open) return null

  const step = steps[index]
  const last = index === steps.length - 1

  return (
    <aside className="tour" role="dialog" aria-label="Getting started">
      <div className="tour-head">
        <span>
          {index + 1} of {steps.length}
        </span>
        <IconButton icon="close" label="Skip the tour" size="sm" onClick={close} />
      </div>
      <div aria-live="polite">
        <h2>{step.title}</h2>
        <p className="tour-text">{step.body}</p>
      </div>
      <div className="tour-foot">
        <span className="tour-pips" aria-hidden="true">
          {steps.map((item, i) => (
            <span key={item.title} className={i <= index ? 'is-marked' : undefined}>
              <Mark />
            </span>
          ))}
        </span>
        <span className="tour-actions">
          {index > 0 && (
            <Button variant="quiet" size="sm" onClick={() => setIndex(index - 1)}>
              Back
            </Button>
          )}
          <Button variant="primary" size="sm" onClick={() => (last ? close() : setIndex(index + 1))}>
            {last ? 'Get started' : 'Next'}
          </Button>
        </span>
      </div>
    </aside>
  )
}

export const WELCOME_STEPS: OnboardingStep[] = [
  {
    title: 'Welcome to Ballot',
    body: 'It runs a whole election from one machine. Here is the short version.',
  },
  {
    title: 'Organizers set it up',
    body: 'Create an election, add candidates, import the voter roll, then open the poll. Roles decide who may do what.',
  },
  {
    title: 'Voters verify, then vote',
    body: 'A one-time code confirms who is voting. No account and no password.',
  },
  {
    title: 'Your vote stays secret',
    body: 'A ballot is never stored against the person who cast it. The receipt proves it was counted without revealing the choice.',
  },
]

export const VOTER_STEPS: OnboardingStep[] = [
  { title: 'Choose your election', body: 'Only elections you are on the roll for will let you in.' },
  { title: 'Verify with a code', body: 'Enter your voter ID and the one-time code sent to you.' },
  { title: 'Vote once, keep the receipt', body: 'Review your choices before casting. The receipt is your proof, and it never shows your vote.' },
]

export const ADMIN_STEPS: OnboardingStep[] = [
  { title: 'Everything is down the side', body: 'Elections, people and results come first. Audit, security and backups sit below them. Each election keeps its own paper colour on every screen.' },
  { title: 'Jump anywhere', body: 'Press Ctrl or ⌘ + K to search sections and elections from any screen.' },
  { title: 'Every action is recorded', body: 'Sensitive changes ask you to confirm and are written to the audit log with who did them.' },
]
