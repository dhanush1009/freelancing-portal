import express from 'express';
import fs from 'node:fs/promises';
import path from 'node:path';
import { z } from 'zod';
import { env } from '../config/env.js';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { getNextSequence } from '../models/Counter.js';
import { Notification } from '../models/Notification.js';
import { TASK_PRIORITIES, TASK_STATUSES, Task } from '../models/Task.js';
import { TaskActivity } from '../models/TaskActivity.js';
import { TaskFile } from '../models/TaskFile.js';
import {
  createAndEmitNotification,
  notifyAllAdmins,
  notifyEligibleEditors,
} from '../services/notificationService.js';
import { emitToAdmins, emitToEditors, emitToUser } from '../services/socketService.js';
import { AppError, asyncHandler } from '../utils/errors.js';

const router = express.Router();

router.use(requireAuth);

const referenceLinkSchema = z.object({
  label: z.string().trim().max(120).optional().default('Reference'),
  url: z
    .string()
    .trim()
    .url('Reference links must be valid URLs (including https://).')
    .max(1000),
});

const createTaskSchema = z.object({
  title: z.string().trim().min(3, 'Title must be at least 3 characters.').max(160),
  client_name: z.string().trim().min(2, 'Client name is required.').max(120),
  description: z.string().trim().min(5, 'Description is required.').max(4000),
  category: z.string().trim().min(2).max(80),
  instructions: z.string().trim().max(8000).optional().default(''),
  reference_links: z.array(referenceLinkSchema).optional().default([]),
  priority: z.enum(TASK_PRIORITIES).optional().default('MEDIUM'),
  payment: z
    .union([z.number().min(0), z.string().transform((v) => (v === '' ? null : Number(v))), z.null()])
    .optional()
    .default(null),
  currency: z.string().trim().max(8).optional().default('USD'),
  deadline: z.string().refine((val) => !Number.isNaN(Date.parse(val)), 'Valid deadline date required.'),
  publish: z.boolean().optional().default(true),
});

const updateTaskSchema = createTaskSchema.partial().omit({ publish: true }).extend({
  publish: z.boolean().optional(),
});

const statusUpdateSchema = z.object({
  status: z.enum(TASK_STATUSES),
  notes: z.string().trim().max(2000).optional().default(''),
  progress: z.number().min(0).max(100).optional(),
});

const progressUpdateSchema = z.object({
  progress: z.number().min(0).max(100),
  note: z.string().trim().max(1000).optional().default(''),
});

const noteSchema = z.object({
  note: z.string().trim().min(1, 'Note cannot be empty.').max(2000),
});

async function populateTask(taskOrId) {
  const id = typeof taskOrId === 'object' ? taskOrId._id : taskOrId;
  const task = await Task.findById(id)
    .populate('created_by', 'name email role')
    .populate('assigned_editor_id', 'name email avatar specialty availability_status');

  if (!task) return null;
  const fileCount = await TaskFile.countDocuments({ task_id: task._id });
  return { ...task.toJSON(), file_count: fileCount };
}

async function attachFileCounts(tasks) {
  if (!tasks.length) return [];
  const ids = tasks.map((t) => t._id);
  const counts = await TaskFile.aggregate([
    { $match: { task_id: { $in: ids } } },
    { $group: { _id: '$task_id', count: { $sum: 1 } } },
  ]);
  const map = new Map(counts.map((c) => [c._id.toString(), c.count]));
  return tasks.map((t) => {
    const json = t.toJSON();
    return { ...json, file_count: map.get(json.id) || 0 };
  });
}

