import { useEffect, useState } from 'react';

import { useDispatch } from 'react-redux';

import endpoints from '../../../constants/endpoints';
import api from '../../../services';
import { AppDispatch } from '../../../store/store';
import { fetchMemberViolationCounts } from '../../../store/tailgate/api';
import { TailgateSettings } from '../../../store/tailgate/types';
import { limitState, windowPhrase } from '../violationLimit';

import type { Member } from '../../../store/members/types';

interface Props {
  /** Set inside a centre (that centre's members only); omitted on the global page. */
  facilityCode?: string;
  /** A row was clicked — `total` is that member's all-time violation count. */
  onSelect: (member: Member, total: number) => void;
  /** Bumped by the parent after the limit settings change, to refetch the counts. */
  refreshKey: number;
}

const PAGE_SIZES = [10, 20, 50];

/** The member's plan code. The members list sends it flat as `subscriptionCode`; the nested
 *  `subscription` shape is kept as a fallback for other payloads. */
const planOf = (m: Member): string =>
  (m as Member & { subscriptionCode?: string }).subscriptionCode || m.subscription?.subscriptionCode || '';

/**
 * Every member with their all-time tailgate-violation count — click a row to open that
 * member's violations. Members come from the same Members
 * List API the Members page uses (search + paging); the counts are then fetched for
 * just that page in one call.
 */
