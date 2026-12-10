import { verifySessionToken } from '../services/auth.js';
import { findUserById } from '../data/users.js';

export async function sessionMiddleware(req, res, next) {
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
    const user = await findUserById(userId);
    req.user = user || null;
    next();
  } catch (err) {
    req.user = null;
    next();
  }
}
