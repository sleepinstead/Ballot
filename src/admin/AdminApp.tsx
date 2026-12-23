/**
 * Administrative control centre.
 *
 * The shell: a fixed set of sections, a persistent identity strip, and the
 * workspace for whichever election is open. It is a separate surface from the
 * voter portal and shares nothing with it except the server, because the two
 * have opposite security postures — one is public, the other is the whole
 * platform's control plane.
 *
 * The sections run down the left and never move. The bar across the top holds what
 * an operator can do from anywhere: search, alerts, the voter portal and the theme.
 * The section and the election being worked on are in the address bar.
 *
 * Navigation is filtered by the signed-in role so the interface does not offer
 * what the account cannot do. That is a courtesy only. Every command below is
 * authorised again in `src/server/authorize.ts` against the table in
 * `src/lib/rbac.ts`, and a request that the interface would not have offered is
 * refused for exactly the same reason one it did offer would be.
 */

import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { authApi, electionApi } from '../lib/api'
import { ROLE_LABELS, roleHas, type Permission } from '../lib/rbac'
import type { ClientSession } from '../lib/adminTypes'
import type { ElectionSummary } from '../lib/types'
import { Button, IconButton, LinkButton, Loading, Menu, Notice, PaperChip, SidePanel, useClock } from '../ui/kit'
import { Icon, initials, type IconName } from '../ui/Icon'
import { Brand } from '../ui/Shell'
import { ThemeToggle } from '../ui/ThemeToggle'
import { Onboarding, ADMIN_STEPS, replayOnboarding } from '../ui/Onboarding'
import { CommandPalette, type Command } from './CommandPalette'
import { ConfirmProvider } from './control/ConfirmDialog'
import { ElevationProvider } from './control/elevation'
import { AdminLogin } from './AdminLogin'
import { adminHref, go, useAdminRoute } from './route'
import { CreateElection } from './election/CreateElection'
import { ElectionWorkspace } from './election/ElectionWorkspace'
import { AuditLogPanel } from './control/panels/AuditLogPanel'
import { BackupsPanel } from './control/panels/BackupsPanel'
import { CandidatesPanel } from './control/panels/CandidatesPanel'
import { DashboardPanel } from './control/panels/DashboardPanel'
import { DangerPanel } from './control/panels/DangerPanel'
import { ElectionsPanel } from './control/panels/ElectionsPanel'
import { ResultsPanel } from './control/panels/ResultsPanel'
import { SecurityPanel } from './control/panels/SecurityPanel'
import { SettingsPanel } from './control/panels/SettingsPanel'
import { VotersPanel } from './control/panels/VotersPanel'

type SectionId =
  | 'dashboard'
  | 'elections'
  | 'candidates'
  | 'voters'
  | 'results'
  | 'audit'
  | 'security'
  | 'backups'
  | 'settings'
  | 'danger'

type NavItem = {
  id: SectionId
  label: string
  /** What the section is for, shown in the command menu. */
  hint: string
  permission: Permission
  group: 'operate' | 'govern'
  icon: IconName
}

export type AlertCounts = { security: number }

/**
 * The section list.
 *
 * `permission` is what the signed-in role must hold to see the section at all,
 * which is why an observer's console has four entries and a super administrator's
 * has ten.
 */
const NAV: NavItem[] = [
  { id: 'dashboard', label: 'Overview', hint: 'What is happening now', permission: 'dashboard.view', group: 'operate', icon: 'gauge' },
  { id: 'elections', label: 'Elections', hint: 'Create, schedule, run, certify', permission: 'election.view', group: 'operate', icon: 'ballot' },
  { id: 'candidates', label: 'Candidates', hint: 'Who is on each ballot', permission: 'candidate.view', group: 'operate', icon: 'users' },
  { id: 'voters', label: 'Voters', hint: 'Voter lists and eligibility', permission: 'voter.view', group: 'operate', icon: 'user' },
  { id: 'results', label: 'Results', hint: 'Counts and certification', permission: 'results.view', group: 'operate', icon: 'trend' },
  { id: 'audit', label: 'Audit log', hint: 'Who did what', permission: 'audit.read', group: 'govern', icon: 'audit' },
  { id: 'security', label: 'Security', hint: 'Alerts, sessions, approvals, accounts', permission: 'security.read', group: 'govern', icon: 'shield' },
  { id: 'backups', label: 'Backups', hint: 'Archives and restore', permission: 'backup.view', group: 'govern', icon: 'archive' },
  { id: 'settings', label: 'Settings', hint: 'This server and your account', permission: 'settings.view', group: 'govern', icon: 'cog' },
  { id: 'danger', label: 'Reset server', hint: 'Delete everything', permission: 'system.reset', group: 'govern', icon: 'warning' },
]

