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
