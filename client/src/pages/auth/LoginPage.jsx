import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { Icon } from '../../components/common/UI.jsx';

export function LoginPage() {
  const { login, bootError, clearBootError, refreshAuth } = useAuth();
  const { showToast } = useToast();
  const navigate = useNavigate();

  const [mobile, setMobile] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await login(mobile, password);
      showToast('Signed in successfully.', 'success');
      navigate('/');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-main-bg flex items-center justify-center p-4">
      <div className="w-full max-w-md bg-surface border border-border rounded-lg p-6 flex flex-col gap-5">
        <div className="flex items-center gap-3 border-b border-border pb-4">
          <span className="w-10 h-10 rounded bg-primary text-on-primary flex items-center justify-center">
            <Icon name="tire_repair" className="text-headline-md" />
          </span>
          <div>
            <h1 className="font-headline text-headline-lg text-on-surface">TyreFlow ERP</h1>
            <p className="font-body text-body-sm text-on-surface-muted">Sign in with your staff mobile or email</p>
          </div>
        </div>

        {bootError && (
          <div className="p-3 rounded-lg bg-warning-bg text-on-warning-bg border border-warning/30 flex items-start justify-between gap-2 text-body-sm">
            <div className="flex items-start gap-2 min-w-0">
              <Icon name="warning" className="text-title-md shrink-0 mt-0.5" />
              <span className="min-w-0 break-words">{bootError}</span>
            </div>
            <div className="flex items-center gap-1.5 shrink-0">
              <button
                type="button"
                onClick={refreshAuth}
                className="px-2 py-1 rounded bg-surface border border-border text-on-surface font-label text-label-sm hover:bg-surface-subtle cursor-pointer"
              >
                Retry
              </button>
              <button
                type="button"
                onClick={clearBootError}
                aria-label="Dismiss warning"
                className="w-6 h-6 rounded flex items-center justify-center hover:bg-black/10 cursor-pointer"
              >
                ×
              </button>
            </div>
          </div>
        )}

        <form onSubmit={handleSubmit} className="flex flex-col gap-4">
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-on-surface">Mobile Number or Email</span>
            <input
              required
              autoFocus
              value={mobile}
              onChange={(e) => setMobile(e.target.value)}
              placeholder="Enter registered mobile or email"
              className="px-3 py-2 border border-border rounded text-body-md focus:outline-none focus:border-brand-purple"
            />
          </label>
          <label className="flex flex-col gap-1">
            <span className="font-label text-label-sm text-on-surface">Password</span>
            <input
              required
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter password"
              className="px-3 py-2 border border-border rounded text-body-md focus:outline-none focus:border-brand-purple"
            />
          </label>
          <button
            type="submit"
            disabled={submitting}
            className="mt-2 w-full py-2.5 bg-primary hover:bg-primary-hover text-on-primary rounded font-label text-label-lg cursor-pointer disabled:opacity-60"
          >
            {submitting ? 'Signing in...' : 'Sign In'}
          </button>
        </form>

        <div className="border-t border-border pt-4 flex flex-wrap items-center justify-between gap-2 text-body-sm">
          <span className="text-on-surface-muted">Register a new tyre shop?</span>
          <Link
            to="/register"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-border bg-surface-subtle hover:bg-lavender-tint text-on-surface hover:text-on-lavender-tint font-label text-label-sm transition-colors"
          >
            <Icon name="add_business" className="text-body-md" />
            <span>Register a Company</span>
          </Link>
        </div>
      </div>
    </div>
  );
}