export function AdminApp({
  serverOffsetMs,
  needsBootstrap,
  publicElections,
  session,
  onSessionChange,
  onChanged,
}: {
  serverOffsetMs: number
  needsBootstrap: boolean
  /** The public election list, shown on the sign-in page. */
  publicElections?: ElectionSummary[]
  session: ClientSession | null
  onSessionChange: (session: ClientSession | null) => void
  onChanged: () => void
}) {
  if (needsBootstrap || !session) {
    return (
      <AdminLogin
        needsBootstrap={needsBootstrap}
        elections={publicElections}
        serverOffsetMs={serverOffsetMs}
        onAuthenticated={onSessionChange}
      />
    )
  }
  return (
    <ElevationProvider>
      <ConfirmProvider>
        <ControlCentre
          serverOffsetMs={serverOffsetMs}
          session={session}
          onSignOut={() => {
            onSessionChange(null)
            onChanged()
          }}
          onChanged={onChanged}
        />
      </ConfirmProvider>
    </ElevationProvider>
  )
}

function ControlCentre({
  serverOffsetMs,
  session,
  onSignOut,
  onChanged,
}: {
  serverOffsetMs: number
  session: ClientSession
  onSignOut: () => void
  onChanged: () => void
}) {
  const role = session.admin.role
  const route = useAdminRoute()
  const [elections, setElections] = useState<ElectionSummary[] | null>(null)
  const [focusElectionId, setFocusElectionId] = useState<string | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [paletteOpen, setPaletteOpen] = useState(false)
  const [navOpen, setNavOpen] = useState(false)
  const [alerts, setAlerts] = useState<AlertCounts | null>(null)

  const allowed = useMemo(() => NAV.filter((item) => roleHas(role, item.permission)), [role])
  const current = allowed.find((item) => item.id === route.section) ?? allowed[0]
  const canAccess = useCallback((target: string) => allowed.some((item) => item.id === target), [allowed])

  const loadElections = useCallback(async () => {
    const result = await electionApi.list(true)
    if (!result.ok) {
      setError(result.error)
      return
    }
    setElections(result.value.elections)
    setError(null)
  }, [])

  useEffect(() => {
    void loadElections()
  }, [loadElections])

  // The election last looked at follows the operator between Candidates, Voters
  // and Results, so they pick it once.
  useEffect(() => {
    if (route.id && route.id !== 'new') setFocusElectionId(route.id)
  }, [route.id])

  // Each section, and each election, starts at its top.
  const place = current?.id === 'elections' ? `elections/${route.id ?? ''}` : current?.id
  const lastPlace = useRef(place)
  useEffect(() => {
    if (lastPlace.current === place) return
    lastPlace.current = place
    window.scrollTo(0, 0)
    // The command menu, or a button on the page that just left, takes the focus with it.
    if (document.activeElement === document.body) document.getElementById('console-main')?.focus({ preventScroll: true })
  }, [place])

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
        event.preventDefault()
        setPaletteOpen(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const refresh = useCallback(async () => {
    await loadElections()
    onChanged()
  }, [loadElections, onChanged])

  const signOut = async () => {
    await authApi.logout()
    onSignOut()
  }

  const navigate = (target: string, electionId?: string) => {
    if (canAccess(target)) go(target, electionId)
  }
  const openWorkspace = (electionId: string) => go('elections', electionId)
  const focusOn = (section: SectionId) => (electionId: string | null) => {
    setFocusElectionId(electionId)
    go(section, electionId)
  }

  const running = (elections ?? []).filter((item) => item.effective_status === 'open' || item.effective_status === 'paused')

  const commands: Command[] = [
    ...allowed.map((item) => ({
      id: `go-${item.id}`,
      label: item.label,
      hint: item.hint,
      group: 'Go to' as const,
      icon: item.icon,
      run: () => navigate(item.id),
    })),
    ...(elections ?? []).slice(0, 12).map((election) => ({
      id: `election-${election.id}`,
      label: election.title,
      group: 'Elections' as const,
      icon: 'ballot' as IconName,
      electionId: election.id,
      run: () => openWorkspace(election.id),
    })),
    { id: 'portal', label: 'Open the voter portal', group: 'Actions', icon: 'vote', run: () => { window.location.hash = '#/vote' } },
    { id: 'tour', label: 'Take the tour', group: 'Actions', icon: 'sparkle', run: () => replayOnboarding('admin') },
    { id: 'signout', label: 'Sign out', group: 'Actions', icon: 'logout', run: () => void signOut() },
  ]

  const nav = (
    <SideNav
      allowed={allowed}
      current={current?.id}
      openElectionId={current?.id === 'elections' ? route.id : null}
      alerts={alerts?.security ?? 0}
      running={running}
      session={session}
      serverOffsetMs={serverOffsetMs}
      onSettings={canAccess('settings') ? () => navigate('settings') : undefined}
      onSignOut={() => void signOut()}
      onFollow={() => setNavOpen(false)}
    />
  )

  const inElections = current?.id === 'elections'
  const canCreate = roleHas(role, 'election.create')

  return (
    <div className="console">
      <a
        className="skip-link"
        href="#console-main"
        onClick={(event) => {
          // The hash is the route, so the skip link moves focus itself.
          event.preventDefault()
          document.getElementById('console-main')?.focus()
        }}
      >
        Skip to content
      </a>

      <aside className="side">{nav}</aside>
      {navOpen && (
        <SidePanel side="left" label="Navigation" onClose={() => setNavOpen(false)}>
          {nav}
        </SidePanel>
      )}

      <header className="console-bar">
        <IconButton className="console-menu" icon="menu" label="Open navigation" onClick={() => setNavOpen(true)} />
        <button type="button" className="console-search" onClick={() => setPaletteOpen(true)}>
          <Icon name="search" />
          <span>Search or jump to</span>
          <kbd>{/Mac|iPhone|iPad/.test(navigator.platform) ? '⌘K' : 'Ctrl K'}</kbd>
        </button>
        <div className="console-bar-end">
          <LinkButton variant="quiet" href="#/vote" iconEnd="arrow-up-right" className="console-portal">
            Voter portal
          </LinkButton>
          <IconButton
            icon="bell"
            label={!alerts ? 'Alerts' : alerts.security > 0 ? `${alerts.security} security alerts to review` : 'No security alerts'}
            data-alert={(alerts?.security ?? 0) > 0 || undefined}
            onClick={() => navigate(canAccess('security') ? 'security' : 'audit')}
          />
          <ThemeToggle />
        </div>
      </header>

      {paletteOpen && <CommandPalette commands={commands} onClose={() => setPaletteOpen(false)} />}
      <Onboarding id="admin" steps={ADMIN_STEPS} />

      <main id="console-main" className="console-main" tabIndex={-1} key={place}>
        {error && (
          <Notice tone="stop" action={<Button size="sm" onClick={() => void loadElections()}>Try again</Button>}>
            {error}
          </Notice>
        )}
        {!elections && !error && ['candidates', 'voters', 'results', 'audit'].includes(current?.id ?? '') && <Loading label="Opening the console…" />}

        {current?.id === 'dashboard' && (
          <DashboardPanel
            canAccess={canAccess}
            canCreate={canCreate}
            serverOffsetMs={serverOffsetMs}
            onAlertCounts={setAlerts}
          />
        )}

        {inElections && route.id === 'new' && canCreate && (
          <CreateElection
            onCancel={() => go('elections')}
            onCreated={(election) => {
              void refresh()
              openWorkspace(election.id)
            }}
          />
        )}
        {inElections && route.id && route.id !== 'new' && (
          <ElectionWorkspace
            electionId={route.id}
            tab={route.tab}
            role={role}
            serverOffsetMs={serverOffsetMs}
            onChanged={refresh}
          />
        )}
        {inElections && !route.id && (
          <ElectionsPanel
            role={role}
            serverOffsetMs={serverOffsetMs}
            onOpenWorkspace={openWorkspace}
            onChanged={refresh}
          />
        )}

        {/* Sections that read the election list wait for it, so they are only
            mounted once there is something to show. */}
        {elections && current?.id === 'candidates' && (
          <CandidatesPanel
            role={role}
            elections={elections}
            selectedElectionId={focusElectionId}
            onSelectElection={focusOn('candidates')}
            onChanged={refresh}
          />
        )}
        {elections && current?.id === 'voters' && (
          <VotersPanel
            role={role}
            elections={elections}
            selectedElectionId={focusElectionId}
            onSelectElection={focusOn('voters')}
            onChanged={refresh}
          />
        )}
        {elections && current?.id === 'results' && (
          <ResultsPanel elections={elections} selectedElectionId={focusElectionId} />
        )}
        {elections && current?.id === 'audit' && <AuditLogPanel elections={elections} />}
        {current?.id === 'security' && <SecurityPanel role={role} adminId={session.admin.id} onAlertCounts={setAlerts} />}
        {current?.id === 'backups' && <BackupsPanel role={role} />}
        {current?.id === 'settings' && <SettingsPanel role={role} session={session} onChanged={refresh} />}
        {current?.id === 'danger' && <DangerPanel role={role} onChanged={refresh} />}
      </main>
    </div>
  )
}

/* --------------------------------------------------------------- the side --- */

function SideNav({
  allowed,
  current,
  openElectionId,
  alerts,
  running,
  session,
  serverOffsetMs,
  onSettings,
  onSignOut,
  onFollow,
}: {
  allowed: NavItem[]
  current?: SectionId
  openElectionId: string | null
  alerts: number
  running: ElectionSummary[]
  session: ClientSession
  serverOffsetMs: number
  onSettings?: () => void
  onSignOut: () => void
  /** Runs when a link is followed, so the mobile panel can close. */
  onFollow: () => void
}) {
  const link = (item: NavItem) => (
    <li key={item.id}>
      <a
        className="side-link"
        href={adminHref(item.id)}
        aria-current={current === item.id && !(item.id === 'elections' && openElectionId) ? 'page' : undefined}
        data-within={current === item.id || undefined}
        data-tone={item.id === 'danger' ? 'danger' : undefined}
        onClick={onFollow}
      >
        <Icon name={item.icon} />
        {item.label}
        {item.id === 'security' && alerts > 0 && (
          <span className="tab-count" data-alert>
            {alerts}
            <span className="sr-only"> alerts</span>
          </span>
        )}
      </a>
    </li>
  )

  const govern = allowed.filter((item) => item.group === 'govern')
  return (
    <div className="side-inner">
      <Brand />
      <nav className="side-nav" aria-label="Console sections">
        <ul>{allowed.filter((item) => item.group === 'operate').map(link)}</ul>
        {govern.length > 0 && <ul>{govern.map(link)}</ul>}
        {running.length > 0 && allowed.some((item) => item.id === 'elections') && (
          <div className="side-running">
            <h2>Voting now</h2>
            <ul>
              {running.slice(0, 5).map((election) => (
                <li key={election.id}>
                  <a
                    className="side-link"
                    href={adminHref('elections', election.id)}
                    aria-current={openElectionId === election.id ? 'page' : undefined}
                    onClick={onFollow}
                  >
                    <PaperChip electionId={election.id} />
                    <span className="side-link-text">{election.title}</span>
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </nav>
      <Menu
        side="top"
        align="start"
        header={<AccountFacts session={session} serverOffsetMs={serverOffsetMs} />}
        items={[
          onSettings && { label: 'Settings', icon: 'cog', onSelect: onSettings },
          { label: 'Take the tour', icon: 'sparkle', onSelect: () => replayOnboarding('admin') },
          'rule',
          { label: 'Sign out', icon: 'logout', onSelect: onSignOut },
        ]}
        trigger={
          <button type="button" className="side-account">
            <span className="avatar" aria-hidden="true">
              {initials(session.admin.display_name)}
            </span>
            <span className="side-account-text">
              <strong>{session.admin.display_name}</strong>
              <span>{ROLE_LABELS[session.admin.role]}</span>
            </span>
            <Icon name="chevrons" size={15} />
          </button>
        }
      />
    </div>
  )
}

/**
 * The session, in the account menu.
 *
 * It counts down in here because a console that silently expires mid-task is worse
 * than one that says how long is left.
 */
function AccountFacts({ session, serverOffsetMs }: { session: ClientSession; serverOffsetMs: number }) {
  const now = useClock(serverOffsetMs)
  const left = Math.max(0, Math.round((Date.parse(session.expires_at) - now) / 1000))
  return (
    <dl className="account-facts">
      <div>
        <dt>Session ends in</dt>
        <dd className="num">{formatCountdownSeconds(left)}</dd>
      </div>
      <div>
        <dt>Two-step sign-in</dt>
        <dd>{session.admin.mfa_enabled ? 'On' : 'Off'}</dd>
      </div>
      <div>
        <dt>Server</dt>
        <dd>{window.location.host}</dd>
      </div>
    </dl>
  )
}

/** `12m 30s`, or `expired`. */
function formatCountdownSeconds(seconds: number): string {
  if (seconds <= 0) return 'expired'
  const hours = Math.floor(seconds / 3600)
  const minutes = Math.floor((seconds % 3600) / 60)
  const rest = seconds % 60
  if (hours > 0) return `${hours}h ${minutes}m`
  if (minutes > 0) return `${minutes}m ${rest}s`
  return `${rest}s`
}
