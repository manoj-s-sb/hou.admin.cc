import type { TailgateSettings, ViolationWindowType } from '../../store/tailgate/types';

export const WINDOW_OPTIONS: { value: ViolationWindowType; label: string }[] = [
  { value: 'all_time', label: 'All time (never resets)' },
  { value: 'calendar_month', label: 'Each calendar month' },
  { value: 'calendar_year', label: 'Each calendar year' },
  { value: 'rolling_days', label: 'Last N days' },
];

/** Short phrase for what the limit counts, e.g. "this calendar month" / "the last 90 days". */
export const windowPhrase = (w: TailgateSettings['window']): string => {
  switch (w.type) {
    case 'calendar_month':
      return 'this calendar month';
    case 'calendar_year':
      return 'this calendar year';
    case 'rolling_days':
      return `the last ${w.days ?? '?'} days`;
    default:
      return 'all time';
  }
};

export type LimitState = 'none' | 'ok' | 'near' | 'reached';

/** Where a member's windowed count stands against the limit. */
export const limitState = (current: number, max: number | null | undefined): LimitState => {
  if (!max) return 'none';
  if (current >= max) return 'reached';
  if (max > 1 && current >= max - 1) return 'near';
  return 'ok';
};
