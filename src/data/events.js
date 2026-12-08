import db from './db.js';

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
      clubs.name AS club_name
    FROM events
    JOIN clubs ON events.club_id = clubs.id
    WHERE clubs.owner_id = ?
    ORDER BY events.date ASC, events.time ASC
  `);
  return stmt.all(ownerId);
}
