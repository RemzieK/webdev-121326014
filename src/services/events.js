import { findUpcomingEvents } from '../data/events.js';

export async function getUpcomingEvents(injectedToday, userId = null) {
  let today = injectedToday;
  if (!today) {
    const now = new Date();
    const yyyy = now.getFullYear();
    const mm = String(now.getMonth() + 1).padStart(2, '0');
    const dd = String(now.getDate()).padStart(2, '0');
    today = `${yyyy}-${mm}-${dd}`;
  }
  const events = await findUpcomingEvents(today, userId);
  return events.map((event) => ({
    ...event,
    available_places: Math.max(0, event.capacity - event.registration_count)
  }));
}
