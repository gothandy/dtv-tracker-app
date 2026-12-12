import type { SharePointSession } from '../../types/session';
import { formatSessionTimeRangeProse, sessionScheduleFields } from './data-layer';

export function eventbriteScheduleWarning(session: SharePointSession, start?: string, end?: string): string | undefined {
  if (!start || !end) return 'The Eventbrite schedule could not be checked.';

  const eventMinutes = Math.round((Date.parse(`${end}Z`) - Date.parse(`${start}Z`)) / 60_000);
  if (!(eventMinutes > 0)) return 'The Eventbrite schedule could not be checked.';

  const date = session.Date?.slice(0, 10);
  const { time, length } = sessionScheduleFields(session);
  const startDay = start.slice(0, 10);
  const startTime = start.slice(11, 16);
  if (startDay === date && startTime === time && eventMinutes === Math.round(length * 60)) return;

  const trackerTime = formatSessionTimeRangeProse(time, length);
  const eventEnd = end.replace('T', ' ').slice(0, 16);
  return `Schedule differs. Tracker: ${date}, ${trackerTime}. Eventbrite: ${startDay} ${startTime} to ${eventEnd}.`;
}
