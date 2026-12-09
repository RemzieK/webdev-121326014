import db from './db.js';
import { countRegistrationsForEvent } from './registrations.js';

export { countRegistrationsForEvent };

export function findUpcomingEvents(fromDate, userId = null) {
  const stmt = db.prepare(`
    SELECT 
      events.id,
      events.club_id,
      events.name,
      events.date,
      events.day,
      events.time,
      events.room,
      events.capacity,
      events.is_published,
      events.description,
      clubs.name AS club_name,
      COALESCE(r.registration_count, 0) AS registration_count,
      my_reg.id AS my_registration_id
    FROM events
    JOIN clubs ON events.club_id = clubs.id
    LEFT JOIN (
      SELECT event_id, COUNT(*) AS registration_count
      FROM registrations
      GROUP BY event_id
    ) r ON events.id = r.event_id
    LEFT JOIN registrations my_reg ON events.id = my_reg.event_id AND my_reg.user_id = ?
    WHERE events.is_published = 1 AND events.date >= ?
    ORDER BY events.date ASC, events.time ASC
  `);
  return stmt.all(userId, fromDate);
}

export function findEventById(id) {
  const stmt = db.prepare(`
    SELECT 
      events.id,
      events.club_id,
      events.name,
      events.date,
      events.day,
      events.time,
      events.room,
      events.capacity,
      events.is_published,
      events.description,
      clubs.name AS club_name
    FROM events
    JOIN clubs ON events.club_id = clubs.id
    WHERE events.id = ?
  `);
  return stmt.get(id);
}

export function findEventsForWeek(mondayStr, sundayStr, userId = null) {
  const stmt = db.prepare(`
    SELECT 
      events.id,
      events.club_id,
      events.name,
      events.date,
      events.day,
      events.time,
      events.room,
      events.capacity,
      events.is_published,
      events.description,
      clubs.name AS club_name,
      COALESCE(r.registration_count, 0) AS registration_count,
      my_reg.id AS my_registration_id
    FROM events
    JOIN clubs ON events.club_id = clubs.id
    LEFT JOIN (
      SELECT event_id, COUNT(*) AS registration_count
      FROM registrations
      GROUP BY event_id
    ) r ON events.id = r.event_id
    LEFT JOIN registrations my_reg ON events.id = my_reg.event_id AND my_reg.user_id = ?
    WHERE events.is_published = 1 AND events.date >= ? AND events.date <= ?
    ORDER BY events.date ASC, events.time ASC
  `);
  return stmt.all(userId, mondayStr, sundayStr);
}

export function findEventsByClubOwner(ownerId) {
  const stmt = db.prepare(`
    SELECT 
      events.id,
      events.club_id,
      events.name,
      events.date,
      events.day,
      events.time,
      events.room,
      events.capacity,
      events.is_published,
      events.description,
      clubs.name AS club_name
    FROM events
    JOIN clubs ON events.club_id = clubs.id
    WHERE clubs.owner_id = ?
    ORDER BY events.date ASC, events.time ASC
  `);
  return stmt.all(ownerId);
}

export function findClubById(clubId) {
  const stmt = db.prepare('SELECT id, name, owner_id FROM clubs WHERE id = ?');
  return stmt.get(clubId);
}

export function insertEvent({ club_id, name, date, day, time, room, capacity, is_published = 1, description = null }) {
  const stmt = db.prepare(`
    INSERT INTO events (club_id, name, date, day, time, room, capacity, is_published, description)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  const result = stmt.run(club_id, name, date, day, time, room, capacity, is_published, description);
  return result.lastInsertRowid;
}

export function updateEvent(eventId, fields) {
  const allowed = ['name', 'date', 'day', 'time', 'room', 'capacity', 'description'];
  const sets = [];
  const values = [];

  for (const key of allowed) {
    if (fields[key] !== undefined) {
      sets.push(`${key} = ?`);
      values.push(fields[key]);
    }
  }

  if (sets.length === 0) {
    return false;
  }

  values.push(eventId);
  const sql = `UPDATE events SET ${sets.join(', ')} WHERE id = ?`;
  const stmt = db.prepare(sql);
  const result = stmt.run(...values);
  return result.changes > 0;
}

export function setEventPublished(eventId, isPublished) {
  const stmt = db.prepare('UPDATE events SET is_published = ? WHERE id = ?');
  const result = stmt.run(isPublished, eventId);
  return result.changes > 0;
}
