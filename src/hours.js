/**
 * Business hours: when the shop answers, in the shop's own time zone, so a rule can
 * say "we are closed, we open Saturday at 10:00" without your code doing date maths.
 *
 *   "business_hours": {
 *     "timezone": "Africa/Cairo",
 *     "week": { "sat": "10:00-22:00", "fri": "14:00-22:00", "thu": "closed", ... },
 *     "closed_on": ["2027-01-07"]
 *   }
 *
 * A day can hold several ranges ("09:00-13:00, 16:00-21:00"). A day that is not listed
 * is closed. A range cannot cross midnight: write the part after midnight on the next day.
 */

export class HoursError extends Error {
  constructor(message) {
    super(message);
    this.name = 'HoursError';
  }
}

export const DAYS = ['sun', 'mon', 'tue', 'wed', 'thu', 'fri', 'sat'];
const EN = { sun: 'Sun', mon: 'Mon', tue: 'Tue', wed: 'Wed', thu: 'Thu', fri: 'Fri', sat: 'Sat' };
const AR = { sun: 'الأحد', mon: 'الاتنين', tue: 'التلات', wed: 'الأربع', thu: 'الخميس', fri: 'الجمعة', sat: 'السبت' };

function minutes(text, where) {
  const match = /^(\d{1,2}):(\d{2})$/.exec(text.trim());
  if (!match) throw new HoursError(`${where}: "${text}" is not a time like 09:30`);
  const value = Number(match[1]) * 60 + Number(match[2]);
  if (Number(match[2]) > 59 || value > 24 * 60) throw new HoursError(`${where}: "${text}" is not a time of day`);
  return value;
}

function ranges(value, where) {
  if (value === undefined || value === null) return [];
  if (typeof value !== 'string') throw new HoursError(`${where} must be a string like "09:00-17:00" or "closed"`);
  if (value.trim().toLowerCase() === 'closed') return [];
  return value.split(',').map((part) => {
    const [start, end, extra] = part.split('-');
    if (end === undefined || extra !== undefined) throw new HoursError(`${where}: "${part.trim()}" must look like 09:00-17:00`);
    const from = minutes(start, where);
    const to = minutes(end, where);
    if (to <= from) throw new HoursError(`${where}: "${part.trim()}" ends before it starts; split a range that crosses midnight over two days`);
    return [from, to];
  });
}

/** Checks the business_hours block of the rules file and returns it ready to use, or throws with the reason. */
export function parseBusinessHours(spec) {
  if (spec === undefined || spec === null) return null;
  if (typeof spec !== 'object' || Array.isArray(spec)) throw new HoursError('business_hours must be an object');
  const timezone = spec.timezone ?? 'UTC';
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: timezone });
  } catch {
    throw new HoursError(`business_hours.timezone "${timezone}" is not a time zone this Node knows (use a name like "Africa/Cairo")`);
  }
  const week = spec.week ?? {};
  if (typeof week !== 'object' || Array.isArray(week)) throw new HoursError('business_hours.week must be an object of days');
  const unknown = Object.keys(week).filter((day) => !DAYS.includes(day));
  if (unknown.length) throw new HoursError(`business_hours.week has unknown day(s): ${unknown.join(', ')}; use ${DAYS.join(', ')}`);
  const days = Object.fromEntries(DAYS.map((day) => [day, ranges(week[day], `business_hours.week.${day}`)]));
  const closedOn = spec.closed_on ?? [];
  if (!Array.isArray(closedOn) || !closedOn.every((d) => typeof d === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(d))) {
    throw new HoursError('business_hours.closed_on must be a list of dates like "2027-01-07"');
  }
  if (!DAYS.some((day) => days[day].length)) throw new HoursError('business_hours has no open day: add at least one range to week');
  return { timezone, days, closedOn: new Set(closedOn) };
}

// One formatter per time zone: building an Intl.DateTimeFormat costs more than using it.
const formatters = new Map();
function formatter(timezone) {
  let format = formatters.get(timezone);
  if (!format) {
    format = new Intl.DateTimeFormat('en-US', {
      timeZone: timezone,
      weekday: 'short',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hourCycle: 'h23',
    });
    formatters.set(timezone, format);
  }
  return format;
}

/** The weekday, the date and the minute of the day at `now`, in the shop's time zone. */
export function localTime(hours, now = new Date()) {
  const parts = Object.fromEntries(formatter(hours.timezone).formatToParts(now).map((part) => [part.type, part.value]));
  const day = parts.weekday.slice(0, 3).toLowerCase();
  return { day, date: `${parts.year}-${parts.month}-${parts.day}`, minute: Number(parts.hour) * 60 + Number(parts.minute) };
}

function rangesOn(hours, local) {
  return hours.closedOn.has(local.date) ? [] : hours.days[local.day];
}

export function isOpen(hours, now = new Date()) {
  if (!hours) return true;
  const local = localTime(hours, now);
  return rangesOn(hours, local).some(([from, to]) => local.minute >= from && local.minute < to);
}

const clock = (value) => `${String(Math.floor(value / 60)).padStart(2, '0')}:${String(value % 60).padStart(2, '0')}`;

/**
 * When the shop next opens, looked for up to two weeks ahead: { day, date, time, en, ar },
 * or { now: true } while it is open, or null when nothing in the next two weeks is open.
 */
export function nextOpening(hours, now = new Date()) {
  if (!hours) return null;
  if (isOpen(hours, now)) return { now: true, en: 'now', ar: 'دلوقتي' };
  const today = localTime(hours, now);
  for (let offset = 0; offset <= 14; offset += 1) {
    const local = offset === 0 ? today : localTime(hours, new Date(now.getTime() + offset * 24 * 60 * 60 * 1000));
    const starts = rangesOn(hours, local).map(([from]) => from).filter((from) => offset > 0 || from > today.minute);
    if (!starts.length) continue;
    const time = clock(Math.min(...starts));
    const sameDay = offset === 0;
    const tomorrow = offset === 1;
    return {
      now: false,
      day: local.day,
      date: local.date,
      time,
      en: sameDay ? `today at ${time}` : tomorrow ? `tomorrow at ${time}` : `${EN[local.day]} at ${time}`,
      ar: sameDay ? `النهارده الساعة ${time}` : tomorrow ? `بكرة الساعة ${time}` : `${AR[local.day]} الساعة ${time}`,
    };
  }
  return null;
}
