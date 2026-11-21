import db from './db.js';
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

export function seedDatabase() {
  const userCount = db.prepare('SELECT COUNT(*) as count FROM users').get().count;
  if (userCount > 0) {
    return; // Already seeded
  }

  const studentHash = hashPassword('student123');
  const ownerHash = hashPassword('owner123');

  // Insert users
  const insertUser = db.prepare('INSERT INTO users (email, password_hash, role, study_level) VALUES (?, ?, ?, ?)');
  const studentResult = insertUser.run('student@uni.edu', studentHash, 'student', 'Undergraduate');
  const studentId = studentResult.lastInsertRowid;

  const ownerResult = insertUser.run('owner@uni.edu', ownerHash, 'club_owner', null);
  const ownerId = ownerResult.lastInsertRowid;

  // Insert clubs
  const insertClub = db.prepare('INSERT INTO clubs (name, owner_id) VALUES (?, ?)');
  const club1Result = insertClub.run('Coding Club', ownerId);
  const club1Id = club1Result.lastInsertRowid;

  const club2Result = insertClub.run('Chess Club', ownerId);
  const club2Id = club2Result.lastInsertRowid;

  // Insert 3 events in Monday-after-next week
  const dates = getMondayAfterNextDates();
  const insertEvent = db.prepare('INSERT INTO events (club_id, name, date, day, time, room, capacity, is_published) VALUES (?, ?, ?, ?, ?, ?, ?, ?)');

  insertEvent.run(club1Id, 'Intro to Node.js', dates[0], 'Monday', '14:00', 'Room 101', 30, 1);
  insertEvent.run(club2Id, 'Open Chess Tournament', dates[1], 'Tuesday', '16:00', 'Room 202', 20, 1);
  insertEvent.run(club1Id, 'Advanced Express', dates[2], 'Wednesday', '15:00', 'Room 101', 25, 1);
}
