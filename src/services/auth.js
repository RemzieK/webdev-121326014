import crypto from 'node:crypto';
import { findUserByEmail, findUserByGoogleId, updateUserGoogleId, createGoogleUser, findUserById } from '../data/users.js';
import { Validation } from './sessions.js';

function getSessionSecret() {
  const secret = process.env.SESSION_SECRET;
  if (!secret) {
    throw new Error('SESSION_SECRET is not set');
  }
  return secret;
}

export function verifyPassword(password, storedHash) {
  if (typeof storedHash !== 'string' || !storedHash.includes(':')) {
    return false;
  }
  const [salt, keyHex] = storedHash.split(':');
  const keyBuffer = Buffer.from(keyHex, 'hex');
  const derivedKey = crypto.scryptSync(password, salt, 64);
  if (keyBuffer.length !== derivedKey.length) {
    return false;
  }
  return crypto.timingSafeEqual(keyBuffer, derivedKey);
}

export async function authenticateUser(email, password) {
  const user = await findUserByEmail(email);
  if (!user) {
    return { success: false, message: 'Invalid email or password.' };
  }

  const isValid = verifyPassword(password, user.password_hash);
  if (!isValid) {
    return { success: false, message: 'Invalid email or password.' };
  }

  return { success: true, user };
}

export async function signInWithGoogle(profile) {
  const { sub, email, email_verified } = profile;

  // 1. Find by google_id first
  const existingByGoogle = await findUserByGoogleId(sub);
  if (existingByGoogle) {
    return {
      id: existingByGoogle.id,
      email: existingByGoogle.email,
      role: existingByGoogle.role,
      study_level: existingByGoogle.study_level
    };
  }

  // 2. Find existing account by email
  const existingByEmail = await findUserByEmail(email);
  if (existingByEmail) {
    if (email_verified !== true) {
      throw new Validation('Email not verified');
    }
    await updateUserGoogleId(existingByEmail.id, sub);
    return {
      id: existingByEmail.id,
      email: existingByEmail.email,
      role: existingByEmail.role,
      study_level: existingByEmail.study_level
    };
  }

  // 3. No account exists
  if (email_verified !== true) {
    throw new Validation('Email not verified');
  }

  const newId = await createGoogleUser({
    email,
    googleId: sub,
    role: 'student',
    studyLevel: null
  });

  const newUser = await findUserById(newId);
  return {
    id: newUser.id,
    email: newUser.email,
    role: newUser.role,
    study_level: newUser.study_level
  };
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
