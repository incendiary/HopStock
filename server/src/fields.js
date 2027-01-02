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
  const s = typeof v === 'string' ? v.trim() : '';
  const day = /^(\d{4}-\d{2}-\d{2})(T.*)?$/.exec(s)?.[1];
  // Date.parse checks the time part. The round trip refuses 31 February rather than rolling it over.
  if (!day || Number.isNaN(Date.parse(s)) || !new Date(day).toJSON()?.startsWith(day)) {
    throw invalid(`invalid ${field} "${v}", use YYYY-MM-DD`);
  }
  return s;
}
