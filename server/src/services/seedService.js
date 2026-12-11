import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
import { Notification } from '../models/Notification.js';
import { Task } from '../models/Task.js';
import { TaskActivity } from '../models/TaskActivity.js';
import { TaskFile } from '../models/TaskFile.js';
import { User } from '../models/User.js';

export async function ensureAdminSeeded() {
  const existingAdmin = await User.findOne({ role: 'ADMIN' })
    .sort({ created_at: 1 })
    .select('+password_hash');

  if (existingAdmin) {
    let changed = false;
    if (existingAdmin.username !== env.adminSeed.username) {
      existingAdmin.username = env.adminSeed.username;
      changed = true;
    }
    if (existingAdmin.name !== env.adminSeed.name && existingAdmin.name === 'Nova Lead Admin') {
      existingAdmin.name = env.adminSeed.name;
      changed = true;
    }
    const stillOldDefault = await bcrypt.compare('Admin@Nova2026!', existingAdmin.password_hash);
    if (stillOldDefault || !existingAdmin.username) {
      existingAdmin.password_hash = await bcrypt.hash(env.adminSeed.password, 12);
      changed = true;
    }
    if (changed) {
      await existingAdmin.save();
    }
    return existingAdmin;
  }

  const password_hash = await bcrypt.hash(env.adminSeed.password, 12);
  const admin = await User.create({
    name: env.adminSeed.name,
    username: env.adminSeed.username,
    email: env.adminSeed.email.toLowerCase(),
    password_hash,
    role: 'ADMIN',
    is_active: true,
    availability_status: 'AVAILABLE',
    specialty: 'Creative Director & Lead Producer',
  });
  return admin;
}

export async function removeLegacyDemoData() {
  const demoEmails = ['alex@nova.app', 'maya@nova.app', 'jordan@nova.app'];
  const demoTaskTitles = [
    'Apex Athletics Q1 Launch Spot (45s Hero Cut)',
    'Founders Uncut Episode 14 — Studio Documentary',
    'Solstice Skincare — 5x Viral UGC Reels Bundle',
    'Veloce EV Dashboard Motion Teaser',
  ];

  const demoEditors = await User.find({ email: { $in: demoEmails }, role: 'EDITOR' }).select('_id');
  const demoEditorIds = demoEditors.map((u) => u._id);

  const demoTasks = await Task.find({
    $or: [
      { title: { $in: demoTaskTitles } },
      ...(demoEditorIds.length ? [{ assigned_editor_id: { $in: demoEditorIds } }] : []),
    ],
  }).select('_id');
  const demoTaskIds = demoTasks.map((t) => t._id);

  if (demoTaskIds.length > 0) {
    await Promise.all([
      TaskActivity.deleteMany({ task_id: { $in: demoTaskIds } }),
      TaskFile.deleteMany({ task_id: { $in: demoTaskIds } }),
      Notification.deleteMany({ task_id: { $in: demoTaskIds } }),
      Task.deleteMany({ _id: { $in: demoTaskIds } }),
    ]);
  }

  if (demoEditorIds.length > 0) {
    await Notification.deleteMany({ user_id: { $in: demoEditorIds } });
  }

  const deletedUsers = await User.deleteMany({
    email: { $in: demoEmails },
    role: 'EDITOR',
  });

  return {
    removedTasks: demoTaskIds.length,
    removedEditors: deletedUsers.deletedCount || 0,
  };
}