const MembersTab = ({ facilityCode, onSelect, refreshKey }: Props) => {
  const dispatch = useDispatch<AppDispatch>();
  const [search, setSearch] = useState('');
  const [query, setQuery] = useState('');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(20);
  const [members, setMembers] = useState<Member[]>([]);
  const [total, setTotal] = useState(0);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [currentCounts, setCurrentCounts] = useState<Record<string, number>>({});
  const [settings, setSettings] = useState<TailgateSettings | null>(null);
  const [limits, setLimits] = useState<Record<string, number>>({});
  const [customIds, setCustomIds] = useState<string[]>([]);
  const [countsFailed, setCountsFailed] = useState(false);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // Debounce the search box into the applied query.
  useEffect(() => {
    const t = setTimeout(() => {
      setQuery(prev => (prev === search.trim() ? prev : search.trim()));
      setPage(0);
    }, 400);
    return () => clearTimeout(t);
  }, [search]);

  // Reset to page 1 when the centre changes.
  useEffect(() => {
    setPage(0);
  }, [facilityCode]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    api
      .post(endpoints.members.list, {
        skip: page * rowsPerPage,
        limit: rowsPerPage,
        ...(facilityCode ? { facilityCode } : {}),
        ...(query ? { search: query } : {}),
      })
      .then(async res => {
        if (cancelled) return;
        const list = (res.data?.data?.members as Member[]) ?? [];
        setMembers(list);
        setTotal(res.data?.data?.total ?? list.length);
        setCounts({});
        setCurrentCounts({});
        setLimits({});
        setCustomIds([]);
        setCountsFailed(false);
        const ids = list.map(m => m.userId).filter(Boolean);
        if (ids.length) {
          try {
            const r = await dispatch(fetchMemberViolationCounts(ids)).unwrap();
            if (!cancelled) {
              setCounts(r.counts ?? {});
              setCurrentCounts(r.currentCounts ?? r.counts ?? {});
              setSettings(r.settings ?? null);
              setLimits(r.limits ?? {});
              setCustomIds(r.customLimitIds ?? []);
            }
          } catch {
            if (!cancelled) setCountsFailed(true);
          }
        }
      })
      .catch(() => {
        if (!cancelled) {
          setMembers([]);
          setTotal(0);
          setError('Could not load members.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [dispatch, facilityCode, query, page, rowsPerPage, refreshKey]);

  const totalPages = Math.max(1, Math.ceil(total / rowsPerPage));
  const fullName = (m: Member) => `${m.firstName ?? ''} ${m.lastName ?? ''}`.trim();

  return (
    <>
      <div className="mb-4">
        <input
          aria-label="Search members"
          className="w-full max-w-sm rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-[13px] text-gray-700 outline-none transition focus:border-[#21295A] focus:bg-white focus:ring-2 focus:ring-[#21295A]/10"
          placeholder="Search by name, email or member ID…"
          type="text"
          value={search}
          onChange={e => setSearch(e.target.value)}
        />
      </div>

      {loading ? (
        <p className="py-10 text-center text-[13px] text-gray-400">Loading…</p>
      ) : error ? (
        <p className="py-10 text-center text-[13px] text-red-500">{error}</p>
      ) : members.length === 0 ? (
        <p className="py-10 text-center text-[13px] text-gray-400">No members found.</p>
      ) : (
        <div className="overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm">
          <table className="w-full border-collapse text-left">
            <thead>
              <tr className="border-b border-gray-100 bg-gray-50 text-[11px] uppercase tracking-wider text-gray-400">
                <th className="px-5 py-3 font-semibold">Member</th>
                <th className="px-5 py-3 font-semibold">Email</th>
                <th className="px-5 py-3 font-semibold">Plan</th>
                <th className="px-5 py-3 text-right font-semibold">
                  Violations
                  {settings && (settings.maxViolations || Object.keys(limits).length) ? (
                    <span className="ml-1 font-normal normal-case text-gray-400">
                      (counting {windowPhrase(settings.window)})
                    </span>
                  ) : null}
                </th>
              </tr>
            </thead>
            <tbody>
              {members.map(m => {
                const allTime = counts[m.userId] ?? 0;
                const n = currentCounts[m.userId] ?? allTime;
                const max = limits[m.userId] ?? null;
                const isCustom = customIds.includes(m.userId);
                const state = limitState(n, max);
                const badgeCls =
                  state === 'reached'
                    ? 'bg-red-600 text-white'
                    : state === 'near'
                      ? 'bg-amber-100 text-amber-700'
                      : n > 0
                        ? 'bg-red-100 text-red-700'
                        : 'bg-gray-100 text-gray-400';
                return (
                  <tr
                    key={m.userId}
                    className="cursor-pointer border-b border-gray-50 text-[13px] transition-colors hover:bg-gray-50"
                    onClick={() => onSelect(m, n)}
                  >
                    <td className="px-5 py-3 font-semibold text-[#21295A]">
                      <button
                        className="text-left font-semibold hover:underline"
                        type="button"
                        onClick={e => {
                          e.stopPropagation();
                          onSelect(m, n);
                        }}
                      >
                        {fullName(m) || '—'}
                      </button>
                    </td>
                    <td className="px-5 py-3 text-gray-600">{m.email || '—'}</td>
                    <td className="px-5 py-3 capitalize text-gray-600">{planOf(m) || '—'}</td>
                    <td className="px-5 py-3 text-right">
                      {countsFailed ? (
                        <span className="text-gray-400">—</span>
                      ) : (
                        <span
                          className={`inline-block min-w-[32px] rounded-lg px-2.5 py-1 text-center text-[12px] font-bold ${badgeCls}`}
                          title={
                            settings
                              ? `${n} counted (${windowPhrase(settings.window)}) · ${allTime} all time${isCustom ? ' · custom limit for this member' : ''}`
                              : `${allTime} all time`
                          }
                        >
                          {max ? `${n} / ${max}` : n}
                          {isCustom && <span aria-label="custom limit"> ✎</span>}
                        </span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>

          <div className="flex items-center justify-between border-t border-gray-100 bg-white px-4 py-3">
            <div className="flex items-center gap-2">
              <span className="text-xs text-gray-500">Rows per page:</span>
              <select
                className="rounded-md border border-gray-200 bg-white px-2 py-1 text-xs text-gray-700 focus:border-indigo-400 focus:outline-none"
                value={rowsPerPage}
                onChange={e => {
                  setRowsPerPage(parseInt(e.target.value, 10));
                  setPage(0);
                }}
              >
                {PAGE_SIZES.map(opt => (
                  <option key={opt} value={opt}>
                    {opt}
                  </option>
                ))}
              </select>
              <span className="text-xs text-gray-400">
                {page * rowsPerPage + 1}–{Math.min((page + 1) * rowsPerPage, total)} of {total}
              </span>
            </div>
            <div className="flex items-center gap-1">
              <button
                className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                disabled={page === 0}
                type="button"
                onClick={() => setPage(p => p - 1)}
              >
                ← Previous
              </button>
              <span className="px-2 text-xs text-gray-500">
                Page {page + 1} of {totalPages}
              </span>
              <button
                className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-medium text-gray-600 transition-colors hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                disabled={page >= totalPages - 1}
                type="button"
                onClick={() => setPage(p => p + 1)}
              >
                Next →
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export default MembersTab;
