import mongoose from 'mongoose';
import Notification from '../models/Notification.js';

export async function listNotifications(req, res) {
  const limit = Math.min(Math.max(Number(req.query.limit) || 30, 1), 100);
  const unreadOnly = req.query.unreadOnly === 'true';
  const filter = { recipientId: req.auth.sub };
  if (unreadOnly) filter.read = false;

  const [notifications, unreadCount] = await Promise.all([
    Notification.find(filter)
      .sort({ createdAt: -1 })
      .limit(limit)
      .lean(),
    Notification.countDocuments({ recipientId: req.auth.sub, read: false })
  ]);

  res.json({
    notifications: notifications.map((n) => ({
      ...n,
      id: String(n._id),
      recipientId: String(n.recipientId)
    })),
    unreadCount
  });
}

export async function markNotificationRead(req, res) {
  const { id } = req.params;
  if (!mongoose.isValidObjectId(id)) {
    return res.status(400).json({ message: 'Invalid notification id.' });
  }

  const updated = await Notification.findOneAndUpdate(
    { _id: id, recipientId: req.auth.sub },
    { $set: { read: true, readAt: new Date() } },
    { new: true }
  ).lean();

  if (!updated) return res.status(404).json({ message: 'Notification not found.' });

  const unreadCount = await Notification.countDocuments({ recipientId: req.auth.sub, read: false });
  res.json({ notification: { ...updated, id: String(updated._id) }, unreadCount });
}

export async function markAllNotificationsRead(req, res) {
  await Notification.updateMany(
    { recipientId: req.auth.sub, read: false },
    { $set: { read: true, readAt: new Date() } }
  );
  res.json({ unreadCount: 0, message: 'All notifications marked as read.' });
}
