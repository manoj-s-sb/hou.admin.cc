import { customRangeError, describeRange, periodRange } from './walletExportPeriods';

// Fri 4 Dec 2026, 22:30 UTC
const NOW = new Date('2026-12-04T22:30:00Z');

describe('periodRange (UTC days, weeks Monday–Sunday)', () => {
  it('this week is Monday to Sunday', () => {
    expect(periodRange('this_week', NOW)).toEqual({ startDate: '2026-11-30', endDate: '2026-12-06' });
  });

  it('last week is the Monday–Sunday before', () => {
    expect(periodRange('last_week', NOW)).toEqual({ startDate: '2026-11-23', endDate: '2026-11-29' });
  });

  it('a Sunday still belongs to the week that started the Monday before', () => {
    expect(periodRange('this_week', new Date('2026-12-06T10:00:00Z'))).toEqual({
      startDate: '2026-11-30',
      endDate: '2026-12-06',
    });
  });

  it('a Monday starts a new week', () => {
    expect(periodRange('this_week', new Date('2026-12-07T00:00:00Z'))).toEqual({
      startDate: '2026-12-07',
      endDate: '2026-12-13',
    });
  });

  it('this month is the whole calendar month', () => {
    expect(periodRange('this_month', NOW)).toEqual({ startDate: '2026-12-01', endDate: '2026-12-31' });
  });

  it('last month is the whole previous month', () => {
    expect(periodRange('last_month', NOW)).toEqual({ startDate: '2026-11-01', endDate: '2026-11-30' });
  });

  it('last month in January is December of the year before', () => {
    expect(periodRange('last_month', new Date('2027-01-15T00:00:00Z'))).toEqual({
      startDate: '2026-12-01',
      endDate: '2026-12-31',
    });
  });

  it('this month handles February in a non-leap year', () => {
    expect(periodRange('this_month', new Date('2027-02-10T00:00:00Z'))).toEqual({
      startDate: '2027-02-01',
      endDate: '2027-02-28',
    });
  });

  it('last 30 days is exactly 30 days including today', () => {
    expect(periodRange('last_30', NOW)).toEqual({ startDate: '2026-11-05', endDate: '2026-12-04' });
  });

  it('uses the UTC day, not the local one', () => {
    // 23:30 UTC on 4 Dec is already 5 Dec in India, but the export day is the UTC day.
    expect(periodRange('this_week', new Date('2026-12-04T23:30:00Z')).startDate).toBe('2026-11-30');
  });

  it('all time has no dates', () => {
    expect(periodRange('all', NOW)).toEqual({});
  });

  it('custom echoes the chosen dates', () => {
    expect(periodRange('custom', NOW, { from: '2026-10-01', to: '2026-10-15' })).toEqual({
      startDate: '2026-10-01',
      endDate: '2026-10-15',
    });
  });

  it('an unfinished custom range has no dates yet', () => {
    expect(periodRange('custom', NOW, { from: '', to: '' })).toEqual({ startDate: undefined, endDate: undefined });
  });
});

describe('customRangeError', () => {
  it('needs both dates', () => {
    expect(customRangeError('', '2026-11-01')).toBe('Choose both dates');
    expect(customRangeError('2026-11-01', '')).toBe('Choose both dates');
  });

  it('rejects an end before the start', () => {
    expect(customRangeError('2026-11-10', '2026-11-01')).toMatch(/on or after/);
  });

  it('accepts the same day and an ordered range', () => {
    expect(customRangeError('2026-11-10', '2026-11-10')).toBeNull();
    expect(customRangeError('2026-11-01', '2026-11-30')).toBeNull();
  });
});

describe('describeRange', () => {
  it('names all time', () => {
    expect(describeRange({})).toBe('All time');
  });

  it('shows a range and a single day', () => {
    expect(describeRange({ startDate: '2026-11-01', endDate: '2026-11-30' })).toBe('1 Nov 2026 – 30 Nov 2026');
    expect(describeRange({ startDate: '2026-11-10', endDate: '2026-11-10' })).toBe('10 Nov 2026');
  });
});
