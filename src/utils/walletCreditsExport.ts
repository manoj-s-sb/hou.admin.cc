import { toCsv } from './csv';

import type { DateRange } from './walletExportPeriods';
import type { WalletExportResponse, WalletExportRow } from '../store/wallet/types';

/**
 * Builds the files for the Wallet Transactions export (admin credits). Pure builders (rows in,
 * rows out) plus two thin downloaders; the `xlsx` library is loaded only when an Excel file is
 * actually made, like the Waitlist export.
 *
 * All times are UTC — the same day boundaries the export period uses — and the column headers
 * say so.
 */

export interface ExportContext {
  /** "BLR01" or "All centres". */
  centre: string;
  periodLabel: string;
  rangeLabel: string;
  exportedBy: string;
  exportedAt: Date;
}

/** A cell for the Excel sheets: text, a plain number, empty, or a number with a display format. */
export type XlsxCell = string | number | null | { v: number; z: string };

const MONEY_FORMAT = '#,##0.00';
const DATE_FORMAT = 'yyyy-mm-dd';
const TIME_FORMAT = 'hh:mm:ss';
/** Excel's day number for 1970-01-01. */
const EXCEL_EPOCH_DAYS = 25569;

/** Engines disagree about timestamps with more than 3 fractional digits ("…45.512652+00:00"); keep 3. */
const parseTimestamp = (value: string | null): number =>
  value ? Date.parse(value.replace(/(\.\d{3})\d+/, '$1')) : NaN;

export interface SplitTimestamp {
  date: string;
  time: string;
  /** Excel day number (whole days) and fraction-of-a-day, or null when the timestamp is missing/invalid. */
  dateSerial: number | null;
  timeSerial: number | null;
}

export const splitTimestamp = (value: string | null): SplitTimestamp => {
  const t = parseTimestamp(value);
  if (Number.isNaN(t)) return { date: '', time: '', dateSerial: null, timeSerial: null };
  const stamp = new Date(t).toISOString();
  const totalSeconds = Math.floor(t / 1000);
  const days = Math.floor(totalSeconds / 86400);
  return {
    date: stamp.slice(0, 10),
    time: stamp.slice(11, 19),
    dateSerial: days + EXCEL_EPOCH_DAYS,
    timeSerial: (totalSeconds - days * 86400) / 86400,
  };
};

// ── CSV ───────────────────────────────────────────────────────────────────

export const CSV_COLUMNS = [
  { key: 'date', label: 'Date (UTC)' },
  { key: 'time', label: 'Time (UTC)' },
  { key: 'member', label: 'Member' },
  { key: 'email', label: 'Email' },
  { key: 'memberId', label: 'Member ID' },
  { key: 'plan', label: 'Plan' },
  { key: 'amount', label: 'Amount' },
  { key: 'currency', label: 'Currency' },
  { key: 'balanceAfter', label: 'Balance after' },
  { key: 'reason', label: 'Reason' },
  { key: 'creditedBy', label: 'Credited by' },
  { key: 'status', label: 'Status' },
  { key: 'transactionId', label: 'Transaction ID' },
];

/** A text cell that starts with = + - @ (or a tab / return) would run as a formula when the CSV is
 * opened in Excel — an admin-typed reason must never do that. A leading apostrophe keeps it text. */
export const safeCsvText = (value: string): string => (/^[=+\-@\t\r]/.test(value) ? `'${value}` : value);

export const csvRows = (rows: WalletExportRow[]): Record<string, string>[] =>
  rows.map(r => {
    const { date, time } = splitTimestamp(r.date);
    return {
      date,
      time,
      member: safeCsvText(r.userName),
      email: safeCsvText(r.email),
      memberId: r.userId,
      plan: safeCsvText(r.subscriptionCode),
      amount: r.amount.toFixed(2),
      currency: r.currency.toUpperCase(),
      balanceAfter: r.balanceAfter.toFixed(2),
      reason: safeCsvText(r.description),
      creditedBy: safeCsvText(r.creditedBy),
      status: r.status,
      transactionId: r.transactionId,
    };
  });

/** CSV text with a UTF-8 byte-order mark, so Excel shows non-English names correctly. */
export const buildCsv = (rows: WalletExportRow[]): string => {
  const header = CSV_COLUMNS.map(c => c.label).join(',');
  const body = rows.length ? toCsv(csvRows(rows), CSV_COLUMNS) : header;
  return `\uFEFF${body}`;
};

// ── Excel sheets ──────────────────────────────────────────────────────────

