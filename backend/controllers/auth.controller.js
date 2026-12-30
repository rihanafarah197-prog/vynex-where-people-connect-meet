import crypto from 'node:crypto';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import User from '../models/User.js';
import {
  extractEmailDomain,
  findActiveOrganizationByEmail
} from '../models/Organization.js';
import { sendTemporaryPasswordEmail } from '../utils/sendEmail.js';

const emailPattern = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
// Alphabet excludes look-alike characters (0, O, 1, l, I)
const TEMP_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
const TEMP_LENGTH = 12;
export const TEMP_TTL_MS = 24 * 60 * 60 * 1000; // 24 hours

export function generateTemporaryPassword() {
  let out = '';
  for (let i = 0; i < TEMP_LENGTH; i++) {
    out += TEMP_ALPHABET[crypto.randomInt(0, TEMP_ALPHABET.length)];
  }
  return out;
}

function inferNameFromEmail(email) {
  const local = email.split('@')[0] || 'member';
  const parts = local
    .replace(/[._-]+/g, ' ')
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .map((p) => p.charAt(0).toUpperCase() + p.slice(1));
  return {
    firstName: (parts[0] || 'Employee').slice(0, 80),
    lastName: parts.slice(1).join(' ').slice(0, 80)
  };
}

function signAuthToken(user, mustChangePassword = false) {
  return jwt.sign(
    {
      sub: user.id,
      role: user.role,
      org: user.organizationDomain || extractEmailDomain(user.email),
      mustChangePassword: Boolean(mustChangePassword)
    },
    process.env.JWT_SECRET,
    { expiresIn: process.env.JWT_EXPIRES_IN || '14d' }
  );
}

function serializeUser(user) {
  return {
    id: user.id || String(user._id),
    email: user.email,
    firstName: user.firstName,
    lastName: user.lastName,
    role: user.role,
    organizationDomain: user.organizationDomain || extractEmailDomain(user.email),
    mustChangePassword: Boolean(user.mustChangePassword),
    permanentPasswordSetAt: user.permanentPasswordSetAt || null,
    tempPasswordExpires: user.tempPasswordExpires || null,
    tempPasswordLocked: Boolean(user.tempPasswordLocked)
  };
}

export async function login(req, res) {
  const email = String(req.body.email || '').toLowerCase().trim();
  const password = String(req.body.password || '');
  if (!emailPattern.test(email) || !password) {
    return res.status(400).json({ message: 'Enter a valid organization email and password.' });
  }

  const user = await User.findOne({ email }).select('+passwordHash +tempPasswordHash');
  if (!user || !user.isActive) {
    return res.status(401).json({ message: 'Invalid email or password.' });
  }

  // Enforce 24-hour expiry lock on temporary passwords
  if (user.tempPasswordLocked) {
    return res.status(403).json({
      message:
        'Your temporary password expired after 24 hours and you can no longer log in with it or generate another one. Please contact administration.'
    });
  }

  // Check if an unconsumed temporary password has passed the 24-hour limit
  const hasExpiredTemp =
    Boolean(user.mustChangePassword) &&
    Boolean(user.tempPasswordExpires) &&
    Date.now() > new Date(user.tempPasswordExpires).getTime();

  if (hasExpiredTemp) {
    user.tempPasswordLocked = true;
    await user.save();
    return res.status(403).json({
      message:
        'Your temporary password expired after 24 hours and you can no longer log in with it or generate another one. Please contact administration.'
    });
  }

  // Verify real permanent password
  const matchesReal = user.passwordHash
    ? await bcrypt.compare(password, user.passwordHash)
    : false;

  // Verify unexpired temporary password
  let usedTempPassword = false;
  if (!matchesReal && user.tempPasswordHash && user.tempPasswordExpires) {
    const expired = Date.now() > new Date(user.tempPasswordExpires).getTime();
    const matchesTemp = await bcrypt.compare(password, user.tempPasswordHash);
    if (matchesTemp && expired) {
      user.tempPasswordLocked = true;
      await user.save();
      return res.status(403).json({
        message:
          'Your temporary password expired after 24 hours and you can no longer log in with it or generate another one. Please contact administration.'
      });
    }
    usedTempPassword = matchesTemp && !expired;
  }

  if (!matchesReal && !usedTempPassword) {
    return res.status(401).json({ message: 'Invalid email or password.' });
  }

  // Attach organization domain cleanly (no domain blocklist — Gmail & all valid emails allowed)
  if (!user.organizationDomain) {
    const org = await findActiveOrganizationByEmail(email).catch(() => null);
    if (org) {
      user.organizationId = org._id;
      user.organizationDomain = org.domain;
    } else {
      user.organizationDomain = extractEmailDomain(email);
    }
  }

  if (usedTempPassword) {
    user.mustChangePassword = true;
  }
  user.lastActiveAt = new Date();
  await user.save();

  const mustChangePassword = Boolean(user.mustChangePassword);
  const token = signAuthToken(user, mustChangePassword);

  res.json({
    token,
    mustChangePassword,
    tempPasswordExpires: user.tempPasswordExpires || null,
    user: serializeUser(user)
  });
}

