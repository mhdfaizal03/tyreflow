import { useEffect } from 'react';
import { Link, NavLink } from 'react-router-dom';

export function Icon({ name, className = 'text-title-md' }) {
  return (
    <span className={`material-symbols-outlined ${className}`} aria-hidden="true">
      {name}
    </span>
  );
}

export function PageHeader({ title, subtitle, actions }) {
  return (
    <div className="no-print flex flex-wrap items-center justify-between gap-gutter-md">
      <div className="min-w-0">
        <h1 className="font-headline text-headline-lg text-on-surface">{title}</h1>
        {subtitle && <p className="font-body text-body-sm text-on-surface-muted">{subtitle}</p>}
      </div>
      {actions && (
        <div className="flex flex-wrap items-center gap-gutter-sm w-full sm:w-auto">{actions}</div>
      )}
    </div>
  );
}

export function SectionTabs({ tabs = [] }) {
  if (!tabs.length) return null;

  const tabClass = ({ isActive }) =>
    `shrink-0 whitespace-nowrap px-4 py-2 rounded font-label text-label-lg transition-colors ${
      isActive
        ? 'bg-lavender-tint text-on-lavender-tint'
        : 'bg-surface hover:bg-surface-subtle text-on-surface border border-border'
    }`;

  return (
    <nav
      aria-label="Section navigation"
      className="no-print flex flex-nowrap overflow-x-auto sm:flex-wrap items-center gap-2 border-b border-border pb-3"
    >
      {tabs.map((tab) => (
        <NavLink key={tab.to} to={tab.to} end={Boolean(tab.end)} className={tabClass}>
          {tab.label}
        </NavLink>
      ))}
    </nav>
  );
}

export function KpiCard({ label, value, hint, tone = 'default', icon, to }) {
  const valColor =
    tone === 'success'
      ? 'text-on-success-bg'
      : tone === 'danger'
      ? 'text-on-danger-bg'
      : tone === 'warning'
      ? 'text-on-warning-bg'
      : 'text-on-surface';

  const content = (
    <div className="bg-surface border border-border hover:border-brand-purple rounded-lg p-4 flex flex-col justify-between gap-gutter-xs h-full transition-colors">
      <div className="flex items-center justify-between gap-2">
        <span className="font-label text-label-sm text-on-surface-muted">{label}</span>
        {icon && <Icon name={icon} className="text-title-md text-brand-purple" />}
      </div>
      <span className={`font-headline text-headline-md tabular-nums ${valColor}`}>{value}</span>
      {hint && <span className="font-body text-body-sm text-on-surface-muted">{hint}</span>}
    </div>
  );

  return to ? <Link to={to}>{content}</Link> : content;
}

export function StatusBadge({ status }) {
  const s = (status || '').toLowerCase();
  let cls = 'bg-surface-subtle text-on-surface';
  if (['paid', 'in stock', 'active', 'verified', 'restored', 'inflow'].includes(s)) {
    cls = 'bg-success-bg text-on-success-bg';
  } else if (['partial', 'low stock', 'credit', 'warning'].includes(s)) {
    cls = 'bg-warning-bg text-on-warning-bg';
  } else if (['unpaid', 'overdue', 'out of stock', 'cancelled', 'inactive', 'outflow'].includes(s)) {
    cls = 'bg-danger-bg text-on-danger-bg';
  } else if (['fleet', 'wholesale'].includes(s)) {
    cls = 'bg-lavender-tint text-on-lavender-tint';
  }

  return (
    <span className={`inline-flex items-center px-2.5 py-0.5 rounded-full font-label text-label-sm ${cls}`}>
      {status}
    </span>
  );
}

export function EmptyState({ icon = 'inventory_2', title, description, actionLabel, actionTo, onAction }) {
  return (
    <div className="bg-surface border border-border rounded-lg p-10 text-center flex flex-col items-center gap-3">
      <div className="w-12 h-12 rounded-full bg-lavender-tint text-on-lavender-tint flex items-center justify-center">
        <Icon name={icon} className="text-headline-lg" />
      </div>
      <h3 className="font-title text-title-md text-on-surface">{title}</h3>
      {description && <p className="font-body text-body-md text-on-surface-muted max-w-md">{description}</p>}
      {actionLabel && actionTo && (
        <Link
          to={actionTo}
          className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 bg-primary hover:bg-primary-hover text-on-primary rounded font-label text-label-lg"
        >
          <Icon name="add" className="text-body-md" />
          {actionLabel}
        </Link>
      )}
      {actionLabel && onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-1 inline-flex items-center gap-1.5 px-4 py-2 bg-primary hover:bg-primary-hover text-on-primary rounded font-label text-label-lg cursor-pointer"
        >
          <Icon name="add" className="text-body-md" />
          {actionLabel}
        </button>
      )}
    </div>
  );
}

export function Modal({ open, title, onClose, children, maxWidth = 'max-w-lg' }) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose?.();
      }}
      className="no-print fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-2.5 sm:p-4"
    >
      <div className={`bg-surface border border-border rounded-xl sm:rounded-lg w-full ${maxWidth} max-h-[90vh] flex flex-col shadow-lg`}>
        <div className="px-4 py-3 sm:px-5 sm:py-3.5 border-b border-border flex items-center justify-between gap-2">
          <h2 className="font-title text-title-md text-on-surface min-w-0 truncate">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="w-8 h-8 rounded hover:bg-surface-subtle text-on-surface-muted hover:text-on-surface flex items-center justify-center cursor-pointer shrink-0"
          >
            <Icon name="close" />
          </button>
        </div>
        <div className="p-4 sm:p-5 overflow-y-auto">{children}</div>
      </div>
    </div>
  );
}
