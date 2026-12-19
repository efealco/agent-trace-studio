import { useCallback, useRef, useState } from 'react'
import { FileJson, Upload } from 'lucide-react'
import { importJsonText } from '@/core/trace/importers'
import { useTraceLibrary } from '@/core/traces/registry'
import { Button, Dialog } from '@/design'
import { cn } from '@/lib/cn'
import { useUiStore } from '../store'

/** Import a normalized trace or a raw Anthropic Messages transcript from a JSON file or paste. */
export function ImportDialog({ onImported }: { onImported: (id: string) => void }) {
  const open = useUiStore((s) => s.importOpen)
  const setOpen = useUiStore((s) => s.setImportOpen)
  const addTrace = useTraceLibrary((s) => s.addTrace)
  const [error, setError] = useState<string | null>(null)
  const [text, setText] = useState('')
  const [dragOver, setDragOver] = useState(false)
  const fileRef = useRef<HTMLInputElement>(null)

  const close = useCallback(() => {
    setOpen(false)
    setError(null)
    setText('')
  }, [setOpen])

  const ingest = useCallback(
    (raw: string) => {
      try {
        const trace = importJsonText(raw)
        const id = addTrace(trace)
        close()
        onImported(id)
      } catch (e) {
        setError((e as Error).message)
      }
    },
    [addTrace, close, onImported],
  )

  const readFile = (file: File | undefined) => {
    if (!file) return
    file.text().then(ingest, (e: Error) => setError(e.message))
  }

  return (
    <Dialog
      open={open}
      onClose={close}
      title="Import a trace"
      description="Normalized trace JSON (schemaVersion 1) or a raw Anthropic Messages API transcript. Files stay in your browser."
    >
      <div className="flex flex-col gap-3 p-5">
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          onDragOver={(e) => {
            e.preventDefault()
            setDragOver(true)
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => {
            e.preventDefault()
            setDragOver(false)
            readFile(e.dataTransfer.files[0])
          }}
          className={cn(
            'flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed px-4 py-8 text-center focus-ring transition-colors',
            dragOver
              ? 'border-accent bg-accent/8'
              : 'border-line-strong hover:border-accent/60 hover:bg-surface-2',
          )}
        >
          <FileJson className="size-6 text-accent" />
          <span className="text-sm font-medium text-fg">Drop a .json file or click to browse</span>
          <span className="text-xs text-subtle">Exports from this app re-import losslessly</span>
        </button>
        <input
          ref={fileRef}
          type="file"
          accept="application/json,.json"
          className="hidden"
          onChange={(e) => readFile(e.target.files?.[0])}
        />
        <textarea
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="…or paste JSON here"
          aria-label="Trace JSON"
          spellCheck={false}
          className="h-28 resize-none rounded-lg border border-line bg-surface-2/60 p-3 font-mono text-xs text-fg focus-ring placeholder:text-subtle"
        />
        {error && (
          <pre
            role="alert"
            className="max-h-32 overflow-auto rounded-lg border border-kind-error/30 bg-kind-error/8 p-2.5 font-mono text-[11px] whitespace-pre-wrap text-kind-error"
          >
            {error}
          </pre>
        )}
        <div className="flex justify-end gap-2">
          <Button variant="ghost" onClick={close}>
            Cancel
          </Button>
          <Button
            variant="primary"
            leftIcon={<Upload className="size-3.5" />}
            disabled={!text.trim()}
            onClick={() => ingest(text)}
          >
            Import
          </Button>
        </div>
      </div>
    </Dialog>
  )
}
