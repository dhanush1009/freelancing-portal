import { Task } from '../models/Task.js';
import { createAndEmitNotification, notifyAllAdmins } from './notificationService.js';
import { emitToAdmins, emitToUser } from './socketService.js';

let intervalId = null;

export async function checkDeadlinesOnce() {
  const now = new Date();
  const in24Hours = new Date(now.getTime() + 24 * 60 * 60 * 1000);

  // 1. Deadline approaching (within 24 hours, active tasks not yet warned)
  const approaching = await Task.find({
    status: { $in: ['ASSIGNED', 'IN_PROGRESS', 'REVISION_REQUIRED'] },
    deadline: { $gt: now, $lte: in24Hours },
    deadline_warning_sent: false,
  });

  for (const task of approaching) {
    task.deadline_warning_sent = true;
    await task.save();

    if (task.assigned_editor_id) {
      await createAndEmitNotification({
        userId: task.assigned_editor_id,
        title: 'Deadline Approaching',
        message: `${task.task_code} "${task.title}" is due within 24 hours.`,
        type: 'DEADLINE_APPROACHING',
        taskId: task._id,
      });
    }
  }

  // 2. Deadline missed (past deadline, not completed or cancelled)
  const overdue = await Task.find({
    status: { $in: ['AVAILABLE', 'ASSIGNED', 'IN_PROGRESS', 'IN_REVIEW', 'REVISION_REQUIRED'] },
    deadline: { $lt: now },
    deadline_missed_sent: false,
  });

  for (const task of overdue) {
    task.deadline_missed_sent = true;
    await task.save();

    await notifyAllAdmins({
      title: 'Deadline Missed',
      message: `${task.task_code} "${task.title}" has passed its delivery deadline.`,
      type: 'DEADLINE_MISSED',
      taskId: task._id,
    });

    if (task.assigned_editor_id) {
      await createAndEmitNotification({
        userId: task.assigned_editor_id,
        title: 'Deadline Missed',
        message: `${task.task_code} "${task.title}" is now overdue. Please submit an update immediately.`,
        type: 'DEADLINE_MISSED',
        taskId: task._id,
      });
      emitToUser(task.assigned_editor_id, 'task:overdue', { taskId: task._id.toString() });
    }
    emitToAdmins('task:overdue', { taskId: task._id.toString() });
  }
}

export function startDeadlineMonitor(intervalMs = 60_000) {
  if (intervalId) return;
  intervalId = setInterval(() => {
    checkDeadlinesOnce().catch((err) => {
      console.error('[NOVA DeadlineMonitor Error]', err);
    });
  }, intervalMs);
  // Don't block process exit in tests
  if (intervalId.unref) intervalId.unref();
}

export function stopDeadlineMonitor() {
  if (intervalId) {
    clearInterval(intervalId);
    intervalId = null;
  }
}