// List tasks (role-scoped)
router.get(
  '/',
  asyncHandler(async (req, res) => {
    const { scope, status, priority, category, search, assigned_editor_id, overdue } = req.query;
    const filter = {};

    if (req.user.role === 'EDITOR') {
      if (scope === 'available') {
        filter.status = 'AVAILABLE';
      } else if (scope === 'mine') {
        filter.assigned_editor_id = req.user._id;
      } else {
        filter.$or = [{ status: 'AVAILABLE' }, { assigned_editor_id: req.user._id }];
      }
    } else {
      if (status && status !== 'ALL') {
        filter.status = status;
      }
      if (assigned_editor_id) {
        filter.assigned_editor_id = assigned_editor_id;
      }
    }

    if (req.user.role === 'EDITOR' && status && status !== 'ALL' && scope !== 'available') {
      filter.status = status;
    }
    if (priority && priority !== 'ALL') {
      filter.priority = priority;
    }
    if (category && category !== 'ALL') {
      filter.category = category;
    }
    if (overdue === 'true') {
      filter.deadline = { $lt: new Date() };
      filter.status = {
        $in: ['AVAILABLE', 'ASSIGNED', 'IN_PROGRESS', 'IN_REVIEW', 'REVISION_REQUIRED'],
      };
    }
    if (search && String(search).trim()) {
      const rx = new RegExp(String(search).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
      filter.$and = filter.$and || [];
      filter.$and.push({
        $or: [{ title: rx }, { client_name: rx }, { task_code: rx }, { category: rx }],
      });
    }

    const tasks = await Task.find(filter)
      .sort({ updated_at: -1 })
      .populate('created_by', 'name email role')
      .populate('assigned_editor_id', 'name email avatar specialty availability_status');

    const enriched = await attachFileCounts(tasks);
    res.json({ success: true, tasks: enriched });
  })
);

// Get single task with files and activity
router.get(
  '/:id',
  asyncHandler(async (req, res) => {
    const task = await Task.findById(req.params.id)
      .populate('created_by', 'name email role')
      .populate('assigned_editor_id', 'name email avatar specialty availability_status');

    if (!task) {
      throw new AppError('Task not found.', 404, 'TASK_NOT_FOUND');
    }

    const isAdmin = req.user.role === 'ADMIN';
    const isAssignedEditor =
      task.assigned_editor_id && task.assigned_editor_id._id.equals(req.user._id);
    const isAvailableTask = task.status === 'AVAILABLE';

    if (!isAdmin && !isAssignedEditor && !isAvailableTask) {
      throw new AppError('You do not have permission to view this task.', 403, 'FORBIDDEN');
    }

    const [files, activities] = await Promise.all([
      TaskFile.find({ task_id: task._id })
        .sort({ created_at: -1 })
        .populate('uploaded_by', 'name email role'),
      TaskActivity.find({ task_id: task._id })
        .sort({ timestamp: -1 })
        .populate('user_id', 'name email role'),
    ]);

    res.json({
      success: true,
      task: { ...task.toJSON(), file_count: files.length },
      files,
      activities,
    });
  })
);

// Admin: create task (and optionally publish immediately)
router.post(
  '/',
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const data = createTaskSchema.parse(req.body);
    const seq = await getNextSequence('task_code');
    const initialStatus = data.publish ? 'AVAILABLE' : 'DRAFT';

    const task = await Task.create({
      task_code: `NOVA-${seq}`,
      title: data.title,
      client_name: data.client_name,
      description: data.description,
      category: data.category,
      instructions: data.instructions,
      reference_links: data.reference_links,
      priority: data.priority,
      payment: Number.isNaN(data.payment) ? null : data.payment,
      currency: data.currency,
      deadline: new Date(data.deadline),
      status: initialStatus,
      created_by: req.user._id,
    });

    await TaskActivity.create({
      task_id: task._id,
      user_id: req.user._id,
      action: data.publish ? 'TASK_PUBLISHED' : 'TASK_CREATED',
      details: data.publish
        ? `Task ${task.task_code} created and published to all eligible Editors.`
        : `Task ${task.task_code} saved as draft.`,
      previous_status: null,
      new_status: initialStatus,
    });

    const populated = await populateTask(task);
    emitToAdmins('task:created', populated);

    if (initialStatus === 'AVAILABLE') {
      emitToEditors('task:published', populated);
      await notifyEligibleEditors({
        title: 'New Task Published',
        message: `${task.task_code}: "${task.title}" (${task.client_name}) is now open for acceptance.`,
        type: 'NEW_TASK',
        taskId: task._id,
      });
    }

    res.status(201).json({ success: true, task: populated });
  })
);

