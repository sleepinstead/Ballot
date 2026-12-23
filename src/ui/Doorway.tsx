/**
 * The front door, at `#/` and `#/enter`.
 *
 * It answers one question, "where do I go?", for two very different people. A
 * voter wants the ballot; an officer wants the console. Both doors sit beside the
 * headline. The other half of the screen is a specimen ballot above a ballot box,
 * so a visitor can go through the whole vote in miniature before a real one.
 *
 * Under that is what this server is running now, then how an election works.
 */

import { useEffect, useRef, useState } from 'react'
import type { ElectionSummary } from '../lib/types'
import { ELECTION_TYPE_LABELS } from '../lib/types'
import { Icon } from './Icon'
import { Onboarding, WELCOME_STEPS, replayOnboarding } from './Onboarding'
import { SiteFoot, TopBar } from './Shell'
import { Button, Countdown, LinkButton, Mark, TextButton, paperFor } from './kit'

/** The four stages of an election. They are a real sequence, so they are numbered. */
const STEPS = [
  { title: 'Set up', detail: 'Create the election, add the candidates and import the voter list.' },
  { title: 'Verify', detail: 'Each voter enters their ID and a one-time code. No accounts, no passwords.' },
  { title: 'Vote', detail: 'One ballot per voter, recorded with no link back to the person.' },
  { title: 'Certify', detail: 'Close voting, check the count and certify it. Every step is logged.' },
]

