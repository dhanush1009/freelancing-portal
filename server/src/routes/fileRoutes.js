import express from 'express';
import crypto from 'node:crypto';
import fs from 'node:fs';
import fsp from 'node:fs/promises';
import path from 'node:path';
import multer from 'multer';
import { env } from '../config/env.js';
import { requireAuth } from '../middleware/auth.js';
import { Task } from '../models/Task.js';
import { TaskActivity } from '../models/TaskActivity.js';
import { FILE_CATEGORIES, TaskFile } from '../models/TaskFile.js';
import { notifyAllAdmins } from '../services/notificationService.js';
import { emitToAdmins, emitToUser } from '../services/socketService.js';
import { AppError, asyncHandler } from '../utils/errors.js';

const router = express.Router();
router.use(requireAuth);

const ALLOWED_EXTENSIONS = new Set([
  '.mp4',
  '.mov',
  '.webm',
  '.mkv',
  '.avi',
  '.jpg',
  '.jpeg',
  '.png',
  '.webp',
  '.gif',
  '.pdf',
  '.mp3',
  '.wav',
  '.aac',
  '.m4a',
  '.ogg',
  '.zip',
]);

const ALLOWED_MIME_PREFIXES = ['video/', 'image/', 'audio/'];
const ALLOWED_EXACT_MIMES = new Set([
  'application/pdf',
  'application/zip',
  'application/x-zip-compressed',
  'application/octet-stream', // fallback when browser sends generic mime for valid extension
]);

function isAllowedFile(file) {
  const ext = path.extname(file.originalname || '').toLowerCase();
  if (!ALLOWED_EXTENSIONS.has(ext)) return false;
  const mime = (file.mimetype || '').toLowerCase();
  if (ALLOWED_MIME_PREFIXES.some((p) => mime.startsWith(p))) return true;
  return ALLOWED_EXACT_MIMES.has(mime);
}

async function verifyTaskUploadPermission(req, _res, next) {
  try {
    const task = await Task.findById(req.params.taskId);
    if (!task) {
      throw new AppError('Task not found.', 404, 'TASK_NOT_FOUND');
    }
    const isAdmin = req.user.role === 'ADMIN';
    const isAssignedEditor =
      req.user.role === 'EDITOR' &&
      task.assigned_editor_id &&
      task.assigned_editor_id.equals(req.user._id);

    if (!isAdmin && !isAssignedEditor) {
      throw new AppError(
        'Only Admins or the assigned Editor can upload files to this task.',
        403,
        'FORBIDDEN'
      );
    }
    req.taskDoc = task;
    next();
  } catch (err) {
    next(err);
  }
}

const storage = multer.diskStorage({
  destination: (req, _file, cb) => {
    const dir = path.join(env.uploadDir, 'tasks', req.taskDoc._id.toString());
    fs.mkdirSync(dir, { recursive: true });
    cb(null, dir);
  },
  filename: (_req, file, cb) => {
    const ext = path.extname(file.originalname || '').toLowerCase();
    const safeName = `${Date.now()}-${crypto.randomUUID()}${ext}`;
    cb(null, safeName);
  },
});

const upload = multer({
  storage,
  limits: { fileSize: env.maxFileSizeBytes },
  fileFilter: (_req, file, cb) => {
    if (!isAllowedFile(file)) {
      return cb(
        new AppError(
          `Unsupported file type for "${file.originalname}". Allowed: video, image, PDF, audio, ZIP.`,
          400,
          'UNSUPPORTED_FILE_TYPE'
        )
      );
    }
    cb(null, true);
  },
});

function inferCategory(requestedCategory, mimetype, originalname) {
  if (requestedCategory && FILE_CATEGORIES.includes(requestedCategory)) {
    return requestedCategory;
  }
  const ext = path.extname(originalname || '').toLowerCase();
  if (mimetype.startsWith('image/')) return 'IMAGE';
  if (mimetype === 'application/pdf' || ext === '.pdf') return 'PDF';
  if (mimetype.startsWith('audio/')) return 'AUDIO';
  if (ext === '.zip') return 'ARCHIVE';
  return 'RAW_FOOTAGE';
}

