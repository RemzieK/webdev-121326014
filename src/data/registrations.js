import db from './db.js';

export function beginImmediate() {
  db.exec('BEGIN IMMEDIATE');
}

export function commit() {
  db.exec('COMMIT');
}

export function rollback() {
  db.exec('ROLLBACK');
}

export function findRegistrationById(id) {
  const stmt = db.prepare('SELECT * FROM registrations WHERE id = ?');
  return stmt.get(id);
}

export function findRegistrationByUserAndEvent(userId, eventId) {
  const stmt = db.prepare('SELECT * FROM registrations WHERE user_id = ? AND event_id = ?');
  return stmt.get(userId, eventId);
}

export function countRegistrationsForEvent(eventId) {
  const stmt = db.prepare('SELECT COUNT(*) AS count FROM registrations WHERE event_id = ?');
  const result = stmt.get(eventId);
  return result ? result.count : 0;
}

export function deleteRegistrationById(id) {
  const stmt = db.prepare('DELETE FROM registrations WHERE id = ?');
  const result = stmt.run(id);
  return result.changes > 0;
}

export function insertRegistration(userId, eventId, registeredAt) {
  const stmt = db.prepare('INSERT INTO registrations (user_id, event_id, registered_at) VALUES (?, ?, ?)');
  const result = stmt.run(userId, eventId, registeredAt);
  return result.lastInsertRowid;
}

export function findRegistrationsByUserWithEventData(userId) {
  const stmt = db.prepare(`
    SELECT 
      registrations.id AS registration_id,
      registrations.registered_at,
      events.id AS event_id,
      events.name,
      events.date,
      events.time,
      events.room,
      clubs.name AS club_name
    FROM registrations
    JOIN events ON registrations.event_id = events.id
    JOIN clubs ON events.club_id = clubs.id
    WHERE registrations.user_id = ?
    ORDER BY events.date ASC, events.time ASC
  `);
  return stmt.all(userId);
}

export function findRegistrationsByEventWithUser(eventId) {
  const stmt = db.prepare(`
    SELECT 
      registrations.id,
      registrations.user_id,
      registrations.event_id,
      registrations.registered_at,
      users.email,
      users.study_level
    FROM registrations
    JOIN users ON registrations.user_id = users.id
    WHERE registrations.event_id = ?
    ORDER BY registrations.registered_at ASC
  `);
  return stmt.all(eventId);
}
