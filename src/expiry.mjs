const DAY_MS = 86_400_000;
const istanbul = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Europe/Istanbul', calendar: 'gregory', numberingSystem: 'latn',
  year: 'numeric', month: '2-digit', day: '2-digit',
});

/** Accept only explicit ISO or Turkish screenshot dates, never guess. */
export function parseExpiry(input) {
  if (typeof input !== 'string') return null;
  const value = input.trim();
  const tr = /^(\d{2})\/(\d{2})\/(\d{4})$/.exec(value);
  const iso = tr ? `${tr[3]}-${tr[2]}-${tr[1]}` : value;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso) || iso.startsWith('0000')) return null;
  const ms = Date.parse(`${iso}T00:00:00Z`);
  if (!Number.isFinite(ms) || new Date(ms).toISOString().slice(0, 10) !== iso) return null;
  return iso;
}

export function istanbulDate(now = new Date()) {
  if (!(now instanceof Date) || !Number.isFinite(now.getTime())) return null;
  const parts = Object.fromEntries(istanbul.formatToParts(now).map(p => [p.type, p.value]));
  return parseExpiry(`${parts.year.padStart(4, '0')}-${parts.month}-${parts.day}`);
}

/** This is a local calendar reminder, not a verification of GSB credentials. */
export function expiryStatus(input, now = new Date()) {
  const expiry = parseExpiry(input);
  const today = istanbulDate(now);
  if (!expiry || !today) return {state: 'unknown', days: null};
  const days = (Date.parse(`${expiry}T00:00:00Z`) - Date.parse(`${today}T00:00:00Z`)) / DAY_MS;
  const state = days < 0 ? 'expired' : days === 0 ? 'verify' : days === 1 ? 'urgent' : days <= 7 ? 'renew' : 'valid';
  return {state, days};
}
