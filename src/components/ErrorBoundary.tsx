import { Component } from 'react'
import type { ErrorInfo, ReactNode } from 'react'

interface Props {
  children: ReactNode
}
interface State {
  error: Error | null
}

// Menangkap error render supaya halaman error tampil, bukan layar putih.
export class ErrorBoundary extends Component<Props, State> {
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
        <main className="grid min-h-svh place-items-center px-4">
          <div className="card max-w-md p-6 text-center">
            <p className="text-lg font-extrabold">Terjadi kesalahan</p>
            <p className="mt-2 break-words text-sm muted">{this.state.error.message}</p>
            <button type="button" className="btn-primary mt-5" onClick={() => this.setState({ error: null })}>
              Coba lagi
            </button>
          </div>
        </main>
      )
    }
    return this.props.children
  }
}