// Admin: edit task
router.patch(
  '/:id',
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const data = updateTaskSchema.parse(req.body);
    const task = await Task.findById(req.params.id);
    if (!task) {
      throw new AppError('Task not found.', 404, 'TASK_NOT_FOUND');
    }

    if (data.title !== undefined) task.title = data.title;
    if (data.client_name !== undefined) task.client_name = data.client_name;
    if (data.description !== undefined) task.description = data.description;
    if (data.category !== undefined) task.category = data.category;
    if (data.instructions !== undefined) task.instructions = data.instructions;
    if (data.reference_links !== undefined) task.reference_links = data.reference_links;
    if (data.priority !== undefined) task.priority = data.priority;
    if (data.payment !== undefined) {
      task.payment = Number.isNaN(data.payment) ? null : data.payment;
    }
    if (data.currency !== undefined) task.currency = data.currency;
    if (data.deadline !== undefined) {
      task.deadline = new Date(data.deadline);
      task.deadline_warning_sent = false;
      task.deadline_missed_sent = false;
    }

    let justPublished = false;
    if (data.publish === true && task.status === 'DRAFT') {
      task.status = 'AVAILABLE';
      justPublished = true;
    }

    await task.save();

    await TaskActivity.create({
      task_id: task._id,
      user_id: req.user._id,
      action: justPublished ? 'TASK_PUBLISHED' : 'TASK_UPDATED',
      details: justPublished
        ? `Task ${task.task_code} published to Editors.`
        : `Task details updated by ${req.user.name}.`,
      previous_status: justPublished ? 'DRAFT' : task.status,
      new_status: task.status,
    });

    const populated = await populateTask(task);
    emitToAdmins('task:updated', populated);

    if (justPublished) {
      emitToEditors('task:published', populated);
      await notifyEligibleEditors({
        title: 'New Task Published',
        message: `${task.task_code}: "${task.title}" (${task.client_name}) is now open for acceptance.`,
        type: 'NEW_TASK',
        taskId: task._id,
      });
    } else if (task.status === 'AVAILABLE') {
      emitToEditors('task:updated', populated);
    } else if (task.assigned_editor_id) {
      emitToUser(task.assigned_editor_id, 'task:updated', populated);
    }

    res.json({ success: true, task: populated });
  })
);

// Admin: publish draft task
router.post(
  '/:id/publish',
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const task = await Task.findOneAndUpdate(
      { _id: req.params.id, status: 'DRAFT' },
      { $set: { status: 'AVAILABLE' } },
      { new: true }
    );
    if (!task) {
      throw new AppError('Only draft tasks can be published.', 400, 'INVALID_TASK_STATE');
    }

    await TaskActivity.create({
      task_id: task._id,
      user_id: req.user._id,
      action: 'TASK_PUBLISHED',
      details: `Task ${task.task_code} published to Editors.`,
      previous_status: 'DRAFT',
      new_status: 'AVAILABLE',
    });

    const populated = await populateTask(task);
    emitToAdmins('task:updated', populated);
    emitToEditors('task:published', populated);

    await notifyEligibleEditors({
      title: 'New Task Published',
      message: `${task.task_code}: "${task.title}" (${task.client_name}) is now open for acceptance.`,
      type: 'NEW_TASK',
      taskId: task._id,
    });

    res.json({ success: true, task: populated });
  })
);

