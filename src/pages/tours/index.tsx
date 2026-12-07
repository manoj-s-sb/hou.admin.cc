import { useEffect, useRef, useState } from 'react';

import { toast } from 'react-hot-toast';
import { useDispatch, useSelector } from 'react-redux';

import CompletedToggleButton from '../../components/CompletedToggleButton';
import FilterBar, { FilterBarField } from '../../components/FilterBar';
import { LoaderSpinner } from '../../components/Loader';
import StatusChips, { StatusChip } from '../../components/StatusChips';
import DataTable from '../../components/Table/DataTable';
import { ColumnDef, TableColumn } from '../../components/Table/types';
import { useCentreNav } from '../../contexts/CentreNavContext';
import { useScopedFacilityCode } from '../../hooks/useScopedFacilityCode';
import { addTourNote, inductionList, updateTourStatus } from '../../store/induction/api';
import { fetchBookingTotal } from '../../store/induction/counts';
import { Induction } from '../../store/induction/types';
import { AppDispatch, RootState } from '../../store/store';
import { formatDateAsAuthored, formatDateTimeAsAuthored, formatTimeRangeAsAuthored } from '../../utils/dateUtils';
import { logger } from '../../utils/logger';
import { ALL_DAYS, resolveWorkingDate, todayInZone } from '../../utils/workingList';
import { AddLeadModal } from '../waitlist';

/** The backend's `BookingListRequest` rejects a request with neither `date` nor
 * `startDate`+`endDate` set (see booking_models.py's _validate_date_or_range) —
 * there is no "no date filter, return everything" mode. So whenever no exact
 * date is picked, fall back to a startDate/endDate range wide enough to be
 * "everything in practice" (2000-01-01 through 2099-12-31), rather than
 * restricting to just the current calendar month — a narrower default was
 * silently hiding real past/future tours any time the admin hadn't already
 * set an exact date. */
const ALL_TIME_RANGE = { startDate: '2000-01-01', endDate: '2099-12-31' };

/** Default view = the working list: every open (not completed) tour, today's first.
 * (status 'open' means "not completed"; an empty date means every day). */
const WORKING_STATUS = 'open';

/** Backend status for a UI status value ('open'/'all' = no single status). */
const toBackendStatus = (status: string): string => {
  if (status === 'pending') return 'confirmed';
  if (status === 'all' || status === WORKING_STATUS) return '';
  return status;
};

/** Extra list-query args for the working list (soonest slot first, no completed rows). */
const workingArgs = (status: string, today: string) =>
  status === WORKING_STATUS ? { excludeCompleted: true, sort: 'todayFirst' as const, today } : {};

const statusMap: Record<string, { label: string; className: string }> = {
  completed: { label: 'Completed', className: 'bg-green-100 text-green-700' },
  confirmed: { label: 'Pending', className: 'bg-yellow-100 text-yellow-700' },
  pending: { label: 'Pending', className: 'bg-yellow-100 text-yellow-700' },
  cancelled: { label: 'Cancelled', className: 'bg-red-100 text-red-700' },
  noshow: { label: 'No Show', className: 'bg-orange-100 text-orange-700' },
};

