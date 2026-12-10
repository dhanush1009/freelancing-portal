import bcrypt from 'bcryptjs';
import express from 'express';
import { z } from 'zod';
import { requireAuth, requireRole } from '../middleware/auth.js';
import { Task } from '../models/Task.js';
import { TaskActivity } from '../models/TaskActivity.js';
import { AVAILABILITY_STATUSES, User } from '../models/User.js';
import { createAndEmitNotification } from '../services/notificationService.js';
import { emitToAdmins, emitToUser, isUserOnline } from '../services/socketService.js';
import { AppError, asyncHandler } from '../utils/errors.js';

const router = express.Router();

router.use(requireAuth, requireRole('ADMIN'));

const createAccountSchema = z.object({
  name: z.string().trim().min(2).max(100),
  email: z.string().trim().email(),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
  specialty: z.string().trim().max(120).optional(),
  bio: z.string().trim().max(500).optional(),
  availability_status: z.enum(AVAILABILITY_STATUSES).optional(),
});

const updateEditorSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  email: z.string().trim().email().optional(),
  specialty: z.string().trim().max(120).optional(),
  bio: z.string().trim().max(500).optional(),
  is_active: z.boolean().optional(),
  availability_status: z.enum(AVAILABILITY_STATUSES).optional(),
  newPassword: z.string().min(8).optional(),
});

router.get(
  '/stats',
  asyncHandler(async (_req, res) => {
    const now = new Date();
    const [
      totalEditors,
      availableEditors,
      busyEditors,
      offlineEditors,
      totalTasks,
      draftTasks,
      availableTasks,
      assignedTasks,
      inProgressTasks,
      inReviewTasks,
      revisionRequiredTasks,
      completedTasks,
      cancelledTasks,
      overdueTasks,
      categoryBreakdown,
      recentActivity,
    ] = await Promise.all([
      User.countDocuments({ role: 'EDITOR' }),
      User.countDocuments({ role: 'EDITOR', is_active: true, availability_status: 'AVAILABLE' }),
      User.countDocuments({ role: 'EDITOR', is_active: true, availability_status: 'BUSY' }),
      User.countDocuments({
        role: 'EDITOR',
        $or: [{ is_active: false }, { availability_status: 'OFFLINE' }],
      }),
      Task.countDocuments(),
      Task.countDocuments({ status: 'DRAFT' }),
      Task.countDocuments({ status: 'AVAILABLE' }),
      Task.countDocuments({ status: 'ASSIGNED' }),
      Task.countDocuments({ status: 'IN_PROGRESS' }),
      Task.countDocuments({ status: 'IN_REVIEW' }),
      Task.countDocuments({ status: 'REVISION_REQUIRED' }),
      Task.countDocuments({ status: 'COMPLETED' }),
      Task.countDocuments({ status: 'CANCELLED' }),
      Task.countDocuments({
        status: { $in: ['AVAILABLE', 'ASSIGNED', 'IN_PROGRESS', 'IN_REVIEW', 'REVISION_REQUIRED'] },
        deadline: { $lt: now },
      }),
      Task.aggregate([
        { $group: { _id: '$category', count: { $sum: 1 } } },
        { $sort: { count: -1 } },
      ]),
      TaskActivity.find()
        .sort({ timestamp: -1 })
        .limit(15)
        .populate('user_id', 'name email role')
        .populate('task_id', 'task_code title status'),
    ]);

    res.json({
      success: true,
      stats: {
        totalEditors,
        availableEditors,
        busyEditors,
        offlineEditors,
        totalTasks,
        draftTasks,
        availableTasks,
        assignedTasks,
        inProgressTasks,
        inReviewTasks,
        revisionRequiredTasks,
        completedTasks,
        cancelledTasks,
        overdueTasks,
      },
      categoryBreakdown: categoryBreakdown.map((c) => ({
        category: c._id || 'Other',
        count: c.count,
      })),
      recentActivity,
    });
  })
);

router.get(
  '/editors',
  asyncHandler(async (_req, res) => {
    const [editors, taskStats] = await Promise.all([
      User.find({ role: 'EDITOR' }).sort({ created_at: -1 }),
      Task.aggregate([
        { $match: { assigned_editor_id: { $ne: null } } },
        {
          $group: {
            _id: '$assigned_editor_id',
            activeTasks: {
              $sum: {
                $cond: [
                  { $in: ['$status', ['ASSIGNED', 'IN_PROGRESS', 'IN_REVIEW', 'REVISION_REQUIRED']] },
                  1,
                  0,
                ],
              },
            },
            completedTasks: {
              $sum: { $cond: [{ $eq: ['$status', 'COMPLETED'] }, 1, 0] },
            },
            totalAssigned: { $sum: 1 },
          },
        },
      ]),
    ]);

    const statsMap = new Map(taskStats.map((s) => [s._id.toString(), s]));

    const enriched = editors.map((ed) => {
      const json = ed.toJSON();
      const s = statsMap.get(json.id) || {
        activeTasks: 0,
        completedTasks: 0,
        totalAssigned: 0,
      };
      return {
        ...json,
        online: isUserOnline(json.id),
        workload: {
          activeTasks: s.activeTasks,
          completedTasks: s.completedTasks,
          totalAssigned: s.totalAssigned,
        },
      };
    });

    res.json({ success: true, editors: enriched });
  })
);

