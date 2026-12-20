import { useEffect, useState } from 'react'
import { Check, Copy, Download, Link2, Loader2 } from 'lucide-react'
import type { Trace } from '@/core/trace/schema'
import { downloadTrace } from '@/core/trace/export'
import { Button, Dialog } from '@/design'
import { buildShareLink, MAX_SHARE_PAYLOAD_CHARS, type ShareLinkResult } from '../share/codec'

function kb(chars: number): string {
  return `${(chars / 1024).toFixed(1)} KB`
}

/** Builds a `#t=` share link for a trace; falls back to a JSON download when too large. */
export function ShareDialog({
  trace,
  open,
  onClose,
}: {
  trace: Trace | null
  open: boolean
  onClose: () => void
}) {
  return (
    <Dialog
      open={open}
      onClose={onClose}
      title="Share this trace"
      description="The whole trace is compressed into the link itself. Nothing is uploaded."
    >
      {open && trace && <ShareBody key={trace.id} trace={trace} />}
    </Dialog>
  )
}

function ShareBody({ trace }: { trace: Trace }) {
  const [result, setResult] = useState<ShareLinkResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [copied, setCopied] = useState(false)

  useEffect(() => {
    let cancelled = false
    buildShareLink(trace).then(
      (r) => !cancelled && setResult(r),
      (e: unknown) => !cancelled && setError(e instanceof Error ? e.message : String(e)),
    )
    return () => {
      cancelled = true
    }
  }, [trace])

  const copy = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url)
      setCopied(true)
      setTimeout(() => setCopied(false), 1800)
    } catch {
      /* clipboard blocked: the field is selectable */
    }
  }

  return (
    <div className="flex flex-col gap-4 px-5 py-4">
      {!result && !error && (
        <p className="flex items-center gap-2 text-sm text-muted">
          <Loader2 className="size-4 motion-safe:animate-spin" /> Compressing…
        </p>
      )}
      {error && <p className="text-sm text-kind-error">{error}</p>}
      {result?.ok && (
        <>
          <div className="flex gap-2">
            <input
              readOnly
              value={result.url}
              aria-label="Share link"
              data-testid="share-link"
              data-autofocus
              onFocus={(e) => e.currentTarget.select()}
              className="h-9 min-w-0 flex-1 rounded-lg border border-line bg-surface-2/70 px-3 font-mono text-[12px] text-fg focus-ring"
            />
            <Button
              variant="primary"
              leftIcon={copied ? <Check className="size-3.5" /> : <Copy className="size-3.5" />}
              onClick={() => copy(result.url)}
            >
              {copied ? 'Copied' : 'Copy'}
            </Button>
          </div>
          <p className="flex items-start gap-2 text-[12px] leading-relaxed text-subtle">
            <Link2 className="mt-0.5 size-3.5 shrink-0" />
            <span>
              gzip + base64url in the URL <span className="font-mono">#hash</span> (
              {kb(result.payloadChars)}). Browsers never send the hash to a server, so only people
              you give the link to can open the trace.
            </span>
          </p>
        </>
      )}
      {result && !result.ok && (
        <div className="flex flex-col gap-3">
          <p className="text-sm text-muted">
            This trace compresses to {kb(result.payloadChars)}, more than the{' '}
            {kb(MAX_SHARE_PAYLOAD_CHARS)} that fits comfortably in a link. Download the JSON and
            share the file instead; anyone can drop it into Agent Trace Studio.
          </p>
          <Button
            className="self-start"
            leftIcon={<Download className="size-3.5" />}
            onClick={() => trace && downloadTrace(trace)}
          >
            Download JSON
          </Button>
        </div>
      )}
    </div>
  )
}