const Tours = () => {
  const dispatch = useDispatch<AppDispatch>();
  const { inductionList: inductionListData, isLoading } = useSelector((state: RootState) => state.induction);

  const [selectedDate, setSelectedDate] = useState('');
  const [searchFilter, setSearchFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState(WORKING_STATUS);
  // Undo works the same way from either "No Show" or "Cancelled" — fromStatus
  // just drives the confirmation copy, the actual API call is identical either way.
  const [undoConfirm, setUndoConfirm] = useState<{
    userId: string;
    bookingCode: string;
    fromStatus: 'noshow' | 'cancelled';
  } | null>(null);
  const [cancelConfirm, setCancelConfirm] = useState<{ userId: string; bookingCode: string } | null>(null);
  const [cancelReason, setCancelReason] = useState('');
  // NS-6: the row currently open in the View detail panel. Kept as just the
  // bookingCode + a snapshot for display — the LIVE row (with up-to-date
  // notes) is looked up from the Redux list below on every render, so a note
  // just added shows immediately without needing a refetch.
  const [viewBookingCode, setViewBookingCode] = useState<string | null>(null);
  const [noteText, setNoteText] = useState('');
  const [addingNote, setAddingNote] = useState(false);
  // NS-7: Enquiries stays manual — this only pre-fills the existing Add Enquiry
  // form with the tour visitor's details so staff don't retype them.
  const [addLeadFor, setAddLeadFor] = useState<Induction | null>(null);
  const facilityCode = useScopedFacilityCode();
  const { activeCentre } = useCentreNav();
  // "Today" is the centre's calendar day, not the viewer's.
  const today = todayInZone(activeCentre?.timezone);
  const resolveDate = (raw: string) => resolveWorkingDate(raw);

  const viewRow = viewBookingCode
    ? (inductionListData.bookings.find(b => b.bookingCode === viewBookingCode) ?? null)
    : null;

  const currentLimit = inductionListData.limit || 20;

  // Status chip counts — follow the currently applied Date + Search, independent
  // of which status is selected. Fetched locally (never dispatched to Redux).
  const [statusCounts, setStatusCounts] = useState<Record<string, number | null>>({});
  const countsRequestRef = useRef(0);

  const loadStatusCounts = (date: string, search: string) => {
    const requestId = (countsRequestRef.current += 1);
    const query = {
      type: 'tourbooking',
      ...(date ? { date } : ALL_TIME_RANGE),
      search,
      facilityCode,
    };
    const statuses: [string, string][] = [
      ['all', ''],
      ['pending', 'confirmed'],
      ['completed', 'completed'],
      ['noshow', 'noshow'],
      ['cancelled', 'cancelled'],
    ];
    Promise.all(
      statuses.map(([key, backendStatus]) =>
        fetchBookingTotal(query, backendStatus)
          .then(total => [key, total] as const)
          .catch(() => [key, null] as const)
      )
    ).then(entries => {
      // A newer request started meanwhile — drop this stale result.
      if (requestId === countsRequestRef.current) setStatusCounts(Object.fromEntries(entries));
    });
  };

  const applyFilters = (page = 1, limit = currentLimit, statusOverride?: string) => {
    const effectiveStatus = statusOverride ?? statusFilter;
    // Counts only depend on Date + Search, so skip the refetch when merely paging.
    if (page === 1) {
      loadStatusCounts(resolveDate(selectedDate), searchFilter);
    }
    // No exact date picked → default to the current month (same range the unified
    // Calendar page shows by default), instead of sending date: '' which the
    // backend rejects outright (previously caused the list to silently show
    // "No tours found" even when a tour existed later this month).
    const resolvedDate = resolveDate(selectedDate);
    const dateParams = resolvedDate ? { date: resolvedDate } : ALL_TIME_RANGE;
    dispatch(
      inductionList({
        date: '',
        ...dateParams,
        page,
        type: 'tourbooking',
        listLimit: limit,
        search: searchFilter,
        status: toBackendStatus(effectiveStatus),
        ...workingArgs(effectiveStatus, today),
        facilityCode,
      })
    );
  };

  // Clicking a status chip behaves like picking it in the Status dropdown and
  // hitting Apply — the new status is passed straight through since the
  // setState below wouldn't be visible to applyFilters' closure yet.
  const handleChipSelect = (status: string) => {
    setStatusFilter(status);
    applyFilters(1, currentLimit, status);
  };

  const statusChips: StatusChip[] = [
    { value: 'all', label: 'Total', count: statusCounts.all, tone: 'indigo' },
    { value: 'pending', label: 'Pending', count: statusCounts.pending, tone: 'amber' },
    { value: 'completed', label: 'Completed', count: statusCounts.completed, tone: 'green' },
    { value: 'noshow', label: 'No Show', count: statusCounts.noshow, tone: 'orange' },
    { value: 'cancelled', label: 'Cancelled', count: statusCounts.cancelled, tone: 'red' },
  ];

  useEffect(() => {
    applyFilters();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch, facilityCode, today]);

  // Live search: apply the Search box on its own, debounced, as the user types
  // — Date/Status still need "Apply Filters".
  useEffect(() => {
    const t = setTimeout(() => {
      applyFilters(1, currentLimit);
    }, 400);
    return () => clearTimeout(t);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchFilter]);

  const tourColumns: ColumnDef[] = [
    {
      field: 'S.No',
      headerName: 'S.No',
      width: 60,
      sortable: false,
      renderCell: params => {
        const currentPage = inductionListData.page || 1;
        const limit = inductionListData.limit || 20;
        const index = (currentPage - 1) * limit + params.index + 1;
        return <span className="text-[13px] font-medium text-gray-400">{index}</span>;
      },
      valueGetter: params => {
        const currentPage = inductionListData.page || 1;
        const limit = inductionListData.limit || 20;
        return (currentPage - 1) * limit + params.index + 1;
      },
    },
    {
      field: 'firstName',
      headerName: 'Name',
      flex: 1.2,
      sortable: true,
      renderCell: params => {
        const fullName = `${params.row?.firstName || ''} ${params.row?.lastName || ''}`.trim();
        return (
          <div>
            <p className="text-[13px] font-semibold text-[#21295A]">{fullName}</p>
            <p className="text-[11px] text-gray-400">{params.row?.email || ''}</p>
          </div>
        );
      },
      valueGetter: params => `${params.row?.firstName || ''} ${params.row?.lastName || ''}`.trim(),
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
      field: 'status',
      headerName: 'Status',
      flex: 1,
      sortable: true,
      renderCell: params => {
        const status = params.row?.status || 'pending';
        const { label, className } = statusMap[status] || { label: status, className: 'bg-gray-100 text-gray-600' };
        return <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${className}`}>{label}</span>;
      },
    },
    {
      field: 'updatedByName',
      headerName: 'Completed By',
      flex: 1,
      sortable: false,
      renderCell: params => <span className="text-[13px] text-gray-700">{params.row?.updatedByName || '—'}</span>,
      valueGetter: params => params.row?.updatedByName || '',
    },
    {
      field: 'actions',
      headerName: 'Actions',
      width: 360,
      sortable: false,
      renderCell: params => {
        const handleStatusUpdate = (status: string) => {
          dispatch(
            updateTourStatus({
              userId: params.row.userId,
              bookingCode: params.row.bookingCode,
              status,
            })
          )
            .unwrap()
            .then(res => {
              if (res?.status === 'success') {
                applyFilters();
                toast.success('Tour status updated successfully!');
              } else {
                toast.error('Failed to update tour status!');
              }
            })
            .catch(err => {
              logger.error('Failed to update tour status', err);
              toast.error(err || 'Failed to update tour status!');
            });
        };

        // NS-6: View is always available, regardless of status — it's the only
        // way to see a tour's details or write a follow-up note.
        const viewButton = (
          <button
            className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[12px] font-semibold text-gray-600 transition-all hover:bg-gray-50"
            onClick={() => setViewBookingCode(params.row.bookingCode)}
          >
            View
          </button>
        );

        if (params.row?.status === 'noshow' || params.row?.status === 'cancelled') {
          return (
            <div className="flex items-center gap-2">
              {viewButton}
              <button
                className="rounded-lg border border-blue-200 bg-blue-50 px-3 py-1.5 text-[12px] font-semibold text-blue-700 transition-all hover:bg-blue-600 hover:text-white"
                onClick={() =>
                  setUndoConfirm({
                    userId: params.row.userId,
                    bookingCode: params.row.bookingCode,
                    fromStatus: params.row.status,
                  })
                }
              >
                Undo
              </button>
            </div>
          );
        }

        if (params.row?.status !== 'confirmed') {
          return <div className="flex items-center gap-2">{viewButton}</div>;
        }

        return (
          <div className="flex items-center gap-2">
            {viewButton}
            <button
              className="rounded-lg border border-green-200 bg-green-50 px-3 py-1.5 text-[12px] font-semibold text-green-700 transition-all hover:bg-green-600 hover:text-white"
              onClick={() => handleStatusUpdate('completed')}
            >
              {isLoading ? <LoaderSpinner className="text-current" size="xs" /> : 'Complete'}
            </button>
            <button
              className="rounded-lg border border-red-200 bg-red-50 px-3 py-1.5 text-[12px] font-semibold text-red-700 transition-all hover:bg-red-600 hover:text-white"
              onClick={() => {
                setCancelReason('');
                setCancelConfirm({ userId: params.row.userId, bookingCode: params.row.bookingCode });
              }}
            >
              Cancel
            </button>
            <button
              className="rounded-lg border border-orange-200 bg-orange-50 px-3 py-1.5 text-[12px] font-semibold text-orange-700 transition-all hover:bg-orange-600 hover:text-white"
              onClick={() => handleStatusUpdate('noshow')}
            >
              {isLoading ? <LoaderSpinner className="text-current" size="xs" /> : 'No Show'}
            </button>
          </div>
        );
      },
    },
  ];

  return (
    <div className="w-full">
      {/* ── Page Header ─────────────────────────────────────── */}
      <div className="mb-5 flex items-center justify-between gap-3 border-b border-gray-100 pb-4">
        <div>
          <h1 className="text-[18px] font-bold tracking-tight text-[#21295A]">Tour List</h1>
          <p className="mt-1 text-[12px] font-medium text-gray-400">Manage tour bookings and attendance</p>
        </div>
        {/* Completed tours leave the working list; this toggles a completed-only view. */}
        <CompletedToggleButton
          active={statusFilter === 'completed'}
          count={statusCounts.completed}
          onClick={() => handleChipSelect(statusFilter === 'completed' ? WORKING_STATUS : 'completed')}
        />
      </div>

      {/* ── Status chips ────────────────────────────────────── */}
      <StatusChips active={statusFilter} chips={statusChips} title="Tour Overview" onSelect={handleChipSelect} />

      {/* ── Filter Bar ──────────────────────────────────────── */}
      <FilterBar
        fields={
          [
            {
              kind: 'search',
              key: 'tour-search-filter',
              label: 'Search',
              placeholder: 'Search by name, email or phone…',
              value: searchFilter,
              onChange: setSearchFilter,
            },
            {
              kind: 'date',
              key: 'tour-date-filter',
              label: 'Date',
              // Empty date = every day (today's bookings are listed first).
              value: selectedDate === ALL_DAYS ? '' : selectedDate,
              onChange: v => setSelectedDate(v || ALL_DAYS),
            },
            {
              kind: 'select',
              key: 'tour-status-filter',
              label: 'Status',
              value: statusFilter,
              onChange: setStatusFilter,
              options: [
                { value: WORKING_STATUS, label: 'Open (not completed)' },
                { value: 'all', label: 'All Statuses' },
                { value: 'pending', label: 'Pending' },
                { value: 'completed', label: 'Completed' },
                { value: 'noshow', label: 'No Show' },
                { value: 'cancelled', label: 'Cancelled' },
              ],
            },
          ] as FilterBarField[]
        }
        onApply={() => applyFilters(1, currentLimit)}
        onReset={() => {
          setSearchFilter('');
          setSelectedDate('');
          setStatusFilter(WORKING_STATUS);
          loadStatusCounts('', '');
          dispatch(
            inductionList({
              date: '',
              ...ALL_TIME_RANGE,
              page: 1,
              type: 'tourbooking',
              listLimit: currentLimit,
              search: '',
              status: '',
              ...workingArgs(WORKING_STATUS, today),
              facilityCode,
            })
          );
        }}
      />

      {/* ── Tours Table ─────────────────────────────────────── */}
      <div className="overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm">
        <DataTable
          columns={tourColumns.map(
            (col): TableColumn => ({
              id: col.field,
              label: col.headerName,
              minWidth: col.minWidth,
              width: col.width,
              sortable: col.sortable !== false,
              renderCell: col.renderCell
                ? (value, row, index) => col.renderCell?.({ value, row, index })
                : col.valueGetter
                  ? (value, row, index) => col.valueGetter?.({ value, row, index }) || ''
                  : undefined,
            })
          )}
          data={inductionListData.bookings}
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
            title: 'No tours found',
          }}
          getRowId={row => row.bookingCode || row.userId}
          loading={isLoading}
          page={(inductionListData.page || 1) - 1}
          rowsPerPage={inductionListData.limit || 20}
          serverSide={true}
          totalRows={inductionListData.total}
          onPageChange={(page: number) => {
            const limit = inductionListData.limit || 20;
            const newPage = page + 1;
            if (newPage !== (inductionListData.page || 1)) {
              applyFilters(newPage, limit);
            }
          }}
          onRowsPerPageChange={(rowsPerPage: number) => {
            applyFilters(1, rowsPerPage);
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
                back to <span className="font-semibold text-yellow-600">Pending</span>?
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
                disabled={isLoading}
                type="button"
                onClick={() => {
                  dispatch(
                    updateTourStatus({
                      userId: undoConfirm.userId,
                      bookingCode: undoConfirm.bookingCode,
                      status: 'confirmed',
                    })
                  )
                    .unwrap()
                    .then(res => {
                      if (res?.status === 'success') {
                        applyFilters();
                        toast.success('Status changed back to Pending!');
                      } else {
                        toast.error('Failed to update status!');
                      }
                    })
                    .catch(err => toast.error(err || 'Failed to update status!'))
                    .finally(() => setUndoConfirm(null));
                }}
              >
                {isLoading ? 'Updating…' : 'Yes, Undo'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Cancel Tour Modal ─────────────────────────────────── */}
      {cancelConfirm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-sm overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="border-b border-gray-100 px-5 py-4">
              <h3 className="text-[15px] font-bold text-[#21295A]">Cancel Tour Booking</h3>
            </div>
            <div className="px-5 py-4">
              <p className="mb-3 text-[13px] text-gray-500">
                Are you sure you want to cancel this tour booking? This can be undone later if needed.
              </p>
              <label
                className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-gray-400"
                htmlFor="tour-cancel-reason"
              >
                Reason <span className="font-normal normal-case text-gray-400">(optional)</span>
              </label>
              <textarea
                className="w-full resize-none rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-[13px] text-gray-700 outline-none transition focus:border-[#21295A] focus:bg-white focus:ring-2 focus:ring-[#21295A]/10"
                id="tour-cancel-reason"
                placeholder="e.g. Visitor requested reschedule"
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
                disabled={isLoading}
                type="button"
                onClick={() => {
                  dispatch(
                    updateTourStatus({
                      userId: cancelConfirm.userId,
                      bookingCode: cancelConfirm.bookingCode,
                      status: 'cancelled',
                      reason: cancelReason.trim() || undefined,
                    })
                  )
                    .unwrap()
                    .then(res => {
                      if (res?.status === 'success') {
                        applyFilters();
                        toast.success('Tour booking cancelled.');
                      } else {
                        toast.error('Failed to cancel booking!');
                      }
                    })
                    .catch(err => toast.error(err || 'Failed to cancel booking!'))
                    .finally(() => setCancelConfirm(null));
                }}
              >
                {isLoading ? 'Cancelling…' : 'Yes, Cancel Booking'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Tour Detail / Notes Modal (NS-6) ───────────────────── */}
      {viewRow && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="flex max-h-[85vh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-start justify-between border-b border-gray-100 px-5 py-4">
              <div>
                <h3 className="text-[15px] font-bold text-[#21295A]">
                  {`${viewRow.firstName || ''} ${viewRow.lastName || ''}`.trim() || 'Tour visitor'}
                </h3>
                <p className="mt-0.5 text-[12px] text-gray-400">{viewRow.email || '—'}</p>
              </div>
              <button
                aria-label="Close"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-50"
                type="button"
                onClick={() => {
                  setViewBookingCode(null);
                  setNoteText('');
                }}
              >
                ×
              </button>
            </div>

            <div className="flex-1 overflow-y-auto px-5 py-4">
              <div className="mb-5 grid grid-cols-2 gap-3 rounded-xl border border-gray-100 bg-gray-50 p-3 text-[13px]">
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">Phone</p>
                  <p className="text-gray-700">{viewRow.phone || '—'}</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">Status</p>
                  {(() => {
                    const { label, className } = statusMap[viewRow.status] || statusMap.confirmed;
                    return (
                      <span
                        className={`inline-block rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${className}`}
                      >
                        {label}
                      </span>
                    );
                  })()}
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">Booking Date</p>
                  <p className="text-gray-700">{formatDateAsAuthored(viewRow.timeSlot?.startTime)}</p>
                </div>
                <div>
                  <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">Slot Time</p>
                  <p className="text-gray-700">
                    {viewRow.timeSlot?.startTime && viewRow.timeSlot?.endTime
                      ? formatTimeRangeAsAuthored(viewRow.timeSlot.startTime, viewRow.timeSlot.endTime)
                      : '—'}
                  </p>
                </div>
                {viewRow.updatedByName && (
                  <div className="col-span-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">Completed By</p>
                    <p className="text-gray-700">{viewRow.updatedByName}</p>
                  </div>
                )}
              </div>

              <div className="mb-2 text-[12px] font-bold uppercase tracking-wider text-gray-400">Notes</div>
              <div className="mb-3 space-y-2">
                {(viewRow.notes ?? []).length === 0 ? (
                  <p className="text-[13px] text-gray-400">No notes yet.</p>
                ) : (
                  (viewRow.notes ?? []).map((note, i) => (
                    <div key={i} className="rounded-lg border border-gray-100 bg-gray-50 p-2.5">
                      <p className="text-[13px] text-gray-700">{note.text}</p>
                      <p className="mt-1 text-[11px] text-gray-400">
                        {note.createdByName || 'Admin'} · {formatDateTimeAsAuthored(note.createdAt)}
                      </p>
                    </div>
                  ))
                )}
              </div>

              <textarea
                className="w-full resize-none rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-[13px] text-gray-700 outline-none transition focus:border-[#21295A] focus:bg-white focus:ring-2 focus:ring-[#21295A]/10"
                placeholder="Add a note about how the tour went, next steps, etc…"
                rows={2}
                value={noteText}
                onChange={e => setNoteText(e.target.value)}
              />
              <div className="mt-2 flex justify-end">
                <button
                  className="rounded-lg bg-[#21295A] px-3.5 py-1.5 text-[12px] font-semibold text-white transition hover:bg-[#2d3570] disabled:cursor-not-allowed disabled:opacity-50"
                  disabled={!noteText.trim() || addingNote}
                  type="button"
                  onClick={() => {
                    setAddingNote(true);
                    dispatch(
                      addTourNote({ userId: viewRow.userId, bookingCode: viewRow.bookingCode, text: noteText.trim() })
                    )
                      .unwrap()
                      .then(() => {
                        setNoteText('');
                        toast.success('Note added');
                      })
                      .catch(err => toast.error(err || 'Failed to add note'))
                      .finally(() => setAddingNote(false));
                  }}
                >
                  {addingNote ? 'Adding…' : 'Add Note'}
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between border-t border-gray-100 px-5 py-3">
              {/* NS-7: still fully manual — this just saves retyping the visitor's details */}
              <button
                className="rounded-lg border border-gray-200 px-3.5 py-2 text-[12px] font-semibold text-gray-600 transition hover:bg-gray-50"
                type="button"
                onClick={() => setAddLeadFor(viewRow)}
              >
                Add to Enquiries
              </button>
              <button
                className="rounded-lg border border-gray-200 px-4 py-2 text-[12px] font-semibold text-gray-600 transition hover:bg-gray-50"
                type="button"
                onClick={() => {
                  setViewBookingCode(null);
                  setNoteText('');
                }}
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── Add Enquiry, pre-filled from a tour visitor (NS-7 — still manual) ── */}
      {addLeadFor && (
        <AddLeadModal
          facilityCode={addLeadFor.facilityCode || facilityCode || ''}
          initial={{
            name: `${addLeadFor.firstName || ''} ${addLeadFor.lastName || ''}`.trim(),
            email: addLeadFor.email,
            phone: addLeadFor.phone,
          }}
          source="tour"
          onAdded={() => setAddLeadFor(null)}
          onClose={() => setAddLeadFor(null)}
        />
      )}
    </div>
  );
};

export default Tours;
