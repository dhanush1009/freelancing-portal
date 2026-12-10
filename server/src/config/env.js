import dotenv from 'dotenv';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const rawOrigins = [
  ...(process.env.CLIENT_ORIGIN ? process.env.CLIENT_ORIGIN.split(',') : []),
  process.env.RENDER_EXTERNAL_URL,
  'http://localhost:5173',
]
  .map((o) => o?.trim().replace(/\/+$/, ''))
  .filter(Boolean);

export const env = {
  port: Number(process.env.PORT) || 5000,
  mongodbUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/nova_portal',
  jwtSecret: process.env.JWT_SECRET || 'nova_fallback_dev_secret_change_me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  clientOrigin: rawOrigins[0],
  clientOrigins: [...new Set(rawOrigins)],
  maxFileSizeBytes: (Number(process.env.MAX_FILE_SIZE_MB) || 250) * 1024 * 1024,
  cookieSecure: process.env.COOKIE_SECURE === 'true',
  uploadDir: path.resolve(__dirname, '../../uploads'),
  adminSeed: {
    email: process.env.ADMIN_EMAIL || 'admin@nova.app',
    password: process.env.ADMIN_PASSWORD || 'Admin@Nova2026!',
    name: process.env.ADMIN_NAME || 'Nova Lead Admin',
  },
};
