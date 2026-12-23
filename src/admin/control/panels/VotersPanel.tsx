/** The Voters section: choose an election, then work on its list. */

import { electionApi, type RollResult } from '../../../lib/api'
import type { AdminRole } from '../../../lib/rbac'
import type { ElectionSummary } from '../../../lib/types'
import { Empty, PageHead, Select, Sheet } from '../../../ui/kit'
import { RollPanel } from '../../election/RollPanel'
import { LoadState, useControlData } from '../shared'

export function VotersPanel({
  role,
  elections,
  selectedElectionId,
  onSelectElection,
  onChanged,
}: {
  role: AdminRole
  elections: ElectionSummary[]
  selectedElectionId: string | null
  onSelectElection: (id: string) => void
  onChanged: () => void
}) {
  const election = elections.find((item) => item.id === selectedElectionId) ?? elections[0] ?? null
  // A separate read behind its own permission. It is never part of the election.
  const loaded = useControlData<RollResult | null>(
    async () => (election ? electionApi.roll(election.id) : { ok: true, value: null }),
    [election?.id],
  )

  if (!election) {
    return (
      <>
        <PageHead title="Voters" />
        <Sheet><Empty title="No elections yet"><p>Each election has its own voter list. Create an election first.</p></Empty></Sheet>
      </>
    )
  }
  return (
    <>
      <PageHead
        title="Voters"
        actions={
          <Select
            className="head-select"
            label="Election"
            value={election.id}
            options={elections.map((item) => ({ value: item.id, label: item.title }))}
            onChange={onSelectElection}
          />
        }
      />
      <LoadState loaded={loaded} label="Loading the voter list…" />
      {loaded.data && (
        <RollPanel
          key={election.id}
          role={role}
          election={election}
          roll={loaded.data.roll}
          onChanged={() => {
            loaded.reload()
            onChanged()
          }}
        />
      )}
    </>
  )
}
