import { useEffect, useState } from 'react';
import { api } from '../../lib/api.js';
import { useAuth } from '../../context/AuthContext.jsx';
import { useToast } from '../../context/ToastContext.jsx';
import { Icon, Modal, StatusBadge } from '../../components/common/UI.jsx';
import { TableSkeleton } from '../../components/common/Skeleton.jsx';
import { ImageUploadField } from '../../components/common/ImageUploadField.jsx';
import { optimizeImageUrl } from '../../lib/imageUpload.js';

const EMPTY_PERMS = {
  viewPurchaseCost: false,
  viewProfitMargins: false,
  editStock: false,
  applyDiscounts: false,
  manageUsers: false,
  manageBackups: false,
  deleteTransactions: false,
};

const ALL_PERMS = {
  viewPurchaseCost: true,
  viewProfitMargins: true,
  editStock: true,
  applyDiscounts: true,
  manageUsers: true,
  manageBackups: true,
  deleteTransactions: true,
};

const PERM_KEYS = [
  { key: 'viewPurchaseCost', label: 'Purchase Cost', desc: 'View purchase bills, suppliers, and buy prices' },
  { key: 'viewProfitMargins', label: 'Profit Margins', desc: 'View net profit, gross margins, and net worth' },
  { key: 'editStock', label: 'Edit Stock', desc: 'Add/edit tyres and adjust inventory counts' },
  { key: 'applyDiscounts', label: 'Discounts', desc: 'Apply discounts during customer billing' },
  { key: 'manageUsers', label: 'Manage Users', desc: 'Manage staff accounts, permissions, and shop profile' },
  { key: 'manageBackups', label: 'Backups', desc: 'Create, download, and restore backups' },
  { key: 'deleteTransactions', label: 'Void / Delete', desc: 'Cancel invoices/purchases and delete expenses' },
];

function getInitials(name) {
  return (name || 'TF')
    .split(' ')
    .filter(Boolean)
    .map((w) => w[0])
    .slice(0, 2)
    .join('')
    .toUpperCase();
}

