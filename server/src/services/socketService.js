import { Server } from 'socket.io';
import cookie from 'cookie';
import { env } from '../config/env.js';
import { authenticateToken } from '../middleware/auth.js';
import { AUTH_COOKIE_NAME } from '../utils/jwt.js';

let ioInstance = null;
const onlineUsers = new Map();

function parseCookieHeader(cookieHeader = '') {
  const result = {};
  if (!cookieHeader) return result;
  for (const part of cookieHeader.split(';')) {
    const idx = part.indexOf('=');
    if (idx === -1) continue;
    const key = part.slice(0, idx).trim();
    const val = part.slice(idx + 1).trim();
    result[key] = decodeURIComponent(val);
  }
  return result;
}

export function initSocket(httpServer) {
  ioInstance = new Server(httpServer, {
    cors: {
      origin: env.clientOrigin,
      credentials: true,
    },
  });

  ioInstance.use(async (socket, next) => {
    try {
      const cookies = parseCookieHeader(socket.handshake.headers?.cookie);
      const token =
        cookies[AUTH_COOKIE_NAME] ||
        socket.handshake.auth?.token ||
        (socket.handshake.headers?.authorization?.startsWith('Bearer ')
          ? socket.handshake.headers.authorization.slice(7).trim()
          : null);

      const user = await authenticateToken(token);
      socket.user = user;
      next();
    } catch (err) {
      next(new Error(err.message || 'Socket authentication failed'));
    }
  });

  ioInstance.on('connection', (socket) => {
    const userId = socket.user._id.toString();
    const role = socket.user.role;

    socket.join(`user:${userId}`);
    socket.join(`role:${role}`);

    if (!onlineUsers.has(userId)) {
      onlineUsers.set(userId, new Set());
    }
    onlineUsers.get(userId).add(socket.id);

    ioInstance.to('role:ADMIN').emit('presence:update', {
      userId,
      online: true,
    });

    socket.on('disconnect', () => {
      const set = onlineUsers.get(userId);
      if (set) {
        set.delete(socket.id);
        if (set.size === 0) {
          onlineUsers.delete(userId);
          ioInstance.to('role:ADMIN').emit('presence:update', {
            userId,
            online: false,
          });
        }
      }
    });
  });

  return ioInstance;
}

export function getIO() {
  return ioInstance;
}

export function isUserOnline(userId) {
  return onlineUsers.has(String(userId));
}

export function emitToAdmins(event, payload) {
  if (!ioInstance) return;
  ioInstance.to('role:ADMIN').emit(event, payload);
}

export function emitToEditors(event, payload) {
  if (!ioInstance) return;
  ioInstance.to('role:EDITOR').emit(event, payload);
}

export function emitToUser(userId, event, payload) {
  if (!ioInstance || !userId) return;
  ioInstance.to(`user:${String(userId)}`).emit(event, payload);
}
