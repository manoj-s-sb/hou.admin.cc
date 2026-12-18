/** Helpers for the Induction / Tour List "today's working list" views. */

/** Calendar date (YYYY-MM-DD) of `now` in the given IANA timezone. Falls back to
 * the browser's own date when the timezone is empty/unknown (e.g. the centre
 * hasn't resolved yet). */
export const todayInZone = (timeZone?: string, now: Date = new Date()): string => {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: timeZone || undefined,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
  } catch {
    return new Intl.DateTimeFormat('en-CA', { year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
  }
};

/** URL/state sentinel meaning "no date filter — every day". An absent date means Today. */
export const ALL_DAYS = 'all';

/** Resolves a raw date filter value to the date to query: 'all' or empty → '' (no
 * date filter — every day), anything else → itself. The default list shows every
 * day (today's bookings simply sort first), so there is no implicit "today" here. */
export const resolveWorkingDate = (raw: string): string => (raw === ALL_DAYS ? '' : raw);
