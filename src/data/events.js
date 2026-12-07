import db from './db.js';

export function findUpcomingEvents(fromDate) {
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
      COALESCE(r.registration_count, 0) AS registration_count
    FROM events
    JOIN clubs ON events.club_id = clubs.id
    LEFT JOIN (
      SELECT event_id, COUNT(*) AS registration_count
      FROM registrations
      GROUP BY event_id
    ) r ON events.id = r.event_id
    WHERE events.is_published = 1 AND events.date >= ?
    ORDER BY events.date ASC, events.time ASC
  `);
  return stmt.all(fromDate);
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
