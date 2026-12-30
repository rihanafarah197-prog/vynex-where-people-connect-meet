import { Router } from 'express';
import requireAuth from '../middleware/requireAuth.js';
import {
  listNotifications,
  markAllNotificationsRead,
  markNotificationRead
} from '../controllers/notification.controller.js';

const router = Router();
router.use(requireAuth);

const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);

router.get('/', wrap(listNotifications));
router.patch('/read-all', wrap(markAllNotificationsRead));
router.patch('/:id/read', wrap(markNotificationRead));

export default router;
