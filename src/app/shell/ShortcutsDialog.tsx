import { Dialog, Kbd } from '@/design'
import { SHORTCUTS } from '../shortcuts'
import { useUiStore } from '../store'

export function ShortcutsDialog() {
  const open = useUiStore((s) => s.shortcutsOpen)
  const setOpen = useUiStore((s) => s.setShortcutsOpen)
  const groups = ['Playback', 'Navigation', 'General'] as const
  return (
    <Dialog
      open={open}
      onClose={() => setOpen(false)}
      title="Keyboard shortcuts"
      description="Work the studio without leaving the keyboard."
      className="max-w-xl"
    >
      <div className="grid gap-x-8 gap-y-5 p-5 sm:grid-cols-2">
        {groups.map((g) => (
          <section key={g} className={g === 'Playback' ? 'sm:row-span-2' : ''}>
            <h3 className="mb-2 text-[10.5px] font-semibold tracking-wider text-subtle uppercase">
              {g}
            </h3>
            <ul className="flex flex-col gap-1.5">
              {SHORTCUTS.filter((s) => s.group === g).map((s) => (
                <li
                  key={s.combo}
                  className="flex items-center justify-between gap-4 text-[13px] text-muted"
                >
                  {s.label}
                  <Kbd combo={s.combo} />
                </li>
              ))}
            </ul>
          </section>
        ))}
      </div>
    </Dialog>
  )
}
