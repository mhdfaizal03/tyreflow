export function Shimmer({ className = 'h-4 w-24 rounded' }) {
  return <div aria-hidden="true" className={`shimmer ${className}`} />;
}

export function KpiGridSkeleton({ count = 4, colsClass = 'grid-cols-1 sm:grid-cols-2 lg:grid-cols-4' }) {
  return (
    <div className={`grid ${colsClass} gap-gutter-md`}>
      {Array.from({ length: count }).map((_, i) => (
        <div
          key={i}
          className="bg-surface border border-border rounded-lg p-4 flex flex-col justify-between gap-2.5 h-full"
        >
          <div className="flex items-center justify-between gap-2">
            <Shimmer className="h-3 w-24 rounded" />
            <Shimmer className="h-4 w-4 rounded" />
          </div>
          <Shimmer className="h-6 w-28 rounded" />
          <Shimmer className="h-3 w-20 rounded" />
        </div>
      ))}
    </div>
  );
}

/**
 * Renders real table header labels with shimmering rows matching exact alignment.
 * @param {{ columns: Array<string | { label: string, align?: 'left'|'right'|'center', width?: string }>, rows?: number }} props
 */
export function TableSkeleton({ columns = [], rows = 6 }) {
  const normalized = columns.map((col, idx) =>
    typeof col === 'string'
      ? { label: col, align: idx === columns.length - 1 ? 'right' : 'left', width: 'w-24' }
      : col
  );

  return (
    <div className="bg-surface border border-border rounded-lg overflow-x-auto" aria-busy="true" aria-label="Loading table">
      <table className="w-full text-left border-collapse">
        <thead className="bg-table-header text-on-table-header">
          <tr>
            {normalized.map((col) => (
              <th
                key={col.label}
                className={`px-4 py-3 font-label text-label-sm ${
                  col.align === 'right' ? 'text-right' : col.align === 'center' ? 'text-center' : ''
                }`}
              >
                {col.label}
              </th>
            ))}
          </tr>
        </thead>
        <tbody className="divide-y divide-border">
          {Array.from({ length: rows }).map((_, rIdx) => (
            <tr key={rIdx}>
              {normalized.map((col, cIdx) => (
                <td key={cIdx} className="px-4 py-3.5">
                  <div
                    className={`flex ${
                      col.align === 'right'
                        ? 'justify-end'
                        : col.align === 'center'
                        ? 'justify-center'
                        : 'justify-start'
                    }`}
                  >
                    <Shimmer
                      className={`h-3.5 rounded ${
                        col.width || (cIdx === 0 ? 'w-28' : cIdx === normalized.length - 1 ? 'w-16' : 'w-20')
                      }`}
                    />
                  </div>
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function DashboardSkeleton({ canProfit = true, canCost = true }) {
  const primaryCount = 1 + (canProfit ? 2 : 0) + (canCost ? 1 : 0) + (canCost && canProfit ? 1 : 1);
  const secondaryCount = 3 + (canCost ? 2 : 0);

  return (
    <div className="flex flex-col gap-gutter-lg" aria-busy="true" aria-label="Loading dashboard">
      {/* Quick Actions Skeleton */}
      <div className="bg-surface border border-border rounded-lg p-3 flex flex-wrap items-center gap-2">
        <Shimmer className="h-4 w-24 rounded" />
        <Shimmer className="h-8 w-32 rounded" />
        <Shimmer className="h-8 w-28 rounded" />
        <Shimmer className="h-8 w-24 rounded" />
        <Shimmer className="h-8 w-32 rounded" />
      </div>

      {/* Primary KPIs */}
      <KpiGridSkeleton
        count={Math.min(5, Math.max(2, primaryCount))}
        colsClass="grid-cols-1 sm:grid-cols-2 lg:grid-cols-5"
      />

      {/* Secondary Cash/Bank/Stock/Outstanding Strip */}
      <KpiGridSkeleton
        count={Math.min(5, secondaryCount)}
        colsClass="grid-cols-1 sm:grid-cols-2 lg:grid-cols-5"
      />

      {/* 3 Analytics Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-lg">
        {[6, 4].map((bars, cIdx) => (
          <div key={cIdx} className="bg-surface border border-border rounded-lg p-4 flex flex-col gap-4">
            <div className="flex items-center justify-between">
              <div className="flex flex-col gap-1.5">
                <Shimmer className="h-4 w-36 rounded" />
                <Shimmer className="h-3 w-24 rounded" />
              </div>
              <Shimmer className="h-3 w-20 rounded" />
            </div>
            <div className={`grid ${bars === 6 ? 'grid-cols-6' : 'grid-cols-4'} items-end gap-2 h-40 pt-4 border-t border-border`}>
              {Array.from({ length: bars }).map((_, b) => (
                <div key={b} className="flex flex-col items-center gap-1.5 h-full justify-end">
                  <div className="w-full flex items-end justify-center gap-1 h-28">
                    <Shimmer className={`w-3 rounded-t-sm ${b % 2 === 0 ? 'h-16' : 'h-24'}`} />
                    <Shimmer className={`w-3 rounded-t-sm ${b % 2 === 0 ? 'h-8' : 'h-12'}`} />
                  </div>
                  <Shimmer className="h-3 w-7 rounded" />
                </div>
              ))}
            </div>
          </div>
        ))}

        {/* Top Brands Card */}
        <div className="bg-surface border border-border rounded-lg p-4 flex flex-col gap-3">
          <div className="border-b border-border pb-2 flex flex-col gap-1.5">
            <Shimmer className="h-4 w-40 rounded" />
            <Shimmer className="h-3 w-28 rounded" />
          </div>
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="flex flex-col gap-1.5">
              <div className="flex justify-between">
                <Shimmer className="h-3 w-20 rounded" />
                <Shimmer className="h-3 w-16 rounded" />
              </div>
              <Shimmer className="h-2 w-full rounded-full" />
            </div>
          ))}
        </div>
      </div>

      {/* 6 Operational Panels */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-gutter-lg">
        {Array.from({ length: canCost ? 6 : 4 }).map((_, idx) => (
          <div key={idx} className="bg-surface border border-border rounded-lg overflow-hidden">
            <div className="px-4 py-3 border-b border-border flex items-center justify-between">
              <Shimmer className="h-4 w-32 rounded" />
              <Shimmer className="h-3 w-14 rounded" />
            </div>
            <div className="p-3 flex flex-col gap-3">
              {Array.from({ length: 3 }).map((__, r) => (
                <div key={r} className="flex items-center justify-between gap-3">
                  <Shimmer className="h-3.5 w-24 rounded" />
                  <Shimmer className="h-3.5 w-28 rounded" />
                  <Shimmer className="h-3.5 w-16 rounded" />
                </div>
              ))}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

export function DetailPageSkeleton() {
  return (
    <div className="flex flex-col gap-gutter-lg" aria-busy="true" aria-label="Loading details">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-col gap-2">
          <Shimmer className="h-6 w-56 rounded" />
          <Shimmer className="h-3.5 w-72 rounded" />
        </div>
        <div className="flex gap-2">
          <Shimmer className="h-9 w-24 rounded" />
          <Shimmer className="h-9 w-32 rounded" />
        </div>
      </div>

      <div className="bg-surface border border-border rounded-lg p-5 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        {Array.from({ length: 4 }).map((_, i) => (
          <div key={i} className="flex flex-col gap-1.5">
            <Shimmer className="h-3 w-20 rounded" />
            <Shimmer className="h-4 w-36 rounded" />
          </div>
        ))}
      </div>

      <KpiGridSkeleton count={4} />

      <TableSkeleton
        columns={['Date', 'Ref No.', 'Details', 'Qty', 'Amount']}
        rows={4}
      />
    </div>
  );
}

export function FormSkeleton({ sections = 2, showTable = false }) {
  return (
    <div className="bg-surface border border-border rounded-lg p-5 flex flex-col gap-5" aria-busy="true" aria-label="Loading form">
      {Array.from({ length: sections }).map((_, s) => (
        <div key={s} className="flex flex-col gap-3">
          <Shimmer className="h-4 w-44 rounded" />
          <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
            {Array.from({ length: 3 }).map((__, f) => (
              <div key={f} className="flex flex-col gap-1.5">
                <Shimmer className="h-3 w-24 rounded" />
                <Shimmer className="h-9 w-full rounded" />
              </div>
            ))}
          </div>
        </div>
      ))}
      {showTable && (
        <TableSkeleton columns={['Product', 'Size', 'Qty', 'Rate', 'Total']} rows={3} />
      )}
      <div className="flex justify-end gap-2 pt-2 border-t border-border">
        <Shimmer className="h-9 w-24 rounded" />
        <Shimmer className="h-9 w-36 rounded" />
      </div>
    </div>
  );
}

export function AuthBootScreen({ error = '', onRetry, onContinueLogin }) {
  return (
    <div
      className="min-h-screen bg-main-bg flex items-center justify-center p-4"
      aria-busy={!error}
      aria-label="Starting TyreFlow ERP"
    >
      <div className="w-full max-w-md bg-surface border border-border rounded-xl p-6 shadow-sm flex flex-col gap-5">
        <div className="flex items-center gap-3 border-b border-border pb-4">
          <span className="w-10 h-10 rounded-lg bg-primary text-on-primary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-headline-md" aria-hidden="true">
              tire_repair
            </span>
          </span>
          <div className="min-w-0">
            <h1 className="font-headline text-headline-lg text-on-surface">TyreFlow ERP</h1>
            <p className="font-body text-body-sm text-on-surface-muted">
              Tyre Shop &amp; Fleet Billing Workspace
            </p>
          </div>
        </div>

        {error ? (
          <div className="flex flex-col gap-3">
            <div className="p-3 rounded-lg bg-danger-bg text-on-danger-bg border border-danger/20 font-body text-body-sm">
              {error}
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {onRetry && (
                <button
                  type="button"
                  onClick={onRetry}
                  className="flex-1 py-2.5 px-4 bg-primary hover:bg-primary-hover text-on-primary rounded-lg font-label text-label-lg cursor-pointer"
                >
                  Retry Connection
                </button>
              )}
              {onContinueLogin && (
                <button
                  type="button"
                  onClick={onContinueLogin}
                  className="py-2.5 px-4 border border-border bg-surface hover:bg-surface-subtle text-on-surface rounded-lg font-label text-label-sm cursor-pointer"
                >
                  Open Sign In
                </button>
              )}
            </div>
          </div>
        ) : (
          <div className="flex flex-col gap-2.5 py-2">
            <div className="flex items-center justify-between text-body-sm text-on-surface-muted">
              <span>Connecting to store server...</span>
              <span className="font-label text-label-sm text-primary">Loading</span>
            </div>
            <div className="h-2 w-full rounded-full bg-surface-subtle overflow-hidden">
              <Shimmer className="h-full w-2/3 rounded-full" />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export function AppBootSkeleton() {
  return (
    <div className="min-h-screen flex bg-main-bg" aria-busy="true" aria-label="Starting TyreFlow ERP">
      <aside className="hidden lg:flex w-60 shrink-0 min-h-screen bg-surface border-r border-border flex-col p-3 gap-3">
        <div className="h-11 px-1 flex items-center gap-2.5 border-b border-border pb-3">
          <span className="w-8 h-8 rounded-lg bg-primary text-on-primary flex items-center justify-center shrink-0">
            <span className="material-symbols-outlined text-title-md" aria-hidden="true">
              tire_repair
            </span>
          </span>
          <span className="font-headline text-title-md text-on-surface">TyreFlow</span>
        </div>
        <Shimmer className="h-9 w-full rounded-lg" />
        {Array.from({ length: 6 }).map((_, i) => (
          <Shimmer key={i} className="h-8 w-full rounded-lg" />
        ))}
      </aside>
      <div className="flex-1 min-w-0 flex flex-col">
        <header className="h-14 bg-surface border-b border-border px-3 sm:px-5 flex items-center justify-between gap-3">
          <Shimmer className="h-8 flex-1 max-w-xs rounded-lg" />
          <div className="flex items-center gap-2 shrink-0">
            <Shimmer className="h-9 w-9 rounded-lg" />
            <Shimmer className="h-9 w-24 rounded-lg" />
          </div>
        </header>
        <main className="p-3.5 sm:p-page-margin flex flex-col gap-gutter-lg">
          <KpiGridSkeleton count={4} />
          <TableSkeleton columns={['Invoice / Tyre', 'Details', 'Status', 'Amount']} rows={4} />
        </main>
      </div>
    </div>
  );
}