router.post(
  '/tasks/:taskId/files',
  verifyTaskUploadPermission,
  upload.array('files', 10),
  asyncHandler(async (req, res) => {
    const uploaded = req.files || [];
    if (!uploaded.length) {
      throw new AppError('Please attach at least one file.', 400, 'NO_FILES');
    }

    const task = req.taskDoc;
    const requestedCategory = req.body.file_category;
    const notes = typeof req.body.notes === 'string' ? req.body.notes.trim().slice(0, 500) : '';

    const createdFiles = [];
    for (const f of uploaded) {
      const category = inferCategory(requestedCategory, f.mimetype, f.originalname);
      const doc = new TaskFile({
        task_id: task._id,
        uploaded_by: req.user._id,
        file_name: path.basename(f.originalname),
        stored_name: f.filename,
        file_url: '',
        file_type: f.mimetype || 'application/octet-stream',
        file_size: f.size,
        file_category: category,
        notes,
      });
      doc.file_url = `/api/files/${doc._id.toString()}/download`;
      await doc.save();
      await doc.populate('uploaded_by', 'name email role');
      createdFiles.push(doc);
    }

    const categoriesSummary = [...new Set(createdFiles.map((f) => f.file_category))].join(', ');
    const activity = await TaskActivity.create({
      task_id: task._id,
      user_id: req.user._id,
      action: 'FILE_UPLOADED',
      details: `${req.user.name} uploaded ${createdFiles.length} file(s) [${categoriesSummary}].`,
      previous_status: task.status,
      new_status: task.status,
    });
    const populatedActivity = await activity.populate('user_id', 'name email role');

    emitToAdmins('task:file_uploaded', {
      taskId: task._id.toString(),
      files: createdFiles.map((f) => f.toJSON()),
      activity: populatedActivity,
    });
    if (task.assigned_editor_id) {
      emitToUser(task.assigned_editor_id, 'task:file_uploaded', {
        taskId: task._id.toString(),
        files: createdFiles.map((f) => f.toJSON()),
        activity: populatedActivity,
      });
    }

    if (req.user.role === 'EDITOR') {
      const hasPreview = createdFiles.some((f) => f.file_category === 'PREVIEW_VERSION');
      const hasFinal = createdFiles.some(
        (f) => f.file_category === 'FINAL_OUTPUT' || f.file_category === 'EDITED_VIDEO'
      );
      if (hasPreview) {
        await notifyAllAdmins({
          title: 'Editor Uploaded Preview',
          message: `${req.user.name} uploaded a preview version for ${task.task_code}.`,
          type: 'FILE_UPLOADED',
          taskId: task._id,
        });
      }
      if (hasFinal) {
        await notifyAllAdmins({
          title: 'Editor Uploaded Edited Video',
          message: `${req.user.name} uploaded edited/final footage for ${task.task_code}.`,
          type: 'FILE_UPLOADED',
          taskId: task._id,
        });
      }
    }

    res.status(201).json({
      success: true,
      files: createdFiles.map((f) => f.toJSON()),
    });
  })
);

router.get(
  '/files/:fileId/download',
  asyncHandler(async (req, res) => {
    const fileDoc = await TaskFile.findById(req.params.fileId);
    if (!fileDoc) {
      throw new AppError('File not found.', 404, 'FILE_NOT_FOUND');
    }

    const task = await Task.findById(fileDoc.task_id);
    if (!task) {
      throw new AppError('Associated task not found.', 404, 'TASK_NOT_FOUND');
    }

    const isAdmin = req.user.role === 'ADMIN';
    const isAssignedEditor =
      req.user.role === 'EDITOR' &&
      task.assigned_editor_id &&
      task.assigned_editor_id.equals(req.user._id);

    if (!isAdmin && !isAssignedEditor) {
      throw new AppError(
        'Private task files are accessible only to Admins and the assigned Editor.',
        403,
        'FORBIDDEN'
      );
    }

    const taskDir = path.resolve(env.uploadDir, 'tasks', task._id.toString());
    const fullPath = path.resolve(taskDir, fileDoc.stored_name);
    if (!fullPath.startsWith(taskDir + path.sep)) {
      throw new AppError('Invalid file path.', 400, 'INVALID_PATH');
    }

    try {
      await fsp.access(fullPath);
    } catch {
      throw new AppError('File no longer exists on storage.', 404, 'FILE_MISSING');
    }

    const inline = req.query.preview === '1';
    const disposition = inline ? 'inline' : 'attachment';
    const safeFilename = fileDoc.file_name.replace(/["\r\n]/g, '_');

    res.setHeader('Content-Type', fileDoc.file_type || 'application/octet-stream');
    res.setHeader('Content-Disposition', `${disposition}; filename="${safeFilename}"`);
    res.sendFile(fullPath);
  })
);

router.delete(
  '/files/:fileId',
  asyncHandler(async (req, res) => {
    const fileDoc = await TaskFile.findById(req.params.fileId);
    if (!fileDoc) {
      throw new AppError('File not found.', 404, 'FILE_NOT_FOUND');
    }
    const task = await Task.findById(fileDoc.task_id);
    if (!task) {
      throw new AppError('Task not found.', 404, 'TASK_NOT_FOUND');
    }

    const isAdmin = req.user.role === 'ADMIN';
    const isUploaderAssigned =
      fileDoc.uploaded_by.equals(req.user._id) &&
      task.assigned_editor_id &&
      task.assigned_editor_id.equals(req.user._id) &&
      task.status !== 'COMPLETED';

    if (!isAdmin && !isUploaderAssigned) {
      throw new AppError('Not authorized to delete this file.', 403, 'FORBIDDEN');
    }

    const fullPath = path.resolve(
      env.uploadDir,
      'tasks',
      task._id.toString(),
      fileDoc.stored_name
    );
    await fsp.rm(fullPath, { force: true });
    await TaskFile.deleteOne({ _id: fileDoc._id });

    emitToAdmins('task:file_deleted', {
      taskId: task._id.toString(),
      fileId: fileDoc._id.toString(),
    });
    if (task.assigned_editor_id) {
      emitToUser(task.assigned_editor_id, 'task:file_deleted', {
        taskId: task._id.toString(),
        fileId: fileDoc._id.toString(),
      });
    }

    res.json({ success: true, message: 'File deleted.' });
  })
);

export default router;
