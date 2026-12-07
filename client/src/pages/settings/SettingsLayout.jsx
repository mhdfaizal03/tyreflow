import { NavLink, Outlet } from 'react-router-dom';
import { useAuth } from '../../context/AuthContext.jsx';
import { PageHeader } from '../../components/common/UI.jsx';

export function SettingsLayout() {
  const { can } = useAuth();

  const tabClass = ({ isActive }) =>
    `px-4 py-2 rounded font-label text-label-lg transition-colors ${
      isActive
        ? 'bg-lavender-tint text-on-lavender-tint'
        : 'bg-surface hover:bg-surface-subtle text-on-surface border border-border'
    }`;

  return (
    <div className="flex flex-col gap-gutter-lg">
      <PageHeader
        title="Settings"
        subtitle="Manage shop profile, GST & invoice printing, staff permissions, and MongoDB Atlas backups"
      />

      <nav aria-label="Settings sections" className="flex flex-wrap items-center gap-2 border-b border-border pb-3">
        {can('manageUsers') && (
          <>
            <NavLink to="/settings/profile" className={tabClass}>
              Business Profile
            </NavLink>
            <NavLink to="/settings/invoice" className={tabClass}>
              Invoice &amp; Printer
            </NavLink>
            <NavLink to="/settings/users" className={tabClass}>
              Staff &amp; Permissions
            </NavLink>
          </>
        )}
        {can('manageBackups') && (
          <NavLink to="/settings/backup" className={tabClass}>
            Backup &amp; Restore
          </NavLink>
        )}
      </nav>

      <Outlet />
    </div>
  );
}