export async function generateTempPassword(req, res) {
  const email = String(req.body.email || '').toLowerCase().trim();
  if (!emailPattern.test(email)) {
    return res.status(400).json({ message: 'Enter a valid email address.' });
  }

  // Optional org lookup (no domain restriction — Gmail and any valid email allowed)
  const org = await findActiveOrganizationByEmail(email).catch(() => null);
  const emailDomain = org?.domain || extractEmailDomain(email);
  let user = await User.findOne({ email }).select('+tempPasswordHash');

  // Step 2: Check existing user state & 24-hour lockout rules
  if (user) {
    if (!user.isActive) {
      return res.status(403).json({
        message: 'Your account is deactivated. Please contact administration.'
      });
    }

    if (user.tempPasswordLocked) {
      return res.status(403).json({
        message:
          'Your temporary password expired after 24 hours and you cannot self-generate another one. Please contact administration.'
      });
    }

    const tempExpired =
      Boolean(user.mustChangePassword) &&
      Boolean(user.tempPasswordExpires) &&
      Date.now() > new Date(user.tempPasswordExpires).getTime();

    if (tempExpired) {
      user.tempPasswordLocked = true;
      await user.save();
      return res.status(403).json({
        message:
          'Your temporary password expired after 24 hours and you cannot self-generate another one. Please contact administration.'
      });
    }

    // Do NOT reset/extend the 24-hour clock if a temp password is already active
    if (
      user.mustChangePassword &&
      user.tempPasswordHash &&
      user.tempPasswordExpires &&
      Date.now() <= new Date(user.tempPasswordExpires).getTime()
    ) {
      return res.status(429).json({
        message:
          'A temporary password was already issued and is valid until it expires (24 hours total). Please check your email or contact administration.'
      });
    }
  } else {
    // First-time onboarding: create the employee account tied to the verified organization
    const { firstName, lastName } = inferNameFromEmail(email);
    const placeholderHash = await bcrypt.hash(crypto.randomBytes(24).toString('hex'), 10);
    user = new User({
      firstName,
      lastName,
      email,
      passwordHash: placeholderHash,
      role: 'member',
      organizationId: org?._id || null,
      organizationDomain: emailDomain,
      isActive: true,
      mustChangePassword: true,
      tempPasswordLocked: false
    });
  }

  const now = new Date();
  const expiresAt = new Date(now.getTime() + TEMP_TTL_MS);
  const tempPassword = generateTemporaryPassword();

  if (org?._id) user.organizationId = org._id;
  user.organizationDomain = emailDomain;
  user.tempPasswordHash = await bcrypt.hash(tempPassword, 10);
  user.tempPasswordIssuedAt = now;
  user.tempPasswordExpires = expiresAt;
  user.tempPasswordLocked = false;
  user.mustChangePassword = true;
  // Never overwrite passwordHash so existing permanent passwords cannot be locked out
  await user.save();

  try {
    await sendTemporaryPasswordEmail(user.email, tempPassword);
  } catch (err) {
    console.error('Temporary password email failed:', err.message);
  }

  res.json({
    message: `A temporary password has been sent to ${email}. It is valid for 24 hours. Sign in with it and set your permanent password on the home page.`,
    organization: org?.name || '',
    expiresAt
  });
}

// Alias for existing /forgot-password route callers
export const forgotPassword = generateTempPassword;

export async function changePassword(req, res) {
  const newPassword = String(req.body.password || req.body.newPassword || '');
  if (newPassword.length < 8) {
    return res.status(400).json({ message: 'Password must be at least 8 characters.' });
  }

  const user = await User.findById(req.auth.sub).select('+passwordHash +tempPasswordHash');
  if (!user || !user.isActive) {
    return res.status(404).json({ message: 'User not found.' });
  }

  user.passwordHash = await bcrypt.hash(newPassword, 12);
  user.tempPasswordHash = null;
  user.tempPasswordIssuedAt = null;
  user.tempPasswordExpires = null;
  user.tempPasswordLocked = false;
  user.mustChangePassword = false;
  user.permanentPasswordSetAt = new Date();
  await user.save();

  const token = signAuthToken(user, false);
  res.json({
    message: 'Your permanent password has been set.',
    token,
    mustChangePassword: false,
    user: serializeUser(user)
  });
}

export async function me(req, res) {
  const user = await User.findById(req.auth.sub)
    .select('email firstName lastName role organizationDomain mustChangePassword permanentPasswordSetAt tempPasswordExpires tempPasswordLocked department jobTitle')
    .lean();
  if (!user) return res.status(404).json({ message: 'User not found.' });
  res.json({ user: serializeUser(user) });
}
