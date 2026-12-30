import { Router } from 'express';
import { rateLimit } from 'express-rate-limit';
import {
  login,
  generateTempPassword,
  forgotPassword,
  changePassword,
  me
} from '../controllers/auth.controller.js';
import requireAuth from '../middleware/requireAuth.js';

const router = Router();
const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);

const tempPasswordLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 5,
  standardHeaders: true,
  legacyHeaders: false,
  message: { message: 'Too many requests. Please wait 15 minutes and try again.' }
});

router.post('/login', wrap(login));
router.post('/generate-temp-password', tempPasswordLimiter, wrap(generateTempPassword));
router.post('/forgot-password', tempPasswordLimiter, wrap(forgotPassword));
router.post('/change-password', requireAuth, wrap(changePassword));
router.get('/me', requireAuth, wrap(me));

export default router;
