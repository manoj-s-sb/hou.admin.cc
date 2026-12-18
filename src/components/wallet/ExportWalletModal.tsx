import { useEffect, useMemo, useRef, useState } from 'react';

import { toast } from 'react-hot-toast';
import { useDispatch, useSelector } from 'react-redux';

import { AppDispatch, RootState } from '../../store/store';
import { exportWalletCredits } from '../../store/wallet/api';
import { WalletExportResponse } from '../../store/wallet/types';
import { downloadFile } from '../../utils/csv';
import {
  buildCsv,
  downloadWalletCreditsXlsx,
  ExportContext,
  formatMoney,
  walletExportFileName,
} from '../../utils/walletCreditsExport';
import {
  customRangeError,
  describeRange,
  periodRange,
  WALLET_EXPORT_PERIODS,
  WalletExportPeriod,
} from '../../utils/walletExportPeriods';

interface ExportWalletModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** The centre the page is showing ('' = every centre, for a network-wide user). */
  facilityCode?: string;
}

type LoadState =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'ready'; data: WalletExportResponse }
  | { status: 'error'; message: string };

type Format = 'xlsx' | 'csv';

const labelCls = 'mb-1 block text-[11px] font-semibold uppercase tracking-wider text-gray-500';
const inputCls =
  'w-full rounded-xl border border-[#B3DADA] bg-white px-4 py-2.5 text-[14px] text-[#21295A] outline-none transition-all focus:border-[#21295A] focus:ring-2 focus:ring-[#21295A]/10';

/**
 * Export the admin credits (money an admin added to members' wallets) for a period, as Excel or
 * CSV. The credits are loaded as soon as the period / centre is chosen so the count and total are
 * shown BEFORE downloading, and the file is built from that same data — what you see is what you get.
 */
