import jwt from 'jsonwebtoken';
import { User } from '../models/User.js';

export function getJwtSecret() {
  const secret = process.env.JWT_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === 'production') {
      throw new Error('JWT_SECRET environment variable must be configured in production');
    }
    return 'tyreflow_dev_secret';
  }
  return secret;
}

/**
 * Express middleware verifying JWT token and attaching req.user.
 */
export async function requireAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;
    if (!token) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    const payload = jwt.verify(token, getJwtSecret());
    const user = await User.findById(payload.sub).lean();
    if (!user || !user.active || !user.company) {
      return res.status(401).json({ error: 'Account is inactive, missing company, or not found' });
    }
    req.user = user;
    req.companyId = user.company;
    next();
  } catch (err) {
    return res.status(401).json({ error: 'Invalid or expired session token' });
  }
}

/**
 * Check a specific boolean permission on req.user (Owner always allowed).
 * @param {string} permKey
 */
export function requirePermission(permKey) {
  return (req, res, next) => {
    if (!req.user) {
      return res.status(401).json({ error: 'Authentication required' });
    }
    if (req.user.role === 'Owner' || req.user.permissions?.[permKey]) {
      return next();
    }
    return res.status(403).json({
      error: `Permission denied: requires '${permKey}' access`,
    });
  };
}

/**
 * Helper to check permission in controllers (e.g. stripping sensitive cost fields).
 */
export function hasPermission(user, permKey) {
  if (!user) return false;
  if (user.role === 'Owner') return true;
  return Boolean(user.permissions?.[permKey]);
}
