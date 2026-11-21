import crypto from 'node:crypto';
import { findUserByEmail } from '../data/users.js';

function getSessionSecret() {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    throw new Error('SESSION_SECRET is not set');
  }
  return secret;
}

export function verifyPassword(password, storedHash) {
  const [salt, keyHex] = storedHash.split(':');
  const keyBuffer = Buffer.from(keyHex, 'hex');
  const derivedKey = crypto.scryptSync(password, salt, 64);
  if (keyBuffer.length !== derivedKey.length) {
    return false;
  }
  return crypto.timingSafeEqual(keyBuffer, derivedKey);
}

export async function authenticateUser(email, password) {
  const user = findUserByEmail(email);
  if (!user) {
    return { success: false, message: 'Invalid email or password.' };
  }

  const isValid = verifyPassword(password, user.password_hash);
  if (!isValid) {
    return { success: false, message: 'Invalid email or password.' };
  }

  return { success: true, user };
}

export function createSessionToken(userId) {
  const secret = getSessionSecret();
  const payload = JSON.stringify({
    userId,
    expires: Date.now() + 7 * 24 * 60 * 60 * 1000
  });
  const signature = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return Buffer.from(JSON.stringify({ payload, signature })).toString('base64');
}

export function verifySessionToken(token) {
  try {
    const secret = getSessionSecret();
    const decoded = JSON.parse(Buffer.from(token, 'base64').toString('utf8'));
    const { payload, signature } = decoded;
    
    const expectedSignature = crypto.createHmac('sha256', secret).update(payload).digest('hex');
    const sigBuffer = Buffer.from(signature, 'hex');
    const expSigBuffer = Buffer.from(expectedSignature, 'hex');
    
    if (sigBuffer.length !== expSigBuffer.length || !crypto.timingSafeEqual(sigBuffer, expSigBuffer)) {
      return null;
    }

    const data = JSON.parse(payload);
    if (Date.now() > data.expires) {
      return null;
    }

    return data.userId;
  } catch (err) {
    return null;
  }
}
