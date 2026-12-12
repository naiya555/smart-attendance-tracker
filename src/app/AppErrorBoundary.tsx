import { Component, type ErrorInfo, type ReactNode } from 'react'

type State = { error: Error | null }

/** Last-resort boundary, so a render error never leaves a blank page. */
export class AppErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null }

  static getDerivedStateFromError(error: Error): State {
    return { error }
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Unhandled render error', error, info.componentStack)
  }

  render() {
    if (this.state.error) {
      return (
        <div className="mx-auto max-w-lg px-4 py-16 text-center">
          <h1 className="text-lg font-semibold">Something went wrong</h1>
          <p className="mt-2 break-words text-sm text-ink-muted">
            {this.state.error.message}
          </p>
          <button
            type="button"
            onClick={() => this.setState({ error: null })}
            className="mt-6 text-sm font-medium text-brand-700"
          >
            Try again
          </button>
        </div>
      )
    }

    return this.props.children
  }
}
