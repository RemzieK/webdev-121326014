import pool from './db.js';

export async function findRegistrationById(id) {
  const res = await pool.query('SELECT * FROM registrations WHERE id = $1', [id]);
  return res.rows[0] || null;
}

export async function findRegistrationByUserAndEvent(userId, eventId) {
  const res = await pool.query('SELECT * FROM registrations WHERE user_id = $1 AND event_id = $2', [userId, eventId]);
  return res.rows[0] || null;
}

export async function countRegistrationsForEvent(eventId) {
  const res = await pool.query('SELECT CAST(COUNT(*) AS INTEGER) AS count FROM registrations WHERE event_id = $1', [eventId]);
  return res.rows[0] ? res.rows[0].count : 0;
}

export async function deleteRegistrationById(id) {
  const res = await pool.query('DELETE FROM registrations WHERE id = $1', [id]);
  return res.rowCount > 0;
}

export async function insertRegistration(userId, eventId, registeredAt) {
  const res = await pool.query(
    'INSERT INTO registrations (user_id, event_id, registered_at) VALUES ($1, $2, $3) RETURNING id',
    [userId, eventId, registeredAt]
  );
  return res.rows[0].id;
}

export async function findRegistrationsByUserWithEventData(userId) {
  const query = `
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
    WHERE registrations.user_id = $1
    ORDER BY events.date ASC, events.time ASC
  `;
  const res = await pool.query(query, [userId]);
  return res.rows.map(row => ({
    ...row,
    registered_at: row.registered_at ? new Date(row.registered_at).toISOString() : row.registered_at
  }));
}

export async function findRegistrationsByEventWithUser(eventId) {
  const query = `
    SELECT 
      registrations.id,
      registrations.user_id,
      registrations.event_id,
      registrations.registered_at,
      users.email,
      users.study_level
    FROM registrations
    JOIN users ON registrations.user_id = users.id
    WHERE registrations.event_id = $1
    ORDER BY registrations.registered_at ASC
  `;
  const res = await pool.query(query, [eventId]);
  return res.rows.map(row => ({
    ...row,
    registered_at: row.registered_at ? new Date(row.registered_at).toISOString() : row.registered_at
  }));
}

export async function insertRegistrationIfFree(userId, eventId, registeredAt) {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');

    const eventRes = await client.query('SELECT capacity FROM events WHERE id = $1 FOR UPDATE', [eventId]);
    const event = eventRes.rows[0];
    if (!event) {
      await client.query('ROLLBACK');
      return { outcome: 'not_found' };
    }

    const dupRes = await client.query(
      'SELECT id FROM registrations WHERE user_id = $1 AND event_id = $2',
      [userId, eventId]
    );
    if (dupRes.rows.length > 0) {
      await client.query('ROLLBACK');
      return { outcome: 'duplicate' };
    }

    const countRes = await client.query(
      'SELECT CAST(COUNT(*) AS INTEGER) AS count FROM registrations WHERE event_id = $1',
      [eventId]
    );
    const currentCount = countRes.rows[0].count;
    if (currentCount >= event.capacity) {
      await client.query('ROLLBACK');
      return { outcome: 'full' };
    }

    const insRes = await client.query(
      'INSERT INTO registrations (user_id, event_id, registered_at) VALUES ($1, $2, $3) RETURNING id',
      [userId, eventId, registeredAt]
    );
    const newId = insRes.rows[0].id;

    await client.query('COMMIT');
    return { id: newId };
  } catch (err) {
    await client.query('ROLLBACK');
    throw err;
  } finally {
    client.release();
  }
}
