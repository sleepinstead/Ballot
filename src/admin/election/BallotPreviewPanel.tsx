/**
 * The ballot as voters will get it, beside what still has to be fixed.
 *
 * The options, their order and the rules come from the same payload the voter's
 * page reads, and the paper is drawn with the voter page's own classes, so this
 * can't drift from the real thing.
 */

import { useEffect, useState } from 'react'
import { electionApi } from '../../lib/api'
import type { BallotPreview } from '../../lib/types'
import { formatInZone } from '../../lib/time'
import { Facts, Loading, Notice, Segments, Sheet, paperFor } from '../../ui/kit'

export function BallotPreviewPanel({ electionId, refreshKey }: { electionId: string; refreshKey: number }) {
  const [preview, setPreview] = useState<BallotPreview | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [width, setWidth] = useState<'phone' | 'desktop'>('desktop')

  useEffect(() => {
    let cancelled = false
    void electionApi.preview(electionId).then((result) => {
      if (cancelled) return
      if (result.ok) setPreview(result.value.preview)
      setError(result.ok ? null : result.error)
    })
    return () => {
      cancelled = true
    }
  }, [electionId, refreshKey])

  if (error && !preview) return <Notice tone="stop">{error}</Notice>
  if (!preview) return <Loading label="Laying out the ballot…" />

  const { election, options, rules } = preview
  // Once it is published these checks have been passed, and would only confuse.
  const draft = election.status === 'draft'
  const blockers = draft ? preview.blockers : []
  const warnings = draft ? preview.warnings : []

  return (
    <div className="split split-side">
      <div className="proof">
        <Segments
          label="Preview size"
          value={width}
          onChange={setWidth}
          items={[
            { value: 'desktop', label: 'Desktop' },
            { value: 'phone', label: 'Phone' },
          ]}
        />
        <div className="proof-sheet" data-size={width} data-paper={paperFor(election.id)}>
          <header className="proof-head">
            <h2>{election.title}</h2>
            <p>
              {rules.votesPerVoter === 1 ? 'Mark one box.' : `Mark up to ${rules.votesPerVoter} boxes.`}
              {rules.randomizeBallotOrder && ' Candidates are shuffled for each voter.'}
            </p>
          </header>
          {options.length === 0 ? (
            <p className="proof-none">No approved candidates yet.</p>
          ) : (
            <ul className="ballot-options">
              {options.map((option) => (
                <li key={option.key} className="ballot-option proof-option" data-kind={option.kind}>
                  <span className="mark-box mark-box-lg" aria-hidden="true" />
                  {rules.showCandidateImages && option.image_url && option.kind === 'candidate' && <img src={option.image_url} alt="" />}
                  <span className="ballot-option-text">
                    <span className="ballot-option-name">{option.name}</span>
                    {option.organization && <span className="ballot-option-org">{option.organization}</span>}
                    {option.description && <span className="ballot-option-desc">{option.description}</span>}
                  </span>
                  {option.symbol && <span className="ballot-option-symbol">{option.symbol}</span>}
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>

      <div className="stack">
        {blockers.length > 0 && (
          <Notice tone="stop" title="Fix before publishing">
            <ul className="bullets">{blockers.map((item) => <li key={item}>{item}</li>)}</ul>
          </Notice>
        )}
        {warnings.length > 0 && (
          <Notice tone="soon" title="Worth checking">
            <ul className="bullets">{warnings.map((item) => <li key={item}>{item}</li>)}</ul>
          </Notice>
        )}
        {draft && blockers.length === 0 && warnings.length === 0 && <Notice tone="open">This ballot is complete.</Notice>}
        <Sheet title="What voters will go through">
          <Facts
            columns={1}
            items={[
              { label: 'They enter', value: election.eligibility.identifierLabel || 'Voter ID' },
              { label: 'Identity check', value: rules.requireOtp ? 'One-time code' : 'ID only' },
              { label: 'Choices each', value: rules.votesPerVoter },
              { label: 'Receipt', value: rules.issueReceipts ? 'Yes, with a code' : 'No' },
              { label: 'Opens', value: formatInZone(election.starts_at, election.timezone) },
              { label: 'Closes', value: formatInZone(election.ends_at, election.timezone) },
            ]}
          />
        </Sheet>
      </div>
    </div>
  )
}
