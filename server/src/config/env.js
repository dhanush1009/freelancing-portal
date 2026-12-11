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

const PROJECT_VERCEL_REGEX = /^https:\/\/[a-z0-9-]*freelancing-portal[a-z0-9-]*\.vercel\.app$/i;

function matchesOriginPattern(origin, pattern) {
  if (origin === pattern) return true;
  if (!pattern.includes('*')) return false;
  const escaped = pattern.replace(/[.+?^${}()|[\]\\]/g, '\\$&').replace(/\*/g, '[a-z0-9-]+');
  return new RegExp(`^${escaped}$`, 'i').test(origin);
}

export function isOriginAllowed(origin) {
  if (!origin) return true;
  const normalized = origin.trim().replace(/\/+$/, '');
  if (env.clientOrigins.some((pattern) => matchesOriginPattern(normalized, pattern))) {
    return true;
  }
  return PROJECT_VERCEL_REGEX.test(normalized);
}

export function corsOriginDelegate(origin, callback) {
  if (isOriginAllowed(origin)) {
    return callback(null, true);
  }
  return callback(null, false);
}

export const env = {
  port: Number(process.env.PORT) || 5000,
  mongodbUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/nova_portal',
  jwtSecret: process.env.JWT_SECRET || 'nova_fallback_dev_secret_change_me',
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '7d',
  clientOrigin: rawOrigins[0],
  clientOrigins: [...new Set(rawOrigins)],
  maxFileSizeBytes: (Number(process.env.MAX_FILE_SIZE_MB) || 250) * 1024 * 1024,
  cookieSecure: process.env.COOKIE_SECURE
    ? process.env.COOKIE_SECURE === 'true'
    : Boolean(process.env.RENDER),
  uploadDir: path.resolve(__dirname, '../../uploads'),
  adminSeed: {
    username: (process.env.ADMIN_USERNAME || 'dhanush1009').trim().toLowerCase(),
    email: (process.env.ADMIN_EMAIL || 'sdhanush1009@gmail.com').trim().toLowerCase(),
    password: process.env.ADMIN_PASSWORD || 'Dha@2005',
    name: process.env.ADMIN_NAME || 'dhanush1009',
  },
};
