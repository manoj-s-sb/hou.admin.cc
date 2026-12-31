import React from 'react';

import { CATEGORY_ORDER, WORK_CATEGORIES } from '../constants';

import type { WorkCategory } from '../../../store/maintenance/types';

export type CategoryFilterValue = 'all' | WorkCategory;

interface Props {
  value: CategoryFilterValue;
  onChange: (v: CategoryFilterValue) => void;
  counts?: Partial<Record<CategoryFilterValue, number>>;
}

/** "All + the three categories" chip row — shared by the Library, My Schedule, Calendar and Logs. */
const CategoryFilter: React.FC<Props> = ({ value, onChange, counts }) => (
  <div className="flex flex-wrap items-center gap-1.5">
    {(['all', ...CATEGORY_ORDER] as CategoryFilterValue[]).map(k => {
      const active = value === k;
      const meta = k === 'all' ? null : WORK_CATEGORIES[k];
      return (
        <button
          key={k}
          className={`flex items-center gap-1.5 rounded-lg border px-3 py-1 text-[12px] font-semibold transition ${
            active
              ? 'border-[#21295A] bg-[#21295A] text-white'
              : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
          }`}
          type="button"
          onClick={() => onChange(k)}
        >
          {meta && <span className={`h-2 w-2 rounded-full ${meta.dot}`} />}
          {meta ? meta.label : 'All categories'}
          {counts?.[k] !== undefined && <span className="text-[10.5px] opacity-70">{counts[k]}</span>}
        </button>
      );
    })}
  </div>
);

export default CategoryFilter;
