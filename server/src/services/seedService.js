import bcrypt from 'bcryptjs';
import { env } from '../config/env.js';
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
    if (existingAdmin.email !== env.adminSeed.email.toLowerCase()) {
      existingAdmin.email = env.adminSeed.email.toLowerCase();
      changed = true;
    }
    if (existingAdmin.name !== env.adminSeed.name && existingAdmin.name === 'Befhue Freelancing Platform') {
      existingAdmin.name = env.adminSeed.name;
      changed = true;
    }
    const stillOldDefault = await bcrypt.compare('Dha@2005', existingAdmin.password_hash);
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
