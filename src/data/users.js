import pool from './db.js';

export async function findUserByEmail(email) {
  const res = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
  return res.rows[0] || null;
}

export async function getUserByEmail(email) {
  const res = await pool.query('SELECT * FROM users WHERE email = $1', [email]);
  return res.rows[0] || null;
}

export async function findUserById(id) {
  const res = await pool.query('SELECT id, email, role, study_level FROM users WHERE id = $1', [id]);
  return res.rows[0] || null;
}

export async function findUserByGoogleId(googleId) {
  const res = await pool.query('SELECT id, email, role, study_level, google_id FROM users WHERE google_id = $1', [googleId]);
  return res.rows[0] || null;
}

export async function updateUserGoogleId(userId, googleId) {
  const res = await pool.query('UPDATE users SET google_id = $1 WHERE id = $2', [googleId, userId]);
  return res.rowCount > 0;
}

export async function createGoogleUser({ email, googleId, role = 'student', studyLevel = null }) {
  const res = await pool.query(
    'INSERT INTO users (email, password_hash, role, study_level, google_id) VALUES ($1, $2, $3, $4, $5) RETURNING id',
    [email, '!google', role, studyLevel, googleId]
  );
  return res.rows[0].id;
}
