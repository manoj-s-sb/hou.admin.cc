import { useCallback, useEffect, useRef, useState } from 'react';

import { useDispatch, useSelector } from 'react-redux';
import { useParams, useSearchParams } from 'react-router-dom';

import { isGlobalScope } from '../../rbac';
import { getCentres } from '../../store/centres/api';
import { AppDispatch, RootState } from '../../store/store';
import { fetchTailgateEvents, fetchTailgateStats } from '../../store/tailgate/api';
import { TailgateLog } from '../../store/tailgate/types';
import { countryFlag } from '../centres/constants';

import AllLogsTable from './components/AllLogsTable';
import LogFilters from './components/LogFilters';
import MembersTab from './components/MembersTab';
import MemberViolationsView from './components/MemberViolationsView';
import ReviewModal from './components/ReviewModal';
import StatsCards, { TailgateStatCard } from './components/StatsCards';
import Toast from './components/Toast';
import UnidentifiedTab from './components/UnidentifiedTab';
import VideoModal from './components/VideoModal';
import ViewModal from './components/ViewModal';
import ViolationLimitBar from './components/ViolationLimitBar';
import ViolationsTab from './components/ViolationsTab';
import { DEFAULT_FILTERS, TailgateFilters } from './constants';
import { getAvatarData, getLogDate, getLogDateVal } from './utils';

import type { FacilitySummary } from '../../store/centres/types';

type TailgateTab = 'logs' | 'unid' | 'viol';

const FACILITY_TZ = 'America/Chicago';

const toApiDate = (isoDate: string) => {
  const [y, m, d] = isoDate.split('-');
  return `${d}-${m}-${y}`;
};

const TAB_TYPE: Record<TailgateTab, 'all' | 'unidentified' | 'violation'> = {
  logs: 'all',
  unid: 'unidentified',
  viol: 'violation',
};

