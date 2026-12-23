/**
 * The order and state of one election's ballot.
 *
 * Rows can be dragged into place. The same move is in each row's menu, so the
 * order can be set from the keyboard too.
 */

import { useEffect, useRef, useState } from 'react'
import { Reorder, useDragControls } from 'motion/react'
import { electionApi } from '../../lib/api'
import type { CandidateWithTally, ElectionSummary } from '../../lib/types'
import { Icon } from '../../ui/Icon'
import { Button, Empty, Notice, RowMenu, Sheet, type MenuEntry } from '../../ui/kit'
import { CandidateBadge, plural } from '../control/shared'
import { CandidateEditor, useCandidateActions } from './candidates'
import { lockReason } from './transitions'

export function CandidatesPanel({
  election,
  candidates,
  canManage,
  onChanged,
}: {
  election: ElectionSummary
  candidates: CandidateWithTally[]
  canManage: boolean
  onChanged: () => void
}) {
  const { entries, error } = useCandidateActions(onChanged)
  const [order, setOrder] = useState(candidates)
  const [orderError, setOrderError] = useState<string | null>(null)
  const [editing, setEditing] = useState<CandidateWithTally | 'new' | null>(null)
  const latest = useRef(order)
  latest.current = order

  useEffect(() => setOrder(candidates), [candidates])

  const canEdit = canManage && election.edits_allowed
  const saveOrder = async (next: CandidateWithTally[]) => {
    if (next.every((item, index) => item.id === candidates[index]?.id)) return
    setOrder(next)
    setOrderError(null)
    const result = await electionApi.reorderCandidates(election.id, next.map((item) => item.id))
    if (!result.ok) {
      setOrderError(result.error)
      setOrder(candidates)
      return
    }
    onChanged()
  }
  const move = (index: number, by: -1 | 1) => {
    const next = [...order]
    const [item] = next.splice(index, 1)
    next.splice(index + by, 0, item)
    void saveOrder(next)
  }

  const add = canEdit && (
    <Button variant="primary" icon="plus" onClick={() => setEditing('new')}>
      Add candidate
    </Button>
  )

  return (
    <Sheet
      flush
      title="Candidates"
      description={`${plural(candidates.length, 'candidate')}, ${election.approved_candidate_count} on the ballot. Voters see them in this order${
        election.rules.randomizeBallotOrder ? ', shuffled for each person' : ''
      }.`}
      actions={add}
    >
      {(error || orderError || (canManage && !canEdit)) && (
        <div className="sheet-notices">
          {(error || orderError) && <Notice tone="stop">{error || orderError}</Notice>}
          {canManage && !canEdit && <Notice tone="soon">{lockReason(election)}</Notice>}
        </div>
      )}
      {order.length === 0 ? (
        <Empty title="No candidates yet" action={add}>
          <p>An election needs at least two approved candidates before it can be published.</p>
        </Empty>
      ) : (
        <Reorder.Group axis="y" as="ol" values={order} onReorder={setOrder} className="roster">
          {order.map((candidate, index) => (
            <RosterRow
              key={candidate.id}
              candidate={candidate}
              place={index + 1}
              draggable={canEdit}
              showVotes={election.ballot_count > 0}
              onDrop={() => void saveOrder(latest.current)}
              entries={
                canManage
                  ? [
                      ...entries(election, candidate, () => setEditing(candidate)).slice(0, canEdit ? 1 : undefined),
                      canEdit && { label: 'Move up', icon: 'chevron-up', disabled: index === 0, onSelect: () => move(index, -1) },
                      canEdit && { label: 'Move down', icon: 'chevron-down', disabled: index === order.length - 1, onSelect: () => move(index, 1) },
                      canEdit && 'rule',
                      ...(canEdit ? entries(election, candidate, () => setEditing(candidate)).slice(1) : []),
                    ]
                  : []
              }
            />
          ))}
        </Reorder.Group>
      )}
      {editing && (
        <CandidateEditor
          election={election}
          candidate={editing === 'new' ? null : editing}
          position={candidates.length + 1}
          onClose={() => setEditing(null)}
          onSaved={() => {
            setEditing(null)
            onChanged()
          }}
        />
      )}
    </Sheet>
  )
}

function RosterRow({
  candidate,
  place,
  draggable,
  showVotes,
  onDrop,
  entries,
}: {
  candidate: CandidateWithTally
  place: number
  draggable: boolean
  showVotes: boolean
  onDrop: () => void
  entries: MenuEntry[]
}) {
  const controls = useDragControls()
  return (
    <Reorder.Item
      value={candidate}
      dragListener={false}
      dragControls={controls}
      onDragEnd={onDrop}
      className="roster-row"
      transition={{ duration: 0.25, ease: [0.22, 1, 0.36, 1] }}
    >
      {draggable && (
        <span className="roster-grip" aria-hidden="true" onPointerDown={(event) => controls.start(event)}>
          <Icon name="grip" />
        </span>
      )}
      <span className="roster-place num">{place}</span>
      <span className="roster-text">
        <strong>{candidate.name}</strong>
        <span className="muted">{[candidate.organization, candidate.symbol && `symbol ${candidate.symbol}`].filter(Boolean).join(', ')}</span>
      </span>
      {showVotes && <span className="roster-votes num">{plural(candidate.vote_count, 'vote')}</span>}
      <CandidateBadge status={candidate.status} />
      <RowMenu label={`Actions for ${candidate.name}`} items={entries} />
    </Reorder.Item>
  )
}
