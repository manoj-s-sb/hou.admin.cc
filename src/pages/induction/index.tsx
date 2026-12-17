import { useEffect, useMemo, useRef, useState } from 'react';

import { toast } from 'react-hot-toast';
import { useDispatch, useSelector } from 'react-redux';
import { useLocation, useNavigate, useSearchParams } from 'react-router-dom';

import CompletedToggleButton from '../../components/CompletedToggleButton';
import FilterBar, { FilterBarField } from '../../components/FilterBar';
import { LoaderSpinner } from '../../components/Loader';
import StatusChips, { StatusChip } from '../../components/StatusChips';
import DataTable from '../../components/Table/DataTable';
import { ColumnDef, TableColumn } from '../../components/Table/types';
import { buildRoute } from '../../constants/routes';
import { useCentreNav } from '../../contexts/CentreNavContext';
import { useScopedFacilityCode } from '../../hooks/useScopedFacilityCode';
import { inductionList, updateInductionBookingStatus } from '../../store/induction/api';
import { countCompletedWhere, fetchBookingTotal } from '../../store/induction/counts';
import { AppDispatch, RootState } from '../../store/store';
import { formatDateAsAuthored, formatTimeRangeAsAuthored } from '../../utils/dateUtils';
import { logger } from '../../utils/logger';
import { ALL_DAYS, resolveWorkingDate, todayInZone } from '../../utils/workingList';

type FilterState = {
  date: string;
  search: string;
  status: string;
};

/** Default view = the working list: every open (not completed) booking, today's first.
 * (`status: 'open'` means "not completed"; an empty `date` means every day). */
const WORKING_STATUS = 'open';

const defaultFilters: FilterState = {
  date: '',
  search: '',
  status: WORKING_STATUS,
};

/** Extra list-query args for the working-list view (soonest slot first, no completed rows). */
const workingArgs = (status: string, today: string) =>
  status === WORKING_STATUS ? { excludeCompleted: true, sort: 'todayFirst' as const, today } : {};

/** The backend's `BookingListRequest` rejects a request with neither `date` nor
 * `startDate`+`endDate` set (see booking_models.py's _validate_date_or_range) —
 * there is no "no date filter, return everything" mode. So whenever no exact
 * date is picked, fall back to a startDate/endDate range wide enough to be
 * "everything in practice" (2000-01-01 through 2099-12-31), rather than
 * restricting to just the current calendar month — a narrower default was
 * silently hiding real past/future inductions (e.g. one booked last month)
 * any time the admin hadn't already set an exact date. */
const ALL_TIME_RANGE = { startDate: '2000-01-01', endDate: '2099-12-31' };

const dateParamsFor = (date: string): { date: string; startDate?: string; endDate?: string } =>
  date ? { date } : { date: '', ...ALL_TIME_RANGE };

function parseFiltersFromSearchParams(searchParams: URLSearchParams): FilterState {
  return {
    date: searchParams.get('date') ?? '',
    search: searchParams.get('search') ?? '',
    status: searchParams.get('status') ?? WORKING_STATUS,
  };
}

function filtersToSearchParams(filters: FilterState): Record<string, string> {
  const params: Record<string, string> = {};
  if (filters.date) params.date = filters.date;
  if (filters.search.trim()) params.search = filters.search.trim();
  if (filters.status) params.status = filters.status;
  return params;
}

const statusMap: Record<string, { label: string; className: string }> = {
  completed: { label: 'Completed', className: 'bg-green-100 text-green-700' },
  confirmed: { label: 'Pending Activation', className: 'bg-yellow-100 text-yellow-700' },
  cancelled: { label: 'Cancelled', className: 'bg-red-100 text-red-700' },
  noshow: { label: 'No Show', className: 'bg-orange-100 text-orange-700' },
};