const Tailgate = () => {
  // Centre context provides :facilityCode (e.g. /centres/BLR01/tailgate); the global
  // /tailgate route does not. When present, this page must ALWAYS scope to that one
  // centre — never fall back to the global "All centres" default.
  const { facilityCode: routeFacility } = useParams<{ facilityCode?: string }>();
  const isCentreScoped = Boolean(routeFacility);
  const dispatch = useDispatch<AppDispatch>();
  const { logs, isLoading, stats, totalEvents, totalPages, firstDateOffset, memberViolationCounts } = useSelector(
    (state: RootState) => state.tailgate
  );

  const [activeTab, setActiveTab] = useState<TailgateTab>('logs');
  // Violations tab has two views: every member with their violation count ('members', the
  // default — click one to see theirs), or every violation grouped by person ('all').
  const [violView, setViolView] = useState<'all' | 'members'>('members');
  // Bumped after the limit settings are saved so the member counts refetch with the new rule.
  const [limitRefresh, setLimitRefresh] = useState(0);
  const [selectedMember, setSelectedMember] = useState<{ userId: string; name: string; total: number } | null>(null);
  // `filters` is the applied layer that actually drives the fetch effects
  // below; `draftFilters` is what the filter bar's inputs are bound to.
  // Member/Name is debounced straight from draft into applied (live search,
  // same as every other list page) — the rest (dates/type/status/door) only
  // move from draft to applied when Apply is clicked, matching Members/
  // Induction/Tours instead of this page's previous fully-live behavior.
  // Opened from a link (e.g. the centre Overview's "tailgates to review") — `?type=Tailgate&status=pending`
  // pre-applies those two filters. Read once on mount; anything else is ignored.
  const [searchParams] = useSearchParams();
  const [initialFilters] = useState<TailgateFilters>(() => {
    const status = searchParams.get('status');
    const type = searchParams.get('type');
    return {
      ...DEFAULT_FILTERS,
      status: status && ['pending', 'reviewed', 'violation'].includes(status) ? status : '',
      type: type && ['Entry', 'Tailgate'].includes(type) ? type : '',
    };
  });
  const [filters, setFilters] = useState<TailgateFilters>(initialFilters);
  const [draftFilters, setDraftFilters] = useState<TailgateFilters>(initialFilters);
  const [videoLog, setVideoLog] = useState<TailgateLog | null>(null);
  const [reviewLog, setReviewLog] = useState<TailgateLog | null>(null);
  const [viewLog, setViewLog] = useState<TailgateLog | null>(null);
  const [toast, setToast] = useState<{ message: string; type: 'success' | 'danger' } | null>(null);
  const [timeSortDir, setTimeSortDir] = useState<'asc' | 'desc'>('asc');
  const [page, setPage] = useState(0);
  const [rowsPerPage, setRowsPerPage] = useState(20);
  const silentRefresh = useRef(false);

  // Centre filter — global-scope viewers (superadmin, country/regional managers) see
  // every centre's tailgate data by default on the GLOBAL page; this narrows to one.
  // Inside a centre (routeFacility set), scope is forced to that centre and the
  // picker is hidden entirely — never falls back to "All centres".
  const [centreCode, setCentreCode] = useState('');
  const [centres, setCentres] = useState<FacilitySummary[]>([]);
  const showCentreFilter = isGlobalScope() && !isCentreScoped;
  const effectiveFacilityCode = isCentreScoped ? routeFacility : centreCode || undefined;

  // Active only — a Draft/Staging/Suspended centre has no tailgate activity yet.
  useEffect(() => {
    if (!showCentreFilter) return;
    dispatch(getCentres({ status: 'active', skip: 0, limit: 200 }))
      .unwrap()
      .then(res => setCentres(res.facilities ?? []))
      .catch(() => setCentres([]));
    // Fetched once on mount — the centre list rarely changes within a session.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch]);

  const selectCentre = (code: string) => {
    setCentreCode(code);
    setPage(0);
  };

  const buildEventsPayload = useCallback(
    (overrides: { page?: number; pageSize?: number; tab?: TailgateTab } = {}) => {
      const uiPage = overrides.page ?? page;
      const limit = overrides.pageSize ?? rowsPerPage;
      const payload: Parameters<typeof fetchTailgateEvents>[0] = {
        skip: uiPage * limit,
        limit,
        type: TAB_TYPE[overrides.tab ?? activeTab],
      };
      if (filters.from) payload.fromDate = toApiDate(filters.from);
      if (filters.to) payload.toDate = toApiDate(filters.to);
      if (filters.name) payload.memberName = filters.name;
      if (filters.door) payload.laneDoor = filters.door;
      if (filters.type) payload.eventType = filters.type;
      if (filters.status) payload.reviewStatus = filters.status as 'pending' | 'reviewed' | 'violation';
      if (effectiveFacilityCode) payload.facilityCode = effectiveFacilityCode;
      return payload;
    },
    [page, rowsPerPage, activeTab, filters, effectiveFacilityCode]
  );

  const handleTabChange = (tab: TailgateTab) => {
    setActiveTab(tab);
    setPage(0);
  };

  const handleFilterChange = (updater: (f: TailgateFilters) => TailgateFilters) => {
    setDraftFilters(updater);
  };

  // Member/Name search — debounced straight into the applied filters, so
  // typing it never needs a separate Apply click (same pattern as every
  // other list page's search box).
  useEffect(() => {
    const t = setTimeout(() => {
      setFilters(prev => (prev.name === draftFilters.name ? prev : { ...prev, name: draftFilters.name }));
      setPage(0);
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, 400);
    return () => clearTimeout(t);
  }, [draftFilters.name]);

  const handleApplyFilters = () => {
    setFilters(draftFilters);
    setPage(0);
  };

  const handleResetFilters = () => {
    setDraftFilters(DEFAULT_FILTERS);
    setFilters(DEFAULT_FILTERS);
    setPage(0);
  };

  // A stat card acts like picking that scope below + hitting Apply (same
  // click-to-filter pattern as the Members page's Subscription Overview
  // cards). Unidentified/Violations are all-time totals, not "today" —
  // clicking them just jumps to that tab with filters cleared, instead of
  // pinning the date range.
  const handleStatCardClick = (card: TailgateStatCard) => {
    if (card === 'unid' || card === 'viol') {
      setDraftFilters(DEFAULT_FILTERS);
      setFilters(DEFAULT_FILTERS);
      setActiveTab(card);
      setPage(0);
      return;
    }
    const today = new Date().toLocaleDateString('en-CA', { timeZone: FACILITY_TZ });
    const nextFilters: TailgateFilters = {
      ...DEFAULT_FILTERS,
      from: today,
      to: today,
      type: card === 'entries' ? 'Entry' : card === 'tailgates' ? 'Tailgate' : '',
    };
    setDraftFilters(nextFilters);
    setFilters(nextFilters);
    setActiveTab('logs');
    setPage(0);
  };

  // Keyboard-activates a stat card the same way a click does (Enter/Space) —
  // the cards are role="button" + tabIndex, so they need an explicit key
  // handler to be genuinely keyboard-operable, not just visually focusable.
  const onStatCardKeyDown = (card: TailgateStatCard) => (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      handleStatCardClick(card);
    }
  };

  const buildStatsPayload = useCallback(() => {
    const payload: Parameters<typeof fetchTailgateStats>[0] = {};
    if (filters.from) payload.fromDate = toApiDate(filters.from);
    if (filters.to) payload.toDate = toApiDate(filters.to);
    if (filters.name) payload.memberName = filters.name;
    if (filters.door) payload.laneDoor = filters.door;
    if (filters.type) payload.eventType = filters.type;
    if (filters.status) payload.reviewStatus = filters.status;
    if (effectiveFacilityCode) payload.facilityCode = effectiveFacilityCode;
    return payload;
  }, [filters, effectiveFacilityCode]);

  const handleSaveReview = (isViolation: boolean) => {
    setToast(
      isViolation
        ? { message: 'Violation flagged and saved', type: 'danger' }
        : { message: 'Review saved successfully', type: 'success' }
    );
    silentRefresh.current = true;
    const payload: Parameters<typeof fetchTailgateEvents>[0] = {};
    if (filters.from) payload.fromDate = toApiDate(filters.from);
    if (filters.to) payload.toDate = toApiDate(filters.to);
    if (filters.name) payload.memberName = filters.name;
    if (filters.door) payload.laneDoor = filters.door;
    if (effectiveFacilityCode) payload.facilityCode = effectiveFacilityCode;
    dispatch(fetchTailgateEvents(payload)).finally(() => {
      silentRefresh.current = false;
    });
    dispatch(fetchTailgateStats(buildStatsPayload()));
  };

  useEffect(() => {
    dispatch(fetchTailgateStats(buildStatsPayload()));
  }, [dispatch, buildStatsPayload]);

  useEffect(() => {
    dispatch(fetchTailgateEvents(buildEventsPayload()));
  }, [dispatch, buildEventsPayload]);

  const apiStats = {
    today_date: new Date().toLocaleDateString('en-US', {
      timeZone: FACILITY_TZ,
      month: 'short',
      day: 'numeric',
      year: 'numeric',
    }),
    today_total: stats?.todayTotal ?? 0,
    today_entries: stats?.todayEntries ?? 0,
    today_tailgates: stats?.todayTailgates ?? 0,
    total_unidentified: stats?.totalUnidentified ?? 0,
    total_violations: stats?.totalViolations ?? 0,
  };

  const pendingCount = stats?.totalUnidentified ?? 0;
  const violationCount = stats?.totalViolations ?? 0;
  const activeFilterCount = Object.entries(draftFilters).filter(([, v]) => v !== '').length;

  const fmtDate = (iso: string) =>
    new Date(iso).toLocaleDateString('en-US', { day: 'numeric', month: 'short', timeZone: 'UTC' });
  const filterSubtitle: string | null =
    filters.from && filters.to
      ? `${fmtDate(filters.from)} – ${fmtDate(filters.to)}`
      : filters.from
        ? `From ${fmtDate(filters.from)}`
        : filters.to
          ? `Until ${fmtDate(filters.to)}`
          : filters.name || filters.type || filters.status || filters.door
            ? 'Filtered results'
            : null;

  // Server returns only the current page — group and sort directly
  const groupedLogs = logs.reduce<Record<string, { date: string; items: TailgateLog[] }>>((acc, l) => {
    const dv = getLogDateVal(l);
    if (!acc[dv]) acc[dv] = { date: getLogDate(l), items: [] };
    acc[dv].items.push(l);
    return acc;
  }, {});

  const sortedDates = Object.keys(groupedLogs);
  sortedDates.forEach(d => {
    groupedLogs[d].items.sort((a, b) => {
      const cmp = a.timeStampms - b.timeStampms;
      return timeSortDir === 'asc' ? cmp : -cmp;
    });
  });
  const pagedGroups = groupedLogs;
  const pagedDates = sortedDates;
  const totalRows = totalEvents;

  // Violations tab — server already filters, group by actor from current page
  const byActor: Record<
    string,
    {
      name: string | null;
      memberId: string | null;
      ini: string;
      ab: string;
      ac: string;
      actorType: string | null;
      incidents: TailgateLog[];
    }
  > = {};
  logs.forEach(l => {
    const isReviewed = l.review?.reviewed === true;
    const displayName = isReviewed ? (l.review?.memberName ?? null) : (l.actor?.name ?? null);
    const displayId = isReviewed ? (l.review?.memberId ?? null) : (l.actor?.userId ?? null);
    const k = isReviewed
      ? l.review?.memberId || `__rev__${l.review?.memberName ?? ''}`
      : l.actor?.userId || l.actor?.id || '__unknown__';
    if (!byActor[k]) {
      const { ini, ab, ac } = getAvatarData(displayName);
      byActor[k] = {
        name: displayName,
        memberId: displayId,
        ini,
        ab,
        ac,
        actorType: l.actor?.type ?? null,
        incidents: [],
      };
    }
    byActor[k].incidents.push(l);
  });
  const actors = Object.values(byActor).sort((a, b) => b.incidents.length - a.incidents.length);

  const tabs: { key: TailgateTab; label: string; badge?: number; badgeCls?: string }[] = [
    { key: 'logs', label: 'All Logs' },
    { key: 'unid', label: 'Unidentified', badge: pendingCount, badgeCls: 'bg-yellow-500' },
    { key: 'viol', label: 'Violations', badge: violationCount, badgeCls: 'bg-red-500' },
  ];

  return (
    <div className="w-full max-w-full">
      {/* Page Header */}
      <div className="mb-5 flex items-center justify-between border-b border-gray-100 pb-4">
        <div>
          <h1 className="text-[18px] font-bold tracking-tight text-[#21295A]">Tailgate Logs</h1>
          <p className="mt-1 text-[12px] font-medium text-gray-400">
            Date-wise video logs · Review unidentified entries · Flag violations
          </p>
        </div>
      </div>

      {/* Centre filter — global-scope viewers only; narrows every tab + the stat tiles
          to one centre, or "All centres" for the full network-wide view. A dropdown
          scales far better than a pill row once the network has more than a handful
          of centres. */}
      {showCentreFilter && centres.length > 0 && (
        <div className="mb-5 flex flex-wrap items-center gap-3 rounded-[10px] border border-gray-100 bg-white px-[18px] py-3.5 shadow-sm">
          <span className="text-xs font-bold uppercase tracking-[0.06em] text-gray-400">Centre:</span>
          <select
            className="rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[13px] font-medium text-gray-700 outline-none transition focus:border-[#21295A] focus:ring-2 focus:ring-[#21295A]/10"
            value={centreCode}
            onChange={e => selectCentre(e.target.value)}
          >
            <option value="">All Centres</option>
            {centres.map(c => (
              <option key={c.code} value={c.code}>
                {countryFlag(c.countryCode)} {c.name}
              </option>
            ))}
          </select>
        </div>
      )}

      <div className="rounded-2xl border border-gray-100 bg-white shadow-sm">
        {/* Tabs */}
        <div className="border-b border-gray-200 px-6">
          <div className="flex">
            {tabs.map(tab => (
              <button
                key={tab.key}
                className={`relative flex items-center gap-1.5 px-5 pb-3.5 pt-4 text-sm transition-colors ${
                  activeTab === tab.key
                    ? 'font-semibold text-[#21295A]'
                    : 'font-medium text-gray-400 hover:text-gray-600'
                }`}
                type="button"
                onClick={() => handleTabChange(tab.key)}
              >
                {tab.label}
                {tab.badge !== undefined && tab.badge > 0 && (
                  <span
                    className={`flex h-5 min-w-[20px] items-center justify-center rounded-full px-1 text-[10px] font-bold text-white ${tab.badgeCls}`}
                  >
                    {tab.badge > 99 ? '99+' : tab.badge}
                  </span>
                )}
                {activeTab === tab.key && (
                  <span className="absolute bottom-0 left-0 h-[2.5px] w-full rounded-full bg-[#21295A]" />
                )}
              </button>
            ))}
          </div>
        </div>

        <div className="p-6">
          {/* All Logs tab */}
          {activeTab === 'logs' && (
            <>
              <StatsCards
                {...apiStats}
                filterSubtitle={filterSubtitle}
                onCardClick={handleStatCardClick}
                onCardKeyDown={onStatCardKeyDown}
              />
              <LogFilters
                activeFilterCount={activeFilterCount}
                filters={draftFilters}
                onApply={handleApplyFilters}
                onFilterChange={handleFilterChange}
                onReset={handleResetFilters}
              />
              {isLoading && !silentRefresh.current ? (
                <div className="py-10 text-center text-[13px] text-gray-400">Loading…</div>
              ) : totalRows === 0 ? (
                <div className="py-10 text-center text-[13px] text-gray-400">
                  No logs found. Try adjusting your filters.
                </div>
              ) : (
                <AllLogsTable
                  firstDateOffset={firstDateOffset}
                  page={page}
                  pagedDates={pagedDates}
                  pagedGroups={pagedGroups}
                  rowsPerPage={rowsPerPage}
                  timeSortDir={timeSortDir}
                  totalPages={totalPages}
                  totalRows={totalRows}
                  onPageChange={setPage}
                  onReviewClick={setReviewLog}
                  onRowsPerPageChange={n => {
                    setRowsPerPage(n);
                    setPage(0);
                  }}
                  onTimeSortToggle={() => setTimeSortDir(d => (d === 'asc' ? 'desc' : 'asc'))}
                  onVideoClick={setVideoLog}
                  onViewClick={setViewLog}
                />
              )}
            </>
          )}

          {/* Unidentified tab */}
          {activeTab === 'unid' && (
            <UnidentifiedTab
              firstDateOffset={firstDateOffset}
              isLoading={isLoading && !silentRefresh.current}
              logs={logs}
              page={page}
              rowsPerPage={rowsPerPage}
              totalPages={totalPages}
              totalRows={totalEvents}
              onPageChange={setPage}
              onReviewClick={setReviewLog}
              onRowsPerPageChange={(n: number) => {
                setRowsPerPage(n);
                setPage(0);
              }}
              onVideoClick={setVideoLog}
              onViewClick={setViewLog}
            />
          )}

          {/* Violations tab */}
          {activeTab === 'viol' && (
            <>
              <ViolationLimitBar onSaved={() => setLimitRefresh(n => n + 1)} />
              {!selectedMember && (
                <div className="mb-4 inline-flex rounded-lg border border-gray-200 bg-gray-50 p-0.5">
                  {(
                    [
                      ['members', 'Members'],
                      ['all', 'All violations'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      className={`rounded-md px-4 py-1.5 text-[12px] font-semibold transition-colors ${
                        violView === key ? 'bg-white text-[#21295A] shadow-sm' : 'text-gray-500 hover:text-gray-700'
                      }`}
                      type="button"
                      onClick={() => setViolView(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              )}

              {violView === 'all' && (
                <ViolationsTab
                  actors={actors}
                  isLoading={isLoading && !silentRefresh.current}
                  memberViolationCounts={memberViolationCounts}
                  page={page}
                  rowsPerPage={rowsPerPage}
                  totalPages={totalPages}
                  totalRows={totalEvents}
                  onPageChange={setPage}
                  onRowsPerPageChange={(n: number) => {
                    setRowsPerPage(n);
                    setPage(0);
                  }}
                  onVideoClick={setVideoLog}
                />
              )}

              {violView === 'members' &&
                (selectedMember ? (
                  <MemberViolationsView
                    facilityCode={effectiveFacilityCode}
                    name={selectedMember.name}
                    total={selectedMember.total}
                    userId={selectedMember.userId}
                    onBack={() => setSelectedMember(null)}
                    onVideoClick={setVideoLog}
                  />
                ) : (
                  <MembersTab
                    facilityCode={effectiveFacilityCode}
                    refreshKey={limitRefresh}
                    onSelect={(m, total) =>
                      setSelectedMember({
                        userId: m.userId,
                        name: `${m.firstName ?? ''} ${m.lastName ?? ''}`.trim(),
                        total,
                      })
                    }
                  />
                ))}
            </>
          )}
        </div>
      </div>

      {videoLog && <VideoModal log={videoLog} onClose={() => setVideoLog(null)} />}
      {viewLog && <ViewModal log={viewLog} onClose={() => setViewLog(null)} />}
      {reviewLog && <ReviewModal log={reviewLog} onClose={() => setReviewLog(null)} onSave={handleSaveReview} />}
      {toast && <Toast message={toast.message} type={toast.type} onDismiss={() => setToast(null)} />}
    </div>
  );
};

export default Tailgate;
