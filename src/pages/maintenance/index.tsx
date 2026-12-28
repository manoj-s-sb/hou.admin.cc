import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { Calendar } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { useDispatch, useSelector } from 'react-redux';
import { useParams } from 'react-router-dom';

import { getFacilityCode } from '../../constants/user';
import { useCentreNav } from '../../contexts/CentreNavContext';
import { isGlobalScope } from '../../rbac/permissions';
import {
  archiveTemplate,
  endSeries,
  listSchedules,
  listTemplates,
  restoreTemplate,
  undoCompleteTask,
  unscheduleTask,
} from '../../store/maintenance/api';
import { AppDispatch, RootState } from '../../store/store';

import CategoryFilter, { type CategoryFilterValue } from './components/CategoryFilter';
import FlagIssueModal from './components/FlagIssueModal';
import LaneTaskCard from './components/LaneTaskCard';
import LaneTaskCardAllLanes from './components/LaneTaskCardAllLanes';
import LogsView from './components/LogsView';
import MaintenanceCalendarView from './components/MaintenanceCalendarView';
import ScheduleCard from './components/ScheduleCard';
import ScheduleModal from './components/ScheduleModal';
import StepsModal from './components/StepsModal';
import TaskBoard, { type BoardSection } from './components/TaskBoard';
import TemplateCard from './components/TemplateCard';
import TemplateModal from './components/TemplateModal';
import UpcomingRow from './components/UpcomingRow';
import {
  ALL_LANES,
  CATEGORY_ORDER,
  CENTRE_BUCKETS,
  GLOBAL_BUCKETS,
  addDaysISO,
  canEditTemplate,
  canManageTasks,
  categoryOf,
  centreBucket,
  globalBucket,
  isLightCategory,
  todayInTz,
  toISODate,
  type CentreBucket,
  type GlobalBucket,
} from './constants';

import type { TaskSchedule, TaskTemplate, TemplateStep, WorkCategory } from '../../store/maintenance/types';

type CentreModule = 'library' | 'schedule';
interface StepsView {
  title: string;
  steps: TemplateStep[];
  videoUrl: string | null;
}

const tabBtn = (active: boolean) =>
  `px-3 py-1.5 text-[13px] font-semibold transition border-b-2 ${
    active ? 'border-[#21295A] text-[#21295A]' : 'border-transparent text-gray-400 hover:text-gray-600'
  }`;

const lanePillCls = (active: boolean) =>
  `rounded-lg border px-3 py-1 text-[12px] font-semibold transition ${
    active ? 'border-[#21295A] bg-[#21295A] text-white' : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
  }`;

/** Of one task's many occurrence rows, the one worth showing: the oldest overdue, else the next open one, else the latest done. */
const pickRelevant = (rows: TaskSchedule[]): TaskSchedule | null => {
  if (!rows.length) return null;
  const byDate = [...rows].sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));
  return (
    byDate.find(r => r.status === 'overdue') ??
    byDate.find(r => r.status === 'pending') ??
    byDate[byDate.length - 1] ??
    null
  );
};