// CRITICAL: Rapido-style Atomic First-Come-First-Served Task Acceptance
router.post(
  '/:id/accept',
  requireRole('EDITOR'),
  asyncHandler(async (req, res) => {
    const now = new Date();

    // Single atomic conditional update at MongoDB document write-lock level.
    // Guarantees that under N simultaneous requests, ONLY ONE request matches and succeeds.
    const claimedTask = await Task.findOneAndUpdate(
      {
        _id: req.params.id,
        status: 'AVAILABLE',
        assigned_editor_id: null,
      },
      {
        $set: {
          status: 'ASSIGNED',
          assigned_editor_id: req.user._id,
          accepted_at: now,
        },
      },
      { new: true }
    );

    if (!claimedTask) {
      const existing = await Task.findById(req.params.id).select('task_code title status assigned_editor_id');
      if (!existing) {
        throw new AppError('Task not found.', 404, 'TASK_NOT_FOUND');
      }

      await createAndEmitNotification({
        userId: req.user._id,
        title: 'Task Already Taken',
        message: `${existing.task_code} "${existing.title}" was already accepted or is no longer available.`,
        type: 'TASK_TAKEN',
        taskId: existing._id,
      });

      return res.status(409).json({
        success: false,
        code: 'TASK_ALREADY_TAKEN',
        message: 'Task Already Taken — another Editor claimed this task first.',
      });
    }

    await TaskActivity.create({
      task_id: claimedTask._id,
      user_id: req.user._id,
      action: 'TASK_ACCEPTED',
      details: `${req.user.name} accepted ${claimedTask.task_code} (first-come-first-served).`,
      previous_status: 'AVAILABLE',
      new_status: 'ASSIGNED',
      timestamp: now,
    });

    const populated = await populateTask(claimedTask);

    // Broadcast immediately to all other Editors so card switches/removes in real time
    emitToEditors('task:taken', {
      taskId: claimedTask._id.toString(),
      task_code: claimedTask.task_code,
      title: claimedTask.title,
      assigned_editor_id: req.user._id.toString(),
      assigned_editor_name: req.user.name,
      accepted_at: now.toISOString(),
    });

    // Send full task update to Admins and the winning Editor
    emitToAdmins('task:updated', populated);
    emitToUser(req.user._id, 'task:assigned', populated);

    await Promise.all([
      createAndEmitNotification({
        userId: req.user._id,
        title: 'Task Accepted Successfully',
        message: `You now own ${claimedTask.task_code} "${claimedTask.title}". Head to My Tasks to begin editing.`,
        type: 'TASK_ACCEPTED',
        taskId: claimedTask._id,
      }),
      notifyAllAdmins({
        title: 'New Task Accepted',
        message: `${req.user.name} accepted ${claimedTask.task_code} "${claimedTask.title}".`,
        type: 'TASK_ACCEPTED',
        taskId: claimedTask._id,
      }),
    ]);

    res.json({
      success: true,
      message: 'Task accepted successfully.',
      task: populated,
    });
  })
);

