import React, { useState } from 'react';

import { WORK_CATEGORIES, categoryOf, freqLabel, fmtShortDate } from '../constants';

import type { TaskSchedule } from '../../../store/maintenance/types';

interface Props {
  /** Later (not yet due) occurrences of ONE task, oldest first. */
  rows: TaskSchedule[];
  /** Renders the full card for a row (used when a date is clicked). */
  renderCard: (row: TaskSchedule) => React.ReactNode;
}

const SHOWN_DATES = 3;

/**
 * One slim line for a task's far-off occurrences, instead of a full card per date.
 * Clicking a date opens that occurrence's normal card right below (so it can still be completed early).
 */
const UpcomingRow: React.FC<Props> = ({ rows, renderCard }) => {
  const [openIds, setOpenIds] = useState<string[]>([]);
  const [showAll, setShowAll] = useState(false);
  if (!rows.length) return null;
  const [{ template: t }] = rows;
  const cat = categoryOf(t);
  const shown = showAll ? rows : rows.slice(0, SHOWN_DATES);
  const hidden = rows.length - shown.length;
  const toggle = (id: string) => setOpenIds(ids => (ids.includes(id) ? ids.filter(x => x !== id) : [...ids, id]));

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2 rounded-xl border border-gray-100 bg-white px-3 py-2">
        <span className="text-[13px] font-semibold text-[#21295A]">{t?.title ?? 'Task'}</span>
        <span className={`rounded px-1.5 py-0.5 text-[10.5px] font-semibold ${WORK_CATEGORIES[cat].chip}`}>
          {WORK_CATEGORIES[cat].short}
        </span>
        {t && <span className="text-[11px] text-gray-400">{freqLabel(t.freqN, t.freqUnit)}</span>}
        <span className="text-[11px] font-semibold text-gray-400">· Coming up:</span>
        {shown.map(r => (
          <button
            key={r.id}
            className={`rounded-full border px-2 py-0.5 text-[11px] font-semibold transition ${
              openIds.includes(r.id)
                ? 'border-[#21295A] bg-[#21295A] text-white'
                : 'border-gray-200 bg-gray-50 text-gray-600 hover:bg-gray-100'
            }`}
            title="Open this one"
            type="button"
            onClick={() => toggle(r.id)}
          >
            {fmtShortDate(r.scheduledDate)}
          </button>
        ))}
        {hidden > 0 && (
          <button
            className="text-[11px] font-semibold text-indigo-600 hover:text-indigo-700"
            type="button"
            onClick={() => setShowAll(true)}
          >
            +{hidden} more
          </button>
        )}
        {showAll && rows.length > SHOWN_DATES && (
          <button
            className="text-[11px] font-semibold text-gray-400 hover:text-gray-600"
            type="button"
            onClick={() => setShowAll(false)}
          >
            show less
          </button>
        )}
      </div>
      {rows.filter(r => openIds.includes(r.id)).map(r => renderCard(r))}
    </div>
  );
};

export default UpcomingRow;