const money = (v: number): XlsxCell => ({ v, z: MONEY_FORMAT });

export const TRANSACTION_HEADERS = CSV_COLUMNS.map(c => c.label);

export const transactionSheet = (rows: WalletExportRow[]): XlsxCell[][] => [
  TRANSACTION_HEADERS,
  ...rows.map(r => {
    const ts = splitTimestamp(r.date);
    return [
      ts.dateSerial === null ? '' : { v: ts.dateSerial, z: DATE_FORMAT },
      ts.timeSerial === null ? '' : { v: ts.timeSerial, z: TIME_FORMAT },
      r.userName,
      r.email,
      r.userId,
      r.subscriptionCode,
      money(r.amount),
      r.currency.toUpperCase(),
      money(r.balanceAfter),
      r.description,
      r.creditedBy,
      r.status,
      r.transactionId,
    ];
  }),
];

const stamp = (d: Date): string => d.toISOString().slice(0, 19).replace('T', ' ');

export const summarySheet = (data: WalletExportResponse, ctx: ExportContext): XlsxCell[][] => {
  const { summary } = data;
  const sheet: XlsxCell[][] = [
    ['Admin credits export'],
    [],
    ['Centre', ctx.centre],
    ['Period', ctx.periodLabel],
    ['Date range (UTC)', ctx.rangeLabel],
    ['Exported by', ctx.exportedBy],
    ['Exported at (UTC)', stamp(ctx.exportedAt)],
    [],
    ['Currency', 'Credits', 'Total credited'],
    ...summary.byCurrency.map(c => [c.currency.toUpperCase(), c.count, money(c.total)]),
  ];
  if (summary.truncated) {
    sheet.push(
      [],
      [
        'Note',
        `Only the newest ${summary.maxRows.toLocaleString()} credits are included — narrow the dates to see the rest.`,
      ]
    );
  }
  return sheet;
};

export const memberSheet = (data: WalletExportResponse): XlsxCell[][] => [
  ['Member', 'Email', 'Member ID', 'Currency', 'Credits', 'Total credited'],
  ...data.summary.byMember.map(m => [m.userName, m.email, m.userId, m.currency.toUpperCase(), m.count, money(m.total)]),
];

// ── file names + download ─────────────────────────────────────────────────

/** wallet-admin-credits_blr01_2026-11-01_to_2026-11-30.xlsx · …_all-centres_all-time.csv */
export const walletExportFileName = (
  facilityCode: string | undefined,
  range: DateRange,
  ext: 'xlsx' | 'csv'
): string => {
  const centre = (facilityCode || 'all-centres').toLowerCase().replace(/[^a-z0-9]+/g, '-');
  const span =
    !range.startDate && !range.endDate ? 'all-time' : `${range.startDate ?? 'start'}_to_${range.endDate ?? 'today'}`;
  return `wallet-admin-credits_${centre}_${span}.${ext}`;
};

/** Amount with its currency, e.g. "$318.40". Falls back to "USD 318.40" for an unknown code. */
export const formatMoney = (amount: number, currency: string): string => {
  try {
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: currency.toUpperCase() }).format(amount);
  } catch {
    return `${currency.toUpperCase()} ${amount.toFixed(2)}`;
  }
};

/** Make the Excel file (3 sheets: Transactions, Summary, By member) and download it. */
export const downloadWalletCreditsXlsx = async (
  data: WalletExportResponse,
  ctx: ExportContext,
  filename: string
): Promise<void> => {
  const XLSX = await import('xlsx');
  const toSheet = (aoa: XlsxCell[][], widths: number[]) => {
    const worksheet = XLSX.utils.aoa_to_sheet(
      aoa.map(row =>
        row.map(cell => (cell !== null && typeof cell === 'object' ? { t: 'n', v: cell.v, z: cell.z } : cell))
      )
    );
    worksheet['!cols'] = widths.map(wch => ({ wch }));
    return worksheet;
  };
  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(
    workbook,
    toSheet(transactionSheet(data.transactions), [12, 10, 24, 30, 38, 12, 12, 9, 14, 36, 18, 11, 40]),
    'Transactions'
  );
  XLSX.utils.book_append_sheet(workbook, toSheet(summarySheet(data, ctx), [22, 44, 16]), 'Summary');
  XLSX.utils.book_append_sheet(workbook, toSheet(memberSheet(data), [24, 30, 38, 9, 9, 15]), 'By member');
  XLSX.writeFile(workbook, filename);
};