// Role-enforced status workflow updates
router.patch(
  '/:id/status',
  asyncHandler(async (req, res) => {
    const { status: nextStatus, notes, progress } = statusUpdateSchema.parse(req.body);
    const task = await Task.findById(req.params.id);
    if (!task) {
      throw new AppError('Task not found.', 404, 'TASK_NOT_FOUND');
    }

    const prevStatus = task.status;
    if (prevStatus === nextStatus) {
      throw new AppError(`Task is already in ${nextStatus} status.`, 400, 'NO_STATUS_CHANGE');
    }

    const isAdmin = req.user.role === 'ADMIN';
    const isAssignedEditor =
      req.user.role === 'EDITOR' &&
      task.assigned_editor_id &&
      task.assigned_editor_id.equals(req.user._id);

    if (!isAdmin && !isAssignedEditor) {
      throw new AppError('You are not authorized to update this task status.', 403, 'FORBIDDEN');
    }

    if (isAdmin) {
      const adminAllowed = {
        IN_REVIEW: ['COMPLETED', 'REVISION_REQUIRED', 'CANCELLED'],
        ASSIGNED: ['CANCELLED'],
        IN_PROGRESS: ['CANCELLED'],
        REVISION_REQUIRED: ['CANCELLED'],
        AVAILABLE: ['CANCELLED'],
        DRAFT: ['AVAILABLE', 'CANCELLED'],
      };
      if (!adminAllowed[prevStatus]?.includes(nextStatus)) {
        throw new AppError(
          `Admin cannot transition task from ${prevStatus} to ${nextStatus}.`,
          400,
          'INVALID_TRANSITION'
        );
      }
      if (nextStatus === 'REVISION_REQUIRED' && !notes) {
        throw new AppError(
          'Please provide revision notes when requesting a revision.',
          400,
          'REVISION_NOTES_REQUIRED'
        );
      }
    } else {
      // Editor workflow: ASSIGNED -> IN_PROGRESS -> IN_REVIEW, and REVISION_REQUIRED -> IN_PROGRESS / IN_REVIEW
      const editorAllowed = {
        ASSIGNED: ['IN_PROGRESS'],
        IN_PROGRESS: ['IN_REVIEW'],
        REVISION_REQUIRED: ['IN_PROGRESS', 'IN_REVIEW'],
      };
      if (!editorAllowed[prevStatus]?.includes(nextStatus)) {
        throw new AppError(
          `Editors cannot transition task from ${prevStatus} to ${nextStatus}.`,
          403,
          'INVALID_TRANSITION'
        );
      }
    }

    const now = new Date();
    task.status = nextStatus;

    if (nextStatus === 'IN_PROGRESS') {
      if (!task.started_at) task.started_at = now;
      task.progress = progress ?? Math.max(task.progress || 0, 15);
    } else if (nextStatus === 'IN_REVIEW') {
      task.submitted_at = now;
      task.progress = 100;
    } else if (nextStatus === 'REVISION_REQUIRED') {
      task.revision_notes = notes;
    } else if (nextStatus === 'COMPLETED') {
      task.completed_at = now;
      task.progress = 100;
    }

    await task.save();

    await TaskActivity.create({
      task_id: task._id,
      user_id: req.user._id,
      action:
        nextStatus === 'REVISION_REQUIRED'
          ? 'REVISION_REQUESTED'
          : nextStatus === 'COMPLETED'
          ? 'TASK_APPROVED'
          : 'STATUS_CHANGED',
      details: notes || `Status moved from ${prevStatus} to ${nextStatus} by ${req.user.name}.`,
      previous_status: prevStatus,
      new_status: nextStatus,
      timestamp: now,
    });

    const populated = await populateTask(task);
    emitToAdmins('task:updated', populated);
    if (task.assigned_editor_id) {
      emitToUser(task.assigned_editor_id, 'task:updated', populated);
    }
    if (prevStatus === 'AVAILABLE' && nextStatus === 'CANCELLED') {
      emitToEditors('task:removed', { taskId: task._id.toString() });
    }

    // Real-time notifications per event matrix
    if (isAssignedEditor) {
      if (nextStatus === 'IN_PROGRESS') {
        await notifyAllAdmins({
          title: 'Editor Started Working',
          message: `${req.user.name} started working on ${task.task_code} "${task.title}".`,
          type: 'STATUS_UPDATE',
          taskId: task._id,
        });
      } else if (nextStatus === 'IN_REVIEW') {
        await notifyAllAdmins({
          title: 'Editor Submitted Final Video',
          message: `${req.user.name} submitted ${task.task_code} "${task.title}" for Admin review.`,
          type: 'STATUS_UPDATE',
          taskId: task._id,
        });
      }
    } else if (isAdmin && task.assigned_editor_id) {
      if (nextStatus === 'REVISION_REQUIRED') {
        await createAndEmitNotification({
          userId: task.assigned_editor_id,
          title: 'Revision Requested',
          message: `Revision requested on ${task.task_code}: ${notes}`,
          type: 'REVISION_REQUESTED',
          taskId: task._id,
        });
      } else if (nextStatus === 'COMPLETED') {
        await createAndEmitNotification({
          userId: task.assigned_editor_id,
          title: 'Task Approved & Completed',
          message: `${task.task_code} "${task.title}" has been approved and marked Completed!`,
          type: 'TASK_APPROVED',
          taskId: task._id,
        });
        await notifyAllAdmins({
          title: 'Task Completed',
          message: `${task.task_code} "${task.title}" was approved and completed.`,
          type: 'TASK_COMPLETED',
          taskId: task._id,
        });
      }
    }

    res.json({ success: true, task: populated });
  })
);