const ExportWalletModal = ({ isOpen, onClose, facilityCode }: ExportWalletModalProps) => {
  const dispatch = useDispatch<AppDispatch>();
  const user = useSelector((state: RootState) => state.auth.user);

  const [period, setPeriod] = useState<WalletExportPeriod>('this_month');
  const [from, setFrom] = useState('');
  const [to, setTo] = useState('');
  const [format, setFormat] = useState<Format>('xlsx');
  const [load, setLoad] = useState<LoadState>({ status: 'idle' });
  const [isDownloading, setIsDownloading] = useState(false);
  const requestSeq = useRef(0);

  // A fresh export each time the window opens.
  useEffect(() => {
    if (isOpen) {
      setPeriod('this_month');
      setFrom('');
      setTo('');
      setFormat('xlsx');
      setLoad({ status: 'idle' });
      setIsDownloading(false);
    }
  }, [isOpen]);

  useEffect(() => {
    if (!isOpen) return undefined;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [isOpen, onClose]);

  const customError = period === 'custom' ? customRangeError(from, to) : null;
  const range = useMemo(
    () => periodRange(period, new Date(), { from, to }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [period, from, to, isOpen]
  );
  const periodLabel = WALLET_EXPORT_PERIODS.find(p => p.value === period)?.label ?? '';

  // Load the credits whenever the period / centre changes (a custom range waits until it is valid).
  useEffect(() => {
    if (!isOpen) return undefined;
    if (customError) {
      setLoad({ status: 'idle' });
      return undefined;
    }
    const seq = ++requestSeq.current;
    setLoad({ status: 'loading' });
    const timer = setTimeout(() => {
      dispatch(exportWalletCredits({ facilityCode: facilityCode || undefined, ...range }))
        .unwrap()
        .then(data => {
          if (seq === requestSeq.current) setLoad({ status: 'ready', data });
        })
        .catch(err => {
          if (seq === requestSeq.current) {
            setLoad({ status: 'error', message: typeof err === 'string' ? err : 'Could not load the credits.' });
          }
        });
    }, 250);
    return () => clearTimeout(timer);
  }, [isOpen, facilityCode, range, customError, dispatch]);

  if (!isOpen) return null;

  const ready = load.status === 'ready' ? load.data : null;
  const count = ready?.summary.count ?? 0;
  const canDownload = Boolean(ready) && count > 0 && !isDownloading;

  const handleDownload = async () => {
    if (!ready || count === 0) return;
    setIsDownloading(true);
    const ctx: ExportContext = {
      centre: facilityCode || 'All centres',
      periodLabel,
      rangeLabel: describeRange(range),
      exportedBy: [user?.firstName, user?.lastName].filter(Boolean).join(' ').trim() || user?.email || '',
      exportedAt: new Date(),
    };
    const filename = walletExportFileName(facilityCode, range, format);
    try {
      if (format === 'csv') downloadFile(buildCsv(ready.transactions), filename);
      else await downloadWalletCreditsXlsx(ready, ctx, filename);
      toast.success(`Exported ${count} admin credit${count === 1 ? '' : 's'}`);
      onClose();
    } catch {
      toast.error('Could not create the file. Please try again.');
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div
      aria-label="Export admin credits"
      aria-modal="true"
      className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4"
      role="dialog"
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-center justify-between border-b border-[#B3DADA] bg-gradient-to-r from-[#F8FAFA] to-[#EDF5F5] px-6 py-5">
          <div>
            <h2 className="text-[18px] font-semibold text-[#21295A]">Export admin credits</h2>
            <p className="mt-0.5 text-[12px] text-gray-500">
              Money an admin added to members&apos; wallets. Booking refunds are not included.
            </p>
          </div>
          <button
            aria-label="Close"
            className="rounded-full p-1 text-[#21295A] transition-all hover:bg-white hover:shadow-md"
            type="button"
            onClick={onClose}
          >
            <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path d="M6 18L18 6M6 6l12 12" strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} />
            </svg>
          </button>
        </div>

        <div className="space-y-4 px-6 py-6">
          <div>
            <label className={labelCls} htmlFor="wallet-export-period">
              Period
            </label>
            <select
              className={inputCls}
              id="wallet-export-period"
              value={period}
              onChange={e => setPeriod(e.target.value as WalletExportPeriod)}
            >
              {WALLET_EXPORT_PERIODS.map(p => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
            {period !== 'custom' && (
              <p className="mt-1 text-[12px] text-gray-400">{describeRange(range)} · UTC days, weeks run Mon–Sun</p>
            )}
          </div>

          {period === 'custom' && (
            <div>
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className={labelCls} htmlFor="wallet-export-from">
                    From
                  </label>
                  <input
                    className={inputCls}
                    id="wallet-export-from"
                    max={to || undefined}
                    type="date"
                    value={from}
                    onChange={e => setFrom(e.target.value)}
                  />
                </div>
                <div>
                  <label className={labelCls} htmlFor="wallet-export-to">
                    To
                  </label>
                  <input
                    className={inputCls}
                    id="wallet-export-to"
                    min={from || undefined}
                    type="date"
                    value={to}
                    onChange={e => setTo(e.target.value)}
                  />
                </div>
              </div>
              {customError && <p className="mt-1 text-[12px] text-red-500">{customError}</p>}
            </div>
          )}

          <div>
            <span className={labelCls}>Centre</span>
            <p className="rounded-xl border border-gray-200 bg-gray-50 px-4 py-2.5 text-[14px] text-gray-600">
              {facilityCode || 'All centres'}
            </p>
          </div>

          <fieldset>
            <legend className={labelCls}>Format</legend>
            <div className="flex gap-4">
              {(
                [
                  ['xlsx', 'Excel (.xlsx)'],
                  ['csv', 'CSV (.csv)'],
                ] as const
              ).map(([value, label]) => (
                <label key={value} className="flex cursor-pointer items-center gap-2 text-[14px] text-[#21295A]">
                  <input
                    checked={format === value}
                    className="h-4 w-4 accent-[#21295A]"
                    name="wallet-export-format"
                    type="radio"
                    value={value}
                    onChange={() => setFormat(value)}
                  />
                  {label}
                </label>
              ))}
            </div>
            <p className="mt-1 text-[12px] text-gray-400">
              {format === 'xlsx'
                ? 'Three sheets: Transactions, Summary and By member.'
                : 'One table of the credits, opens in Excel or any spreadsheet.'}
            </p>
          </fieldset>

          <div aria-live="polite" className="rounded-xl border border-[#B3DADA] bg-[#F8FAFA] px-4 py-3 text-[13px]">
            {customError && <span className="text-gray-400">Choose both dates to see the credits.</span>}
            {!customError && load.status === 'loading' && <span className="text-gray-400">Loading…</span>}
            {!customError && load.status === 'error' && <span className="text-red-500">{load.message}</span>}
            {!customError && ready && count === 0 && (
              <span className="text-gray-500">No admin credits in this period.</span>
            )}
            {!customError && ready && count > 0 && (
              <div>
                <p className="font-semibold text-[#21295A]">
                  {count.toLocaleString()} credit{count === 1 ? '' : 's'}
                  {' · total '}
                  {ready.summary.byCurrency.map(c => formatMoney(c.total, c.currency)).join(' + ')}
                </p>
                {ready.summary.truncated && (
                  <p className="mt-1 text-[12px] text-amber-600">
                    More than {ready.summary.maxRows.toLocaleString()} credits match — only the newest{' '}
                    {ready.summary.maxRows.toLocaleString()} are included. Narrow the dates to export the rest.
                  </p>
                )}
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-3 border-t border-gray-100 px-6 py-4">
          <button
            className="rounded-lg border border-gray-200 px-4 py-2 text-[12px] font-semibold text-gray-600 transition hover:bg-gray-50"
            type="button"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            className="flex items-center gap-1.5 rounded-lg bg-[#21295A] px-4 py-2 text-[12px] font-semibold text-white shadow-sm transition hover:bg-[#2d3570] disabled:cursor-not-allowed disabled:opacity-40"
            disabled={!canDownload}
            type="button"
            onClick={handleDownload}
          >
            <svg fill="none" height={13} stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24" width={13}>
              <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" x2="12" y1="15" y2="3" />
            </svg>
            {isDownloading ? 'Preparing…' : 'Download'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ExportWalletModal;
