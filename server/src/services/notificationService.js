import { Notification } from '../models/Notification.js';
import { User } from '../models/User.js';
import { emitToUser } from './socketService.js';

export async function createAndEmitNotification({
  userId,
  title,
  message,
  type = 'SYSTEM',
  taskId = null,
}) {
  const notif = await Notification.create({
    user_id: userId,
    title,
    message,
    type,
    task_id: taskId,
  });

  emitToUser(userId, 'notification:new', notif.toJSON());
  return notif;
}

export async function notifyAllAdmins({ title, message, type = 'SYSTEM', taskId = null }) {
  const admins = await User.find({ role: 'ADMIN', is_active: true }).select('_id');
  if (!admins.length) return [];

  const docs = await Notification.insertMany(
    admins.map((a) => ({
      user_id: a._id,
      title,
      message,
      type,
      task_id: taskId,
    }))
  );

  for (const doc of docs) {
    emitToUser(doc.user_id.toString(), 'notification:new', doc.toJSON());
  }
  return docs;
}

export async function notifyEligibleEditors({
  title,
  message,
  type = 'NEW_TASK',
  taskId = null,
  excludeUserId = null,
}) {
  const query = { role: 'EDITOR', is_active: true };
  if (excludeUserId) {
    query._id = { $ne: excludeUserId };
  }
  const editors = await User.find(query).select('_id');
  if (!editors.length) return [];

  const docs = await Notification.insertMany(
    editors.map((e) => ({
      user_id: e._id,
      title,
      message,
      type,
      task_id: taskId,
    }))
  );

  for (const doc of docs) {
    emitToUser(doc.user_id.toString(), 'notification:new', doc.toJSON());
  }
  return docs;
}
