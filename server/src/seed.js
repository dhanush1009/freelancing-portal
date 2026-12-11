import mongoose from 'mongoose';
import { connectDB } from './config/db.js';
import { env } from './config/env.js';
import { Notification } from './models/Notification.js';
import { Task } from './models/Task.js';
import { User } from './models/User.js';
import { ensureAdminSeeded, removeLegacyDemoData } from './services/seedService.js';

async function runSeed() {
  await connectDB();
  const admin = await ensureAdminSeeded();
  const cleaned = await removeLegacyDemoData();

  const [userCount, taskCount, notifCount] = await Promise.all([
    User.countDocuments(),
    Task.countDocuments(),
    Notification.countDocuments(),
  ]);

  console.log('[NOVA] Admin ready:', admin.username || admin.email, `(${admin.email})`);
  console.log(
    '[NOVA] Removed static demo records:',
    `${cleaned.removedTasks} tasks, ${cleaned.removedEditors} editors`
  );
  console.log(
    '[NOVA] Current database totals:',
    `users=${userCount}, tasks=${taskCount}, notifications=${notifCount}`
  );
  await mongoose.disconnect();
}

runSeed().catch((err) => {
  console.error('[NOVA Seed Error]', err);
  process.exit(1);
});
