import {
  buildCsv,
  csvRows,
  formatMoney,
  memberSheet,
  safeCsvText,
  splitTimestamp,
  summarySheet,
  transactionSheet,
  walletExportFileName,
} from './walletCreditsExport';

import type { WalletExportResponse, WalletExportRow } from '../store/wallet/types';

const row = (over: Partial<WalletExportRow> = {}): WalletExportRow => ({
  transactionId: 'wt-1',
  userId: 'user-1',
  userName: 'Riya Sharma',
  email: 'riya@example.com',
  subscriptionCode: 'premium',
  amount: 25,
  currency: 'usd',
  balanceAfter: 75,
  description: 'Goodwill credit',
  creditedBy: 'Uday',
  status: 'completed',
  date: '2026-11-10T10:30:15+00:00',
  ...over,
});

const response = (
  rows: WalletExportRow[],
  over: Partial<WalletExportResponse['summary']> = {}
): WalletExportResponse => ({
  transactions: rows,
  summary: {
    count: rows.length,
    byCurrency: [{ currency: 'usd', count: rows.length, total: 50 }],
    byMember: [
      { userId: 'user-1', userName: 'Riya Sharma', email: 'riya@example.com', currency: 'usd', count: 2, total: 50 },
    ],
    truncated: false,
    maxRows: 20000,
    ...over,
  },
});

const ctx = {
  centre: 'BLR01',
  periodLabel: 'This month',
  rangeLabel: '1 Nov 2026 – 30 Nov 2026',
  exportedBy: 'Uday Reddy',
  exportedAt: new Date('2026-12-04T09:00:00Z'),
};

describe('splitTimestamp', () => {
  it('splits a UTC timestamp into date and time', () => {
    const t = splitTimestamp('2026-11-10T10:30:15+00:00');
    expect([t.date, t.time]).toEqual(['2026-11-10', '10:30:15']);
  });

  it('gives Excel day numbers (1970-01-01 is 25569)', () => {
    expect(splitTimestamp('1970-01-01T00:00:00Z').dateSerial).toBe(25569);
    const t = splitTimestamp('2026-11-10T12:00:00Z');
    expect(t.timeSerial).toBeCloseTo(0.5, 10);
    expect(t.dateSerial).toBe(Math.floor(Date.UTC(2026, 10, 10) / 86400000) + 25569);
  });

  it('copes with microseconds', () => {
    expect(splitTimestamp('2026-09-28T10:47:45.512652+00:00').time).toBe('10:47:45');
  });

  it('copes with a missing or invalid timestamp', () => {
    expect(splitTimestamp(null)).toEqual({ date: '', time: '', dateSerial: null, timeSerial: null });
    expect(splitTimestamp('nonsense').date).toBe('');
  });
});

describe('CSV', () => {
  it('starts with a UTF-8 byte-order mark and a header row', () => {
    const csv = buildCsv([row()]);
    expect(csv.charCodeAt(0)).toBe(0xfeff);
    expect(csv.split('\n')[0]).toContain('Date (UTC),Time (UTC),Member,Email');
  });

  it('writes amounts with two decimals and the currency in capitals', () => {
    const [r] = csvRows([row({ amount: 0.5, balanceAfter: 10 })]);
    expect([r.amount, r.currency, r.balanceAfter]).toEqual(['0.50', 'USD', '10.00']);
  });

  it('quotes a reason containing a comma, quote or new line', () => {
    const csv = buildCsv([row({ description: 'Lane "3", broken\nagain' })]);
    expect(csv).toContain('"Lane ""3"", broken\nagain"');
  });

  it('neutralises text that Excel would run as a formula', () => {
    expect(safeCsvText('=SUM(A1:A9)')).toBe("'=SUM(A1:A9)");
    expect(safeCsvText('+1 free')).toBe("'+1 free");
    expect(safeCsvText('-5')).toBe("'-5");
    expect(safeCsvText('@cmd')).toBe("'@cmd");
    expect(safeCsvText('Goodwill')).toBe('Goodwill');
    expect(csvRows([row({ description: '=HYPERLINK("http://x")' })])[0].reason.startsWith("'")).toBe(true);
  });

  it('still has a header row with no data', () => {
    expect(buildCsv([])).toContain('Transaction ID');
  });
});

describe('Excel sheets', () => {
  it('Transactions: header + one row per credit, money and dates as real numbers', () => {
    const sheet = transactionSheet([row()]);
    expect(sheet).toHaveLength(2);
    expect(sheet[0][0]).toBe('Date (UTC)');
    const [, data] = sheet;
    expect(data[0]).toEqual({ v: expect.any(Number), z: 'yyyy-mm-dd' });
    expect(data[1]).toEqual({ v: expect.any(Number), z: 'hh:mm:ss' });
    expect(data[6]).toEqual({ v: 25, z: '#,##0.00' });
    expect(data[7]).toBe('USD');
    expect(data[10]).toBe('Uday');
    expect(sheet[1]).toHaveLength(sheet[0].length);
  });

  it('Transactions: a row with no date leaves the date cells empty', () => {
    const [, data] = transactionSheet([row({ date: null })]);
    expect([data[0], data[1]]).toEqual(['', '']);
  });

  it('Summary: filters, who/when, totals per currency', () => {
    const sheet = summarySheet(response([row(), row()]), ctx);
    const flat = sheet.map(r => r.map(c => (typeof c === 'object' && c ? c.v : c)));
    expect(flat).toContainEqual(['Centre', 'BLR01']);
    expect(flat).toContainEqual(['Period', 'This month']);
    expect(flat).toContainEqual(['Exported by', 'Uday Reddy']);
    expect(flat).toContainEqual(['Exported at (UTC)', '2026-12-04 09:00:00']);
    expect(flat).toContainEqual(['USD', 2, 50]);
  });

  it('Summary: says so when the export was cut at the cap', () => {
    const text = JSON.stringify(summarySheet(response([row()], { truncated: true }), ctx));
    expect(text).toContain('Only the newest 20,000 credits');
  });

  it('Summary: no truncation note when everything is included', () => {
    expect(JSON.stringify(summarySheet(response([row()]), ctx))).not.toContain('Only the newest');
  });

  it('By member: one row per member with count and total', () => {
    const sheet = memberSheet(response([row()]));
    expect(sheet[0]).toEqual(['Member', 'Email', 'Member ID', 'Currency', 'Credits', 'Total credited']);
    expect(sheet[1].slice(0, 5)).toEqual(['Riya Sharma', 'riya@example.com', 'user-1', 'USD', 2]);
  });
});

describe('file names', () => {
  it('names the centre and the dates', () => {
    expect(walletExportFileName('BLR01', { startDate: '2026-11-01', endDate: '2026-11-30' }, 'xlsx')).toBe(
      'wallet-admin-credits_blr01_2026-11-01_to_2026-11-30.xlsx'
    );
  });

  it('says all-centres and all-time when nothing narrows it', () => {
    expect(walletExportFileName('', {}, 'csv')).toBe('wallet-admin-credits_all-centres_all-time.csv');
  });

  it('copes with a half-open range', () => {
    expect(walletExportFileName('HOU01', { startDate: '2026-11-01' }, 'csv')).toBe(
      'wallet-admin-credits_hou01_2026-11-01_to_today.csv'
    );
  });
});

describe('formatMoney', () => {
  it('formats known currencies', () => {
    expect(formatMoney(318.4, 'usd')).toBe('$318.40');
  });

  it('falls back for an unknown currency code', () => {
    expect(formatMoney(5, 'zz!')).toBe('ZZ! 5.00');
  });
});
