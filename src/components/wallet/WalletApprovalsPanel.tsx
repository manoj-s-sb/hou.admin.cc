import { useCallback, useEffect, useState } from 'react';

import { toast } from 'react-hot-toast';

import endpoints from '../../constants/endpoints';
import api from '../../services';
import { LoaderSpinner } from '../Loader';

import type {
  WalletCreditRequestRow,
  WalletCreditRequestsResponse,
  WalletCreditRequestStatus,
} from '../../store/wallet/types';

interface WalletApprovalsPanelProps {
  /** Called after an approve/reject so the bell's pending badge can refresh. */
  onChanged?: () => void;
}

type Filter = WalletCreditRequestStatus | 'all';

const STATUS_STYLES: Record<WalletCreditRequestStatus, string> = {
  pending: 'bg-amber-50 text-amber-700',
  approved: 'bg-green-50 text-green-700',
  rejected: 'bg-red-50 text-red-700',
};

/**
 * Wallet credit requests a staff member raised because the credit was over their personal
 * limit. Shown to superadmins inside the bell panel. Nothing has been credited while a request
 * is pending: Approve credits the wallet now, Reject leaves it untouched. The first decision
 * wins — a request another superadmin already handled shows up as such.
 */
const WalletApprovalsPanel = ({ onChanged }: WalletApprovalsPanelProps) => {
  const [filter, setFilter] = useState<Filter>('pending');
  const [rows, setRows] = useState<WalletCreditRequestRow[]>([]);
  const [isLoading, setIsLoading] = useState(false);
  // The request being decided + which way, so its note box opens in place.
  const [deciding, setDeciding] = useState<{ id: string; action: 'approve' | 'reject' } | null>(null);
  const [note, setNote] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const load = useCallback((status: Filter) => {
    setIsLoading(true);
    api
      .post(endpoints.wallets.creditRequestsList, { status: status === 'all' ? undefined : status })
      .then(res => setRows(((res.data?.data as WalletCreditRequestsResponse) ?? { requests: [] }).requests))
      .catch(() => setRows([]))
      .finally(() => setIsLoading(false));
  }, []);

  useEffect(() => {
    load(filter);
  }, [filter, load]);

  const decide = (row: WalletCreditRequestRow, action: 'approve' | 'reject') => {
    setBusyId(row.id);
    api
      .post(action === 'approve' ? endpoints.wallets.creditRequestsApprove : endpoints.wallets.creditRequestsReject, {
        requestId: row.id,
        note: note.trim() || undefined,
      })
      .then(() => {
        toast.success(
          action === 'approve'
            ? `Approved — $${row.amount.toFixed(2)} credited to ${row.userName || 'the member'}.`
            : 'Request rejected.'
        );
      })
      .catch(() => {
        // The service already answers a lost race / double decision with a clear message (shown
        // by the global error handler); just refresh so the row shows its real state.
      })
      .finally(() => {
        setBusyId(null);
        setDeciding(null);
        setNote('');
        load(filter);
        onChanged?.();
      });
  };

  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-2">
        {(['pending', 'approved', 'rejected', 'all'] as Filter[]).map(f => (
          <button
            key={f}
            className={`rounded-full border px-3 py-1 text-[12px] font-semibold capitalize transition ${
              filter === f
                ? 'border-[#21295A] bg-[#21295A] text-white'
                : 'border-gray-200 bg-white text-gray-600 hover:border-[#21295A]/40'
            }`}
            type="button"
            onClick={() => setFilter(f)}
          >
            {f}
          </button>
        ))}
      </div>

      {isLoading && (
        <div className="flex justify-center py-10">
          <LoaderSpinner size="sm" />
        </div>
      )}

      {!isLoading && rows.length === 0 && (
        <div className="rounded-xl border border-gray-100 bg-white px-6 py-10 text-center shadow-sm">
          <p className="text-[14px] font-semibold text-[#21295A]">
            {filter === 'pending' ? 'No requests waiting for approval' : 'No requests found'}
          </p>
          <p className="mt-1 text-[12px] text-gray-500">
            Credits above a staff member&apos;s wallet limit show up here.
          </p>
        </div>
      )}

      {!isLoading && (
        <div className="space-y-3">
          {rows.map(row => (
            <div key={row.id} className="rounded-xl border border-gray-100 bg-white px-5 py-4 shadow-sm">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <p className="text-[14px] font-semibold text-[#21295A]">
                    ${row.amount.toFixed(2)} to {row.userName || row.userId}
                  </p>
                  <p className="mt-0.5 text-[12px] text-gray-500">
                    Requested by {row.requestedByName || row.requestedByEmail || row.requestedBy} ·{' '}
                    {new Date(row.createdAt).toLocaleString()}
                  </p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-1 text-[11px] font-semibold capitalize ${STATUS_STYLES[row.status]}`}
                >
                  {row.status}
                </span>
              </div>

              <p className="mt-2 text-[13px] text-gray-700">
                <span className="font-semibold text-gray-500">Reason: </span>
                {row.reason}
              </p>
              {typeof row.remainingAtRequest === 'number' && (
                <p className="mt-0.5 text-[12px] text-gray-400">
                  Their remaining limit at the time: ${row.remainingAtRequest.toFixed(2)}
                </p>
              )}

              {row.status !== 'pending' && (
                <p className="mt-2 text-[12px] text-gray-500">
                  {row.status === 'approved' ? 'Approved' : 'Rejected'} by {row.decidedByName || 'an admin'}
                  {row.decidedAt ? ` · ${new Date(row.decidedAt).toLocaleString()}` : ''}
                  {row.decisionNote ? ` · “${row.decisionNote}”` : ''}
                </p>
              )}

              {row.status === 'pending' && deciding?.id !== row.id && (
                <div className="mt-3 flex gap-2">
                  <button
                    className="rounded-lg bg-[#21295A] px-3.5 py-1.5 text-[12px] font-semibold text-white transition hover:bg-[#2d3570] disabled:opacity-50"
                    disabled={busyId !== null}
                    type="button"
                    onClick={() => {
                      setDeciding({ id: row.id, action: 'approve' });
                      setNote('');
                    }}
                  >
                    Approve
                  </button>
                  <button
                    className="rounded-lg border border-red-200 px-3.5 py-1.5 text-[12px] font-semibold text-red-600 transition hover:bg-red-50 disabled:opacity-50"
                    disabled={busyId !== null}
                    type="button"
                    onClick={() => {
                      setDeciding({ id: row.id, action: 'reject' });
                      setNote('');
                    }}
                  >
                    Reject
                  </button>
                </div>
              )}

              {row.status === 'pending' && deciding?.id === row.id && (
                <div className="mt-3 rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <p className="text-[12px] font-semibold text-[#21295A]">
                    {deciding.action === 'approve'
                      ? `Approve and credit $${row.amount.toFixed(2)} now?`
                      : 'Reject this request? Nothing will be credited.'}
                  </p>
                  <textarea
                    className="mt-2 w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-[13px] text-gray-700 outline-none focus:border-[#21295A] focus:ring-2 focus:ring-[#21295A]/10"
                    maxLength={500}
                    placeholder="Note for the requester (optional)"
                    rows={2}
                    value={note}
                    onChange={e => setNote(e.target.value)}
                  />
                  <div className="mt-2 flex gap-2">
                    <button
                      className={`rounded-lg px-3.5 py-1.5 text-[12px] font-semibold text-white transition disabled:opacity-50 ${
                        deciding.action === 'approve'
                          ? 'bg-[#21295A] hover:bg-[#2d3570]'
                          : 'bg-red-600 hover:bg-red-700'
                      }`}
                      disabled={busyId !== null}
                      type="button"
                      onClick={() => decide(row, deciding.action)}
                    >
                      {busyId === row.id
                        ? 'Working…'
                        : deciding.action === 'approve'
                          ? 'Confirm approve'
                          : 'Confirm reject'}
                    </button>
                    <button
                      className="rounded-lg border border-gray-200 px-3.5 py-1.5 text-[12px] font-semibold text-gray-600 transition hover:bg-white disabled:opacity-50"
                      disabled={busyId !== null}
                      type="button"
                      onClick={() => setDeciding(null)}
                    >
                      Cancel
                    </button>
                  </div>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
};

export default WalletApprovalsPanel;
