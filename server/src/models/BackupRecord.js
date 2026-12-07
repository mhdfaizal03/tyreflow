import mongoose from 'mongoose';

const backupRecordSchema = new mongoose.Schema(
  {
    company: { type: mongoose.Schema.Types.ObjectId, ref: 'BusinessProfile', required: true, index: true },
    fileName: { type: String, required: true },
    type: { type: String, enum: ['Auto', 'Manual'], default: 'Manual' },
    sizeBytes: { type: Number, default: 0 },
    collectionCounts: { type: mongoose.Schema.Types.Mixed, default: {} },
    snapshotJson: { type: String, select: false, default: '' },
    status: { type: String, enum: ['Verified', 'Restored'], default: 'Verified' },
    createdBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
    createdByName: { type: String, default: 'System' },
  },
  { timestamps: true }
);

export const BackupRecord = mongoose.models.BackupRecord || mongoose.model('BackupRecord', backupRecordSchema);
