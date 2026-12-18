import { useEffect, useState } from 'react';

import { useDispatch } from 'react-redux';

import endpoints from '../../../constants/endpoints';
import api from '../../../services';
import { AppDispatch } from '../../../store/store';
import { fetchMemberViolationCounts } from '../../../store/tailgate/api';
import { MemberViolationCountsResult, TailgateLog } from '../../../store/tailgate/types';
import { getAvatarData } from '../utils';

import MemberLimitStrip from './MemberLimitStrip';
import ViolationsTab from './ViolationsTab';

interface Props {
  userId: string;
  name: string;
  /** The member's all-time total (every centre) — drives the badge. */
  total: number;
  /** Set inside a centre: only that centre's violation rows are listed. */
  facilityCode?: string;
  onBack: () => void;
  onVideoClick: (row: TailgateLog) => void;
}

/**
 * One member's violations, laid out exactly like the Violations tab (member card with
 * the count badge, rows grouped by date with event / lane door / video / admin note).
 * Fetches its own page of events by exact memberId, so it never disturbs the main list.
 */
const MemberViolationsView = ({ userId, name, total, facilityCode, onBack, onVideoClick }: Props) => {
  const dispatch = useDispatch<AppDispatch>();
  // This member's counts + limit (custom or default); refetched after the limit is changed.
  const [info, setInfo] = useState<MemberViolationCountsResult | null>(null);
  const [infoKey, setInfoKey] = useState(0);
  useEffect(() => {
    let cancelled = false;
    dispatch(fetchMemberViolationCounts([userId]))
      .unwrap()
      .then(r => {
        if (!cancelled) setInfo(r);
      })
      .catch(() => {
        if (!cancelled) setInfo(null);
      });
    return () => {
      cancelled = true;
    };
  }, [dispatch, userId, infoKey]);
  const allTime = info?.counts?.[userId] ?? total;
  const [logs, setLogs] = useState<TailgateLog[]>([]);
  const [rowTotal, setRowTotal] = useState(0);
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(20);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError('');
    api
      .post(endpoints.tailgate.createEvent, {
        type: 'violation',
        memberId: userId,
        skip: page * rowsPerPage,
        limit: rowsPerPage,
        ...(facilityCode ? { facilityCode } : {}),
      })
      .then(res => {
        if (cancelled) return;
        const data = res.data?.data;
        setLogs((data?.events as TailgateLog[]) ?? []);
        setRowTotal(data?.total ?? 0);
      })
      .catch(() => {
        if (!cancelled) {
          setLogs([]);
          setRowTotal(0);
          setError('Could not load this member’s violations.');
        }
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [userId, facilityCode, page, rowsPerPage]);

  const { ini, ab, ac } = getAvatarData(name);
  const actors = logs.length
    ? [{ name: name || null, memberId: userId, ini, ab, ac, actorType: 'member', incidents: logs }]
    : [];
  const totalPages = Math.max(1, Math.ceil(rowTotal / rowsPerPage));

  return (
    <>
      <button
        className="mb-4 flex items-center gap-1 text-[13px] font-semibold text-[#21295A] hover:underline"
        type="button"
        onClick={onBack}
      >
        ← Back to members
      </button>

      {info && (
        <MemberLimitStrip
          current={info.currentCounts?.[userId] ?? allTime}
          isCustom={(info.customLimitIds ?? []).includes(userId)}
          limit={info.limits?.[userId] ?? null}
          settings={info.settings}
          userId={userId}
          onChanged={() => setInfoKey(k => k + 1)}
        />
      )}

      {error ? (
        <p className="py-10 text-center text-[13px] text-red-500">{error}</p>
      ) : !loading && logs.length === 0 ? (
        <div className="rounded-xl border border-gray-100 bg-white px-5 py-8 text-center shadow-sm">
          <p className="text-[14px] font-bold text-[#21295A]">{name || 'Member'}</p>
          <p className="mt-1 text-[13px] text-gray-400">
            {allTime > 0
              ? `${allTime} violation${allTime > 1 ? 's' : ''} on record, none at this centre.`
              : 'No violations recorded.'}
          </p>
        </div>
      ) : (
        <ViolationsTab
          actors={actors}
          isLoading={loading}
          memberViolationCounts={{ [userId]: allTime }}
          page={page}
          rowsPerPage={rowsPerPage}
          totalPages={totalPages}
          totalRows={rowTotal}
          onPageChange={setPage}
          onRowsPerPageChange={n => {
            setRowsPerPage(n);
            setPage(0);
          }}
          onVideoClick={onVideoClick}
        />
      )}
    </>
  );
};

export default MemberViolationsView;