const Maintenance: React.FC = () => {
  const { facilityCode: routeFacility } = useParams<{ facilityCode?: string }>();
  // Prefer the centre route param; otherwise fall back to the user's own scoped centre
  // (facility roles reach Maintenance via the global nav, not by opening a centre —
  // they should still get the full per-centre scheduling view for their own centre).
  //
  // A global-scoped viewer (superadmin, or an explicit Global access level) on the
  // bare route never falls back to a remembered centre — getFacilityCode() returns
  // facilityScope.get() for them (whatever centre they last viewed ANYWHERE in the
  // app, e.g. Centre Management), which used to silently turn the Global page into
  // that stale centre's scheduling view (MT-3: a test task once landed on the QA
  // centre this way). They always see the true global task library instead; picking
  // a template and scheduling it for a specific centre happens from that centre's
  // own Maintenance page, never from here.
  const facilityCode = routeFacility || (isGlobalScope() ? '' : getFacilityCode());
  const isCentre = Boolean(facilityCode);
  const dispatch = useDispatch<AppDispatch>();
  const { templates, templatesLoading, schedules, schedulesLoading } = useSelector((s: RootState) => s.maintenance);
  const canManage = canManageTasks();
  const { activeCentre } = useCentreNav();
  const centreName = activeCentre && activeCentre.code === facilityCode ? activeCentre.name : '';
  // "Today" follows the centre's own time zone when we know it.
  const today = todayInTz(activeCentre && activeCentre.code === facilityCode ? activeCentre.timezone : '');

  // View state
  // Defaults to "My Schedule" inside a centre — that's the day-to-day working view;
  // the global task library (no centre context) is unaffected, since this state is
  // only ever read when isCentre is true.
  const [centreModule, setCentreModule] = useState<CentreModule>('schedule');
  const [globalTab, setGlobalTab] = useState<GlobalBucket>('all');
  const [centreTab, setCentreTab] = useState<CentreBucket>('all');
  const [scheduleDay, setScheduleDay] = useState<string>('all'); // ISO date | 'overdue' | 'all'
  const scheduleDateInputRef = useRef<HTMLInputElement>(null);
  const [showArchived, setShowArchived] = useState(false);
  // Board (three category columns) is the default; List is the flat alternative.
  const [viewMode, setViewMode] = useState<'board' | 'list'>('board');
  const [catFilter, setCatFilter] = useState<CategoryFilterValue>('all');
  // Task Library lane filter (centre) -- 'all' shows every task once with a
  // badge per lane it's scheduled on, instead of one lane's view at a time.
  const [libLane, setLibLane] = useState<number | 'all'>('all');
  // "My Schedule" view mode: day-tabs + list (existing), or the month-grid calendar
  // (reuses the same react-big-calendar UI as the unified Calendar page) — see
  // MaintenanceCalendarView. Purely a client-side re-view of already-loaded `schedules`.
  const [scheduleView, setScheduleView] = useState<'list' | 'calendar'>('list');
  const [calendarSchedule, setCalendarSchedule] = useState<TaskSchedule | null>(null);

  // Modals
  const [templateModal, setTemplateModal] = useState<{ open: boolean; template: TaskTemplate | null }>({
    open: false,
    template: null,
  });
  const [scheduleTemplate, setScheduleTemplate] = useState<TaskTemplate | null>(null);
  const [reschedule, setReschedule] = useState<TaskSchedule | null>(null);
  const [stepsView, setStepsView] = useState<StepsView | null>(null);
  const [flag, setFlag] = useState<TaskSchedule | null>(null);
  const [showLogs, setShowLogs] = useState(false);

  const loadTemplates = useCallback(() => {
    dispatch(
      listTemplates({
        status: showArchived ? undefined : 'active',
        // Inside a centre the server only returns tasks sent to that centre.
        ...(isCentre ? { facilityCode } : {}),
      })
    );
  }, [dispatch, showArchived, isCentre, facilityCode]);

  // One fetch of ALL this centre's schedules powers both the day tabs and the
  // Task Library "scheduled" counts.
  const loadSchedules = useCallback(() => {
    if (isCentre) dispatch(listSchedules({ facilityCode }));
  }, [dispatch, isCentre, facilityCode]);

  useEffect(() => {
    loadTemplates();
  }, [loadTemplates]);

  useEffect(() => {
    loadSchedules();
  }, [loadSchedules]);

  // Filter active-ish templates by the current frequency tab bucket.
  const catTemplates = useMemo(
    () => (catFilter === 'all' ? templates : templates.filter(t => categoryOf(t) === catFilter)),
    [templates, catFilter]
  );
  const visibleTemplates = useMemo(() => {
    const tab = isCentre ? centreTab : globalTab;
    if (tab === 'all') return catTemplates;
    return catTemplates.filter(t => (isCentre ? centreBucket(t) === centreTab : globalBucket(t) === globalTab));
  }, [catTemplates, isCentre, centreTab, globalTab]);

  // Per-frequency counts for the library tab badges. "All" is every task,
  // regardless of bucket -- not a bucket any task is itself classified into.
  const bucketCounts = useMemo(() => {
    const c: Record<string, number> = { all: catTemplates.length };
    catTemplates.forEach(t => {
      const key = isCentre ? centreBucket(t) : globalBucket(t);
      c[key] = (c[key] || 0) + 1;
    });
    return c;
  }, [catTemplates, isCentre]);

  // A template's schedule at a given lane (for the per-lane Task Library rows).
  const scheduleFor = useCallback(
    (templateId: string, lane: number): TaskSchedule | null =>
      pickRelevant(schedules.filter(s => s.templateId === templateId && s.laneNo === lane && s.status !== 'cleared')),
    [schedules]
  );

  // Every schedule for a template, across ALL lanes (and facility-wide) --
  // what the "All Lanes" tab's one-row-per-task view needs instead of a
  // single per-lane lookup.
  const schedulesForTemplate = useCallback(
    (templateId: string): TaskSchedule[] =>
      schedules.filter(s => s.templateId === templateId && s.status !== 'cleared'),
    [schedules]
  );

  // Frequency-tab status dot for the selected lane (or across every lane when
  // 'all' is selected): red = something needs doing, green = all scheduled
  // tasks done, null = nothing scheduled.
  const bucketDot = useCallback(
    (bucketKey: string): 'red' | 'green' | null => {
      const bucketTemplates =
        bucketKey === 'all' ? catTemplates : catTemplates.filter(t => centreBucket(t) === bucketKey);
      const scheds =
        libLane === 'all'
          ? bucketTemplates.flatMap(t => schedulesForTemplate(t.id))
          : bucketTemplates.map(t => scheduleFor(t.id, libLane)).filter((s): s is TaskSchedule => Boolean(s));
      if (!scheds.length) return null;
      if (scheds.some(s => s.status !== 'done')) return 'red';
      return 'green';
    },
    [catTemplates, scheduleFor, schedulesForTemplate, libLane]
  );

  // Day tabs — today + next 6 days, plus an Overdue tab. Tasks bucket by scheduledDate.
  const dayTabs = useMemo(() => {
    const base = new Date(`${today}T00:00:00`);
    return Array.from({ length: 7 }, (_, i) => {
      const d = new Date(base);
      d.setDate(base.getDate() + i);
      const iso = toISODate(d);
      const label = i === 0 ? 'Today' : i === 1 ? 'Tomorrow' : d.toLocaleDateString('en-US', { weekday: 'short' });
      const sub = d.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
      return { iso, label, sub };
    });
  }, [today]);

  // "Missed, cleared by completion" rows live in Logs only. Everything else is filtered by category.
  const liveSchedules = useMemo(
    () =>
      schedules.filter(s => s.status !== 'cleared' && (catFilter === 'all' || categoryOf(s.template) === catFilter)),
    [schedules, catFilter]
  );
  const overdueSchedules = useMemo(() => liveSchedules.filter(s => s.status === 'overdue'), [liveSchedules]);
  // A row belongs to a day when that day is its date, or falls inside its "any day" window.
  const rowOnDay = useCallback(
    (s: TaskSchedule, iso: string) =>
      s.scheduledDate === iso || (!!s.dueEnd && s.scheduledDate <= iso && iso <= s.dueEnd),
    []
  );
  const dayCount = useCallback(
    (iso: string) => liveSchedules.filter(s => s.status !== 'overdue' && rowOnDay(s, iso)).length,
    [liveSchedules, rowOnDay]
  );
  const openCount = useMemo(() => liveSchedules.filter(s => s.status !== 'done').length, [liveSchedules]);

  // The rows behind the current tab (before they are split into overdue / open / done).
  const visibleSchedules = useMemo(() => {
    if (scheduleDay === 'overdue') return overdueSchedules;
    if (scheduleDay === 'all') {
      // Everything still to do (any date), plus what was finished in the last 7 days — older done rows live in Logs.
      const cutoff = addDaysISO(today, -7);
      return liveSchedules.filter(
        s => s.status !== 'done' || (s.lastCompletedAt ? s.lastCompletedAt.slice(0, 10) : s.scheduledDate) >= cutoff
      );
    }
    return liveSchedules.filter(s => s.status !== 'overdue' && rowOnDay(s, scheduleDay));
  }, [liveSchedules, overdueSchedules, scheduleDay, rowOnDay, today]);

  // Whether the selected date falls outside the 7-day quick tabs (picked via the
  // calendar) — used to surface a labelled chip for that custom day.
  const isCustomDay = scheduleDay !== 'overdue' && scheduleDay !== 'all' && !dayTabs.some(d => d.iso === scheduleDay);

  const onArchiveToggle = async (t: TaskTemplate) => {
    try {
      await dispatch(t.status === 'archived' ? restoreTemplate(t.id) : archiveTemplate(t.id)).unwrap();
      toast.success(t.status === 'archived' ? 'Task restored' : 'Task archived');
      loadTemplates();
    } catch (e) {
      toast.error(typeof e === 'string' ? e : 'Could not update the task');
    }
  };

  const onUnschedule = async (s: TaskSchedule) => {
    if (!window.confirm('Remove this scheduled task?')) return;
    try {
      await dispatch(unscheduleTask({ id: s.id, facilityCode })).unwrap();
      toast.success('Schedule removed');
      loadSchedules();
    } catch (e) {
      toast.error(typeof e === 'string' ? e : 'Could not remove the schedule');
    }
  };

  // MT-2: stop every future occurrence of a recurring series at once, instead
  // of removing one date at a time. Completed occurrences stay as history.
  const onEndSeries = async (s: TaskSchedule) => {
    if (!window.confirm('End this recurring series? Future occurrences will be removed; completed ones are kept.'))
      return;
    try {
      const result = await dispatch(endSeries({ id: s.id, facilityCode })).unwrap();
      toast.success(`Series ended — removed ${result.deletedCount} upcoming occurrence(s)`);
      loadSchedules();
    } catch (e) {
      toast.error(typeof e === 'string' ? e : 'Could not end the series');
    }
  };

  // MT-7: reverse an accidental Mark Done.
  const onUndo = async (s: TaskSchedule) => {
    try {
      await dispatch(undoCompleteTask({ id: s.id, facilityCode })).unwrap();
      toast.success('Marked as not done');
      loadSchedules();
    } catch (e) {
      toast.error(typeof e === 'string' ? e : 'Could not undo the completion');
    }
  };

  const openTemplateSteps = (t: TaskTemplate) => setStepsView({ title: t.title, steps: t.steps, videoUrl: t.videoUrl });
  const openScheduleSteps = (s: TaskSchedule) =>
    setStepsView({ title: s.template.title, steps: s.template.steps, videoUrl: s.template.videoUrl });

  const buckets = isCentre ? CENTRE_BUCKETS : GLOBAL_BUCKETS;
  const activeBucket: string = isCentre ? centreTab : globalTab;
  const setBucket = (key: string) => (isCentre ? setCentreTab(key as CentreBucket) : setGlobalTab(key as GlobalBucket));

  // ── Library ──

  const editRights = (t: TaskTemplate) => canManage && canEditTemplate(t, facilityCode);
  const openEdit = (t: TaskTemplate) => setTemplateModal({ open: true, template: t });

  const renderTemplateItem = (t: TaskTemplate) => {
    const cat = categoryOf(t);
    const canEdit = editRights(t);
    if (isCentre && !isLightCategory(cat)) {
      return libLane === 'all' ? (
        <LaneTaskCardAllLanes
          key={t.id}
          canManage={canManage}
          schedules={schedulesForTemplate(t.id)}
          template={t}
          onArchiveToggle={canEdit && Array.isArray(t.centres) ? onArchiveToggle : undefined}
          onEdit={canEdit && Array.isArray(t.centres) ? openEdit : undefined}
          onSchedule={tmpl => setScheduleTemplate(tmpl)}
          onViewSteps={openTemplateSteps}
        />
      ) : (
        <LaneTaskCard
          key={t.id}
          canManage={canManage}
          schedule={scheduleFor(t.id, libLane)}
          template={t}
          onArchiveToggle={canEdit && Array.isArray(t.centres) ? onArchiveToggle : undefined}
          onEdit={canEdit && Array.isArray(t.centres) ? openEdit : undefined}
          onSchedule={tmpl => setScheduleTemplate(tmpl)}
          onViewSteps={openTemplateSteps}
        />
      );
    }
    return (
      <TemplateCard
        key={t.id}
        canManage={canManage}
        // Inside a centre: shows "✓ Scheduled" while the task has open occurrences here.
        scheduledCount={isCentre ? schedulesForTemplate(t.id).filter(s => s.status !== 'done').length : 0}
        template={t}
        onArchiveToggle={canEdit ? onArchiveToggle : undefined}
        onEdit={canEdit ? openEdit : undefined}
        onSchedule={isCentre ? tmpl => setScheduleTemplate(tmpl) : undefined}
        onViewSteps={openTemplateSteps}
      />
    );
  };

  // For the board's Overdue / Open / Done split of a centre's library.
  const libraryState = (t: TaskTemplate): 'overdue' | 'open' | 'done' => {
    const rows = isLightCategory(categoryOf(t))
      ? schedulesForTemplate(t.id)
      : libLane === 'all'
        ? schedulesForTemplate(t.id)
        : [scheduleFor(t.id, libLane)].filter((r): r is TaskSchedule => Boolean(r));
    if (rows.some(r => r.status === 'overdue')) return 'overdue';
    if (rows.length > 0 && rows.every(r => r.status === 'done')) return 'done';
    return 'open';
  };

  const viewToggle = (
    <div className="flex overflow-hidden rounded-lg border border-gray-200 text-[12px] font-semibold">
      {(['board', 'list'] as const).map(m => (
        <button
          key={m}
          className={`px-3 py-1.5 transition ${viewMode === m ? 'bg-[#21295A] text-white' : 'bg-white text-gray-600 hover:bg-gray-50'}`}
          type="button"
          onClick={() => setViewMode(m)}
        >
          {m === 'board' ? 'Board' : 'List'}
        </button>
      ))}
    </div>
  );

  const renderLibrary = () => {
    const boardColumns = {} as Record<WorkCategory, BoardSection[]>;
    CATEGORY_ORDER.forEach(c => {
      const mine = visibleTemplates.filter(t => categoryOf(t) === c);
      if (isCentre) {
        const by = { overdue: [] as TaskTemplate[], open: [] as TaskTemplate[], done: [] as TaskTemplate[] };
        mine.forEach(t => by[libraryState(t)].push(t));
        boardColumns[c] = [
          {
            key: 'overdue',
            title: 'Overdue',
            tone: 'red',
            items: by.overdue.map(renderTemplateItem),
            empty: 'No overdue tasks',
          },
          {
            key: 'open',
            title: 'Open',
            tone: 'neutral',
            items: by.open.map(renderTemplateItem),
            empty: 'No open tasks',
          },
          { key: 'done', title: 'Done', tone: 'green', items: by.done.map(renderTemplateItem), empty: 'None done yet' },
        ];
      } else {
        boardColumns[c] = [
          { key: 'all', title: 'Tasks', tone: 'neutral', items: mine.map(renderTemplateItem), empty: 'No tasks yet' },
        ];
      }
    });

    return (
      <>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-1 border-b border-gray-100">
            {buckets.map(b => {
              const dot = isCentre ? bucketDot(b.key) : null;
              return (
                <button
                  key={b.key}
                  className={tabBtn(activeBucket === b.key)}
                  type="button"
                  onClick={() => setBucket(b.key)}
                >
                  {b.label}
                  {isCentre ? (
                    dot && (
                      <span
                        className={`ml-1.5 inline-block h-1.5 w-1.5 rounded-full align-middle ${dot === 'red' ? 'bg-red-500' : 'bg-emerald-500'}`}
                      />
                    )
                  ) : (
                    <span className="ml-1.5 rounded-full bg-gray-100 px-1.5 py-0.5 text-[10.5px] font-semibold text-gray-500">
                      {bucketCounts[b.key] || 0}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="flex items-center gap-3">
            {!isCentre && (
              <label className="flex cursor-pointer items-center gap-1.5 text-[12px] font-medium text-gray-500">
                <input
                  checked={showArchived}
                  className="h-3.5 w-3.5 rounded border-gray-300"
                  type="checkbox"
                  onChange={e => setShowArchived(e.target.checked)}
                />
                Show archived
              </label>
            )}
            {canManage && (
              <button
                className="rounded-lg bg-[#21295A] px-3.5 py-2 text-[12px] font-semibold text-white shadow-sm transition hover:bg-[#2d3570]"
                type="button"
                onClick={() => setTemplateModal({ open: true, template: null })}
              >
                Add Task
              </button>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3">
          <CategoryFilter value={catFilter} onChange={setCatFilter} />
          {viewToggle}
        </div>

        {/* Lane tabs — only for Machines & Lanes. The centre Task Library tracks those per lane,
            or "All" for a single cross-lane view (one row per task, badges per lane). */}
        {isCentre && (catFilter === 'all' || catFilter === 'machines_lanes') && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="mr-1 text-[11px] font-semibold uppercase tracking-wider text-gray-400">
              Machines &amp; Lanes
            </span>
            <button className={lanePillCls(libLane === 'all')} type="button" onClick={() => setLibLane('all')}>
              All Lanes
            </button>
            {ALL_LANES.map(n => (
              <button key={n} className={lanePillCls(libLane === n)} type="button" onClick={() => setLibLane(n)}>
                Lane {n}
              </button>
            ))}
          </div>
        )}

        {templatesLoading ? (
          <p className="py-12 text-center text-[13px] text-gray-400">Loading tasks…</p>
        ) : visibleTemplates.length === 0 ? (
          <div className="py-12 text-center">
            <p className="text-[13px] font-semibold text-gray-500">No tasks here.</p>
            <p className="mt-1 text-[12px] text-gray-400">
              {canManage ? 'Add a task to the library to get started.' : 'Nothing here yet.'}
            </p>
          </div>
        ) : viewMode === 'board' ? (
          <TaskBoard columns={boardColumns} visible={catFilter === 'all' ? undefined : [catFilter]} />
        ) : (
          <div className="space-y-3">{visibleTemplates.map(renderTemplateItem)}</div>
        )}
      </>
    );
  };

  // ── My Schedule ──

  const renderScheduleCard = (s: TaskSchedule, missedDates?: string[]) => (
    <ScheduleCard
      key={s.id}
      canManage={canManage}
      facilityCode={facilityCode}
      missedDates={missedDates}
      schedule={s}
      onChanged={loadSchedules}
      onEndSeries={canManage ? onEndSeries : undefined}
      onFlag={setFlag}
      onReschedule={canManage ? setReschedule : undefined}
      onUndo={onUndo}
      onUnschedule={canManage ? onUnschedule : undefined}
      onViewSteps={openScheduleSteps}
    />
  );

  // Split the visible rows into per-category Overdue / Open / Done. For General and Memberships & Sales,
  // missed occurrences of one task collapse into a single "Missed N times" card (last 30 days);
  // Machines & Lanes shows each row on its own, as before.
  const scheduleSections = (): Record<
    WorkCategory,
    { overdue: React.ReactNode[]; open: React.ReactNode[]; done: React.ReactNode[] }
  > => {
    const out = {} as Record<
      WorkCategory,
      { overdue: React.ReactNode[]; open: React.ReactNode[]; done: React.ReactNode[] }
    >;
    const missedCutoff = addDaysISO(today, -30);
    CATEGORY_ORDER.forEach(c => {
      const rows = visibleSchedules.filter(s => categoryOf(s.template) === c);
      const over = rows
        .filter(s => s.status === 'overdue')
        .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));
      const overdue: React.ReactNode[] = [];
      if (isLightCategory(c)) {
        const groups = new Map<string, TaskSchedule[]>();
        over
          .filter(s => (s.dueEnd || s.scheduledDate) >= missedCutoff)
          .forEach(s => groups.set(s.templateId, [...(groups.get(s.templateId) ?? []), s]));
        groups.forEach(list => {
          const latest = list[list.length - 1];
          overdue.push(renderScheduleCard(latest, list.map(r => r.scheduledDate).reverse()));
        });
      } else {
        over.forEach(s => overdue.push(renderScheduleCard(s)));
      }
      const pending = rows
        .filter(s => s.status === 'pending')
        .sort((a, b) => a.scheduledDate.localeCompare(b.scheduledDate));
      let open: React.ReactNode[];
      if (isLightCategory(c) && scheduleDay === 'all') {
        // Long lists of future occurrences collapse: full cards only for what is due today / tomorrow
        // (or an "any day" window that is open now); the rest become one slim "Coming up" line per task.
        const tomorrow = addDaysISO(today, 1);
        const isNear = (s: TaskSchedule) => s.scheduledDate <= tomorrow;
        open = pending.filter(isNear).map(s => renderScheduleCard(s));
        const later = new Map<string, TaskSchedule[]>();
        pending.filter(s => !isNear(s)).forEach(s => later.set(s.templateId, [...(later.get(s.templateId) ?? []), s]));
        later.forEach((list, templateId) =>
          open.push(<UpcomingRow key={`up-${templateId}`} renderCard={renderScheduleCard} rows={list} />)
        );
      } else {
        open = pending.map(s => renderScheduleCard(s));
      }
      out[c] = {
        overdue,
        open,
        done: rows
          .filter(s => s.status === 'done')
          .sort((a, b) => (b.lastCompletedAt || '').localeCompare(a.lastCompletedAt || ''))
          .map(s => renderScheduleCard(s)),
      };
    });
    return out;
  };

  const renderSchedule = () => {
    if (scheduleView === 'calendar') {
      return (
        <>
          <CategoryFilter value={catFilter} onChange={setCatFilter} />
          <div className="mt-3">
            <MaintenanceCalendarView schedules={liveSchedules} onSelectSchedule={setCalendarSchedule} />
          </div>
        </>
      );
    }
    const sections = scheduleSections();
    const showOverdue = true;
    const showOpen = scheduleDay !== 'overdue';
    const showDone = scheduleDay !== 'overdue';
    const columns = {} as Record<WorkCategory, BoardSection[]>;
    CATEGORY_ORDER.forEach(c => {
      const list: BoardSection[] = [];
      if (showOverdue)
        list.push({
          key: 'overdue',
          title: 'Overdue',
          tone: 'red',
          items: sections[c].overdue,
          empty: 'Nothing overdue',
        });
      if (showOpen)
        list.push({ key: 'open', title: 'Open', tone: 'neutral', items: sections[c].open, empty: 'Nothing open' });
      if (showDone)
        list.push({ key: 'done', title: 'Done', tone: 'green', items: sections[c].done, empty: 'Nothing done yet' });
      columns[c] = list;
    });
    const flat = (key: 'overdue' | 'open' | 'done') =>
      CATEGORY_ORDER.filter(c => catFilter === 'all' || catFilter === c).flatMap(c => sections[c][key]);
    const total = CATEGORY_ORDER.reduce(
      (n, c) => n + sections[c].overdue.length + sections[c].open.length + sections[c].done.length,
      0
    );

    return (
      <>
        <div className="flex flex-wrap items-end gap-1 border-b border-gray-100 pb-px">
          {/* All — everything still to do, plus the last 7 days of finished work. */}
          <button
            className={`flex flex-col items-center border-b-2 px-3 py-1.5 text-[12px] font-semibold transition ${
              scheduleDay === 'all'
                ? 'border-[#21295A] text-[#21295A]'
                : 'border-transparent text-gray-400 hover:text-gray-600'
            }`}
            type="button"
            onClick={() => setScheduleDay('all')}
          >
            <span>
              All
              <span
                className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                  openCount > 0 ? 'bg-[#21295A] text-white' : 'bg-gray-100 text-gray-400'
                }`}
              >
                {openCount}
              </span>
            </span>
            <span className="text-[10px] font-medium text-gray-400">To do &amp; recent</span>
          </button>
          {dayTabs.map(d => {
            const count = dayCount(d.iso);
            return (
              <button
                key={d.iso}
                className={`flex flex-col items-center border-b-2 px-3 py-1.5 text-[12px] font-semibold transition ${
                  scheduleDay === d.iso
                    ? 'border-[#21295A] text-[#21295A]'
                    : 'border-transparent text-gray-400 hover:text-gray-600'
                }`}
                type="button"
                onClick={() => setScheduleDay(d.iso)}
              >
                <span>
                  {d.label}
                  {/* Colour the count only when the day has tasks; muted otherwise. */}
                  <span
                    className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                      count > 0 ? 'bg-[#21295A] text-white' : 'bg-gray-100 text-gray-400'
                    }`}
                  >
                    {count}
                  </span>
                </span>
                <span className="text-[10px] font-medium text-gray-400">{d.sub}</span>
              </button>
            );
          })}
          <button
            className={`flex flex-col items-center border-b-2 px-3 py-1.5 text-[12px] font-semibold transition ${
              scheduleDay === 'overdue'
                ? 'border-red-500 text-red-600'
                : 'border-transparent text-gray-400 hover:text-gray-600'
            }`}
            type="button"
            onClick={() => setScheduleDay('overdue')}
          >
            <span>
              Overdue
              <span
                className={`ml-1.5 rounded-full px-1.5 py-0.5 text-[10px] font-bold ${
                  overdueSchedules.length > 0 ? 'bg-red-500 text-white' : 'bg-gray-100 text-gray-400'
                }`}
              >
                {overdueSchedules.length}
              </span>
            </span>
            <span className="text-[10px] font-medium text-gray-400">Past due</span>
          </button>

          {/* Calendar — jump to any specific date (past or future). A visually-hidden
            input can't reliably be opened via an implicit <label> click forward
            (browser-dependent for a near-zero-size element), so the button opens
            it explicitly via showPicker(). */}
          <button
            className={`ml-auto flex cursor-pointer items-center gap-1.5 self-center rounded-lg border px-2.5 py-1.5 text-[12px] font-semibold transition ${
              isCustomDay
                ? 'border-[#21295A] bg-[#ecedf4] text-[#21295A]'
                : 'border-gray-200 text-gray-600 hover:bg-gray-50'
            }`}
            title="Pick a date"
            type="button"
            onClick={() => {
              const input = scheduleDateInputRef.current;
              if (!input) return;
              if (typeof input.showPicker === 'function') input.showPicker();
              else input.click();
            }}
          >
            <Calendar aria-hidden="true" className="mr-1 inline h-3.5 w-3.5 align-[-2px]" />
            {isCustomDay
              ? new Date(`${scheduleDay}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' })
              : 'Pick Date'}
            <input
              ref={scheduleDateInputRef}
              className="sr-only"
              type="date"
              value={isCustomDay ? scheduleDay : ''}
              onChange={e => e.target.value && setScheduleDay(e.target.value)}
            />
          </button>
        </div>

        {schedulesLoading ? (
          <p className="py-12 text-center text-[13px] text-gray-400">Loading schedule…</p>
        ) : (
          <>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <CategoryFilter value={catFilter} onChange={setCatFilter} />
              {viewToggle}
            </div>
            {total === 0 ? (
              <div className="py-12 text-center">
                <p className="text-[13px] font-semibold text-gray-500">
                  {scheduleDay === 'overdue'
                    ? '🎉 No overdue tasks — all up to date!'
                    : scheduleDay === 'all'
                      ? 'No tasks scheduled yet.'
                      : 'No tasks scheduled for this day.'}
                </p>
                {canManage && <p className="mt-1 text-[12px] text-gray-400">Schedule tasks from the Task Library.</p>}
              </div>
            ) : viewMode === 'board' ? (
              <TaskBoard columns={columns} visible={catFilter === 'all' ? undefined : [catFilter]} />
            ) : (
              <div className="space-y-5">
                {(
                  [
                    { key: 'overdue', title: 'Overdue', cls: 'text-red-600' },
                    { key: 'open', title: 'Open', cls: 'text-gray-500' },
                    { key: 'done', title: 'Done', cls: 'text-emerald-600' },
                  ] as const
                )
                  .filter(sec => sec.key === 'overdue' || scheduleDay !== 'overdue')
                  .map(sec => {
                    const items = flat(sec.key);
                    return items.length === 0 ? null : (
                      <div key={sec.key}>
                        <div className={`mb-1.5 text-[11px] font-bold uppercase tracking-wider ${sec.cls}`}>
                          {sec.title} ({items.length})
                        </div>
                        <div className="space-y-3">{items}</div>
                      </div>
                    );
                  })}
              </div>
            )}
          </>
        )}
      </>
    );
  };

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h1 className="text-[20px] font-bold text-[#21295A]">Maintenance / Tasks</h1>
          <p className="mt-0.5 text-[13px] text-gray-500">
            {isCentre
              ? 'General, Memberships & Sales and Machines & Lanes tasks — schedule them for this centre, mark them done, and flag issues.'
              : 'Global task library — define a task once and send it to all centres or the ones you choose.'}
          </p>
        </div>
        {isCentre && (
          <div className="flex flex-shrink-0 items-center gap-2">
            <button
              className={`flex items-center gap-1.5 rounded-lg border px-3.5 py-2 text-[12px] font-semibold transition ${
                scheduleView === 'calendar'
                  ? 'border-[#21295A] bg-[#ecedf4] text-[#21295A]'
                  : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
              }`}
              type="button"
              onClick={() => {
                setCentreModule('schedule');
                setShowLogs(false);
                setScheduleView(v => (v === 'calendar' ? 'list' : 'calendar'));
              }}
            >
              <Calendar aria-hidden="true" className="mr-1 inline h-3.5 w-3.5 align-[-2px]" /> Calendar
            </button>
            <button
              className="flex items-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3.5 py-2 text-[12px] font-semibold text-gray-600 transition hover:bg-gray-50"
              type="button"
              onClick={() => setShowLogs(true)}
            >
              📋 Logs
            </button>
          </div>
        )}
      </div>

      {isCentre && (
        <div className="flex gap-2">
          {(
            [
              { key: 'schedule', label: 'My Schedule', sub: 'Today · this week · overdue' },
              { key: 'library', label: 'Task Library', sub: 'Schedule tasks' },
            ] as { key: CentreModule; label: string; sub: string }[]
          ).map(m => {
            const active = centreModule === m.key;
            // "My Schedule" shows a live count of everything currently scheduled at this centre.
            const count = m.key === 'schedule' ? schedules.filter(x => x.status === 'overdue').length : 0;
            return (
              <button
                key={m.key}
                className={`flex-1 rounded-xl border px-4 py-3 text-left transition ${
                  active ? 'border-[#21295A] bg-[#ecedf4]' : 'border-gray-200 bg-white hover:bg-gray-50'
                }`}
                type="button"
                onClick={() => {
                  setCentreModule(m.key);
                  setShowLogs(false);
                  // "My Schedule" always means the list view — without this, clicking it
                  // while the Calendar toggle was on left scheduleView stuck on 'calendar'
                  // (centreModule was already 'schedule', so nothing else changed), making
                  // the tile look unresponsive and forcing a second click on the Calendar
                  // button just to get back to the list.
                  if (m.key === 'schedule') setScheduleView('list');
                }}
              >
                <div className="flex items-center gap-2">
                  <span className="text-[13px] font-bold text-[#21295A]">{m.label}</span>
                  {m.key === 'schedule' && count > 0 && (
                    <span className="rounded-full bg-red-500 px-1.5 py-0.5 text-[10.5px] font-bold leading-none text-white">
                      {count}
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-gray-500">{m.sub}</div>
              </button>
            );
          })}
        </div>
      )}

      {isCentre && showLogs ? (
        <LogsView schedules={schedules} onBack={() => setShowLogs(false)} />
      ) : isCentre && centreModule === 'schedule' ? (
        renderSchedule()
      ) : (
        renderLibrary()
      )}

      {templateModal.open && (
        <TemplateModal
          centreName={centreName}
          facilityCode={isCentre ? facilityCode : undefined}
          template={templateModal.template}
          onClose={() => setTemplateModal({ open: false, template: null })}
          onSaved={() => {
            setTemplateModal({ open: false, template: null });
            loadTemplates();
          }}
        />
      )}
      {scheduleTemplate && (
        <ScheduleModal
          // The task's own default lane (set at creation, see TemplateModal)
          // wins when present -- it's a per-task preference. Falls back to
          // whichever specific lane tab is currently open in the Task Library
          // when the task has no default of its own -- the "All Lanes" tab
          // isn't a real lane, so it contributes no fallback (the admin picks
          // one fresh in the dialog).
          defaultLane={
            isLightCategory(categoryOf(scheduleTemplate))
              ? null
              : (scheduleTemplate.defaultLane ?? (typeof libLane === 'number' ? libLane : null))
          }
          facilityCode={facilityCode}
          template={scheduleTemplate}
          onClose={() => setScheduleTemplate(null)}
          onScheduled={() => {
            setScheduleTemplate(null);
            loadSchedules();
          }}
        />
      )}
      {reschedule && (
        <ScheduleModal
          existing={reschedule}
          facilityCode={facilityCode}
          template={reschedule.template}
          onClose={() => setReschedule(null)}
          onScheduled={() => {
            setReschedule(null);
            loadSchedules();
          }}
        />
      )}
      {flag && (
        <FlagIssueModal
          facilityCode={facilityCode}
          schedule={flag}
          onClose={() => setFlag(null)}
          onFlagged={() => {
            setFlag(null);
            loadSchedules();
          }}
        />
      )}
      {stepsView && (
        <StepsModal
          steps={stepsView.steps}
          title={stepsView.title}
          videoUrl={stepsView.videoUrl}
          onClose={() => setStepsView(null)}
        />
      )}
      {calendarSchedule && (
        <div
          aria-modal="true"
          className="fixed inset-0 z-[650] flex items-center justify-center bg-black/50 p-4"
          role="dialog"
        >
          {/* Solid white card, matching StepsModal/ScheduleModal — ScheduleCard's own
              tinted backgrounds (e.g. bg-teal-50/50) assume an opaque white page
              behind them and look washed-out floating directly on the dark overlay. */}
          <div className="flex max-h-[90vh] w-full max-w-[560px] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-start justify-between bg-[#1a2340] px-6 py-4">
              <div className="min-w-0 truncate text-[16px] font-bold text-white">{calendarSchedule.template.title}</div>
              <button
                aria-label="Close"
                className="flex h-8 w-8 flex-shrink-0 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
                type="button"
                onClick={() => setCalendarSchedule(null)}
              >
                ✕
              </button>
            </div>
            <div className="overflow-y-auto bg-white p-5">
              <ScheduleCard
                canManage={canManage}
                facilityCode={facilityCode}
                schedule={calendarSchedule}
                onChanged={() => {
                  loadSchedules();
                  setCalendarSchedule(null);
                }}
                onEndSeries={
                  canManage
                    ? s => {
                        setCalendarSchedule(null);
                        onEndSeries(s);
                      }
                    : undefined
                }
                onFlag={s => {
                  setCalendarSchedule(null);
                  setFlag(s);
                }}
                onReschedule={
                  canManage
                    ? s => {
                        setCalendarSchedule(null);
                        setReschedule(s);
                      }
                    : undefined
                }
                onUndo={s => {
                  setCalendarSchedule(null);
                  onUndo(s);
                }}
                onUnschedule={
                  canManage
                    ? s => {
                        setCalendarSchedule(null);
                        onUnschedule(s);
                      }
                    : undefined
                }
                onViewSteps={s => {
                  setCalendarSchedule(null);
                  openScheduleSteps(s);
                }}
              />
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default Maintenance;
