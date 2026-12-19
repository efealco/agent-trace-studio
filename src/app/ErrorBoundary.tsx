import { Component, type ErrorInfo, type ReactNode } from 'react'
import { AlertTriangle } from 'lucide-react'
import { Button, EmptyState } from '@/design'

interface Props {
  children: ReactNode
  /** Changing this resets the boundary (e.g. view id). */
  resetKey?: string
  label?: string
}

/** Isolates feature views: a crashing view shows a recoverable error instead of taking down the studio. */
export class ErrorBoundary extends Component<Props, { error: Error | null }> {
  override state = { error: null as Error | null }

  static getDerivedStateFromError(error: Error) {
    return { error }
  }

  override componentDidCatch(error: Error, info: ErrorInfo) {
    console.error(`[${this.props.label ?? 'view'}] crashed`, error, info.componentStack)
  }

  override componentDidUpdate(prev: Props) {
    if (prev.resetKey !== this.props.resetKey && this.state.error) this.setState({ error: null })
  }

  override render() {
    if (!this.state.error) return this.props.children
    return (
      <EmptyState
        icon={<AlertTriangle className="text-kind-error" />}
        title={`${this.props.label ?? 'This view'} hit an error`}
        description={this.state.error.message}
        action={
          <Button variant="secondary" onClick={() => this.setState({ error: null })}>
            Try again
          </Button>
        }
      />
    )
  }
}
