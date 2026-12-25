import { Component, type ErrorInfo, type ReactNode } from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  public state: State = {
    hasError: false,
    message: '',
  };

  public static getDerivedStateFromError(error: Error): State {
    return { hasError: true, message: error.message || 'An unexpected error occurred.' };
  }

  public componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('Application boundary caught error:', error, info);
  }

  public render() {
    if (this.state.hasError) {
      return (
        <div className="flex min-h-screen flex-col items-center justify-center bg-[#07070b] px-6 text-center text-zinc-200">
          <h1 className="font-display text-2xl font-semibold text-[#f0d27a]">Something went wrong</h1>
          <p className="mt-3 max-w-md text-sm text-zinc-400">
            We encountered an issue rendering this view. Please refresh to restore your session.
          </p>
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-6 rounded-lg bg-[#d4af37] px-5 py-2.5 text-sm font-semibold text-[#0b0b10] transition-colors hover:bg-[#f0d27a]"
          >
            Reload Store
          </button>
        </div>
      );
    }

    return this.props.children;
  }
}
