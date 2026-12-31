// Days the user picks are stored as 'YYYY-MM-DD' or midnight UTC: calendar days, not instants
const CALENDAR_DAY = /^(\d{4}-\d{2}-\d{2})(T00:00(:00(\.0+)?)?Z)?$/;

/** Today in the browser's time zone, as YYYY-MM-DD */
export function localToday() {
  const now = new Date();
  return new Date(now - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 10);
}

/** True from the day after `value`; false for anything that does not start with a day */
export function isPastDay(value) {
  return /^\d{4}-\d{2}-\d{2}/.test(value ?? '') && value.slice(0, 10) < localToday();
}

// A stored value that is not a date is shown as it is: Intl throws on an invalid Date
function format(iso, options) {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return String(iso);
  const zone = CALENDAR_DAY.test(iso) ? { timeZone: 'UTC' } : {};
  return new Intl.DateTimeFormat(undefined, { ...options, ...zone }).format(date);
}

export function formatDate(iso) {
  return format(iso, { dateStyle: 'medium', timeStyle: 'short' });
}

export function formatDateShort(iso) {
  return format(iso, { dateStyle: 'medium' });
}

export function daysAgo(iso) {
  if (!iso) return '';
  const day = CALENDAR_DAY.exec(iso)?.[1];
  const [from, to] = day ? [day, localToday()] : [iso, Date.now()];
  const days = Math.floor((new Date(to).getTime() - new Date(from).getTime()) / 86_400_000);
  if (Number.isNaN(days)) return '';
  if (days === 0) return 'today';
  if (days === 1) return '1d ago';
  return `${days}d ago`;
}
