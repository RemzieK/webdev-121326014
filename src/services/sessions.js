import { getUserByEmail } from '../data/users.js';
import { findEventById, findEventsForWeek, findEventsByClubOwner } from '../data/events.js';
import { findRegistrationsByUserWithEventData, findRegistrationsByEventWithUser, countRegistrationsForEvent } from '../data/registrations.js';
import { getDeadlineDate, NotFound, NotAllowed } from './registrations.js';

export { NotFound, NotAllowed };

export class Validation extends Error {
  constructor(message) {
    super(message);
    this.name = 'Validation';
  }
}

function getMondayOfWeek(dateObj) {
  const d = new Date(dateObj.getTime());
  const day = d.getUTCDay(); // 0 is Sunday, 1 is Monday, etc.
  const diff = d.getUTCDate() - day + (day === 0 ? -6 : 1);
  const monday = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), diff));
  return monday.toISOString().split('T')[0];
}

export async function resolveCaller(email) {
  if (!email) {
    throw new NotAllowed('No email provided');
  }
  const user = await getUserByEmail(email);
  if (!user) {
    throw new NotAllowed('User not found');
  }
  return {
    id: user.id,
    email: user.email,
    role: user.role,
    study_level: user.study_level
  };
}

export async function listUpcomingSessions(user, week, now = new Date()) {
  let mondayStr = week;
  if (!mondayStr) {
    mondayStr = getMondayOfWeek(now);
  } else {
    if (typeof mondayStr !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(mondayStr)) {
      throw new Validation('Invalid week format');
    }
    const [y, m, d] = mondayStr.split('-').map(Number);
    const testDate = new Date(Date.UTC(y, m - 1, d));
    if (isNaN(testDate.getTime()) || testDate.getUTCDay() !== 1) {
      throw new Validation('Invalid week date or not a Monday');
    }
  }

  const [y, m, d] = mondayStr.split('-').map(Number);
  const mondayDate = new Date(Date.UTC(y, m - 1, d));
  const sundayDate = new Date(mondayDate.getTime() + 6 * 24 * 60 * 60 * 1000);
  const sundayStr = sundayDate.toISOString().split('T')[0];

  const events = await findEventsForWeek(mondayStr, sundayStr, user.id);
  return events.map(event => ({
    id: event.id,
    club_id: event.club_id,
    name: event.name,
    club_name: event.club_name,
    date: event.date,
    day: event.day,
    time: event.time,
    room: event.room,
    capacity: event.capacity,
    is_published: event.is_published,
    available_places: Math.max(0, event.capacity - event.registration_count),
    my_registration_id: event.my_registration_id
  }));
}

export async function getSessionDetails(user, eventId) {
  const event = await findEventById(eventId);
  if (!event) {
    throw new NotFound('Event not found');
  }
  if (!event.is_published) {
    const ownerEvents = user.role === 'club_owner' ? await findEventsByClubOwner(user.id) : [];
    const isOwner = ownerEvents.some(e => e.id === event.id);
    if (!isOwner) {
      throw new NotFound('Event not found');
    }
  }

  const regCount = await countRegistrationsForEvent(eventId);
  const available_places = Math.max(0, event.capacity - regCount);

  return {
    id: event.id,
    club_id: event.club_id,
    name: event.name,
    club_name: event.club_name,
    date: event.date,
    day: event.day,
    time: event.time,
    room: event.room,
    capacity: event.capacity,
    is_published: event.is_published,
    available_places
  };
}

export async function listMyRegistrations(user) {
  if (!user || user.role !== 'student') {
    throw new NotAllowed('Only students can view personal registrations');
  }
  const regs = await findRegistrationsByUserWithEventData(user.id);
  return regs.map(r => ({
    event_id: r.event_id,
    name: r.name,
    date: r.date,
    time: r.time,
    room: r.room,
    club_name: r.club_name,
    registered_at: r.registered_at
  }));
}

export async function listClubRegistrations(user, now = new Date()) {
  if (!user || user.role !== 'club_owner') {
    throw new NotAllowed('Only club owners can view club registrations');
  }
  const events = await findEventsByClubOwner(user.id);
  const nowObj = new Date(now);

  const result = [];
  for (const event of events) {
    const deadline = getDeadlineDate(event.date);
    const deadlineObj = new Date(deadline);
    const hasPassed = nowObj > deadlineObj;

    let regs = [];
    if (hasPassed) {
      const dbRegs = await findRegistrationsByEventWithUser(event.id);
      regs = dbRegs.map(r => ({
        email: r.email,
        study_level: r.study_level
      }));
    }

    result.push({
      event_id: event.id,
      club_id: event.club_id,
      name: event.name,
      club_name: event.club_name,
      date: event.date,
      day: event.day,
      time: event.time,
      room: event.room,
      capacity: event.capacity,
      is_published: event.is_published,
      registrations: regs
    });
  }
  return result;
}