export function Doorway({ elections, serverOffsetMs }: { elections: ElectionSummary[]; serverOffsetMs: number }) {
  const open = elections.filter((election) => election.effective_status === 'open')
  return (
    <div className="page">
      <TopBar />
      <main className="door">
        <section className="door-hero" aria-labelledby="door-title">
          <div className="door-copy">
            <h1 id="door-title">A polling station for clubs, councils and campuses.</h1>
            <p className="door-lede">
              Ballot runs a whole election from one machine: the ballot, the voter list, the count and the record of who
              did what. Voters confirm who they are with a one-time code, and their vote is stored without their name.
            </p>
            <div className="door-actions">
              <LinkButton href="#/vote" variant="primary" size="lg">
                Vote in an election
              </LinkButton>
              <LinkButton href="#/admin" size="lg">
                Sign in to manage elections
              </LinkButton>
            </div>
            <p className="door-note">Voters don&rsquo;t need an account or a password.</p>
          </div>
          <div className="door-booth">
            <SpecimenBallot />
          </div>
        </section>

        {open.length > 0 && (
          <section className="door-open" aria-labelledby="door-open-title">
            <h2 id="door-open-title">Open for voting on this server</h2>
            <ul>
              {open.slice(0, 4).map((election) => (
                <li key={election.id}>
                  <a className="door-slip" data-paper={paperFor(election.id)} href={`#/vote/${encodeURIComponent(election.id)}`}>
                    <span className="door-slip-type">{ELECTION_TYPE_LABELS[election.election_type]}</span>
                    <span className="door-slip-title">{election.title}</span>
                    <span className="door-slip-foot">
                      <Countdown targetAt={Date.parse(election.ends_at)} serverOffsetMs={serverOffsetMs} prefix="Closes in " />
                      <Icon name="arrow-right" />
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        )}

        <section className="door-how" aria-labelledby="door-steps">
          <div className="door-how-head">
            <h2 id="door-steps">A ballot is never stored against the person who cast it.</h2>
            <p>
              The voter list, the one-time codes and the audit log stay on this machine. What a voter takes away is a
              receipt code: proof that their ballot was counted, which can be checked later without revealing their
              choice.
            </p>
            <TextButton onClick={() => replayOnboarding('welcome')}>Take the two-minute tour</TextButton>
          </div>
          <ol className="door-steps">
            {STEPS.map((step, index) => (
              <li key={step.title}>
                <span className="door-step-n" aria-hidden="true">
                  {index + 1}
                </span>
                <h3>{step.title}</h3>
                <p>{step.detail}</p>
              </li>
            ))}
          </ol>
        </section>
      </main>
      <SiteFoot sub="Sign-in details never leave this server." />
      <Onboarding id="welcome" steps={WELCOME_STEPS} auto={false} />
    </div>
  )
}

const SPECIMEN = [
  { name: 'Amara Rivera', group: 'Engineering' },
  { name: 'Malik Okafor', group: 'Law' },
  { name: 'Johanna Lindqvist', group: 'Medicine' },
]

/** How many ballots the demonstration box already holds. */
const BOX_START = 1283

/** Folded ballots already lying in the box, and where the next few land. */
const PILE = [
  { x: 4, y: 4, r: -6 }, { x: 19, y: 2, r: 4 }, { x: 33, y: 5, r: -2 }, { x: 47, y: 3, r: 7 },
  { x: 61, y: 4, r: -5 }, { x: 75, y: 2, r: 3 }, { x: 11, y: 14, r: 9 }, { x: 26, y: 16, r: -8 },
  { x: 54, y: 15, r: 5 }, { x: 68, y: 13, r: -3 },
]
const DROPS = [
  { x: 40, y: 22, r: -7 }, { x: 18, y: 25, r: 6 }, { x: 62, y: 24, r: -4 }, { x: 30, y: 31, r: 3 },
  { x: 50, y: 33, r: -9 }, { x: 72, y: 30, r: 8 },
]

type SpecimenStage = 'mark' | 'casting' | 'cast'

/** A receipt-shaped code that changes with each specimen ballot. */
function specimenCode(serial: number): string {
  const part = (n: number) => ((serial * n) % 65536).toString(16).toUpperCase().padStart(4, '0')
  return `${part(40503)}-${part(7919)}-${part(52711)}`
}

/**
 * The whole vote in miniature: a paper ballot above a ballot box.
 *
 * Marking a box ticks it. Casting folds the paper in half along its crease,
 * slides it edge-first through the slot, drops it onto the pile inside the
 * clear box and adds one to the count. A receipt then rises in the paper's
 * place: proof the ballot was counted, with nothing about the choice on it.
 * Nothing is sent anywhere. With reduced motion the same three states change
 * instantly.
 */
function SpecimenBallot() {
  const [marked, setMarked] = useState<number | null>(null)
  const [stage, setStage] = useState<SpecimenStage>('mark')
  const [count, setCount] = useState(BOX_START)
  const [serial, setSerial] = useState(4217)
  const timer = useRef<number | undefined>(undefined)

  useEffect(() => () => window.clearTimeout(timer.current), [])

  const cast = () => {
    if (marked === null || stage !== 'mark') return
    const still = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
    setStage('casting')
    timer.current = window.setTimeout(() => {
      setStage('cast')
      setCount((current) => current + 1)
    }, still ? 0 : 1250)
  }

  const again = () => {
    setMarked(null)
    setSerial((current) => current + 1)
    setStage('mark')
  }

  const code = specimenCode(serial)

  return (
    <div className={`specimen specimen-${stage}`} role="group" aria-labelledby="specimen-title">
      <div className="specimen-stage">
        {stage !== 'cast' ? (
          stage === 'mark' ? (
            <SpecimenSheet serial={serial} marked={marked} onMark={setMarked} onCast={cast} />
          ) : (
            /*
             * The fold. Two copies of the sheet, each clipped to one half: the
             * bottom half stays put, the top half swings down over it on the
             * crease and shows the blank back of the paper. The whole folded
             * ballot then tilts edge-on, narrows to the slot and slides in.
             */
            <div className="specimen-folding" aria-hidden="true">
              <div className="specimen-fold-bottom">
                <SpecimenSheet serial={serial} marked={marked} />
              </div>
              <div className="specimen-fold-flap">
                <div className="specimen-fold-front">
                  <SpecimenSheet serial={serial} marked={marked} />
                </div>
                <div className="specimen-fold-back" />
              </div>
            </div>
          )
        ) : (
          <div className="specimen-receipt-wrap">
            <div className="specimen-receipt">
              <span className="specimen-receipt-label">Receipt code</span>
              <span className="specimen-receipt-code">{code}</span>
              <p className="specimen-receipt-note">
                Your ballot is in the box. This code proves it was counted. It can&rsquo;t show who you chose.
              </p>
              <Button block onClick={again}>
                Mark another ballot
              </Button>
            </div>
          </div>
        )}
      </div>

      <div className="specimen-ballot-box" aria-hidden="true">
        <div className="specimen-lid">
          <span className="specimen-slot" />
        </div>
        <div className="specimen-crate">
          <div className="specimen-pile">
            {PILE.map((slip, index) => (
              <span key={index} className="specimen-slip" style={{ left: `${slip.x}%`, bottom: slip.y }}>
                <span style={{ transform: `rotate(${slip.r}deg)` }} />
              </span>
            ))}
            {DROPS.slice(0, Math.min(count - BOX_START, DROPS.length)).map((slip, index, cast) => (
              <span
                key={`drop-${index}`}
                className={`specimen-slip${stage === 'cast' && index === cast.length - 1 ? ' is-new' : ''}`}
                style={{ left: `${slip.x}%`, bottom: slip.y }}
              >
                <span style={{ transform: `rotate(${slip.r}deg)` }} />
              </span>
            ))}
          </div>
          <div className="specimen-label">
            <span className="specimen-crate-label">Ballot box</span>
            <span className="specimen-count-wrap">
              <span className={`specimen-count${stage === 'cast' ? ' is-bumped' : ''}`} key={count}>
                {count.toLocaleString('en-US')}
              </span>
            </span>
            <span className="specimen-crate-sub">ballots cast</span>
          </div>
        </div>
        <div className="specimen-base" />
      </div>

      <p className="sr-only" aria-live="polite">
        {stage === 'cast' ? `Ballot cast. The box now holds ${count.toLocaleString('en-US')} ballots. Receipt code ${code}.` : ''}
      </p>
    </div>
  )
}

/**
 * The specimen sheet. Interactive when it is the ballot being marked; a plain
 * picture of the same sheet when it is one of the two halves being folded.
 */
function SpecimenSheet({
  serial,
  marked,
  onMark,
  onCast,
}: {
  serial: number
  marked: number | null
  onMark?: (index: number | null) => void
  onCast?: () => void
}) {
  const live = Boolean(onMark && onCast)
  return (
    <div className="specimen-paper">
      <div className="specimen-stub">
        <span>Specimen ballot</span>
        <span className="specimen-serial">No. {String(serial).padStart(6, '0')}</span>
      </div>
      <div className="specimen-head">
        <p className="specimen-title" id={live ? 'specimen-title' : undefined}>Student council president</p>
        <p className="specimen-instr">Mark one box, then cast it. Nothing is recorded.</p>
      </div>
      <ul className="specimen-options">
        {SPECIMEN.map((candidate, index) => {
          const content = (
            <>
              <span className="specimen-tick" aria-hidden="true">
                <Mark />
              </span>
              <span className="specimen-name">{candidate.name}</span>
              <span className="specimen-group">{candidate.group}</span>
            </>
          )
          const className = `specimen-option${marked === index ? ' is-marked' : ''}`
          return (
            <li key={candidate.name}>
              {live ? (
                <button
                  type="button"
                  className={className}
                  aria-pressed={marked === index}
                  onClick={() => onMark?.(marked === index ? null : index)}
                >
                  {content}
                </button>
              ) : (
                <span className={className}>{content}</span>
              )}
            </li>
          )
        })}
      </ul>
      <div className="specimen-foot">
        {live ? (
          <Button variant="primary" block disabled={marked === null} onClick={onCast}>
            {marked === null ? 'Mark a box to cast' : 'Cast this ballot'}
          </Button>
        ) : (
          <span className="btn btn-primary btn-md btn-block">Cast this ballot</span>
        )}
      </div>
    </div>
  )
}