// The backend's `status` is 'completed' once induction steps are done, regardless
// of whether the subscription was actually activated (see viewInduction.tsx's own
// fix for the same distinction) -- re-label it here too, so a row isn't shown as
// fully "Completed" before Activate Subscription has actually been clicked.
const PENDING_MEMBERSHIP_STATUSES = new Set(['pendingactivation', 'inactive']);
const PARTIAL_COMPLETED_STATUS = { label: 'Partial Completed', className: 'bg-amber-100 text-amber-700' };

/** True for a row the Status column would render as "Partial Completed" —
 * every induction step is done (`status === 'completed'`) but Activate
 * Subscription hasn't actually been clicked yet. Shared by the column's own
 * renderCell and the Status filter below so the two can never drift apart. */
const isPartialCompleted = (row: { status?: string; subscriptionStatus?: string }): boolean => {
  const subscriptionStatus = row?.subscriptionStatus ?? '';
  const isSubscriptionActivated = Boolean(subscriptionStatus) && !PENDING_MEMBERSHIP_STATUSES.has(subscriptionStatus);
  return row?.status === 'completed' && !isSubscriptionActivated;
};

/** Status filter value -> the backend's own `status` param. The backend only
 * knows raw `status` ('completed' covers both a true completion and a
 * Partial Completed one — see isPartialCompleted) — "Partial Completed" is a
 * client-only split of that same backend value, applied afterwards (see
 * `applyClientStatusFilter`), not something the backend can filter on directly. */
const toBackendStatus = (status: string): string => {
  if (status === 'pending') return 'confirmed';
  if (status === 'all' || status === WORKING_STATUS) return '';
  if (status === 'partialcompleted') return 'completed';
  return status;
};

/** The extra client-side narrowing "Completed"/"Partial Completed" need on top
 * of the backend's shared 'completed' status — everything else already comes
 * back pre-filtered by the backend, so this is a no-op for any other value. */
const applyClientStatusFilter = <T extends { status?: string; subscriptionStatus?: string }>(
  rows: T[],
  status: string
): T[] => {
  if (status === 'completed') return rows.filter(r => r.status === 'completed' && !isPartialCompleted(r));
  if (status === 'partialcompleted') return rows.filter(isPartialCompleted);
  return rows;
};

