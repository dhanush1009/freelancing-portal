import http from 'node:http';
import { createApp } from './app.js';
import { connectDB } from './config/db.js';
import { env } from './config/env.js';
import { startDeadlineMonitor } from './services/deadlineMonitor.js';
import { ensureAdminSeeded } from './services/seedService.js';
import { initSocket } from './services/socketService.js';

async function bootstrap() {
  await connectDB();
  await ensureAdminSeeded();

  const app = createApp();
  const httpServer = http.createServer(app);
  initSocket(httpServer);
  startDeadlineMonitor();

  httpServer.listen(env.port, () => {
    console.log(`[NOVA] API & Socket.IO server listening on http://localhost:${env.port}`);
  });
}

bootstrap().catch((err) => {
  console.error('[NOVA] Failed to start server:', err);
  process.exit(1);
});
