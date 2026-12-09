import db from './db.js';

export function findUserByEmail(email) {
  const stmt = db.prepare('SELECT * FROM users WHERE email = ?');
  return stmt.get(email);
}

export function getUserByEmail(email) {
  const stmt = db.prepare('SELECT * FROM users WHERE email = ?');
  return stmt.get(email);
}

export function findUserById(id) {
  const stmt = db.prepare('SELECT id, email, role, study_level FROM users WHERE id = ?');
  return stmt.get(id);
}

export function findUserByGoogleId(googleId) {
  const stmt = db.prepare('SELECT id, email, role, study_level, google_id FROM users WHERE google_id = ?');
  return stmt.get(googleId);
}

export function updateUserGoogleId(userId, googleId) {
  const stmt = db.prepare('UPDATE users SET google_id = ? WHERE id = ?');
  return stmt.run(googleId, userId);
}

export function createGoogleUser({ email, googleId, role = 'student', studyLevel = null }) {
  const stmt = db.prepare('INSERT INTO users (email, password_hash, role, study_level, google_id) VALUES (?, ?, ?, ?, ?)');
  const result = stmt.run(email, '!google', role, studyLevel, googleId);
  return result.lastInsertRowid;
}
