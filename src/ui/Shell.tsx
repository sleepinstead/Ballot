/**
 * The frame around every page outside the admin console.
 *
 * One bar at the top, the page, and one line at the bottom. The bar is the same
 * height, the same order and the same place everywhere, so moving between pages
 * never moves the thing you navigate with.
 */

import type { ReactNode } from 'react'
import { Icon } from './Icon'
import { ThemeToggle } from './ThemeToggle'

/** The wordmark. Text only: the name is the logo, and the full stop is the ink. */
export function Brand({ size }: { size?: 'lg' }) {
  return (
    <a className={`brand${size ? ` brand-${size}` : ''}`} href="#/" aria-label="Ballot home">
      Ballot<span className="brand-dot">.</span>
    </a>
  )
}

/** Which of the product's two areas a page belongs to. */
export type TopBarArea = 'vote' | 'admin' | null

export function TopBar({ area = null, actions }: { area?: TopBarArea; actions?: ReactNode }) {
  return (
    <header className="topbar">
      <Brand />
      <nav className="topbar-nav" aria-label="Main">
        <a href="#/vote" aria-current={area === 'vote' ? 'page' : undefined}>
          Vote
        </a>
        <a href="#/admin" aria-current={area === 'admin' ? 'page' : undefined}>
          Admin
        </a>
      </nav>
      <div className="topbar-actions">
        {actions}
        <ThemeToggle />
      </div>
    </header>
  )
}

/** The way back from a page that is somewhere other than home. It names where it goes. */
export function BackLink({ to, label }: { to: string; label: string }) {
  return (
    <a className="back-link" href={to}>
      <Icon name="arrow-left" />
      {label}
    </a>
  )
}

export function SiteFoot({ sub }: { sub: ReactNode }) {
  return (
    <footer className="site-foot">
      <p>{sub}</p>
      <nav aria-label="Legal and policy">
        <a href="#/legal">Legal notices</a>
        <a href="#/terms">Terms</a>
        <a href="#/privacy">Privacy</a>
      </nav>
    </footer>
  )
}
