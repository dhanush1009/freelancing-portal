import bcrypt from 'bcryptjs';
import express from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { requireAuth } from '../middleware/auth.js';
import { AVAILABILITY_STATUSES, USER_ROLES, User } from '../models/User.js';
import { notifyAllAdmins } from '../services/notificationService.js';
import { AppError, asyncHandler } from '../utils/errors.js';
import {
  AUTH_COOKIE_NAME,
  getAuthCookieOptions,
  parseDeviceInfo,
  signAuthToken,
} from '../utils/jwt.js';

const router = express.Router();

const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 30,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    success: false,
    code: 'RATE_LIMITED',
    message: 'Too many authentication attempts. Please wait a few minutes and try again.',
  },
});

const loginSchema = z.object({
  email: z.string().trim().min(3, 'Please enter a valid work email or username.').max(120),
  password: z.string().min(8, 'Password must be at least 8 characters.'),
  role: z.enum(USER_ROLES).optional(),
});

const resetRequestSchema = z.object({
  email: z.string().trim().min(3, 'Please enter a valid work email or username.').max(120),
});

const profileUpdateSchema = z.object({
  name: z.string().trim().min(2).max(100).optional(),
  specialty: z.string().trim().max(120).optional(),
  bio: z.string().trim().max(500).optional(),
  avatar: z.string().trim().max(500).optional(),
  availability_status: z.enum(AVAILABILITY_STATUSES).optional(),
  currentPassword: z.string().min(8).optional(),
  newPassword: z.string().min(8).optional(),
});

router.post(
  '/login',
  authLimiter,
  asyncHandler(async (req, res) => {
    const parsed = loginSchema.parse(req.body);
    const identifier = parsed.email.toLowerCase();

    const user = await User.findOne({
      $or: [{ email: identifier }, { username: identifier }],
    }).select('+password_hash');
    if (!user) {
      throw new AppError('Invalid credentials.', 401, 'INVALID_CREDENTIALS');
    }

    const passwordMatches = await bcrypt.compare(parsed.password, user.password_hash);
    if (!passwordMatches) {
      throw new AppError('Invalid email or password.', 401, 'INVALID_CREDENTIALS');
    }

    if (!user.is_active) {
      throw new AppError(
        'This account has been deactivated. Contact a NOVA Administrator.',
        403,
        'ACCOUNT_DISABLED'
      );
    }

    if (parsed.role && parsed.role !== user.role) {
      throw new AppError(
        `Role mismatch: this account is authorized as ${user.role}, not ${parsed.role}.`,
        403,
        'ROLE_MISMATCH'
      );
    }

    const signedInAt = new Date();
    const deviceInfo = parseDeviceInfo(req.headers['user-agent']);

    user.last_login_at = signedInAt;
    user.last_login_device = deviceInfo;
    await user.save();

    const token = signAuthToken(user);
    res.cookie(AUTH_COOKIE_NAME, token, getAuthCookieOptions());

    res.json({
      success: true,
      user: user.toJSON(),
      token,
      loginMeta: {
        signedInAt: signedInAt.toISOString(),
        device: deviceInfo,
      },
    });
  })
);

router.post('/logout', (_req, res) => {
  res.clearCookie(AUTH_COOKIE_NAME, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
  });
  res.json({ success: true, message: 'Signed out cleanly.' });
});

router.get(
  '/me',
  requireAuth,
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      user: req.user.toJSON(),
    });
  })
);

router.post(
  '/reset-request',
  authLimiter,
  asyncHandler(async (req, res) => {
    const { email } = resetRequestSchema.parse(req.body);
    const identifier = email.toLowerCase();
    const user = await User.findOne({
      $or: [{ email: identifier }, { username: identifier }],
    });

    if (user && user.is_active) {
      user.reset_requested_at = new Date();
      await user.save();

      await notifyAllAdmins({
        title: 'Password Reset Requested',
        message: `${user.name} (${user.email}, ${user.role}) requested a password reset from the sign-in page.`,
        type: 'SYSTEM',
      });
    }

    res.json({
      success: true,
      message:
        'If an active NOVA account matches that email, an administrator has been notified to reset your credentials.',
    });
  })
);

router.patch(
  '/profile',
  requireAuth,
  asyncHandler(async (req, res) => {
    const data = profileUpdateSchema.parse(req.body);
    const user = await User.findById(req.user._id).select('+password_hash');

    if (data.name !== undefined) user.name = data.name;
    if (data.specialty !== undefined) user.specialty = data.specialty;
    if (data.bio !== undefined) user.bio = data.bio;
    if (data.avatar !== undefined) user.avatar = data.avatar;
    if (data.availability_status !== undefined) {
      user.availability_status = data.availability_status;
    }

    if (data.newPassword) {
      if (!data.currentPassword) {
        throw new AppError(
          'Current password is required to set a new password.',
          400,
          'CURRENT_PASSWORD_REQUIRED'
        );
      }
      const valid = await bcrypt.compare(data.currentPassword, user.password_hash);
      if (!valid) {
        throw new AppError('Current password is incorrect.', 400, 'INVALID_CURRENT_PASSWORD');
      }
      user.password_hash = await bcrypt.hash(data.newPassword, 12);
      user.token_version = (user.token_version ?? 0) + 1;
    }

    await user.save();

    if (data.newPassword) {
      const freshToken = signAuthToken(user);
      res.cookie(AUTH_COOKIE_NAME, freshToken, getAuthCookieOptions());
    }

    res.json({
      success: true,
      user: user.toJSON(),
    });
  })
);

export default router;