router.post(
  '/editors',
  asyncHandler(async (req, res) => {
    const data = createAccountSchema.parse(req.body);
    const email = data.email.toLowerCase();

    const existing = await User.findOne({ email });
    if (existing) {
      throw new AppError('An account with this email already exists.', 409, 'EMAIL_EXISTS');
    }

    const password_hash = await bcrypt.hash(data.password, 12);
    const editor = await User.create({
      name: data.name,
      email,
      password_hash,
      role: 'EDITOR',
      specialty: data.specialty || 'Video Editing',
      bio: data.bio || '',
      availability_status: data.availability_status || 'AVAILABLE',
      is_active: true,
    });

    await createAndEmitNotification({
      userId: editor._id,
      title: 'Welcome to NOVA',
      message: 'Your Editor account has been provisioned. Available editing tasks appear live in your feed.',
      type: 'SYSTEM',
    });

    emitToAdmins('editor:created', editor.toJSON());

    res.status(201).json({
      success: true,
      editor: {
        ...editor.toJSON(),
        online: false,
        workload: { activeTasks: 0, completedTasks: 0, totalAssigned: 0 },
      },
    });
  })
);

router.patch(
  '/editors/:id',
  asyncHandler(async (req, res) => {
    const data = updateEditorSchema.parse(req.body);
    const editor = await User.findOne({ _id: req.params.id, role: 'EDITOR' });
    if (!editor) {
      throw new AppError('Editor not found.', 404, 'EDITOR_NOT_FOUND');
    }

    if (data.email && data.email.toLowerCase() !== editor.email) {
      const dup = await User.findOne({ email: data.email.toLowerCase() });
      if (dup) {
        throw new AppError('Another account already uses that email.', 409, 'EMAIL_EXISTS');
      }
      editor.email = data.email.toLowerCase();
    }

    if (data.name !== undefined) editor.name = data.name;
    if (data.specialty !== undefined) editor.specialty = data.specialty;
    if (data.bio !== undefined) editor.bio = data.bio;
    if (data.availability_status !== undefined) editor.availability_status = data.availability_status;
    if (data.is_active !== undefined) {
      editor.is_active = data.is_active;
      if (!data.is_active) {
        editor.token_version = (editor.token_version ?? 0) + 1;
      }
    }
    if (data.newPassword) {
      editor.password_hash = await bcrypt.hash(data.newPassword, 12);
      editor.reset_requested_at = null;
      editor.token_version = (editor.token_version ?? 0) + 1;
    }

    await editor.save();

    emitToUser(editor._id, 'account:updated', editor.toJSON());
    emitToAdmins('editor:updated', editor.toJSON());

    res.json({ success: true, editor: editor.toJSON() });
  })
);

router.get(
  '/editors/:id/history',
  asyncHandler(async (req, res) => {
    const editor = await User.findOne({ _id: req.params.id, role: 'EDITOR' });
    if (!editor) {
      throw new AppError('Editor not found.', 404, 'EDITOR_NOT_FOUND');
    }

    const tasks = await Task.find({ assigned_editor_id: editor._id })
      .sort({ updated_at: -1 })
      .select('task_code title client_name category priority status progress payment currency deadline accepted_at completed_at updated_at');

    res.json({
      success: true,
      editor: editor.toJSON(),
      tasks,
    });
  })
);

router.get(
  '/admins',
  asyncHandler(async (_req, res) => {
    const admins = await User.find({ role: 'ADMIN' }).sort({ created_at: -1 });
    res.json({ success: true, admins: admins.map((a) => a.toJSON()) });
  })
);

router.post(
  '/admins',
  asyncHandler(async (req, res) => {
    const data = createAccountSchema.parse(req.body);
    const email = data.email.toLowerCase();

    const existing = await User.findOne({ email });
    if (existing) {
      throw new AppError('An account with this email already exists.', 409, 'EMAIL_EXISTS');
    }

    const password_hash = await bcrypt.hash(data.password, 12);
    const admin = await User.create({
      name: data.name,
      email,
      password_hash,
      role: 'ADMIN',
      specialty: data.specialty || 'Producer / Admin',
      bio: data.bio || '',
      is_active: true,
      availability_status: 'AVAILABLE',
    });

    res.status(201).json({ success: true, admin: admin.toJSON() });
  })
);

export default router;
