/** Tabs for parts of one thing, and segments for ways of looking at one list. */

import type { ReactNode } from 'react'
import { Tabs as BaseTabs } from '@base-ui/react/tabs'
import { Toggle } from '@base-ui/react/toggle'
import { ToggleGroup } from '@base-ui/react/toggle-group'

export type TabItem<V extends string> = { value: V; label: string; count?: number; alert?: boolean }

export function Tabs<V extends string>({
  value,
  onChange,
  items,
  label,
  children,
}: {
  value: V
  onChange: (value: V) => void
  items: readonly TabItem<V>[]
  label: string
  /** The body of the current tab. */
  children: ReactNode
}) {
  return (
    <BaseTabs.Root value={value} onValueChange={(next) => onChange(next as V)} className="tabs">
      <BaseTabs.List className="tab-list" aria-label={label} activateOnFocus={false}>
        {items.map((item) => (
          <BaseTabs.Tab key={item.value} value={item.value} className="tab">
            {item.label}
            {item.count !== undefined && (
              <span className="tab-count" data-alert={item.alert || undefined}>
                {item.count}
              </span>
            )}
          </BaseTabs.Tab>
        ))}
        <BaseTabs.Indicator className="tab-indicator" />
      </BaseTabs.List>
      <BaseTabs.Panel key={value} value={value} className="tab-panel">
        {children}
      </BaseTabs.Panel>
    </BaseTabs.Root>
  )
}

export function Segments<V extends string>({
  value,
  onChange,
  items,
  label,
}: {
  value: V
  onChange: (value: V) => void
  items: readonly TabItem<V>[]
  label: string
}) {
  return (
    <ToggleGroup
      value={[value]}
      onValueChange={(next) => {
        // One segment is always on, so pressing the current one changes nothing.
        if (next.length > 0) onChange(next[next.length - 1] as V)
      }}
      aria-label={label}
      className="segments"
    >
      {items.map((item) => (
        <Toggle key={item.value} value={item.value} className="segment">
          {item.label}
          {item.count !== undefined && <span className="tab-count">{item.count}</span>}
        </Toggle>
      ))}
    </ToggleGroup>
  )
}
