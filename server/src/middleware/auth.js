import { User } from '../models/User.js';
import { AppError } from '../utils/errors.js';
import { AUTH_COOKIE_NAME, verifyAuthToken } from '../utils/jwt.js';

export function extractToken(req) {
  if (req.cookies && req.cookies[AUTH_COOKIE_NAME]) {
    return req.cookies[AUTH_COOKIE_NAME];
  }
  const header = req.headers.authorization;
  if (header && header.startsWith('Bearer ')) {
    return header.slice(7).trim();
  }
  return null;
}

export async function authenticateToken(token) {
  if (!token) {
    throw new AppError('Authentication required.', 401, 'UNAUTHORIZED');
  }

  let payload;
  try {
    payload = verifyAuthToken(token);
  } catch {
    throw new AppError('Session expired or invalid. Please sign in again.', 401, 'INVALID_TOKEN');
  }

  const user = await User.findById(payload.sub);
  if (!user) {
    throw new AppError('Account not found.', 401, 'UNAUTHORIZED');
  }
  if (!user.is_active) {
    throw new AppError('Your account has been deactivated by an administrator.', 403, 'ACCOUNT_DISABLED');
  }
  if ((user.token_version ?? 0) !== (payload.tv ?? 0)) {
    throw new AppError('Session invalidated. Please sign in again.', 401, 'SESSION_REVOKED');
  }

  return user;
}

export async function requireAuth(req, _res, next) {
  try {
    const token = extractToken(req);
    req.user = await authenticateToken(token);
    next();
  } catch (err) {
    next(err);
  }
}

export function requireRole(...allowedRoles) {
  return (req, _res, next) => {
    if (!req.user) {
      return next(new AppError('Authentication required.', 401, 'UNAUTHORIZED'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new AppError(
          `Access denied. Required role: ${allowedRoles.join(' or ')}.`,
          403,
          'FORBIDDEN'
        )
      );
    }
    next();
  };
}
