import pool from './db.js';
import crypto from 'node:crypto';

function hashPassword(password) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derivedKey = crypto.scryptSync(password, salt, 64);
  return `${salt}:${derivedKey.toString('hex')}`;
}

function getMondayAfterNextDates() {
  const now = new Date();
  const day = now.getDay();
  const daysUntilNextMonday = (1 + 7 - day) % 7 || 7;
  const mondayAfterNext = new Date(now);
  mondayAfterNext.setDate(now.getDate() + daysUntilNextMonday + 7);

  const dates = [];
  for (let i = 0; i < 3; i++) {
    const d = new Date(mondayAfterNext);
    d.setDate(mondayAfterNext.getDate() + i);
    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    dates.push(`${yyyy}-${mm}-${dd}`);
  }
  return dates;
}

export async function seedDatabase() {
  const countRes = await pool.query('SELECT COUNT(*) as count FROM users');
  const userCount = parseInt(countRes.rows[0].count, 10);
  if (userCount > 0) {
    return; // Already seeded
  }

  const studentHash = hashPassword('student123');
  const ownerHash = hashPassword('owner123');

  // Insert users
  const studentRes = await pool.query(
    'INSERT INTO users (email, password_hash, role, study_level) VALUES ($1, $2, $3, $4) RETURNING id',
    ['student@uni.edu', studentHash, 'student', 'Undergraduate']
  );
  const studentId = studentRes.rows[0].id;

  const ownerRes = await pool.query(
    'INSERT INTO users (email, password_hash, role, study_level) VALUES ($1, $2, $3, $4) RETURNING id',
    ['owner@uni.edu', ownerHash, 'club_owner', null]
  );
  const ownerId = ownerRes.rows[0].id;

  // Insert clubs
  const club1Res = await pool.query(
    'INSERT INTO clubs (name, owner_id) VALUES ($1, $2) RETURNING id',
    ['Coding Club', ownerId]
  );
  const club1Id = club1Res.rows[0].id;

  const club2Res = await pool.query(
    'INSERT INTO clubs (name, owner_id) VALUES ($1, $2) RETURNING id',
    ['Chess Club', ownerId]
  );
  const club2Id = club2Res.rows[0].id;

  // Insert 3 events in Monday-after-next week
  const dates = getMondayAfterNextDates();
  const insertEventQuery = `
    INSERT INTO events (club_id, name, date, day, time, room, capacity, is_published)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
  `;

  await pool.query(insertEventQuery, [club1Id, 'Intro to Node.js', dates[0], 'Monday', '14:00', 'Room 101', 30, 1]);
  await pool.query(insertEventQuery, [club2Id, 'Open Chess Tournament', dates[1], 'Tuesday', '16:00', 'Room 202', 20, 1]);
  await pool.query(insertEventQuery, [club1Id, 'Advanced Express', dates[2], 'Wednesday', '15:00', 'Room 101', 25, 1]);
}
