import { Component } from 'react';
import { Icon } from './UI.jsx';

const CHUNK_ERROR_RE =
  /Loading chunk|Failed to fetch dynamically imported module|Importing a module script failed/i;

export class RouteErrorBoundary extends Component {
  constructor(props) {
    super(props);
    this.state = {
      hasError: false,
      isChunkError: false,
      message: '',
    };
  }

  static getDerivedStateFromError(error) {
    const message = error?.message || '';
    const isChunkError = CHUNK_ERROR_RE.test(message);
    return {
      hasError: true,
      isChunkError,
      message,
    };
  }

  componentDidCatch(error) {
    const message = error?.message || '';
    if (!CHUNK_ERROR_RE.test(message) || typeof window === 'undefined') return;

    const reloadKey = `tyreflow_chunk_reload_${window.location.pathname}`;
    try {
      if (!window.sessionStorage.getItem(reloadKey)) {
        window.sessionStorage.setItem(reloadKey, '1');
        window.location.reload();
      }
    } catch {
      // Ignore sessionStorage restrictions and show manual reload fallback
    }
  }

  componentDidUpdate(prevProps) {
    if (this.state.hasError && prevProps.resetKey !== this.props.resetKey) {
      this.setState({ hasError: false, isChunkError: false, message: '' });
    }
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    const { isChunkError, message } = this.state;

    return (
      <div className="flex items-center justify-center p-4 py-10">
        <div className="w-full max-w-md bg-surface border border-border rounded-xl p-6 text-center flex flex-col items-center gap-3 shadow-sm">
          <span className="w-12 h-12 rounded-full bg-danger-bg text-on-danger-bg flex items-center justify-center">
            <Icon name={isChunkError ? 'cloud_off' : 'error_outline'} className="text-headline-lg" />
          </span>
          <h2 className="font-headline text-title-md text-on-surface">
            {isChunkError ? 'Page update available' : 'Unable to display this page'}
          </h2>
          <p className="font-body text-body-sm text-on-surface-muted">
            {isChunkError
              ? 'A newer version of TyreFlow was deployed or a script failed to load. Reload to fetch the latest files.'
              : message || 'An unexpected error occurred while rendering this view.'}
          </p>
          <div className="mt-2 flex flex-wrap items-center justify-center gap-2 w-full">
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="px-4 py-2 bg-primary hover:bg-primary-hover text-on-primary rounded font-label text-label-sm cursor-pointer inline-flex items-center gap-1.5"
            >
              <Icon name="refresh" className="text-body-md" />
              <span>Reload Page</span>
            </button>
            <button
              type="button"
              onClick={() => window.location.assign('/')}
              className="px-4 py-2 bg-surface hover:bg-surface-subtle text-on-surface border border-border rounded font-label text-label-sm cursor-pointer inline-flex items-center gap-1.5"
            >
              <Icon name="dashboard" className="text-body-md" />
              <span>Go to Dashboard</span>
            </button>
          </div>
        </div>
      </div>
    );
  }
}
