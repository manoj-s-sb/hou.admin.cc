import React, { useMemo, useState } from 'react';

import { WORK_CATEGORIES, categoryOf, freqLabel, isLightCategory } from '../constants';

import CategoryFilter, { type CategoryFilterValue } from './CategoryFilter';

import type { TaskSchedule } from '../../../store/maintenance/types';

interface Props {
  schedules: TaskSchedule[];
  onBack: () => void;
}

const fmtDateTime = (iso: string | null): string =>
  iso
    ? new Date(iso).toLocaleString('en-US', {
        month: 'short',
        day: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';

const THIRTY_DAYS = 30 * 24 * 60 * 60 * 1000;

/**
 * Inline activity-log panel (last 30 days) — completed tasks, most recent first.
 * Derived from the centre's schedules; swap the source when the backend exposes a
 * dedicated log endpoint.
 */
const LogsView: React.FC<Props> = ({ schedules, onBack }) => {
  const [cat, setCat] = useState<CategoryFilterValue>('all');
  const rows = useMemo(() => {
    const cutoff = Date.now() - THIRTY_DAYS;
    // Done rows by completion time; "missed, cleared by completion" rows by the time they were cleared.
    const when = (s: TaskSchedule) => (s.status === 'cleared' ? s.clearedAt : s.lastCompletedAt) || '';
    return schedules
      .filter(s => (s.status === 'done' || s.status === 'cleared') && when(s) && new Date(when(s)).getTime() >= cutoff)
      .filter(s => cat === 'all' || categoryOf(s.template) === cat)
      .sort((a, b) => when(b).localeCompare(when(a)));
  }, [schedules, cat]);

  return (
    <div>
      <div className="mb-3 flex items-start justify-between">
        <div>
          <h2 className="text-[16px] font-bold text-[#21295A]">Activity Log</h2>
          <p className="mt-0.5 text-[12px] text-gray-400">Last 30 days · all lanes · all tasks</p>
        </div>
        <button
          className="flex items-center gap-1 text-[12px] font-semibold text-gray-500 hover:text-[#21295A]"
          type="button"
          onClick={onBack}
        >
          ← Back
        </button>
      </div>

      <div className="mb-3">
        <CategoryFilter value={cat} onChange={setCat} />
      </div>

      <div className="overflow-x-auto rounded-xl border border-gray-100 bg-white">
        <table className="w-full min-w-[820px] border-collapse text-left">
          <thead>
            <tr className="border-b border-gray-100 text-[10.5px] font-semibold uppercase tracking-wider text-gray-400">
              <th className="px-4 py-3">Task</th>
              <th className="px-4 py-3">Category</th>
              <th className="px-4 py-3">Lane</th>
              <th className="px-4 py-3">Frequency</th>
              <th className="px-4 py-3">Action</th>
              <th className="px-4 py-3">By</th>
              <th className="px-4 py-3">Date &amp; Time</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td className="px-4 py-10 text-center text-[13px] text-gray-400" colSpan={7}>
                  No activity in the last 30 days.
                </td>
              </tr>
            ) : (
              rows.map(s => (
                <tr key={s.id} className="border-b border-gray-50 text-[12.5px] text-gray-600 last:border-0">
                  <td className="px-4 py-3 font-semibold text-[#21295A]">{s.template.title}</td>
                  <td className="px-4 py-3">
                    <span
                      className={`rounded px-1.5 py-0.5 text-[10.5px] font-semibold ${WORK_CATEGORIES[categoryOf(s.template)].chip}`}
                    >
                      {WORK_CATEGORIES[categoryOf(s.template)].label}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {isLightCategory(categoryOf(s.template)) ? '—' : s.laneNo ? `Lane ${s.laneNo}` : 'Facility-wide'}
                  </td>
                  <td className="px-4 py-3">{freqLabel(s.template.freqN, s.template.freqUnit)}</td>
                  <td className="px-4 py-3">
                    {s.status === 'cleared' ? (
                      <span className="font-semibold text-gray-500">
                        Missed {s.scheduledDate} · cleared by completion
                      </span>
                    ) : (
                      <>
                        <span className="font-semibold text-emerald-600">✓ Done</span>
                        {s.completionTiming === 'early' && (
                          <span className="ml-1.5 rounded-full bg-sky-100 px-1.5 py-0.5 text-[10px] font-bold text-sky-700">
                            Early
                          </span>
                        )}
                        {s.completionTiming === 'late' && (
                          <span className="ml-1.5 rounded-full bg-amber-100 px-1.5 py-0.5 text-[10px] font-bold text-amber-700">
                            Done late
                          </span>
                        )}
                      </>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    {s.status === 'cleared'
                      ? s.clearedBy || '—'
                      : s.completedByName || s.completedBy?.name || s.updatedByName || '—'}
                  </td>
                  <td className="px-4 py-3 text-gray-500">
                    {fmtDateTime(s.status === 'cleared' ? (s.clearedAt ?? null) : s.lastCompletedAt)}
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
};

export default LogsView;
