import express from 'express';
import { requireAuth } from '../middleware/auth.js';
import { Notification } from '../models/Notification.js';
import { AppError, asyncHandler } from '../utils/errors.js';

const router = express.Router();
router.use(requireAuth);

router.get(
  '/',
  asyncHandler(async (req, res) => {
    const [notifications, unreadCount] = await Promise.all([
      Notification.find({ user_id: req.user._id })
        .sort({ created_at: -1 })
        .limit(50),
      Notification.countDocuments({ user_id: req.user._id, is_read: false }),
    ]);

    res.json({
      success: true,
      notifications: notifications.map((n) => n.toJSON()),
      unreadCount,
    });
  })
);

router.patch(
  '/:id/read',
  asyncHandler(async (req, res) => {
    const notif = await Notification.findOneAndUpdate(
      { _id: req.params.id, user_id: req.user._id },
      { $set: { is_read: true } },
      { new: true }
    );
    if (!notif) {
      throw new AppError('Notification not found.', 404, 'NOT_FOUND');
    }
    res.json({ success: true, notification: notif.toJSON() });
  })
);

router.post(
  '/read-all',
  asyncHandler(async (req, res) => {
    await Notification.updateMany(
      { user_id: req.user._id, is_read: false },
      { $set: { is_read: true } }
    );
    res.json({ success: true });
  })
);

export default router;
