import { findEventById } from '../data/events.js';
import { findUserById } from '../data/users.js';
import {
  beginImmediate,
  commit,
  rollback,
  findRegistrationById,
  findRegistrationByUserAndEvent,
  countRegistrationsForEvent,
  deleteRegistrationById,
  insertRegistration
} from '../data/registrations.js';

export class NotFound extends Error {
  constructor(message) {
    super(message);
    this.name = 'NotFound';
  }
}

export class NotAllowed extends Error {
  constructor(message) {
    super(message);
    this.name = 'NotAllowed';
  }
}

export class Conflict extends Error {
  constructor(message) {
    super(message);
    this.name = 'Conflict';
  }
}

export function getDeadlineDate(eventDateStr) {
  // eventDateStr is YYYY-MM-DD
  const [y, m, d] = eventDateStr.split('-').map(Number);
  const sampleDate = new Date(Date.UTC(y, m - 1, d, 12, 0, 0));
  const weekdayStr = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Sofia',
    weekday: 'short'
  }).format(sampleDate);

  const daysMap = { Mon: 1, Tue: 2, Wed: 3, Thu: 4, Fri: 5, Sat: 6, Sun: 7 };
  const wday = daysMap[weekdayStr] || 1;

  const mondayThisWeek = new Date(sampleDate.getTime() - (wday - 1) * 24 * 60 * 60 * 1000);
  const mondayPriorWeek = new Date(mondayThisWeek.getTime() - 7 * 24 * 60 * 60 * 1000);
  const fridayPriorWeek = new Date(mondayPriorWeek.getTime() + 4 * 24 * 60 * 60 * 1000);

  const fy = fridayPriorWeek.getUTCFullYear();
  const fm = fridayPriorWeek.getUTCMonth() + 1;
  const fd = fridayPriorWeek.getUTCDate();

  let guess = new Date(Date.UTC(fy, fm - 1, fd, 18, 0, 0));
  const dtf = new Intl.DateTimeFormat('en-US', {
    timeZone: 'Europe/Sofia',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    hour12: false
  });

  const parts = dtf.formatToParts(guess);
  const getPart = (type) => parseInt(parts.find(p => p.type === type).value, 10);
  
  const localY = getPart('year');
  const localM = getPart('month');
  const localD = getPart('day');
  const localH = getPart('hour');
  const localMin = getPart('minute');

  const desiredUTC = Date.UTC(fy, fm - 1, fd, 18, 0, 0);
  const actualLocalAsUTC = Date.UTC(localY, localM - 1, localD, localH, localMin, 0);
  const diffMs = desiredUTC - actualLocalAsUTC;

  return new Date(guess.getTime() + diffMs);
}

export function registerForSession(userId, eventId, now = new Date()) {
  const event = findEventById(eventId);
  if (!event) {
    throw new NotFound('Event not found');
  }

  const user = findUserById(userId);
  if (!user || user.role !== 'student') {
    throw new NotAllowed('Only students can register');
  }

  const deadline = getDeadlineDate(event.date);
  if (now > deadline) {
    throw new Conflict('Registration is closed');
  }

  beginImmediate();
  try {
    const existing = findRegistrationByUserAndEvent(userId, eventId);
    if (existing) {
      throw new Conflict('Already registered');
    }

    const count = countRegistrationsForEvent(eventId);
    if (count >= event.capacity) {
      throw new Conflict('Event is full');
    }

    const regId = insertRegistration(userId, eventId, now.toISOString());
    commit();
    return regId;
  } catch (err) {
    rollback();
    throw err;
  }
}

export function cancelRegistration(userId, registrationId, now = new Date()) {
  const reg = findRegistrationById(registrationId);
  if (!reg) {
    throw new NotFound('Registration not found');
  }

  if (reg.user_id !== userId) {
    throw new NotAllowed('Not authorized to cancel this registration');
  }

  const event = findEventById(reg.event_id);
  if (event) {
    const deadline = getDeadlineDate(event.date);
    if (now > deadline) {
      throw new Conflict('Registration is closed');
    }
  }

  deleteRegistrationById(registrationId);
}
