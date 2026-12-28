import React, { useEffect, useState } from 'react';

import { Calendar } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { useDispatch } from 'react-redux';

import { useCentreNav } from '../../../contexts/CentreNavContext';
import { getCentreDetails } from '../../../store/centres/api';
import { rescheduleNextTask, scheduleTask, unscheduleTask } from '../../../store/maintenance/api';
import { AppDispatch } from '../../../store/store';
import {
  ALL_LANES,
  WORK_CATEGORIES,
  addDaysISO,
  categoryOf,
  fmtDayDate,
  freqBadgeCls,
  freqLabel,
  inputCls,
  isLightCategory,
  labelCls,
  nextOccurrence,
  priorityMeta,
  taskTypeMeta,
  todayInTz,
} from '../constants';

import type { TaskSchedule, TaskTemplate, TemplateEnrich } from '../../../store/maintenance/types';

interface Props {
  // Full library template (schedule flow) or the enriched template embedded on a
  // schedule (reschedule flow) — the modal only reads their shared fields.
  template: TaskTemplate | TemplateEnrich;
  facilityCode: string;
  defaultLane?: number | null;
  /** When set, the modal reschedules this existing schedule (change its date/lane). */
  existing?: TaskSchedule | null;
  onClose: () => void;
  onScheduled: () => void;
}

const todayStr = () => new Date().toISOString().split('T')[0];

