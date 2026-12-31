// Pure helpers for the centre Overview page (dates are plain YYYY-MM-DD strings in the CENTRE's zone).

const pad = (n: number): string => String(n).padStart(2, '0');

/** Today's date (YYYY-MM-DD) in an IANA zone; the browser's own zone when blank/unknown. */
export const todayIn = (timeZone?: string): string => {
  try {
    return new Date().toLocaleDateString('en-CA', timeZone ? { timeZone } : undefined);
  } catch {
    return new Date().toLocaleDateString('en-CA');
  }
};

/** Calendar-day arithmetic without any time-zone drift (works on the date string itself). */
export const addDays = (iso: string, days: number): string => {
  const [y, m, d] = iso.split('-').map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d + days));
  return `${dt.getUTCFullYear()}-${pad(dt.getUTCMonth() + 1)}-${pad(dt.getUTCDate())}`;
};

/** "Wed, Dec 30" */
export const formatDay = (iso: string): string => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
};

/** Live "Wed, Dec 30 · 10:42 AM CST" for the centre's zone ('' if the zone is unusable). */
export const formatCentreNow = (now: Date, timeZone: string): string => {
  if (!timeZone) return '';
  try {
    const day = now.toLocaleDateString('en-US', { timeZone, weekday: 'short', month: 'short', day: 'numeric' });
    const time = now.toLocaleTimeString('en-US', {
      timeZone,
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    });
    return `${day} · ${time}`;
  } catch {
    return '';
  }
};

/** "Updated 10:42 AM" — an instant shown in the centre's zone. */
export const formatUpdated = (isoInstant: string, timeZone: string): string => {
  const dt = new Date(isoInstant);
  if (Number.isNaN(dt.getTime())) return '';
  try {
    return dt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit', ...(timeZone ? { timeZone } : {}) });
  } catch {
    return dt.toLocaleTimeString('en-US', { hour: 'numeric', minute: '2-digit' });
  }
};

/** 0-23 -> "9 AM", "12 PM", "12 AM". */
/** 24h HH:MM as stored -> 10:30 AM. */
export const formatSlotStart = (hhmm: string): string => {
  const [h, m] = hhmm.split(':').map(Number);
  if (Number.isNaN(h) || Number.isNaN(m)) return hhmm;
  return `${h % 12 === 0 ? 12 : h % 12}:${String(m).padStart(2, '0')} ${h < 12 ? 'AM' : 'PM'}`;
};

export const formatHour = (hour: number): string => {
  const h12 = hour % 12 === 0 ? 12 : hour % 12;
  return `${h12} ${hour < 12 ? 'AM' : 'PM'}`;
};

/** Wall-clock time read straight from a stored ISO string ("2026-12-30T09:00:00-06:00" -> "9:00 AM"),
 * so the centre's local time is shown regardless of the viewer's own zone. */
export const formatClock = (iso: string | null | undefined): string => {
  if (!iso || iso.length < 16) return '';
  const h = Number(iso.slice(11, 13));
  const min = iso.slice(14, 16);
  if (Number.isNaN(h)) return '';
  return `${h % 12 === 0 ? 12 : h % 12}:${min} ${h < 12 ? 'AM' : 'PM'}`;
};

export const plural = (n: number, one: string, many = `${one}s`): string =>
  `${n.toLocaleString()} ${n === 1 ? one : many}`;

export const pct = (part: number, whole: number): number => (whole > 0 ? Math.round((part * 100) / whole) : 0);

export const titleCase = (s: string): string =>
  s.replace(/(^|[\s_-])(\w)/g, (_m, sep, c) => `${sep === '_' || sep === '-' ? ' ' : sep}${c.toUpperCase()}`);
