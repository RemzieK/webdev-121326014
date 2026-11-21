import { verifySessionToken } from '../services/auth.js';
import { findUserById } from '../data/users.js';

export function sessionMiddleware(req, res, next) {
  try {
    const token = req.cookies?.session;
    if (!token) {
      req.user = null;
      return next();
    }
    const userId = verifySessionToken(token);
    if (!userId) {
      req.user = null;
      return next();
    }
    const user = findUserById(userId);
    req.user = user || null;
    next();
  } catch (err) {
    req.user = null;
    next();
  }
}
