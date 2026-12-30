import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import { extractEmailDomain } from '../models/Organization.js';

// Endpoints allowed while a user is required to change their temporary password
const ALLOWED_PATH_PATTERNS = [
  /^\/api\/auth\/me(\?.*)?$/,
  /^\/api\/auth\/change-password(\?.*)?$/
];

export default async function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return res.status(401).json({ message: 'Authentication required.' });

  let payload;
  try {
    payload = jwt.verify(token, process.env.JWT_SECRET);
  } catch {
    return res.status(401).json({ message: 'Session expired. Please sign in again.' });
  }

  try {
    const user = await User.findById(payload.sub)
      .select('role isActive email organizationId organizationDomain mustChangePassword tempPasswordExpires tempPasswordLocked')
      .lean();
    if (!user || !user.isActive) {
      return res.status(401).json({ message: 'This account is no longer active.' });
    }

    const path = req.originalUrl || '';
    const isPasswordChangeAllowedPath = ALLOWED_PATH_PATTERNS.some((rx) => rx.test(path));

    // Check 24-hour expiry if temporary password has not been replaced yet
    if (
      user.mustChangePassword &&
      user.tempPasswordExpires &&
      Date.now() > new Date(user.tempPasswordExpires).getTime()
    ) {
      await User.findByIdAndUpdate(user._id, { $set: { tempPasswordLocked: true } });
      return res.status(403).json({
        code: 'TEMP_PASSWORD_EXPIRED',
        message:
          'Your temporary password expired after 24 hours. Please contact administration to unlock your account.'
      });
    }

    if (user.tempPasswordLocked && !isPasswordChangeAllowedPath) {
      return res.status(403).json({
        code: 'TEMP_PASSWORD_EXPIRED',
        message:
          'Your temporary password expired after 24 hours. Please contact administration to unlock your account.'
      });
    }

    // Strict backend enforcement: block ALL application APIs until permanent password is set
    if (user.mustChangePassword && !isPasswordChangeAllowedPath) {
      return res.status(403).json({
        code: 'PASSWORD_CHANGE_REQUIRED',
        message:
          'You must change your temporary password to a permanent password before accessing the application.'
      });
    }

    req.auth = {
      sub: payload.sub,
      role: user.role,
      organizationId: user.organizationId ? String(user.organizationId) : null,
      organizationDomain: user.organizationDomain || extractEmailDomain(user.email),
      mustChangePassword: Boolean(user.mustChangePassword),
      tempPasswordLocked: Boolean(user.tempPasswordLocked)
    };
    next();
  } catch (err) {
    next(err);
  }
}
