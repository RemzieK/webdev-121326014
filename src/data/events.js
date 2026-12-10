import pool from './db.js';
import { countRegistrationsForEvent } from './registrations.js';

export { countRegistrationsForEvent };

export async function findUpcomingEvents(fromDate, userId = null) {
  const query = `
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
      COALESCE(r.registration_count, 0)::INTEGER AS registration_count,
      my_reg.id AS my_registration_id
    FROM events
    JOIN clubs ON events.club_id = clubs.id
    LEFT JOIN (
      SELECT event_id, CAST(COUNT(*) AS INTEGER) AS registration_count
      FROM registrations
      GROUP BY event_id
    ) r ON events.id = r.event_id
    LEFT JOIN registrations my_reg ON events.id = my_reg.event_id AND my_reg.user_id = $1
    WHERE events.is_published = 1 AND events.date >= $2
    ORDER BY events.date ASC, events.time ASC
  `;
  const res = await pool.query(query, [userId, fromDate]);
  return res.rows;
}

export async function findEventById(id) {
  const query = `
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
    WHERE events.id = $1
  `;
  const res = await pool.query(query, [id]);
  return res.rows[0] || null;
}

export async function findEventsForWeek(mondayStr, sundayStr, userId = null) {
  const query = `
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
      COALESCE(r.registration_count, 0)::INTEGER AS registration_count,
      my_reg.id AS my_registration_id
    FROM events
    JOIN clubs ON events.club_id = clubs.id
    LEFT JOIN (
      SELECT event_id, CAST(COUNT(*) AS INTEGER) AS registration_count
      FROM registrations
      GROUP BY event_id
    ) r ON events.id = r.event_id
    LEFT JOIN registrations my_reg ON events.id = my_reg.event_id AND my_reg.user_id = $1
    WHERE events.is_published = 1 AND events.date >= $2 AND events.date <= $3
    ORDER BY events.date ASC, events.time ASC
  `;
  const res = await pool.query(query, [userId, mondayStr, sundayStr]);
  return res.rows;
}

export async function findEventsByClubOwner(ownerId) {
  const query = `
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
    WHERE clubs.owner_id = $1
    ORDER BY events.date ASC, events.time ASC
  `;
  const res = await pool.query(query, [ownerId]);
  return res.rows;
}

export async function findClubById(clubId) {
  const res = await pool.query('SELECT id, name, owner_id FROM clubs WHERE id = $1', [clubId]);
  return res.rows[0] || null;
}

export async function insertEvent({ club_id, name, date, day, time, room, capacity, is_published = 1, description = null }) {
  const query = `
    INSERT INTO events (club_id, name, date, day, time, room, capacity, is_published, description)
    VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)
    RETURNING id
  `;
  const res = await pool.query(query, [club_id, name, date, day, time, room, capacity, is_published, description]);
  return res.rows[0].id;
}

export async function updateEvent(eventId, fields) {
  const allowed = ['name', 'date', 'day', 'time', 'room', 'capacity', 'description'];
  const sets = [];
  const values = [];
  let idx = 1;

  for (const key of allowed) {
    if (fields[key] !== undefined) {
      sets.push(`${key} = $${idx++}`);
      values.push(fields[key]);
    }
  }

  if (sets.length === 0) {
    return false;
  }

  values.push(eventId);
  const query = `UPDATE events SET ${sets.join(', ')} WHERE id = $${idx}`;
  const res = await pool.query(query, values);
  return res.rowCount > 0;
}

export async function setEventPublished(eventId, isPublished) {
  const res = await pool.query('UPDATE events SET is_published = $1 WHERE id = $2', [isPublished, eventId]);
  return res.rowCount > 0;
}
