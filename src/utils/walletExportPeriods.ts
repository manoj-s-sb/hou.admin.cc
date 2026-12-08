/**
 * Period choices for the Wallet Transactions export, as UTC calendar days (the same day
 * boundaries the wallet list and the backend use). Weeks run Monday–Sunday.
 */
export type WalletExportPeriod = 'this_week' | 'last_week' | 'this_month' | 'last_month' | 'last_30' | 'custom' | 'all';

export const WALLET_EXPORT_PERIODS: { value: WalletExportPeriod; label: string }[] = [
  { value: 'this_week', label: 'This week' },
  { value: 'last_week', label: 'Last week' },
  { value: 'this_month', label: 'This month' },
  { value: 'last_month', label: 'Last month' },
  { value: 'last_30', label: 'Last 30 days' },
  { value: 'custom', label: 'Custom range' },
  { value: 'all', label: 'All time' },
];

/** YYYY-MM-DD, both ends inclusive. Both undefined = all time. */
export interface DateRange {
  startDate?: string;
  endDate?: string;
}

const DAY_MS = 86_400_000;
const iso = (ms: number): string => new Date(ms).toISOString().slice(0, 10);
const utcMidnight = (d: Date): number => Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate());

/** The date range a period stands for, relative to `now` (UTC). `custom` echoes the given From/To. */
export const periodRange = (
  period: WalletExportPeriod,
  now: Date = new Date(),
  custom?: { from?: string; to?: string }
): DateRange => {
  const today = utcMidnight(now);
  // Monday of the current week (Monday = 0 … Sunday = 6).
  const monday = today - ((new Date(today).getUTCDay() + 6) % 7) * DAY_MS;
  const y = now.getUTCFullYear();
  const m = now.getUTCMonth();

  switch (period) {
    case 'this_week':
      return { startDate: iso(monday), endDate: iso(monday + 6 * DAY_MS) };
    case 'last_week':
      return { startDate: iso(monday - 7 * DAY_MS), endDate: iso(monday - DAY_MS) };
    case 'this_month':
      return { startDate: iso(Date.UTC(y, m, 1)), endDate: iso(Date.UTC(y, m + 1, 0)) };
    case 'last_month':
      return { startDate: iso(Date.UTC(y, m - 1, 1)), endDate: iso(Date.UTC(y, m, 0)) };
    case 'last_30':
      return { startDate: iso(today - 29 * DAY_MS), endDate: iso(today) };
    case 'custom':
      return { startDate: custom?.from || undefined, endDate: custom?.to || undefined };
    default:
      return {};
  }
};

/** A message when a Custom range cannot be exported yet, else null. */
export const customRangeError = (from: string, to: string): string | null => {
  if (!from || !to) return 'Choose both dates';
  if (from > to) return 'The end date must be on or after the start date';
  return null;
};

const fmt = (isoDate: string): string =>
  new Date(`${isoDate.slice(0, 10)}T00:00:00Z`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });

/** "1 Nov 2026 – 30 Nov 2026", a single date for a one-day range, or "All time". */
export const describeRange = (range: DateRange): string => {
  const { startDate, endDate } = range;
  if (!startDate && !endDate) return 'All time';
  if (startDate && endDate) return startDate === endDate ? fmt(startDate) : `${fmt(startDate)} – ${fmt(endDate)}`;
  return startDate ? `From ${fmt(startDate)}` : `Up to ${fmt(endDate as string)}`;
};
