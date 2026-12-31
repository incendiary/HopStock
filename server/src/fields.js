// Value checks shared by the equipment routes and import.
// Each returns the value to store (null when absent or empty) and throws when it is not usable.
// A route that lets the error through answers 400 with its message.
const invalid = (message) => Object.assign(new Error(message), { status: 400 });

export function parsePrice(v) {
  if (v == null || (typeof v === 'string' && !v.trim())) return null;
  const n = Number(v);
  if ((typeof v !== 'number' && typeof v !== 'string') || !Number.isFinite(n) || n < 0) {
    throw invalid(`invalid purchase_price "${v}"`);
  }
  return n;
}

export function parseDate(v, field) {
  if (v == null || v === '') return null;
  const day = typeof v === 'string' ? /^(\d{4}-\d{2}-\d{2})(T.*)?$/.exec(v.trim())?.[1] : null;
  // Round trip so that dates such as 31 February are refused rather than rolled over
  const date = day ? new Date(`${day}T00:00:00Z`) : null;
  if (
    !date ||
    Number.isNaN(date.getTime()) ||
    !date.toISOString().startsWith(day) ||
    Number.isNaN(Date.parse(v.trim())) // the time part, when there is one
  ) {
    throw invalid(`invalid ${field} "${v}", use YYYY-MM-DD`);
  }
  return v.trim();
}
