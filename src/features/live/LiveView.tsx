import { Radio } from 'lucide-react'
import { EmptyState } from '@/design'

/** Placeholder. Replace with the real Live run implementation. */
export default function LiveView() {
  return (
    <EmptyState
      icon={<Radio />}
      eyebrow="Coming soon"
      title="Live run"
      description="Run a real Claude agent in your browser with your own API key and watch the trace stream in. Keys never leave your machine."
    >
      <ul className="mt-5 flex flex-col items-start gap-1.5 text-left text-[13px] text-muted">
        <li key={'Bring your own key'} className="flex items-center gap-2">
          <span className="size-1 rounded-full bg-accent" />
          Bring your own key
        </li>
        <li key={'Streaming tool-use loop'} className="flex items-center gap-2">
          <span className="size-1 rounded-full bg-accent" />
          Streaming tool-use loop
        </li>
        <li key={'Save runs as traces'} className="flex items-center gap-2">
          <span className="size-1 rounded-full bg-accent" />
          Save runs as traces
        </li>
      </ul>
    </EmptyState>
  )
}
