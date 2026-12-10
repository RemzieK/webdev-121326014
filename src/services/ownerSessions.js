import { NotFound, NotAllowed, Conflict, getDeadlineDate } from './registrations.js';
import { Validation } from './sessions.js';
import { suggestDescription } from './description.js';
import { findClubById, insertEvent, findEventById, updateEvent, setEventPublished } from '../data/events.js';
import { countRegistrationsForEvent } from '../data/registrations.js';

export async function createSession(user, fields, now = new Date(), { describe = suggestDescription } = {}) {
  if (!user || user.role !== 'club_owner') {
    throw new NotAllowed('Only club owners can create sessions');
  }

  const club = await findClubById(fields?.club_id);
  if (!club) {
    throw new NotFound('Club not found');
  }

  if (club.owner_id !== user.id) {
    throw new NotAllowed('Not owner of this club');
  }

  if (!fields?.name || typeof fields.name !== 'string' || !fields.name.trim()) {
    throw new Validation('Invalid name');
  }

  const dateStr = fields?.date;
  if (!dateStr || typeof dateStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) {
    throw new Validation('Invalid date format');
  }

  const [y, m, d] = dateStr.split('-').map(Number);
  const dateObj = new Date(Date.UTC(y, m - 1, d));
  if (isNaN(dateObj.getTime()) || dateObj.getUTCFullYear() !== y || dateObj.getUTCMonth() !== m - 1 || dateObj.getUTCDate() !== d) {
    throw new Validation('Invalid real date');
  }

  const nowUtcDateStr = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString().split('T')[0];
  if (dateStr < nowUtcDateStr) {
    throw new Validation('Date cannot be in the past');
  }

  const weekday = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long' }).format(dateObj);
  if (fields?.day !== weekday) {
    throw new Validation('Day does not match date weekday');
  }

  const timeStr = fields?.time;
  if (!timeStr || typeof timeStr !== 'string' || !/^([01]\d|2[0-3]):([0-5]\d)$/.test(timeStr)) {
    throw new Validation('Invalid time format');
  }

  const roomStr = fields?.room;
  if (!roomStr || typeof roomStr !== 'string' || !roomStr.trim()) {
    throw new Validation('Invalid room');
  }

  const capacityNum = Number(fields?.capacity);
  if (!Number.isInteger(capacityNum) || capacityNum < 1) {
    throw new Validation('Invalid capacity');
  }

  let descriptionToStore = fields.description;
  let suggestion = null;

  if (!descriptionToStore || (typeof descriptionToStore === 'string' && !descriptionToStore.trim())) {
    descriptionToStore = null;
    suggestion = await describe({
      name: fields.name,
      category: club.name,
      date: fields.date,
      location: fields.room,
      notes: ''
    });
  }

  const eventId = await insertEvent({
    club_id: club.id,
    name: fields.name.trim(),
    date: fields.date,
    day: fields.day,
    time: fields.time,
    room: fields.room.trim(),
    capacity: capacityNum,
    is_published: fields.is_published !== undefined ? fields.is_published : 1,
    description: descriptionToStore
  });

  return {
    event: await findEventById(eventId),
    suggestion
  };
}

export async function updateSession(user, eventId, fields, now = new Date()) {
  if (!user || user.role !== 'club_owner') {
    throw new NotAllowed('Only club owners can update sessions');
  }

  const event = await findEventById(eventId);
  if (!event) {
    throw new NotFound('Event not found');
  }

  const club = await findClubById(event.club_id);
  if (!club || club.owner_id !== user.id) {
    throw new NotAllowed('Not owner of this event club');
  }

  const deadline = getDeadlineDate(event.date);
  if (new Date(now) > new Date(deadline)) {
    throw new Conflict('Cannot edit session after registration deadline');
  }

  if (fields?.name !== undefined) {
    if (typeof fields.name !== 'string' || !fields.name.trim()) {
      throw new Validation('Invalid name');
    }
  }

  let dateObj = null;
  if (fields?.date !== undefined) {
    if (typeof fields.date !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(fields.date)) {
      throw new Validation('Invalid date format');
    }
    const [y, m, d] = fields.date.split('-').map(Number);
    dateObj = new Date(Date.UTC(y, m - 1, d));
    if (isNaN(dateObj.getTime()) || dateObj.getUTCFullYear() !== y || dateObj.getUTCMonth() !== m - 1 || dateObj.getUTCDate() !== d) {
      throw new Validation('Invalid real date');
    }
    const nowUtcDateStr = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())).toISOString().split('T')[0];
    if (fields.date < nowUtcDateStr) {
      throw new Validation('Date cannot be in the past');
    }
    if (fields.day !== undefined) {
      const weekday = new Intl.DateTimeFormat('en-US', { timeZone: 'UTC', weekday: 'long' }).format(dateObj);
      if (fields.day !== weekday) {
        throw new Validation('Day does not match date weekday');
      }
    }
  }

  if (fields?.time !== undefined) {
    if (typeof fields.time !== 'string' || !/^([01]\d|2[0-3]):([0-5]\d)$/.test(fields.time)) {
      throw new Validation('Invalid time format');
    }
  }

  if (fields?.room !== undefined) {
    if (typeof fields.room !== 'string' || !fields.room.trim()) {
      throw new Validation('Invalid room');
    }
  }

  if (fields?.capacity !== undefined) {
    const capNum = Number(fields.capacity);
    if (!Number.isInteger(capNum) || capNum < 1) {
      throw new Validation('Invalid capacity');
    }
    const regCount = await countRegistrationsForEvent(eventId);
    if (capNum < regCount) {
      throw new Validation('Capacity cannot be below current number of registrations');
    }
  }

  const updateFields = {};
  for (const key of ['name', 'date', 'day', 'time', 'room', 'capacity', 'description']) {
    if (fields?.[key] !== undefined) {
      updateFields[key] = typeof fields[key] === 'string' ? fields[key].trim() : fields[key];
    }
  }

  await updateEvent(eventId, updateFields);
  return await findEventById(eventId);
}

export async function cancelSession(user, eventId) {
  if (!user || user.role !== 'club_owner') {
    throw new NotAllowed('Only club owners can cancel sessions');
  }

  const event = await findEventById(eventId);
  if (!event) {
    throw new NotFound('Event not found');
  }

  const club = await findClubById(event.club_id);
  if (!club || club.owner_id !== user.id) {
    throw new NotAllowed('Not owner of this event club');
  }

  await setEventPublished(eventId, 0);
}