const WEEKDAY_NAMES = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const ScheduleModal: React.FC<Props> = ({ template, facilityCode, defaultLane, existing, onClose, onScheduled }) => {
  const dispatch = useDispatch<AppDispatch>();
  const isReschedule = Boolean(existing);
  const category = categoryOf(template);
  // General / Memberships & Sales are always facility-wide: no lane, no type badge.
  const light = isLightCategory(category);
  const anyDay = template.dueStyle === 'anyday' && template.freqUnit === 'week';
  const windowDays = template.freqN === 2 ? 14 : 7;
  const [lane, setLane] = useState<string>(
    existing ? (existing.laneNo ? String(existing.laneNo) : '') : defaultLane ? String(defaultLane) : ''
  ); // '' = facility-wide
  const type = taskTypeMeta(template.taskType, template.taskTypeCustom);
  const prio = priorityMeta(template.priority);
  // For a done/recurred task, default to its next occurrence date (not the past
  // completed date); otherwise use the current scheduled date.
  // General / Sales tasks that start by themselves need no date from the centre:
  // daily (today), weekly / every 2 weeks with a weekday (the next such day), one-time with a date.
  const autoStart =
    !existing &&
    light &&
    (template.freqUnit === 'day' ||
      (template.freqUnit === 'week' &&
        template.weekday !== null &&
        template.weekday !== undefined &&
        (template.freqN === 1 || template.freqN === 2)) ||
      template.freqUnit === 'month' ||
      template.freqUnit === 'year' ||
      (template.freqUnit === 'once' && Boolean(template.onceDate)));
  // The exact date the first task will land on (the server uses the centre's own day, as here).
  const { activeCentre } = useCentreNav();
  const centreToday = todayInTz(activeCentre && activeCentre.code === facilityCode ? activeCentre.timezone : '');
  const firstDate = ((): string => {
    if (template.freqUnit === 'once') return template.onceDate ?? centreToday;
    if (template.freqUnit === 'week' && template.weekday !== null && template.weekday !== undefined) {
      const todayWd = (new Date(`${centreToday}T00:00:00`).getDay() + 6) % 7; // Monday = 0
      return addDaysISO(centreToday, (template.weekday - todayWd + 7) % 7);
    }
    return centreToday;
  })();
  const [scheduledDate, setScheduledDate] = useState<string>(
    existing
      ? existing.status === 'done'
        ? existing.nextDueDate || existing.scheduledDate
        : existing.scheduledDate
      : todayStr()
  );
  const [saving, setSaving] = useState(false);

  // MT-9: the Lane dropdown shows this centre's REAL configured lanes, not the
  // broad static 1-7 range — fails open to that static range (ALL_LANES) if
  // the lookup fails or the centre has no lane docs yet, same fail-open
  // philosophy as the backend's own validation.
  const [realLanes, setRealLanes] = useState<number[] | null>(null);
  useEffect(() => {
    if (light) return undefined;
    let cancelled = false;
    dispatch(getCentreDetails(facilityCode))
      .unwrap()
      .then(bundle => {
        if (cancelled) return;
        const nums = (bundle.lanes ?? [])
          .map(l => l.laneNo)
          .filter((n): n is number => typeof n === 'number')
          .sort((a, b) => a - b);
        setRealLanes(nums.length ? nums : null);
      })
      .catch(() => {
        if (!cancelled) setRealLanes(null);
      });
    return () => {
      cancelled = true;
    };
  }, [dispatch, facilityCode, light]);
  const laneOptions = realLanes ?? ALL_LANES;

  const handleSave = async () => {
    if (!autoStart && !scheduledDate) {
      toast.error('Pick a date', { id: 'schedule-modal-validation' });
      return;
    }
    if (!autoStart && scheduledDate < todayStr()) {
      toast.error("Scheduled date can't be in the past", { id: 'schedule-modal-validation' });
      return;
    }
    const laneChanged = light
      ? false
      : existing
        ? (existing.laneNo ?? null) !== (lane ? parseInt(lane, 10) : null)
        : false;
    setSaving(true);
    try {
      if (existing && !laneChanged) {
        // Date-only change on an existing schedule — move `nextDueDate` in place.
        // Does NOT delete/recreate, so it can't conflict with this same series'
        // other still-future occurrences (unlike the unschedule+recreate path below).
        await dispatch(rescheduleNextTask({ id: existing.id, facilityCode, nextDueDate: scheduledDate })).unwrap();
      } else {
        // New schedule, or the lane itself changed: the backend has no
        // "move to a different lane" endpoint, so fall back to drop-then-recreate
        // (the backend rejects a duplicate schedule, so the old one must go first).
        if (existing) await dispatch(unscheduleTask({ id: existing.id, facilityCode })).unwrap();
        await dispatch(
          scheduleTask({
            templateId: template.id,
            facilityCode,
            laneNo: !light && lane ? parseInt(lane, 10) : null,
            ...(autoStart ? {} : { scheduledDate }),
          })
        ).unwrap();
      }
      toast.success(isReschedule ? 'Task rescheduled' : 'Task scheduled');
      onScheduled();
    } catch (e) {
      toast.error(typeof e === 'string' ? e : `Could not ${isReschedule ? 'reschedule' : 'schedule'} the task`);
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      aria-modal="true"
      className="fixed inset-0 z-[640] flex items-center justify-center bg-black/40 p-4"
      role="dialog"
    >
      <div className="w-full max-w-[460px] overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-gray-100 px-6 py-4">
          <div>
            <h2 className="text-[16px] font-bold text-[#21295A]">
              {isReschedule ? 'Reschedule Task' : 'Schedule Task'}
            </h2>
            <p className="mt-0.5 text-[12px] text-gray-400">
              {isReschedule
                ? 'Change the date (or lane) for this scheduled task'
                : 'Assign this task from the library to this centre'}
            </p>
          </div>
          <button
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-50"
            type="button"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div className="space-y-4 px-6 py-5">
          <div className="rounded-xl border border-gray-100 bg-gray-50 p-3.5">
            <div className="text-[14px] font-bold text-[#21295A]">{template.title}</div>
            <div className="mt-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
              {light ? (
                <span className={`rounded px-1.5 py-0.5 font-semibold ${WORK_CATEGORIES[category].chip}`}>
                  {WORK_CATEGORIES[category].label}
                </span>
              ) : (
                <span className={`rounded px-1.5 py-0.5 font-semibold ${type.badge}`}>
                  {type.icon} {type.label}
                </span>
              )}
              <span
                className={`rounded px-1.5 py-0.5 font-semibold ${freqBadgeCls(template.freqN, template.freqUnit)}`}
              >
                {freqLabel(template.freqN, template.freqUnit)}
              </span>
              <span className={`rounded px-1.5 py-0.5 font-semibold ${prio.pill}`}>{prio.label} Priority</span>
            </div>
            {template.description && <p className="mt-1.5 text-[12px] text-gray-600">{template.description}</p>}
          </div>

          <div className={light ? '' : 'grid grid-cols-2 gap-4'}>
            {!light && (
              <div>
                <span className={labelCls}>Lane</span>
                <select className={inputCls} value={lane} onChange={e => setLane(e.target.value)}>
                  <option value="">Facility-wide</option>
                  {laneOptions.map(n => (
                    <option key={n} value={n}>
                      Lane {n}
                    </option>
                  ))}
                </select>
              </div>
            )}
            {!autoStart && (
              <div>
                <span className={labelCls}>{anyDay ? 'Start date' : 'Scheduled date'}</span>
                <input
                  className={inputCls}
                  min={todayStr()}
                  type="date"
                  value={scheduledDate}
                  onChange={e => setScheduledDate(e.target.value)}
                />
              </div>
            )}
          </div>

          {autoStart && (
            <div className="rounded-lg border border-emerald-100 bg-emerald-50/60 px-3 py-2 text-[12px] text-emerald-700">
              <div>
                First task: <span className="font-semibold">{fmtDayDate(firstDate)}</span>
                {template.freqUnit === 'day' && ', then every day.'}
                {template.freqUnit === 'week' &&
                  `, then ${template.freqN === 2 ? 'every 2 weeks' : 'every'} ${WEEKDAY_NAMES[template.weekday ?? 0]}.`}
                {(template.freqUnit === 'month' || template.freqUnit === 'year') &&
                  `, then ${freqLabel(template.freqN, template.freqUnit).toLowerCase()} on the same day.`}
                {template.freqUnit === 'once' && '. It stays open until someone completes it.'}
              </div>
              {template.freqUnit === 'week' && firstDate !== centreToday && (
                <div className="mt-0.5 text-emerald-600/80">
                  Nothing is due before then. It shows as Upcoming until {fmtDayDate(firstDate)}.
                </div>
              )}
            </div>
          )}

          {/* Next occurrence preview — recurs by the task frequency. The backend
              rolls the schedule forward to this date once it is marked done. */}
          {!autoStart && scheduledDate && anyDay && (
            <div className="rounded-lg border border-violet-100 bg-violet-50/60 px-3 py-2 text-[12px] text-violet-700">
              Can be done any day from <span className="font-semibold">{fmtDayDate(scheduledDate)}</span> to{' '}
              <span className="font-semibold">{fmtDayDate(addDaysISO(scheduledDate, windowDays - 1))}</span>. It is
              overdue from {fmtDayDate(addDaysISO(scheduledDate, windowDays))}, which is also when the next one starts.
            </div>
          )}
          {!autoStart && scheduledDate && template.freqUnit === 'once' && (
            <div className="rounded-lg border border-gray-100 bg-gray-50 px-3 py-2 text-[12px] text-gray-600">
              One-time task — it stays open until someone completes it.
            </div>
          )}
          {!autoStart && scheduledDate && !anyDay && template.freqUnit !== 'once' && (
            <div className="flex items-center gap-2 rounded-lg border border-emerald-100 bg-emerald-50/60 px-3 py-2 text-[12px] text-emerald-700">
              <span>🔁</span>
              <span>
                Recurs <span className="font-semibold">{freqLabel(template.freqN, template.freqUnit)}</span> — next on{' '}
                <span className="font-semibold">
                  {new Date(
                    `${nextOccurrence(scheduledDate, template.freqN, template.freqUnit)}T00:00:00`
                  ).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' })}
                </span>
              </span>
            </div>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-gray-100 px-6 py-4">
          <button
            className="rounded-lg border border-gray-200 px-4 py-2 text-[12px] font-semibold text-gray-600 transition hover:bg-gray-50 disabled:opacity-50"
            disabled={saving}
            type="button"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            className="rounded-lg bg-[#21295A] px-5 py-2 text-[12px] font-semibold text-white shadow-sm transition hover:bg-[#2d3570] disabled:opacity-50"
            disabled={saving}
            type="button"
            onClick={handleSave}
          >
            {saving ? (
              'Saving…'
            ) : (
              <>
                <Calendar aria-hidden="true" className="mr-1 inline h-3.5 w-3.5 align-[-2px]" />
                {isReschedule ? 'Confirm Reschedule' : autoStart ? 'Start this task' : 'Confirm Schedule'}
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ScheduleModal;
