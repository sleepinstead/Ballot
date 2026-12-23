/**
 * The theme control: system, light or dark.
 *
 * A menu rather than a button that cycles, so the three choices can be read
 * before one is made and the current one is marked. The icon shows the choice in
 * force. Nothing animates when the palette changes: a theme is a preference, not
 * a place, and fading every colour on the page would fight every hover state.
 */

import { useEffect, useState } from 'react'
import { Menu } from '@base-ui/react/menu'
import * as theme from '../lib/theme'
import { Icon, type IconName } from './Icon'

const CHOICES: { value: theme.Theme; label: string; icon: IconName }[] = [
  { value: 'system', label: 'Match system', icon: 'monitor' },
  { value: 'light', label: 'Light', icon: 'sun' },
  { value: 'dark', label: 'Dark', icon: 'moon' },
]

export function ThemeToggle({ side = 'bottom' }: { side?: 'top' | 'bottom' }) {
  const [choice, setChoice] = useState<theme.Theme>(() => theme.current())
  useEffect(() => theme.watchSystem(() => setChoice(theme.current())), [])
  const current = CHOICES.find((item) => item.value === choice) ?? CHOICES[0]

  return (
    <Menu.Root>
      <Menu.Trigger className="btn btn-quiet btn-md btn-icon" aria-label={`Theme: ${current.label.toLowerCase()}`}>
        <Icon name={current.icon} />
      </Menu.Trigger>
      <Menu.Portal>
        <Menu.Positioner className="layer-pop" side={side} align="end" sideOffset={6}>
          <Menu.Popup className="pop menu">
            <Menu.RadioGroup
              value={choice}
              onValueChange={(next: theme.Theme) => {
                theme.set(next)
                setChoice(next)
              }}
            >
              {CHOICES.map((item) => (
                <Menu.RadioItem key={item.value} value={item.value} closeOnClick className="option menu-item">
                  <Icon name={item.icon} size={17} />
                  <span className="option-text">{item.label}</span>
                  <Menu.RadioItemIndicator className="option-tick">
                    <Icon name="check" size={16} strokeWidth={2.4} />
                  </Menu.RadioItemIndicator>
                </Menu.RadioItem>
              ))}
            </Menu.RadioGroup>
          </Menu.Popup>
        </Menu.Positioner>
      </Menu.Portal>
    </Menu.Root>
  )
}
