import mongoose from 'mongoose';
import { connectDB } from './config/db.js';
import { env } from './config/env.js';
import { seedDemoWorkspace } from './services/seedService.js';

async function runSeed() {
  await connectDB();
  const { admin, editors } = await seedDemoWorkspace();
  console.log('[NOVA Seed] Admin ready:', admin.email, '(default password from .env)');
  console.log(
    '[NOVA Seed] Demo Editors ready:',
    editors.map((e) => e.email).join(', '),
    '(password: Editor@Nova2026!)'
  );
  console.log('[NOVA Seed] MongoDB URI:', env.mongodbUri);
  await mongoose.disconnect();
}

runSeed().catch((err) => {
  console.error('[NOVA Seed Error]', err);
  process.exit(1);
});
