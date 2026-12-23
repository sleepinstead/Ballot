/**
 * The command menu.
 *
 * Ctrl/⌘ + K from anywhere in the console. It lists the sections the signed-in role
 * may open, the elections on this server and a few actions, filters as you type and
 * runs the highlighted entry on Enter.
 */

import { useMemo, useRef, useState } from 'react'
import { Autocomplete } from '@base-ui/react/autocomplete'
import { Dialog as BaseDialog } from '@base-ui/react/dialog'
import { Icon, type IconName } from '../ui/Icon'
import { PaperChip } from '../ui/kit'

export type Command = {
  id: string
  label: string
  hint?: string
  group: 'Go to' | 'Elections' | 'Actions'
  icon: IconName
  /** Draws the election's paper in place of the icon. */
  electionId?: string
  run: () => void
}
type CommandGroup = { value: Command['group']; items: Command[] }

export function CommandPalette({ commands, onClose }: { commands: Command[]; onClose: () => void }) {
  const [open, setOpen] = useState(true)
  const chosen = useRef<Command | null>(null)
  const groups = useMemo<CommandGroup[]>(
    () =>
      (['Go to', 'Elections', 'Actions'] as const)
        .map((value) => ({ value, items: commands.filter((command) => command.group === value) }))
        .filter((group) => group.items.length > 0),
    [commands],
  )

  return (
    <BaseDialog.Root
      open={open}
      onOpenChange={setOpen}
      onOpenChangeComplete={(next) => {
        if (next) return
        onClose()
        chosen.current?.run()
      }}
    >
      <BaseDialog.Portal>
        <BaseDialog.Backdrop className="scrim" />
        <BaseDialog.Viewport className="dialog-viewport palette-viewport">
          <BaseDialog.Popup className="dialog palette" aria-label="Command menu">
            <Autocomplete.Root
              inline
              open
              items={groups}
              autoHighlight="always"
              keepHighlight
              itemToStringValue={(command: Command) => `${command.label} ${command.hint ?? ''}`}
            >
              <div className="palette-input">
                <Icon name="search" size={20} />
                <Autocomplete.Input placeholder="Search sections, elections and actions" aria-label="Search commands" />
              </div>
              <Autocomplete.Empty className="pop-empty">Nothing matches that.</Autocomplete.Empty>
              <Autocomplete.List className="palette-list">
                {(group: CommandGroup) => (
                  <Autocomplete.Group key={group.value} items={group.items}>
                    <Autocomplete.GroupLabel className="palette-group">{group.value}</Autocomplete.GroupLabel>
                    <Autocomplete.Collection>
                      {(command: Command) => (
                        <Autocomplete.Item
                          key={command.id}
                          value={command}
                          className="option menu-item"
                          onClick={() => {
                            chosen.current = command
                            setOpen(false)
                          }}
                        >
                          {command.electionId ? <PaperChip electionId={command.electionId} /> : <Icon name={command.icon} size={17} />}
                          <span className="palette-label">{command.label}</span>
                          {command.hint && <span className="palette-hint">{command.hint}</span>}
                        </Autocomplete.Item>
                      )}
                    </Autocomplete.Collection>
                  </Autocomplete.Group>
                )}
              </Autocomplete.List>
            </Autocomplete.Root>
          </BaseDialog.Popup>
        </BaseDialog.Viewport>
      </BaseDialog.Portal>
    </BaseDialog.Root>
  )
}