function PermissionsChecklist({ roleName, permissions, onChange }) {
  const isOwner = String(roleName || '').trim().toLowerCase() === 'owner';

  return (
    <div className="border-t border-border pt-3 flex flex-col gap-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <span className="font-label text-label-sm text-on-surface-muted">
          Permissions {isOwner ? '(Owner always has full 7/7 access)' : ''}
        </span>
        {!isOwner && (
          <div className="flex items-center gap-3">
            <button
              type="button"
              onClick={() => onChange({ ...ALL_PERMS })}
              className="font-label text-label-sm text-primary hover:underline cursor-pointer"
            >
              Select All
            </button>
            <button
              type="button"
              onClick={() => onChange({ ...EMPTY_PERMS })}
              className="font-label text-label-sm text-on-surface-muted hover:underline cursor-pointer"
            >
              Clear All
            </button>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        {PERM_KEYS.map((p) => (
          <label
            key={p.key}
            className="flex items-start gap-2.5 p-2.5 rounded border border-border bg-surface-subtle cursor-pointer"
          >
            <input
              type="checkbox"
              disabled={isOwner}
              checked={isOwner || Boolean(permissions?.[p.key])}
              onChange={(e) => onChange({ ...permissions, [p.key]: e.target.checked })}
              className="mt-0.5 w-4 h-4 accent-primary"
            />
            <span className="flex flex-col">
              <span className="font-label text-label-sm text-on-surface">{p.label}</span>
              <span className="text-body-sm text-on-surface-muted">{p.desc}</span>
            </span>
          </label>
        ))}
      </div>
    </div>
  );
}

export function UsersPermissionsTab() {
  const { user: currentUser, refreshAuth } = useAuth();
  const { showToast } = useToast();

  const [users, setUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [savingId, setSavingId] = useState(null);

  const [addOpen, setAddOpen] = useState(false);
  const [addForm, setAddForm] = useState({
    name: '',
    mobile: '',
    email: '',
    password: '',
    role: '',
    avatarUrl: '',
    avatarPublicId: '',
    permissions: { ...EMPTY_PERMS },
  });

  const [editUser, setEditUser] = useState(null);
  const [editForm, setEditForm] = useState({
    name: '',
    mobile: '',
    email: '',
    role: '',
    password: '',
    avatarUrl: '',
    avatarPublicId: '',
    permissions: { ...EMPTY_PERMS },
  });

  const isCurrentOwner = currentUser?.role === 'Owner';
  const activeOwnerCount = users.filter((u) => u.role === 'Owner' && u.active).length;

  const existingRoleSuggestions = Array.from(
    new Set(
      users
        .map((u) => u.role)
        .filter((r) => Boolean(r) && (isCurrentOwner || r !== 'Owner'))
    )
  );

  const loadUsers = async () => {
    setLoading(true);
    try {
      const res = await api.get('/settings/users');
      setUsers(res.users || []);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadUsers();
  }, []);

  const openAddModal = () => {
    setAddForm({
      name: '',
      mobile: '',
      email: '',
      password: '',
      role: '',
      avatarUrl: '',
      avatarPublicId: '',
      permissions: { ...EMPTY_PERMS },
    });
    setAddOpen(true);
  };

  const handleAddStaff = async (e) => {
    e.preventDefault();
    setSavingId('new');
    try {
      await api.post('/settings/users', {
        ...addForm,
        role: addForm.role.trim(),
      });
      showToast(`Staff account "${addForm.name}" created.`, 'success');
      setAddOpen(false);
      await loadUsers();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingId(null);
    }
  };

  const openEditModal = (u) => {
    setEditUser(u);
    setEditForm({
      name: u.name || '',
      mobile: u.mobile || '',
      email: u.email || '',
      role: u.role || '',
      password: '',
      avatarUrl: u.avatarUrl || '',
      avatarPublicId: u.avatarPublicId || '',
      permissions: { ...EMPTY_PERMS, ...(u.permissions || {}) },
    });
  };

  const handleEditSave = async (e) => {
    e.preventDefault();
    if (!editUser) return;
    setSavingId(editUser._id);
    try {
      const normalizedRole = editForm.role.trim();
      const payload = {
        name: editForm.name,
        mobile: editForm.mobile,
        email: editForm.email,
        role: normalizedRole,
        avatarUrl: editForm.avatarUrl || '',
        avatarPublicId: editForm.avatarPublicId || '',
      };
      if (normalizedRole.toLowerCase() !== 'owner') {
        payload.permissions = editForm.permissions;
      }
      if (editForm.password.trim()) {
        payload.password = editForm.password.trim();
      }
      const res = await api.put(`/settings/users/${editUser._id}`, payload);
      setUsers((prev) => prev.map((u) => (u._id === editUser._id ? res.user : u)));
      if (editUser._id === currentUser?._id) {
        await refreshAuth();
      }
      showToast(`Updated ${res.user.name}.`, 'success');
      setEditUser(null);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingId(null);
    }
  };

  const toggleActive = async (u) => {
    setSavingId(u._id);
    try {
      const res = await api.put(`/settings/users/${u._id}`, { active: !u.active });
      setUsers((prev) => prev.map((item) => (item._id === u._id ? res.user : item)));
      showToast(`${u.name} marked ${res.user.active ? 'Active' : 'Inactive'}.`, 'success');
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setSavingId(null);
    }
  };

  return (
    <div className="flex flex-col gap-4">
      {/* Header Bar */}
      <div className="bg-surface border border-border rounded-lg p-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 text-body-sm text-on-surface-muted">
          <span>
            <strong className="text-on-surface font-semibold">{users.length}</strong> staff accounts
          </span>
          <span>•</span>
          <span>
            <strong className="text-on-success-bg font-semibold">{users.filter((u) => u.active).length}</strong> active
          </span>
          <span>•</span>
          <span>Set each staff member&apos;s job role and exact permissions directly.</span>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-primary hover:bg-primary-hover text-on-primary rounded font-label text-label-lg cursor-pointer"
        >
          <Icon name="person_add" className="text-body-md" />
          <span>Add Staff Member</span>
        </button>
      </div>

      {/* Staff & Permissions Table */}
      {loading ? (
        <TableSkeleton
          columns={[
            'Staff Member',
            'Role / Title',
            'Mobile',
            'Permissions',
            { label: 'Status', align: 'center' },
            { label: 'Actions', align: 'right' },
          ]}
          rows={4}
        />
      ) : (
        <div className="bg-surface border border-border rounded-lg overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead className="bg-table-header text-on-table-header">
              <tr>
                <th className="px-4 py-3 font-label text-label-sm whitespace-nowrap">Staff Member</th>
                <th className="px-3 py-3 font-label text-label-sm whitespace-nowrap">Role / Title</th>
                <th className="px-3 py-3 font-label text-label-sm whitespace-nowrap">Mobile</th>
                <th className="px-3 py-3 font-label text-label-sm whitespace-nowrap">Permissions</th>
                <th className="px-3 py-3 font-label text-label-sm text-center whitespace-nowrap">Status</th>
                <th className="px-4 py-3 font-label text-label-sm text-right whitespace-nowrap">Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-border text-body-md">
              {users.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-body-sm text-on-surface-muted">
                    No staff accounts found.
                  </td>
                </tr>
              ) : (
                users.map((u) => {
                  const isSelf = u._id === currentUser?._id;
                  const isOwnerRow = u.role === 'Owner';
                  const isLastOwner = isOwnerRow && u.active && activeOwnerCount <= 1;
                  const lockOwnerEdit = isOwnerRow && !isCurrentOwner;
                  const rowBusy = savingId === u._id;
                  const enabledPerms = isOwnerRow
                    ? ['Full Access (7/7)']
                    : PERM_KEYS.filter((p) => Boolean(u.permissions?.[p.key])).map((p) => p.label);

                  return (
                    <tr key={u._id} className="hover:bg-surface-subtle">
                      <td className="px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          {u.avatarUrl ? (
                            <img
                              src={optimizeImageUrl(u.avatarUrl, { width: 96, height: 96, crop: 'fill' })}
                              alt={u.name}
                              className="w-9 h-9 rounded-full object-cover border border-border shrink-0"
                            />
                          ) : (
                            <span className="w-9 h-9 rounded-full bg-lavender-tint text-on-lavender-tint flex items-center justify-center font-label text-label-sm shrink-0">
                              {getInitials(u.name)}
                            </span>
                          )}
                          <div className="min-w-0">
                            <div className="flex items-center gap-2">
                              <span className="font-semibold text-on-surface">{u.name}</span>
                              {isSelf && (
                                <span className="px-2 py-0.5 rounded-full bg-lavender-tint text-on-lavender-tint font-label text-label-sm">
                                  You
                                </span>
                              )}
                            </div>
                            {u.email && <span className="block text-body-sm text-on-surface-muted">{u.email}</span>}
                          </div>
                        </div>
                      </td>

                      <td className="px-3 py-3 whitespace-nowrap">
                        <span
                          className={`px-2.5 py-1 rounded-full font-label text-label-sm ${
                            isOwnerRow
                              ? 'bg-lavender-tint text-on-lavender-tint'
                              : 'bg-surface-subtle border border-border text-on-surface'
                          }`}
                        >
                          {u.role}
                        </span>
                      </td>

                      <td className="px-3 py-3 font-mono text-mono-sm whitespace-nowrap">{u.mobile}</td>

                      <td className="px-3 py-3">
                        <div className="flex flex-wrap gap-1.5">
                          {enabledPerms.length > 0 ? (
                            enabledPerms.map((lbl) => (
                              <span
                                key={lbl}
                                className="px-2 py-0.5 rounded bg-surface-subtle border border-border font-label text-label-sm text-on-surface"
                              >
                                {lbl}
                              </span>
                            ))
                          ) : (
                            <span className="text-body-sm text-on-surface-muted">Basic billing &amp; stock check</span>
                          )}
                        </div>
                      </td>

                      <td className="px-3 py-3 text-center">
                        <button
                          type="button"
                          disabled={rowBusy || isSelf || isLastOwner || lockOwnerEdit}
                          onClick={() => toggleActive(u)}
                          title={
                            isSelf
                              ? 'You cannot deactivate your own account'
                              : isLastOwner
                              ? 'Cannot deactivate the last active Owner'
                              : 'Toggle active status'
                          }
                          className="cursor-pointer disabled:opacity-60 disabled:cursor-not-allowed"
                        >
                          <StatusBadge status={u.active ? 'Active' : 'Inactive'} />
                        </button>
                      </td>

                      <td className="px-4 py-3 text-right whitespace-nowrap">
                        <button
                          type="button"
                          disabled={rowBusy || lockOwnerEdit}
                          onClick={() => openEditModal(u)}
                          className="px-3 py-1 rounded border border-border hover:bg-lavender-tint font-label text-label-sm cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                        >
                          Edit
                        </button>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      )}

      <datalist id="shop-role-suggestions">
        {existingRoleSuggestions.map((r) => (
          <option key={r} value={r} />
        ))}
      </datalist>

      {/* Add Staff Modal */}
      <Modal open={addOpen} title="Add Staff Member" onClose={() => setAddOpen(false)} maxWidth="max-w-2xl">
        <form onSubmit={handleAddStaff} className="flex flex-col gap-4">
          <ImageUploadField
            label="Profile Photo (Optional)"
            value={addForm.avatarUrl}
            publicId={addForm.avatarPublicId}
            folder="avatars"
            maxDim={600}
            shape="circle"
            onChange={({ url, publicId }) =>
              setAddForm((f) => ({ ...f, avatarUrl: url, avatarPublicId: publicId }))
            }
          />

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm">Full Name *</span>
              <input
                required
                value={addForm.name}
                onChange={(e) => setAddForm((f) => ({ ...f, name: e.target.value }))}
                placeholder="e.g. Arjun Menon"
                className="px-3 py-2 border border-border rounded text-body-md"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm">Mobile Number *</span>
              <input
                required
                value={addForm.mobile}
                onChange={(e) => setAddForm((f) => ({ ...f, mobile: e.target.value }))}
                placeholder="10-digit login mobile"
                className="px-3 py-2 border border-border rounded font-mono text-mono-sm"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm">Email (Optional)</span>
              <input
                type="email"
                value={addForm.email}
                onChange={(e) => setAddForm((f) => ({ ...f, email: e.target.value }))}
                placeholder="staff@shop.com"
                className="px-3 py-2 border border-border rounded text-body-md"
              />
            </label>
            <label className="flex flex-col gap-1">
              <span className="font-label text-label-sm">Role / Title *</span>
              <input
                required
                minLength={2}
                maxLength={50}
                list="shop-role-suggestions"
                value={addForm.role}
                onChange={(e) => setAddForm((f) => ({ ...f, role: e.target.value }))}
                placeholder="e.g. Billing Counter, Supervisor"
                className="px-3 py-2 border border-border rounded text-body-md"
              />
            </label>
            <label className="flex flex-col gap-1 sm:col-span-2">
              <span className="font-label text-label-sm">Login Password * (min 4 characters)</span>
              <input
                required
                minLength={4}
                type="password"
                value={addForm.password}
                onChange={(e) => setAddForm((f) => ({ ...f, password: e.target.value }))}
                className="px-3 py-2 border border-border rounded text-body-md"
              />
            </label>
          </div>

          <PermissionsChecklist
            roleName={addForm.role}
            permissions={addForm.permissions}
            onChange={(nextPerms) => setAddForm((f) => ({ ...f, permissions: nextPerms }))}
          />

          <div className="flex justify-end gap-2 pt-2 border-t border-border">
            <button
              type="button"
              onClick={() => setAddOpen(false)}
              className="px-4 py-2 border border-border rounded font-label text-label-sm cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={savingId === 'new'}
              className="px-5 py-2 bg-primary hover:bg-primary-hover text-on-primary rounded font-label text-label-lg cursor-pointer disabled:opacity-60"
            >
              {savingId === 'new' ? 'Creating...' : 'Create Staff Account'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Edit Staff Modal */}
      <Modal
        open={Boolean(editUser)}
        title={`Edit Staff — ${editUser?.name || ''}`}
        onClose={() => setEditUser(null)}
        maxWidth="max-w-2xl"
      >
        {editUser && (
          <form onSubmit={handleEditSave} className="flex flex-col gap-4">
            <ImageUploadField
              label="Profile Photo (Optional)"
              value={editForm.avatarUrl}
              publicId={editForm.avatarPublicId}
              folder="avatars"
              maxDim={600}
              shape="circle"
              onChange={({ url, publicId }) =>
                setEditForm((f) => ({ ...f, avatarUrl: url, avatarPublicId: publicId }))
              }
            />

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm">Full Name *</span>
                <input
                  required
                  value={editForm.name}
                  onChange={(e) => setEditForm((f) => ({ ...f, name: e.target.value }))}
                  className="px-3 py-2 border border-border rounded text-body-md"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm">Mobile Number *</span>
                <input
                  required
                  value={editForm.mobile}
                  onChange={(e) => setEditForm((f) => ({ ...f, mobile: e.target.value }))}
                  className="px-3 py-2 border border-border rounded font-mono text-mono-sm"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm">Email</span>
                <input
                  type="email"
                  value={editForm.email}
                  onChange={(e) => setEditForm((f) => ({ ...f, email: e.target.value }))}
                  className="px-3 py-2 border border-border rounded text-body-md"
                />
              </label>
              <label className="flex flex-col gap-1">
                <span className="font-label text-label-sm">Role / Title *</span>
                <input
                  required
                  minLength={2}
                  maxLength={50}
                  list="shop-role-suggestions"
                  disabled={editUser.role === 'Owner' && editUser.active && activeOwnerCount <= 1}
                  value={editForm.role}
                  onChange={(e) => setEditForm((f) => ({ ...f, role: e.target.value }))}
                  className="px-3 py-2 border border-border rounded text-body-md disabled:bg-surface-subtle"
                />
              </label>
              <label className="flex flex-col gap-1 sm:col-span-2">
                <span className="font-label text-label-sm">New Password (leave blank to keep current)</span>
                <input
                  minLength={4}
                  type="password"
                  value={editForm.password}
                  onChange={(e) => setEditForm((f) => ({ ...f, password: e.target.value }))}
                  placeholder="Optional password reset"
                  className="px-3 py-2 border border-border rounded text-body-md"
                />
              </label>
            </div>

            <PermissionsChecklist
              roleName={editForm.role}
              permissions={editForm.permissions}
              onChange={(nextPerms) => setEditForm((f) => ({ ...f, permissions: nextPerms }))}
            />

            <div className="flex justify-end gap-2 pt-2 border-t border-border">
              <button
                type="button"
                onClick={() => setEditUser(null)}
                className="px-4 py-2 border border-border rounded font-label text-label-sm cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingId === editUser._id}
                className="px-5 py-2 bg-primary hover:bg-primary-hover text-on-primary rounded font-label text-label-lg cursor-pointer disabled:opacity-60"
              >
                {savingId === editUser._id ? 'Saving...' : 'Save Changes'}
              </button>
            </div>
          </form>
        )}
      </Modal>
    </div>
  );
}