const Induction = () => {
  const {
    inductionList: inductionListData,
    isLoading,
    updatingBookingCode,
  } = useSelector((state: RootState) => state.induction);
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const location = useLocation();
  const [searchParams, setSearchParams] = useSearchParams();

  const [filters, setFilters] = useState<FilterState>(() => parseFiltersFromSearchParams(searchParams));
  // Undo works the same way from either "No Show" or "Cancelled" — fromStatus
  // just drives the confirmation copy, the actual API call is identical either way.
  const [undoConfirm, setUndoConfirm] = useState<{
    userId: string;
    bookingCode: string;
    fromStatus: 'noshow' | 'cancelled';
  } | null>(null);
  const [cancelConfirm, setCancelConfirm] = useState<{ userId: string; bookingCode: string } | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  const facilityCode = useScopedFacilityCode();
  const { activeCentre } = useCentreNav();
  // "Today" is the centre's calendar day, not the viewer's.
  const today = todayInZone(activeCentre?.timezone);
  const resolveDate = (raw: string) => resolveWorkingDate(raw);

  const applyFilters = () => {
    const params = filtersToSearchParams(filters);
    setSearchParams(params, { replace: true });
  };

  // Status chip counts — follow the applied Date + Search, independent of which
  // status is selected. Fetched locally (never dispatched to Redux).
  // undefined = still loading, null = failed, number = loaded.
  const [statusCounts, setStatusCounts] = useState<Record<string, number | null | undefined>>({});
  const countsRequestRef = useRef(0);

  const loadStatusCounts = (date: string, search: string) => {
    const requestId = (countsRequestRef.current += 1);
    const query = { type: 'inductionbooking', ...dateParamsFor(date), search, facilityCode };
    // A newer request started meanwhile — its results win, so drop this one's.
    const isCurrent = () => requestId === countsRequestRef.current;
    // One retry: a request that fails on a cold page load (token refresh, cold
    // backend) shouldn't leave a chip stuck on a dash.
    const withRetry = <T,>(run: () => Promise<T>): Promise<T> => run().catch(() => run());

    const known: Record<string, number | null> = {};
    const publish = (key: string, value: number | null) => {
      if (!isCurrent()) return;
      known[key] = value;
      const next: Record<string, number | null | undefined> = { [key]: value };
      if (key === 'completedTotal' || key === 'partialcompleted') {
        // "Completed" = the backend's 'completed' minus the client-side Partial
        // Completed split, so it can only be shown once both have arrived.
        const { completedTotal, partialcompleted } = known;
        if (completedTotal === undefined || partialcompleted === undefined) next.completed = undefined;
        else if (completedTotal === null || partialcompleted === null) next.completed = null;
        else next.completed = Math.max(0, completedTotal - partialcompleted);
      }
      setStatusCounts(prev => ({ ...prev, ...next }));
    };
    // Each chip fills in as soon as ITS OWN count arrives — the slow Partial
    // Completed split (pages through every completed row) no longer holds the
    // other five chips back on a dash.
    const load = (key: string, run: () => Promise<number>) => {
      withRetry(run)
        .then(value => publish(key, value))
        .catch(() => publish(key, null));
    };

    load('all', () => fetchBookingTotal(query, ''));
    load('pending', () => fetchBookingTotal(query, 'confirmed'));
    load('noshow', () => fetchBookingTotal(query, 'noshow'));
    load('cancelled', () => fetchBookingTotal(query, 'cancelled'));
    load('completedTotal', () => fetchBookingTotal(query, 'completed'));
    // "Partial Completed" is a client-only split of the backend's 'completed'.
    load('partialcompleted', () => countCompletedWhere(query, isPartialCompleted));
  };

  /** Re-runs the currently-applied list query — used after any status change
   * (undo, cancel) so the row's new status reflects immediately. */
  const refetchInductionList = () => {
    const applied = parseFiltersFromSearchParams(searchParams);
    dispatch(
      inductionList({
        ...dateParamsFor(resolveDate(applied.date)),
        page: inductionListData?.page || 1,
        type: 'inductionbooking',
        listLimit: inductionListData?.limit || 20,
        search: applied.search,
        status: toBackendStatus(applied.status),
        ...workingArgs(applied.status, today),
        facilityCode,
      })
    );
    // A status change (undo/cancel) shifts the chip counts too.
    loadStatusCounts(resolveDate(applied.date), applied.search);
  };

  useEffect(() => {
    setFilters(parseFiltersFromSearchParams(searchParams));
  }, [searchParams]);

  // Live search: apply the Search box on its own, debounced, as the user types
  // — Date/Status still need "Apply Filters".
  useEffect(() => {
    const t = setTimeout(() => {
      setSearchParams(filtersToSearchParams(filters), { replace: true });
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [filters.search]);

  useEffect(() => {
    const applied = parseFiltersFromSearchParams(searchParams);
    dispatch(
      inductionList({
        ...dateParamsFor(resolveDate(applied.date)),
        page: 1,
        type: 'inductionbooking',
        listLimit: inductionListData?.limit || 20,
        search: applied.search,
        status: toBackendStatus(applied.status),
        ...workingArgs(applied.status, today),
        facilityCode,
      })
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch, searchParams, facilityCode, today]);

  // Chip counts only depend on the applied Date + Search (+ centre), so a status
  // change alone doesn't refetch them.
  const appliedDate = resolveDate(searchParams.get('date') ?? '');
  const appliedSearch = searchParams.get('search') ?? '';
  useEffect(() => {
    loadStatusCounts(appliedDate, appliedSearch);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [appliedDate, appliedSearch, facilityCode]);

  // Clicking a status chip behaves like picking it in the Status dropdown and
  // hitting Apply.
  const handleChipSelect = (status: string) => {
    const next: FilterState = { ...filters, status };
    setFilters(next);
    setSearchParams(filtersToSearchParams(next), { replace: true });
  };

  const statusChips: StatusChip[] = [
    { value: 'all', label: 'Total', count: statusCounts.all, tone: 'indigo' },
    { value: 'pending', label: 'Pending Activation', count: statusCounts.pending, tone: 'amber' },
    { value: 'completed', label: 'Completed', count: statusCounts.completed, tone: 'green' },
    { value: 'partialcompleted', label: 'Partial Completed', count: statusCounts.partialcompleted, tone: 'teal' },
    { value: 'noshow', label: 'No Show', count: statusCounts.noshow, tone: 'orange' },
    { value: 'cancelled', label: 'Cancelled', count: statusCounts.cancelled, tone: 'red' },
  ];

  const currentPage = inductionListData?.page ? inductionListData.page - 1 : 0;
  const rowsPerPage = inductionListData?.limit || 20;

  // "Completed" and "Partial Completed" share the same backend `status` value
  // (see toBackendStatus) -- the backend returns every 'completed' row for
  // either, and this narrows the page down to just the one the admin actually
  // picked. A no-op for every other filter value, which is already exactly
  // what the backend returned.
  const displayedRows = useMemo(
    () => applyClientStatusFilter(inductionListData?.bookings || [], filters.status),
    [inductionListData?.bookings, filters.status]
  );

  const inductionColumns: ColumnDef[] = useMemo(
    () => [
      {
        field: 'S.No',
        headerName: 'S.No',
        width: 60,
        sortable: false,
        renderCell: params => {
          const serialNumber = currentPage * rowsPerPage + (params.index || 0) + 1;
          return <span className="text-[13px] font-medium text-gray-400">{serialNumber}</span>;
        },
      },
      {
        field: 'firstName',
        headerName: 'Name',
        flex: 1.2,
        sortable: true,
        renderCell: params => {
          const firstName = params.row?.firstName || '';
          const lastName = params.row?.lastName || '';
          const fullName = `${firstName} ${lastName}`.trim();
          return (
            <div>
              <p className="text-[13px] font-semibold text-[#21295A]">{fullName}</p>
              <p className="text-[11px] text-gray-400">{params.row?.email || ''}</p>
            </div>
          );
        },
        valueGetter: params => {
          return `${params.row?.firstName || ''} ${params.row?.lastName || ''}`.trim();
        },
      },
      {
        field: 'bookingCode',
        headerName: 'Booking Date',
        flex: 1,
        sortable: false,
        renderCell: params => (
          <span className="text-[13px] text-gray-700">{formatDateAsAuthored(params.row?.timeSlot?.startTime)}</span>
        ),
        valueGetter: params => formatDateAsAuthored(params.row?.timeSlot?.startTime),
      },
      {
        field: 'Slot Time',
        headerName: 'Slot Time',
        flex: 1,
        sortable: true,
        renderCell: params => {
          const startTime = params.row?.timeSlot?.startTime;
          const endTime = params.row?.timeSlot?.endTime;
          if (!startTime || !endTime) return <span className="text-gray-400">—</span>;
          return <span className="text-[13px] text-gray-700">{formatTimeRangeAsAuthored(startTime, endTime)}</span>;
        },
        valueGetter: params => {
          const startTime = params.row?.timeSlot?.startTime;
          const endTime = params.row?.timeSlot?.endTime;
          if (!startTime || !endTime) return '';
          return formatTimeRangeAsAuthored(startTime, endTime);
        },
      },
      {
        field: 'onboardingType',
        headerName: 'Plan',
        flex: 0.9,
        sortable: true,
        renderCell: params => {
          const type = params.row?.subscriptionCode || '';
          const label =
            type === 'standard' ? 'Standard' : type === 'premium' ? 'Premium' : type === 'family' ? 'Family' : type;
          return (
            <span className="rounded-md bg-gray-100 px-2 py-0.5 text-[12px] font-medium text-gray-600">{label}</span>
          );
        },
        valueGetter: params => {
          const type = params.row?.subscriptionCode || '';
          if (type === 'standard') return 'Standard';
          if (type === 'premium') return 'Premium';
          if (type === 'family') return 'Family';
          return type;
        },
      },
      {
        field: 'status',
        headerName: 'Status',
        flex: 1,
        sortable: true,
        renderCell: params => {
          const status = params.row?.status || '';
          const { label, className } = isPartialCompleted(params.row)
            ? PARTIAL_COMPLETED_STATUS
            : statusMap[status] || { label: status, className: 'bg-gray-100 text-gray-600' };
          return <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${className}`}>{label}</span>;
        },
      },
      {
        field: 'updatedByName',
        headerName: 'Completed By',
        flex: 1,
        sortable: false,
        renderCell: params => {
          // A genuinely-completed row (not Partial Completed) with no admin
          // attribution means the subscription was activated through some
          // path other than this portal's own Activate Subscription button
          // (mark_induction_activated is the only place updatedByName is
          // ever set for a completed induction) — "System" says that plainly
          // instead of reading like missing data.
          const isGenuinelyCompleted = params.row?.status === 'completed' && !isPartialCompleted(params.row);
          const label = params.row?.updatedByName || (isGenuinelyCompleted ? 'System' : '—');
          return <span className="text-[13px] text-gray-700">{label}</span>;
        },
        valueGetter: params => params.row?.updatedByName || '',
      },
      {
        field: 'actions',
        headerName: 'Actions',
        width: 200,
        sortable: false,
        renderCell: params => {
          const handleStatusUpdate = (status: string) => {
            dispatch(
              updateInductionBookingStatus({
                userId: params.row.userId,
                bookingCode: params.row.bookingCode,
                status,
              })
            )
              .unwrap()
              .then(res => {
                if (res?.status === 'success') {
                  const applied = parseFiltersFromSearchParams(searchParams);
                  dispatch(
                    inductionList({
                      ...dateParamsFor(resolveDate(applied.date)),
                      page: inductionListData?.page || 1,
                      type: 'inductionbooking',
                      listLimit: inductionListData?.limit || 20,
                      search: applied.search,
                      status: toBackendStatus(applied.status),
                      ...workingArgs(applied.status, today),
                      facilityCode,
                    })
                  );
                  toast.success('Induction status updated successfully!');
                } else {
                  toast.error('Failed to update induction status!');
                }
              })
              .catch(err => {
                logger.error('Failed to update induction status', err);
                toast.error(err || 'Failed to update induction status!');
              });
          };

          const isNoShow = params.row?.status === 'noshow';
          const isCancelled = params.row?.status === 'cancelled';
          const isConfirmed = params.row?.status === 'confirmed';
          const isRowUpdating = updatingBookingCode === params.row?.bookingCode;
          return (
            <div className="flex items-center gap-2">
              {!isNoShow && (
                <button
                  className="rounded-lg border border-[#21295A]/20 bg-[#21295A]/5 px-3 py-1.5 text-[12px] font-semibold text-[#21295A] transition-all hover:bg-[#21295A] hover:text-white"
                  title="View induction details"
                  onClick={e => {
                    e.stopPropagation();
                    navigate(buildRoute.viewInduction(params.row.userId), {
                      state: { listSearch: location.search, facilityCode },
                    });
                  }}
                >
                  View
                </button>
              )}
              {isConfirmed && (
                <button
                  className="rounded-lg border border-orange-200 bg-orange-50 px-3 py-1.5 text-[12px] font-semibold text-orange-700 transition-all hover:bg-orange-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={isRowUpdating}
                  title="Mark as no show"
                  onClick={e => {
                    e.stopPropagation();
                    handleStatusUpdate('noshow');
                  }}
                >
                  {isRowUpdating ? <LoaderSpinner className="text-current" size="xs" /> : 'No Show'}
                </button>
              )}
              {isConfirmed && (
                <button
                  className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-[12px] font-semibold text-red-700 transition-all hover:bg-red-600 hover:text-white disabled:cursor-not-allowed disabled:opacity-60"
                  disabled={isRowUpdating}
                  title="Cancel this induction booking"
                  onClick={e => {
                    e.stopPropagation();
                    setCancelReason('');
                    setCancelConfirm({ userId: params.row.userId, bookingCode: params.row.bookingCode });
                  }}
                >
                  Cancel
                </button>
              )}
              {isNoShow && (
                <button
                  className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-[12px] font-semibold text-blue-700 transition-all hover:bg-blue-600 hover:text-white"
                  title="Undo no show"
                  onClick={e => {
                    e.stopPropagation();
                    setUndoConfirm({
                      userId: params.row.userId,
                      bookingCode: params.row.bookingCode,
                      fromStatus: 'noshow',
                    });
                  }}
                >
                  Undo
                </button>
              )}
              {isCancelled && (
                <button
                  className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-[12px] font-semibold text-blue-700 transition-all hover:bg-blue-600 hover:text-white"
                  title="Undo cancellation"
                  onClick={e => {
                    e.stopPropagation();
                    setUndoConfirm({
                      userId: params.row.userId,
                      bookingCode: params.row.bookingCode,
                      fromStatus: 'cancelled',
                    });
                  }}
                >
                  Undo
                </button>
              )}
            </div>
          );
        },
      },
    ],
    [
      currentPage,
      rowsPerPage,
      dispatch,
      navigate,
      location.search,
      searchParams,
      inductionListData?.page,
      inductionListData?.limit,
      updatingBookingCode,
      facilityCode,
      today,
    ]
  );

  return (
    <div className="w-full">
      {/* ── Page Header ─────────────────────────────────────── */}
      <div className="mb-5 flex items-center justify-between gap-3 border-b border-gray-100 pb-4">
        <div>
          <h1 className="text-[18px] font-bold tracking-tight text-[#21295A]">Induction</h1>
          <p className="mt-1 text-[12px] font-medium text-gray-400">Manage induction bookings and attendance</p>
        </div>
        {/* Completed bookings leave the working list; this toggles a completed-only view. */}
        <CompletedToggleButton
          active={filters.status === 'completed'}
          onClick={() => handleChipSelect(filters.status === 'completed' ? WORKING_STATUS : 'completed')}
        />
      </div>

      {/* ── Status chips ────────────────────────────────────── */}
      <StatusChips active={filters.status} chips={statusChips} title="Induction Overview" onSelect={handleChipSelect} />

      {/* ── Filter Bar ──────────────────────────────────────── */}
      <FilterBar
        fields={
          [
            {
              kind: 'search',
              key: 'induction-search-filter',
              label: 'Search',
              placeholder: 'Search by name, email or phone…',
              value: filters.search,
              onChange: v => setFilters(prev => ({ ...prev, search: v })),
            },
            {
              kind: 'date',
              key: 'induction-date-filter',
              label: 'Date',
              // Empty date = every day (today's bookings are listed first).
              value: filters.date === ALL_DAYS ? '' : filters.date,
              onChange: v => setFilters(prev => ({ ...prev, date: v || ALL_DAYS })),
            },
            {
              kind: 'select',
              key: 'induction-status-filter',
              label: 'Status',
              value: filters.status,
              onChange: v => setFilters(prev => ({ ...prev, status: v })),
              options: [
                { value: WORKING_STATUS, label: 'Open (not completed)' },
                { value: 'all', label: 'All Statuses' },
                { value: 'pending', label: 'Pending Activation' },
                { value: 'completed', label: 'Completed' },
                { value: 'partialcompleted', label: 'Partial Completed' },
                { value: 'noshow', label: 'No Show' },
                { value: 'cancelled', label: 'Cancelled' },
              ],
            },
          ] as FilterBarField[]
        }
        isLoading={isLoading}
        onApply={applyFilters}
        onReset={() => {
          setFilters(defaultFilters);
          setSearchParams({ status: WORKING_STATUS }, { replace: true });
          // Date/Search already at their defaults means the counts effect won't
          // re-run on its own — refresh so Reset also recovers a failed count.
          if (!appliedDate && !appliedSearch) loadStatusCounts('', '');
        }}
      />

      {/* ── Induction Table ─────────────────────────────────── */}
      <div className="overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm">
        <DataTable
          columns={inductionColumns.map(
            (col): TableColumn => ({
              id: col.field,
              label: col.headerName,
              minWidth: col.minWidth,
              width: col.width,
              sortable: col.sortable !== false,
              renderCell: col.renderCell
                ? (value, row, index) => col.renderCell?.({ value, row, index })
                : col.valueGetter
                  ? (value, row) => col.valueGetter?.({ value, row, index: 0 }) || ''
                  : undefined,
              sortValue: row => {
                if (col.field === 'firstName')
                  return `${row?.firstName || ''} ${row?.lastName || ''}`.trim().toLowerCase();
                if (col.field === 'email') return (row?.email || '').toLowerCase();
                if (col.field === 'Slot Time') return row?.timeSlot?.startTime || '';
                if (col.field === 'onboardingType') return row?.subscriptionCode || '';
                if (col.field === 'status') return row?.status || '';
                if (col.field === 'bookingCode') return row?.timeSlot?.startTime || '';
                if (col.field === 'S.No' || col.field === 'actions') return '';
                return row?.[col.field] || '';
              },
            })
          )}
          data={displayedRows}
          emptyState={{
            icon: (
              <svg className="mb-4 h-16 w-16 text-gray-300" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path
                  d="M17 20h5v-2a3 3 0 00-5.356-1.857M17 20H7m10 0v-2c0-.656-.126-1.283-.356-1.857M7 20H2v-2a3 3 0 015.356-1.857M7 20v-2c0-.656.126-1.283.356-1.857m0 0a5.002 5.002 0 019.288 0M15 7a3 3 0 11-6 0 3 3 0 016 0zm6 3a2 2 0 11-4 0 2 2 0 014 0zM7 10a2 2 0 11-4 0 2 2 0 014 0z"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth={1.5}
                />
              </svg>
            ),
            subtitle: 'Try adjusting your search criteria',
            title: 'No induction bookings found',
          }}
          getRowId={row => row.userId || row.bookingCode}
          loading={isLoading}
          page={inductionListData?.page ? inductionListData.page - 1 : 0}
          rowsPerPage={inductionListData?.limit || 20}
          serverSide={true}
          totalRows={inductionListData?.total || 0}
          onPageChange={(page: number) => {
            const pageNumber = page + 1;
            dispatch(
              inductionList({
                page: pageNumber,
                ...dateParamsFor(resolveDate(filters.date)),
                type: 'inductionbooking',
                listLimit: inductionListData?.limit || 20,
                search: filters.search,
                status: toBackendStatus(filters.status),
                ...workingArgs(filters.status, today),
                facilityCode,
              })
            );
          }}
          onRowClick={row => {
            navigate(buildRoute.viewInduction(row.userId), { state: { listSearch: location.search, facilityCode } });
          }}
          onRowsPerPageChange={(rowsPerPage: number) => {
            dispatch(
              inductionList({
                page: 1,
                ...dateParamsFor(resolveDate(filters.date)),
                type: 'inductionbooking',
                listLimit: rowsPerPage,
                search: filters.search,
                status: toBackendStatus(filters.status),
                ...workingArgs(filters.status, today),
                facilityCode,
              })
            );
          }}
          onSortChange={_sort => {
            /* client-side sort handled by DataTable */
          }}
        />
      </div>

      {/* ── Undo No Show / Undo Cancel Modal ────────────────── */}
      {undoConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="border-b border-gray-100 px-5 py-4">
              <h3 className="text-[15px] font-bold text-[#21295A]">
                {undoConfirm.fromStatus === 'cancelled' ? 'Undo Cancellation' : 'Undo No Show'}
              </h3>
            </div>
            <div className="px-5 py-4">
              <p className="text-[13px] text-gray-500">
                Change status from{' '}
                <span
                  className={`font-semibold ${undoConfirm.fromStatus === 'cancelled' ? 'text-red-600' : 'text-orange-600'}`}
                >
                  {undoConfirm.fromStatus === 'cancelled' ? 'Cancelled' : 'No Show'}
                </span>{' '}
                back to <span className="font-semibold text-yellow-600">Pending Activation</span>?
              </p>
            </div>
            <div className="flex justify-end gap-2 border-t border-gray-100 px-5 py-3">
              <button
                className="rounded-lg border border-gray-200 px-4 py-2 text-[12px] font-semibold text-gray-600 transition hover:bg-gray-50"
                type="button"
                onClick={() => setUndoConfirm(null)}
              >
                Cancel
              </button>
              <button
                className="rounded-lg bg-[#21295A] px-4 py-2 text-[12px] font-semibold text-white transition hover:bg-[#2d3570] disabled:opacity-50"
                disabled={updatingBookingCode === undoConfirm.bookingCode}
                type="button"
                onClick={() => {
                  dispatch(
                    updateInductionBookingStatus({
                      userId: undoConfirm.userId,
                      bookingCode: undoConfirm.bookingCode,
                      status: 'confirmed',
                    })
                  )
                    .unwrap()
                    .then(res => {
                      if (res?.status === 'success') {
                        refetchInductionList();
                        toast.success('Status changed back to Pending!');
                      } else {
                        toast.error('Failed to update status!');
                      }
                    })
                    .catch(err => toast.error(err || 'Failed to update status!'))
                    .finally(() => setUndoConfirm(null));
                }}
              >
                {updatingBookingCode === undoConfirm.bookingCode ? 'Updating…' : 'Yes, Undo'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Cancel Booking Modal ─────────────────────────────── */}
      {cancelConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="border-b border-gray-100 px-5 py-4">
              <h3 className="text-[15px] font-bold text-[#21295A]">Cancel Induction Booking</h3>
            </div>
            <div className="px-5 py-4">
              <p className="mb-3 text-[13px] text-gray-500">
                Are you sure you want to cancel this induction booking? This can be undone later if needed.
              </p>
              <label
                className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-gray-400"
                htmlFor="cancel-reason"
              >
                Reason <span className="font-normal normal-case text-gray-400">(optional)</span>
              </label>
              <textarea
                className="w-full resize-none rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-[13px] text-gray-700 outline-none transition focus:border-[#21295A] focus:bg-white focus:ring-2 focus:ring-[#21295A]/10"
                id="cancel-reason"
                placeholder="e.g. Member requested reschedule"
                rows={2}
                value={cancelReason}
                onChange={e => setCancelReason(e.target.value)}
              />
            </div>
            <div className="flex justify-end gap-2 border-t border-gray-100 px-5 py-3">
              <button
                className="rounded-lg border border-gray-200 px-4 py-2 text-[12px] font-semibold text-gray-600 transition hover:bg-gray-50"
                type="button"
                onClick={() => setCancelConfirm(null)}
              >
                Keep Booking
              </button>
              <button
                className="rounded-lg bg-red-600 px-4 py-2 text-[12px] font-semibold text-white transition hover:bg-red-700 disabled:opacity-50"
                disabled={updatingBookingCode === cancelConfirm.bookingCode}
                type="button"
                onClick={() => {
                  dispatch(
                    updateInductionBookingStatus({
                      userId: cancelConfirm.userId,
                      bookingCode: cancelConfirm.bookingCode,
                      status: 'cancelled',
                      reason: cancelReason.trim() || undefined,
                    })
                  )
                    .unwrap()
                    .then(res => {
                      if (res?.status === 'success') {
                        refetchInductionList();
                        toast.success('Induction booking cancelled.');
                      } else {
                        toast.error('Failed to cancel booking!');
                      }
                    })
                    .catch(err => toast.error(err || 'Failed to cancel booking!'))
                    .finally(() => setCancelConfirm(null));
                }}
              >
                {updatingBookingCode === cancelConfirm.bookingCode ? 'Cancelling…' : 'Yes, Cancel Booking'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Induction;
