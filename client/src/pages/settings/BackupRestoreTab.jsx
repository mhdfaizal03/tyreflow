import { useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api.js';
import { formatDateTime } from '../../lib/format.js';
import { useToast } from '../../context/ToastContext.jsx';
import { Icon, KpiCard, StatusBadge } from '../../components/common/UI.jsx';
import { KpiGridSkeleton, TableSkeleton } from '../../components/common/Skeleton.jsx';

export function BackupRestoreTab() {
  const { showToast } = useToast();
  const fileRef = useRef(null);
  const [backups, setBackups] = useState([]);
  const [profile, setProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [creating, setCreating] = useState(false);

  const loadData = async () => {
    setLoading(true);
    try {
      const [bRes, pRes] = await Promise.all([api.get('/settings/backups'), api.get('/settings/profile')]);
      setBackups(bRes.backups || []);
      setProfile(pRes.profile);
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  const handleCreateBackup = async () => {
    setCreating(true);
    try {
      await api.post('/settings/backups', {});
      showToast('Live MongoDB Atlas snapshot created.', 'success');
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      setCreating(false);
    }
  };

  const handleDownload = async (b) => {
    try {
      await api.download(`/settings/backups/${b._id}/download`, b.fileName);
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleRestoreFromRecord = async (b) => {
    if (!window.confirm(`Restore entire database from ${b.fileName}? Current unsaved changes since then will be replaced.`)) {
      return;
    }
    try {
      await api.post(`/settings/backups/${b._id}/restore`, {});
      showToast('Database restored successfully.', 'success');
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const handleUploadRestore = async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!window.confirm(`Restore database from uploaded file "${file.name}"?`)) return;
    const fd = new FormData();
    fd.append('file', file);
    try {
      await api.upload('/settings/backups/restore-upload', fd);
      showToast('Database restored from uploaded archive.', 'success');
      loadData();
    } catch (err) {
      showToast(err.message, 'error');
    } finally {
      e.target.value = '';
    }
  };

  const handleSaveFreq = async (backupFrequency) => {
    try {
      await api.put('/settings/profile', { backupFrequency });
      setProfile((p) => ({ ...p, backupFrequency }));
      showToast('Auto-backup schedule saved.', 'success');
    } catch (err) {
      showToast(err.message, 'error');
    }
  };

  const latest = backups[0];

  return (
    <div className="flex flex-col gap-5">
      <div className="flex flex-wrap items-center justify-end gap-2">
        <input ref={fileRef} type="file" accept=".json" onChange={handleUploadRestore} className="hidden" />
        <button
          type="button"
          onClick={() => fileRef.current?.click()}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-surface border border-border rounded font-label text-label-lg cursor-pointer"
        >
          <Icon name="upload_file" className="text-body-md" />
          Restore From File
        </button>
        <button
          type="button"
          disabled={creating}
          onClick={handleCreateBackup}
          className="inline-flex items-center gap-1.5 px-4 py-2 bg-primary text-on-primary rounded font-label text-label-lg cursor-pointer"
        >
          <Icon name="backup" className="text-body-md" />
          {creating ? 'Creating Snapshot...' : 'Create Backup Now'}
        </button>
      </div>

      {loading ? (
        <>
          <KpiGridSkeleton count={4} />
          <TableSkeleton
            columns={['Backup Date & Time', 'File Name', 'Type', 'Size', 'Status', { label: 'Actions', align: 'right' }]}
            rows={4}
          />
        </>
      ) : (
        <>
      <section className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-gutter-md">
        <KpiCard
          label="Last Backup"
          value={latest ? formatDateTime(latest.createdAt) : 'None yet'}
          hint={latest ? latest.type : 'Click Create Backup'}
        />
        <KpiCard
          label="Latest Archive Size"
          value={latest ? `${(latest.sizeBytes / 1024).toFixed(1)} KB` : '0 KB'}
          hint="Full JSON collection snapshot"
        />
        <KpiCard label="Auto-Backup Schedule" value={profile?.backupFrequency || 'Daily 09:00 PM'} />
        <KpiCard label="Database Host" value="MongoDB Atlas" hint="tyreflow_erp connected" tone="success" />
      </section>

      <section className="bg-surface border border-border rounded-lg p-5 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 className="font-title text-title-md">Backup Preferences</h2>
          <p className="text-body-sm text-on-surface-muted">Configure automated snapshot frequency on server</p>
        </div>
        <select
          value={profile?.backupFrequency || 'Daily 09:00 PM'}
          onChange={(e) => handleSaveFreq(e.target.value)}
          className="px-3 py-2 border border-border rounded text-body-md"
        >
          <option value="Daily 09:00 PM">Daily 09:00 PM</option>
          <option value="Weekly Sunday">Weekly Sunday</option>
          <option value="Manual Only">Manual Only</option>
        </select>
      </section>

      <section className="bg-surface border border-border rounded-lg overflow-x-auto">
        <table className="w-full text-left border-collapse">
          <thead className="bg-table-header text-on-table-header">
            <tr>
              <th className="px-4 py-3 font-label text-label-sm">Backup Date &amp; Time</th>
              <th className="px-4 py-3 font-label text-label-sm">File Name</th>
              <th className="px-4 py-3 font-label text-label-sm">Type</th>
              <th className="px-4 py-3 font-label text-label-sm">Size</th>
              <th className="px-4 py-3 font-label text-label-sm">Status</th>
              <th className="px-4 py-3 font-label text-label-sm text-right">Actions</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-border text-body-md">
            {backups.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-on-surface-muted">
                  No backups created yet. Click &quot;Create Backup Now&quot; to archive your Atlas data.
                </td>
              </tr>
            ) : (
              backups.map((b) => (
                <tr key={b._id} className="hover:bg-surface-subtle">
                  <td className="px-4 py-3 font-mono text-mono-sm text-on-surface-muted">{formatDateTime(b.createdAt)}</td>
                  <td className="px-4 py-3 font-mono text-mono-sm">{b.fileName}</td>
                  <td className="px-4 py-3">{b.type}</td>
                  <td className="px-4 py-3 tabular-nums">{(b.sizeBytes / 1024).toFixed(1)} KB</td>
                  <td className="px-4 py-3">
                    <StatusBadge status={b.status} />
                  </td>
                  <td className="px-4 py-3 text-right">
                    <div className="inline-flex items-center gap-3">
                      <button
                        type="button"
                        onClick={() => handleDownload(b)}
                        className="text-primary hover:underline font-label text-label-sm cursor-pointer"
                      >
                        Download
                      </button>
                      <button
                        type="button"
                        onClick={() => handleRestoreFromRecord(b)}
                        className="text-on-danger-bg hover:underline font-label text-label-sm cursor-pointer"
                      >
                        Restore
                      </button>
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </section>
        </>
      )}
    </div>
  );
}
