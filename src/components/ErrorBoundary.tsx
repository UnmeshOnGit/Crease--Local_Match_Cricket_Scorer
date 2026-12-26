import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface ErrorBoundaryState {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends React.Component<
  { children: React.ReactNode },
  ErrorBoundaryState
> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '' };
  }

  static getDerivedStateFromError(error: Error): ErrorBoundaryState {
    return {
      hasError: true,
      message: error?.message || 'An unexpected error occurred.',
    };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('App error boundary caught:', error, info.componentStack);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-dvh bg-[var(--canvas)] text-[var(--ink)] flex items-center justify-center p-6">
          <div className="max-w-md w-full rounded-2xl bg-[var(--surface)] border border-[var(--border-subtle)] p-6 text-center shadow-sm">
            <div className="w-12 h-12 mx-auto rounded-xl bg-[var(--wicket-soft)] text-[var(--wicket)] flex items-center justify-center">
              <AlertTriangle className="w-6 h-6" />
            </div>
            <h1 className="mt-4 text-lg font-extrabold text-[var(--ink)]">
              Something went wrong
            </h1>
            <p className="mt-2 text-sm text-[var(--ink-muted)] leading-relaxed">
              Your scored balls are still kept safely in local storage. Reload to continue scoring.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="mt-5 inline-flex items-center justify-center gap-2 min-h-[46px] px-5 rounded-xl bg-[var(--accent)] hover:bg-[var(--accent-hover)] text-white text-sm font-bold"
            >
              <RotateCcw className="w-4 h-4" />
              Reload app
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
