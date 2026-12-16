import {Component, type ErrorInfo, type ReactNode} from 'react';

interface Props {
  children: ReactNode;
}

interface State {
  hasError: boolean;
  message: string;
}

export class ErrorBoundary extends Component<Props, State> {
  state: State = {
    hasError: false,
    message: '',
  };

  static getDerivedStateFromError(error: Error): State {
    return {hasError: true, message: error.message || 'An unexpected error occurred.'};
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    console.error('ErrorBoundary caught error:', error, info);
  }

  render() {
    if (this.state.hasError) {
      return (
        <div className="min-h-screen bg-[#FCFBF7] flex items-center justify-center p-6">
          <div className="max-w-md w-full bg-white border border-[#EAE1C8] rounded-xl p-6 text-center">
            <h2 className="font-display text-2xl font-semibold text-[#0F3D2E] mb-2">
              Something went wrong
            </h2>
            <p className="text-sm text-[#4A5D52] mb-5">
              We encountered an issue loading this view. Please refresh to restore your session.
            </p>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-5 py-2.5 bg-[#0F3D2E] text-white text-sm font-semibold rounded-lg hover:bg-[#16513D] transition-colors cursor-pointer"
            >
              Reload Store
            </button>
          </div>
        </div>
      );
    }

    return this.props.children;
  }
}