// Assigned Editor: update progress % and optional note
router.patch(
  '/:id/progress',
  requireRole('EDITOR'),
  asyncHandler(async (req, res) => {
    const { progress, note } = progressUpdateSchema.parse(req.body);
    const task = await Task.findById(req.params.id);
    if (!task) {
      throw new AppError('Task not found.', 404, 'TASK_NOT_FOUND');
    }
    if (!task.assigned_editor_id || !task.assigned_editor_id.equals(req.user._id)) {
      throw new AppError('Only the assigned Editor can update task progress.', 403, 'FORBIDDEN');
    }
    if (!['ASSIGNED', 'IN_PROGRESS', 'REVISION_REQUIRED'].includes(task.status)) {
      throw new AppError(
        `Cannot update progress when task status is ${task.status}.`,
        400,
        'INVALID_TASK_STATE'
      );
    }

    const prevStatus = task.status;
    if (task.status === 'ASSIGNED' && progress > 0) {
      task.status = 'IN_PROGRESS';
      if (!task.started_at) task.started_at = new Date();
    }
    task.progress = progress;
    await task.save();

    await TaskActivity.create({
      task_id: task._id,
      user_id: req.user._id,
      action: 'PROGRESS_UPDATED',
      details: note ? `Progress ${progress}% — ${note}` : `Progress updated to ${progress}%`,
      previous_status: prevStatus,
      new_status: task.status,
    });

    const populated = await populateTask(task);
    emitToAdmins('task:updated', populated);
    emitToUser(req.user._id, 'task:updated', populated);

    res.json({ success: true, task: populated });
  })
);

// Task notes / communication between Admin and assigned Editor
router.post(
  '/:id/notes',
  asyncHandler(async (req, res) => {
    const { note } = noteSchema.parse(req.body);
    const task = await Task.findById(req.params.id);
    if (!task) {
      throw new AppError('Task not found.', 404, 'TASK_NOT_FOUND');
    }

    const isAdmin = req.user.role === 'ADMIN';
    const isAssignedEditor =
      task.assigned_editor_id && task.assigned_editor_id.equals(req.user._id);
    if (!isAdmin && !isAssignedEditor) {
      throw new AppError('Only Admin or the assigned Editor can post task notes.', 403, 'FORBIDDEN');
    }

    const activity = await TaskActivity.create({
      task_id: task._id,
      user_id: req.user._id,
      action: 'NOTE_ADDED',
      details: note,
      previous_status: task.status,
      new_status: task.status,
    });
    const populatedActivity = await activity.populate('user_id', 'name email role');

    emitToAdmins('task:activity', { taskId: task._id.toString(), activity: populatedActivity });
    if (task.assigned_editor_id) {
      emitToUser(task.assigned_editor_id, 'task:activity', {
        taskId: task._id.toString(),
        activity: populatedActivity,
      });
    }

    if (isAdmin && task.assigned_editor_id) {
      await createAndEmitNotification({
        userId: task.assigned_editor_id,
        title: `New Note on ${task.task_code}`,
        message: `${req.user.name}: ${note.slice(0, 120)}`,
        type: 'STATUS_UPDATE',
        taskId: task._id,
      });
    } else if (isAssignedEditor) {
      await notifyAllAdmins({
        title: `Editor Note on ${task.task_code}`,
        message: `${req.user.name}: ${note.slice(0, 120)}`,
        type: 'STATUS_UPDATE',
        taskId: task._id,
      });
    }

    res.status(201).json({ success: true, activity: populatedActivity });
  })
);

