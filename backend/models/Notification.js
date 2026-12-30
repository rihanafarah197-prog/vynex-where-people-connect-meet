import mongoose from 'mongoose';

const notificationSchema = new mongoose.Schema(
  {
    recipientId: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true },
    type: {
      type: String,
      enum: [
        'meeting_invite',
        'meeting_updated',
        'meeting_cancelled',
        'meeting_ended',
        'recording_started',
        'recording_stopped',
        'system'
      ],
      default: 'system'
    },
    title: { type: String, required: true, trim: true, maxlength: 140 },
    message: { type: String, required: true, trim: true, maxlength: 400 },
    meetingSlug: { type: String, default: '', trim: true, maxlength: 100 },
    meetingTitle: { type: String, default: '', trim: true, maxlength: 140 },
    hostName: { type: String, default: '', trim: true, maxlength: 100 },
    scheduledFor: { type: Date, default: null },
    joinUrl: { type: String, default: '', trim: true, maxlength: 240 },
    read: { type: Boolean, default: false },
    readAt: { type: Date, default: null },
    dedupeKey: { type: String, default: undefined, trim: true, maxlength: 200 }
  },
  {
    collection: 'Notifications',
    timestamps: true
  }
);

notificationSchema.index({ recipientId: 1, read: 1, createdAt: -1 });
notificationSchema.index({ recipientId: 1, createdAt: -1 });
notificationSchema.index({ dedupeKey: 1 }, { unique: true, sparse: true });

const Notification = mongoose.model('Notification', notificationSchema);

export async function createNotificationsSafe(docs = []) {
  if (!Array.isArray(docs) || !docs.length) return [];
  const ops = docs.map((d) => {
    if (d.dedupeKey) {
      return {
        updateOne: {
          filter: { dedupeKey: d.dedupeKey },
          update: { $setOnInsert: d },
          upsert: true
        }
      };
    }
    return { insertOne: { document: d } };
  });
  try {
    await Notification.bulkWrite(ops, { ordered: false });
    return docs;
  } catch (err) {
    // Ignore duplicate key races cleanly (code 11000)
    if (err?.code !== 11000) console.error('Notification write error:', err.message);
    return [];
  }
}

export default Notification;
