import React from 'react';

import { CATEGORY_ORDER, WORK_CATEGORIES } from '../constants';

import type { WorkCategory } from '../../../store/maintenance/types';

export interface BoardSection {
  key: string;
  title: string;
  tone: 'red' | 'neutral' | 'green';
  items: React.ReactNode[];
  empty?: string;
}

interface Props {
  /** Per category: the sections to show in its column (e.g. Overdue / Open / Done). */
  columns: Record<WorkCategory, BoardSection[]>;
  /** Hide categories that are filtered out. */
  visible?: WorkCategory[];
}

const toneCls = {
  red: 'text-red-600',
  neutral: 'text-gray-500',
  green: 'text-emerald-600',
};

/**
 * Three category columns side by side. On narrow screens the columns keep their width and the
 * board scrolls sideways (they never stack).
 */
const TaskBoard: React.FC<Props> = ({ columns, visible }) => {
  const cats = CATEGORY_ORDER.filter(c => !visible || visible.includes(c));
  return (
    <div className="flex gap-4 overflow-x-auto pb-2">
      {cats.map(c => {
        const meta = WORK_CATEGORIES[c];
        return (
          <div key={c} className="w-[340px] min-w-[300px] flex-1 flex-shrink-0">
            <div
              className="mb-3 flex items-center gap-2 rounded-lg border-l-4 px-3 py-2"
              style={{ borderLeftColor: meta.color, backgroundColor: `${meta.color}1F` }}
            >
              <span className="text-[13px] font-bold text-[#21295A]">{meta.label}</span>
            </div>
            <div className="space-y-4">
              {columns[c].map(sec => (
                <div key={sec.key}>
                  <div className={`mb-1.5 text-[11px] font-bold uppercase tracking-wider ${toneCls[sec.tone]}`}>
                    {sec.title} <span className="font-semibold opacity-70">({sec.items.length})</span>
                  </div>
                  {sec.items.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-gray-200 px-3 py-4 text-center text-[11.5px] text-gray-400">
                      {sec.empty ?? 'Nothing here'}
                    </p>
                  ) : (
                    <div className="space-y-3">{sec.items}</div>
                  )}
                </div>
              ))}
            </div>
          </div>
        );
      })}
    </div>
  );
};

export default TaskBoard;