// Admin: cancel task
router.post(
  '/:id/cancel',
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const task = await Task.findById(req.params.id);
    if (!task) {
      throw new AppError('Task not found.', 404, 'TASK_NOT_FOUND');
    }
    if (task.status === 'COMPLETED' || task.status === 'CANCELLED') {
      throw new AppError(`Cannot cancel a ${task.status} task.`, 400, 'INVALID_TASK_STATE');
    }

    const prevStatus = task.status;
    const editorId = task.assigned_editor_id;
    task.status = 'CANCELLED';
    await task.save();

    await TaskActivity.create({
      task_id: task._id,
      user_id: req.user._id,
      action: 'TASK_CANCELLED',
      details: `Task ${task.task_code} cancelled by ${req.user.name}.`,
      previous_status: prevStatus,
      new_status: 'CANCELLED',
    });

    const populated = await populateTask(task);
    emitToAdmins('task:updated', populated);

    if (prevStatus === 'AVAILABLE') {
      emitToEditors('task:removed', { taskId: task._id.toString() });
    }
    if (editorId) {
      emitToUser(editorId, 'task:updated', populated);
      await createAndEmitNotification({
        userId: editorId,
        title: 'Task Cancelled',
        message: `${task.task_code} "${task.title}" has been cancelled by an administrator.`,
        type: 'SYSTEM',
        taskId: task._id,
      });
    }

    res.json({ success: true, task: populated });
  })
);

// Admin: reopen cancelled task back to AVAILABLE
router.post(
  '/:id/reopen',
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const task = await Task.findOneAndUpdate(
      { _id: req.params.id, status: 'CANCELLED' },
      {
        $set: {
          status: 'AVAILABLE',
          assigned_editor_id: null,
          accepted_at: null,
          started_at: null,
          submitted_at: null,
          completed_at: null,
          progress: 0,
          revision_notes: '',
          deadline_warning_sent: false,
          deadline_missed_sent: false,
        },
      },
      { new: true }
    );

    if (!task) {
      throw new AppError('Only cancelled tasks can be reopened.', 400, 'INVALID_TASK_STATE');
    }

    await TaskActivity.create({
      task_id: task._id,
      user_id: req.user._id,
      action: 'TASK_REOPENED',
      details: `Cancelled task ${task.task_code} reopened and published to Available Tasks.`,
      previous_status: 'CANCELLED',
      new_status: 'AVAILABLE',
    });

    const populated = await populateTask(task);
    emitToAdmins('task:updated', populated);
    emitToEditors('task:published', populated);

    await notifyEligibleEditors({
      title: 'Task Reopened',
      message: `${task.task_code}: "${task.title}" has been reopened and is available to accept.`,
      type: 'NEW_TASK',
      taskId: task._id,
    });

    res.json({ success: true, task: populated });
  })
);

// Admin: delete task
router.delete(
  '/:id',
  requireRole('ADMIN'),
  asyncHandler(async (req, res) => {
    const task = await Task.findById(req.params.id);
    if (!task) {
      throw new AppError('Task not found.', 404, 'TASK_NOT_FOUND');
    }

    const taskId = task._id;
    const prevStatus = task.status;
    const assignedEditorId = task.assigned_editor_id;

    await Promise.all([
      Task.deleteOne({ _id: taskId }),
      TaskFile.deleteMany({ task_id: taskId }),
      TaskActivity.deleteMany({ task_id: taskId }),
      Notification.deleteMany({ task_id: taskId }),
      fs.rm(path.join(env.uploadDir, 'tasks', taskId.toString()), { recursive: true, force: true }),
    ]);

    emitToAdmins('task:deleted', { taskId: taskId.toString() });
    if (prevStatus === 'AVAILABLE') {
      emitToEditors('task:removed', { taskId: taskId.toString() });
    }
    if (assignedEditorId) {
      emitToUser(assignedEditorId, 'task:deleted', { taskId: taskId.toString() });
    }

    res.json({ success: true, message: 'Task deleted.' });
  })
);

export default router;
