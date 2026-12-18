import { useEffect, useRef, useState } from 'react';

import { toast } from 'react-hot-toast';
import { useDispatch } from 'react-redux';

import endpoints from '../../constants/endpoints';
import api from '../../services';
import { AppDispatch } from '../../store/store';
import { creditWallet } from '../../store/wallet/api';
import { LoaderSpinner } from '../Loader';

import type { WalletCreditLimitStatus, WalletCreditPendingResponse } from '../../store/wallet/types';

const MAX_CREDIT_AMOUNT = 2500;

export interface WalletMemberOption {
  userId: string;
  name: string;
  email: string;
}

interface CreditWalletModalProps {
  isOpen: boolean;
  onClose: () => void;
  /** Called after a successful credit, e.g. to refresh a transaction list. */
  onCredited?: () => void;
  /** Skip the member-picker step entirely — used from a member's own page,
   * where the member is already known from the page's own context. */
  presetMember?: WalletMemberOption;
  /** Scopes the member-picker's search to this centre. Only needed when
   * `presetMember` is omitted. */
  facilityCode?: string;
}

const CreditWalletModal = ({ isOpen, onClose, onCredited, presetMember, facilityCode }: CreditWalletModalProps) => {
  const dispatch = useDispatch<AppDispatch>();

  // Multiple members can be selected (when there's no presetMember) so the
  // SAME amount + reason can be credited to all of them in one action —
  // there's no batch endpoint server-side, so this fires one creditWallet
  // call per member and reports an aggregate result.
  const [selectedMembers, setSelectedMembers] = useState<WalletMemberOption[]>(presetMember ? [presetMember] : []);
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<WalletMemberOption[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const [amount, setAmount] = useState('');
  const [reason, setReason] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  // "Credit Wallet" doesn't submit directly — it first swaps to a one-more-look
  // confirmation step (amount + who it's going to) before the real credit fires.
  // There's no undo for a wallet credit, so this is worth the extra click.
  const [isConfirming, setIsConfirming] = useState(false);
  const [showMemberList, setShowMemberList] = useState(false);
  // Belt-and-suspenders against a double-submit: this endpoint has no
  // idempotency key server-side (unlike the booking flows), so a double-click
  // before `isSubmitting` re-renders could fire two real credits.
  const submitGuardRef = useRef(false);
  // The caller's own allowance. `unlimited` for a superadmin / anyone with no limit set; null
  // until loaded (the backend still enforces it either way — this only drives the wording).
  const [limitStatus, setLimitStatus] = useState<WalletCreditLimitStatus | null>(null);

  const loadLimit = () => {
    api
      .post(endpoints.wallets.creditLimit, {})
      .then(res => setLimitStatus((res.data?.data as WalletCreditLimitStatus) ?? null))
      .catch(() => setLimitStatus(null));
  };

  useEffect(() => {
    if (isOpen) {
      loadLimit();
      setSelectedMembers(presetMember ? [presetMember] : []);
      setQuery('');
      setResults([]);
      setAmount('');
      setReason('');
      setIsSubmitting(false);
      setIsConfirming(false);
      setShowMemberList(false);
      submitGuardRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Editing anything after reaching the confirm step drops back to editing —
  // never let a stale amount/reason/member-list get waved through by a
  // confirmation that was shown for different values.
  useEffect(() => {
    setIsConfirming(false);
  }, [amount, reason, selectedMembers]);

  useEffect(() => {
    if (presetMember || !query.trim() || query.trim().length < 2) {
      setResults([]);
      return;
    }
    let cancelled = false;
    setIsSearching(true);
    const t = setTimeout(() => {
      api
        .post(endpoints.members.list, { skip: 0, limit: 8, facilityCode, search: query.trim() })
        .then(res => {
          if (cancelled) return;
          const members = res.data?.data?.members || [];
          setResults(
            members.map((m: { userId: string; firstName: string; lastName: string; email: string }) => ({
              userId: m.userId,
              name: `${m.firstName} ${m.lastName}`.trim(),
              email: m.email,
            }))
          );
        })
        .catch(() => {
          if (!cancelled) setResults([]);
        })
        .finally(() => {
          if (!cancelled) setIsSearching(false);
        });
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [query, facilityCode, presetMember]);

  if (!isOpen) return null;

  const parsedAmount = Number(amount);
  // Same amount to every selected member, so the batch total is what the limit is checked against.
  const batchTotal = Number.isNaN(parsedAmount) ? 0 : parsedAmount * selectedMembers.length;
  const overLimit =
    !!limitStatus && !limitStatus.unlimited && limitStatus.remaining !== null && batchTotal > limitStatus.remaining;
  const canSubmit =
    selectedMembers.length > 0 &&
    amount.trim().length > 0 &&
    !Number.isNaN(parsedAmount) &&
    parsedAmount > 0 &&
    parsedAmount <= MAX_CREDIT_AMOUNT &&
    reason.trim().length >= 3 &&
    reason.trim().length <= 500;

  const handleSubmit = async () => {
    if (!canSubmit || submitGuardRef.current) return;
    submitGuardRef.current = true;
    setIsSubmitting(true);

    // No batch endpoint exists server-side — one call per selected member,
    // same amount + reason each, sequentially (not parallel) so a failure on
    // one member is easy to attribute rather than racing several writes at once.
    const results: { member: WalletMemberOption; ok: boolean; pending: boolean }[] = [];
    for (const member of selectedMembers) {
      try {
        const data = await dispatch(
          creditWallet({
            userId: member.userId,
            amount: parsedAmount,
            reason: reason.trim(),
            // The WHOLE batch is over the limit → every row goes to approval together, rather than
            // the first few slipping through directly and the rest being refused.
            ...(overLimit ? { requestApproval: true } : {}),
          })
        ).unwrap();
        // HTTP 202: nothing was credited, the amount went to a superadmin for approval.
        const pending = (data as WalletCreditPendingResponse | undefined)?.status === 'pending_approval';
        results.push({ member, ok: true, pending });
      } catch {
        results.push({ member, ok: false, pending: false });
      }
    }

    const succeeded = results.filter(r => r.ok);
    const failed = results.filter(r => !r.ok);
    const requested = succeeded.filter(r => r.pending);
    const credited = succeeded.filter(r => !r.pending);

    if (failed.length === 0 && requested.length > 0) {
      toast.success(
        credited.length === 0
          ? `Sent for approval: $${parsedAmount.toFixed(2)} for ${requested.length === 1 ? requested[0].member.name || requested[0].member.email : `${requested.length} members`}. Nothing is credited until a superadmin approves.`
          : `${credited.length} credited, ${requested.length} sent for approval.`,
        { duration: 8000 }
      );
    } else if (failed.length === 0) {
      toast.success(
        selectedMembers.length === 1
          ? `$${parsedAmount.toFixed(2)} credited to ${selectedMembers[0].name || selectedMembers[0].email}.`
          : `$${parsedAmount.toFixed(2)} credited to ${succeeded.length} members.`,
        { duration: 5000 }
      );
    } else {
      const failedNames = failed.map(f => f.member.name || f.member.email).join(', ');
      toast.error(`Credited ${succeeded.length} of ${selectedMembers.length}. Failed: ${failedNames}`, {
        duration: 8000,
      });
    }

    onCredited?.();
    onClose();
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4"
      role="button"
      tabIndex={0}
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={e => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <div className="w-full max-w-md overflow-hidden rounded-2xl bg-white shadow-2xl" role="dialog">
        <div className="flex items-center justify-between border-b border-[#B3DADA] bg-gradient-to-r from-[#F8FAFA] to-[#EDF5F5] px-6 py-5">
          <h2 className="text-[18px] font-semibold text-[#21295A]">Credit Wallet</h2>
          <button
            className="rounded-full p-1 text-[#21295A] transition-all hover:bg-white hover:shadow-md"
            onClick={onClose}
          >
            <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path d="M6 18L18 6M6 6l12 12" strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} />
            </svg>
          </button>
        </div>

        <div className="px-6 py-6">
          {!presetMember && (
            <div className="mb-4">
              <label
                className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-gray-500"
                htmlFor="wallet-member-search"
              >
                Members{' '}
                <span className="font-normal text-gray-400">
                  (select one or more — the same amount is credited to each)
                </span>
              </label>

              {selectedMembers.length > 0 && (
                <div className="mb-2 space-y-1.5">
                  {selectedMembers.map(member => (
                    <div
                      key={member.userId}
                      className="flex items-center justify-between rounded-xl border border-[#B3DADA] bg-[#21295A]/5 px-4 py-2.5"
                    >
                      <div>
                        <p className="text-[13px] font-medium text-[#21295A]">{member.name}</p>
                        <p className="text-[12px] text-gray-500">{member.email}</p>
                      </div>
                      <button
                        className="text-[12px] font-medium text-gray-500 hover:text-gray-700"
                        type="button"
                        onClick={() => setSelectedMembers(prev => prev.filter(m => m.userId !== member.userId))}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <input
                className="w-full rounded-xl border border-[#B3DADA] bg-white px-4 py-3 text-[14px] text-[#21295A] outline-none transition-all focus:border-[#21295A] focus:ring-2 focus:ring-[#21295A]/10"
                id="wallet-member-search"
                placeholder="Search by name or email…"
                type="text"
                value={query}
                onChange={e => setQuery(e.target.value)}
              />
              {isSearching && <p className="mt-2 text-[12px] text-gray-400">Searching…</p>}
              {!isSearching && results.length > 0 && (
                <div className="mt-2 max-h-48 space-y-1 overflow-y-auto rounded-xl border border-[#B3DADA] bg-white p-1.5">
                  {results
                    .filter(member => !selectedMembers.some(m => m.userId === member.userId))
                    .map(member => (
                      <button
                        key={member.userId}
                        className="w-full rounded-lg px-3 py-2 text-left transition-all hover:bg-[#21295A]/5"
                        type="button"
                        onClick={() => {
                          setSelectedMembers(prev => [...prev, member]);
                          setQuery('');
                          setResults([]);
                        }}
                      >
                        <p className="text-[13px] font-medium text-[#21295A]">{member.name}</p>
                        <p className="text-[12px] text-gray-500">{member.email}</p>
                      </button>
                    ))}
                </div>
              )}
              {!isSearching && query.trim().length >= 2 && results.length === 0 && (
                <p className="mt-2 text-[12px] text-gray-400">No members found.</p>
              )}
            </div>
          )}

          {limitStatus && !limitStatus.unlimited && limitStatus.limit !== null && (
            <div className="mb-4 rounded-xl border border-[#B3DADA] bg-[#F8FAFA] px-4 py-3 text-[13px] text-[#21295A]">
              Your wallet credit limit: <b>${limitStatus.limit.toFixed(2)}</b> · used{' '}
              <b>${limitStatus.used.toFixed(2)}</b> · remaining <b>${(limitStatus.remaining ?? 0).toFixed(2)}</b>
            </div>
          )}

          <div className="mb-4">
            <label
              className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-gray-500"
              htmlFor="wallet-credit-amount"
            >
              Amount (USD) <span className="text-red-500">*</span>
            </label>
            <div className="relative">
              <span className="absolute left-4 top-1/2 -translate-y-1/2 text-[14px] text-gray-400">$</span>
              <input
                className="w-full rounded-xl border border-[#B3DADA] bg-white py-3 pl-8 pr-4 text-[14px] text-[#21295A] outline-none transition-all focus:border-[#21295A] focus:ring-2 focus:ring-[#21295A]/10"
                id="wallet-credit-amount"
                max={MAX_CREDIT_AMOUNT}
                min={0.01}
                step="0.01"
                type="number"
                value={amount}
                onChange={e => setAmount(e.target.value)}
              />
            </div>
            {parsedAmount > MAX_CREDIT_AMOUNT && (
              <p className="mt-1 text-[12px] text-red-500">
                Capped at ${MAX_CREDIT_AMOUNT.toLocaleString()} per credit.
              </p>
            )}
            {overLimit && (
              <p className="mt-1 text-[12px] text-amber-600">
                {selectedMembers.length > 1 ? `$${batchTotal.toFixed(2)} in total` : 'This amount'} is more than your
                remaining limit (${(limitStatus?.remaining ?? 0).toFixed(2)}). It will be sent to a superadmin for
                approval — nothing is credited until they approve it.
              </p>
            )}
          </div>

          <div className="mb-1">
            <label
              className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-gray-500"
              htmlFor="wallet-credit-reason"
            >
              Reason <span className="text-red-500">*</span>
            </label>
            <textarea
              className="w-full rounded-xl border border-[#B3DADA] bg-white px-4 py-3 text-[14px] text-[#21295A] outline-none transition-all focus:border-[#21295A] focus:ring-2 focus:ring-[#21295A]/10"
              id="wallet-credit-reason"
              maxLength={500}
              rows={3}
              value={reason}
              onChange={e => setReason(e.target.value)}
            />
            <div className="mt-1 flex justify-between text-[12px]">
              <span className="text-red-500">
                {/* Only shown once the admin has started typing something too short —
                    not before they've typed anything at all (that's just the normal,
                    not-yet-filled-in state of a required field, not an error). */}
                {reason.trim().length > 0 && reason.trim().length < 3 ? 'At least 3 characters' : ' '}
              </span>
              <span className={reason.length >= 500 ? 'text-red-500' : 'text-gray-400'}>{reason.length}/500</span>
            </div>
          </div>
        </div>

        {isConfirming && (
          <div className="mx-6 mb-5 rounded-xl border border-[#B3DADA] bg-[#F8FAFA] px-4 py-3">
            <p className="text-[14px] font-semibold text-[#21295A]">
              {overLimit ? 'Request approval to credit' : 'Credit'} ${parsedAmount.toFixed(2)} to{' '}
              {selectedMembers.length === 1
                ? selectedMembers[0].name || selectedMembers[0].email
                : `${selectedMembers.length} members`}
              ?
            </p>
            {selectedMembers.length > 1 && (
              <button
                className="mt-1 text-[12px] font-medium text-[#21295A] underline"
                type="button"
                onClick={() => setShowMemberList(v => !v)}
              >
                {showMemberList ? 'Hide members' : 'View members'}
              </button>
            )}
            {selectedMembers.length > 1 && showMemberList && (
              <ul className="mt-2 max-h-28 space-y-0.5 overflow-y-auto text-[12px] text-gray-600">
                {selectedMembers.map(member => (
                  <li key={member.userId}>{member.name || member.email}</li>
                ))}
              </ul>
            )}
            <p className="mt-2 text-[12px] text-gray-500">
              {overLimit
                ? 'A superadmin will be notified. The wallet is credited only if they approve.'
                : "This can't be undone automatically — double-check before confirming."}
            </p>
          </div>
        )}

        <div className="flex justify-center gap-3 border-t border-[#E5F0F0] px-6 py-5">
          <button
            className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#21295A] px-4 py-3 text-[14px] font-medium text-white shadow-lg shadow-[#21295A]/20 transition-all hover:scale-[1.02] hover:bg-[#2d3570] hover:shadow-xl hover:shadow-[#21295A]/30 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:scale-100"
            disabled={!canSubmit || isSubmitting}
            onClick={() => (isConfirming ? handleSubmit() : setIsConfirming(true))}
          >
            {isSubmitting ? (
              <>
                <LoaderSpinner className="text-white" size="sm" />
                {overLimit ? 'Sending...' : 'Crediting...'}
              </>
            ) : isConfirming ? (
              overLimit ? (
                'Confirm Request'
              ) : (
                'Confirm Credit'
              )
            ) : overLimit ? (
              'Request Approval'
            ) : (
              'Credit Wallet'
            )}
          </button>
          <button
            className="rounded-xl border-2 border-[#B3DADA] px-4 py-3 text-[14px] font-medium text-[#21295A] transition-all hover:scale-[1.02] hover:border-[#21295A] hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:scale-100"
            disabled={isSubmitting}
            onClick={() => (isConfirming ? setIsConfirming(false) : onClose())}
          >
            {isConfirming ? 'Back' : 'Cancel'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default CreditWalletModal;
