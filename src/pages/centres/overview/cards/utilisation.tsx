import React from 'react';

import { formatDay } from '../utils';

import type { LaneUtilisationSection } from '../../../../store/overview/types';

// Navy, in five steps — the deeper the colour, the fuller the lane.
const shade = (pct: number | null): string => {
  if (pct === null) return 'bg-gray-50';
  if (pct === 0) return 'bg-gray-100';
  if (pct < 25) return 'bg-[#d9dcec]';
  if (pct < 50) return 'bg-[#a4abd1]';
  if (pct < 75) return 'bg-[#6068a5]';
  return 'bg-cmx-blue';
};

export const LaneUtilisationCard: React.FC<{ data: LaneUtilisationSection }> = ({ data }) => {
  if (data.lanes.length === 0) {
    return <p className="m-0 py-6 text-center text-[13px] text-muted">No slots created in this period</p>;
  }
  const dense = data.days.length > 14;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-1 text-[11px] text-sub">
        <span>Empty</span>
        {[0, 20, 40, 60, 90].map(p => (
          <span key={p} className={`h-2.5 w-5 rounded-sm ${shade(p)}`} />
        ))}
        <span>Full</span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-y-1 text-left">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-white pr-2 text-[10.5px] font-medium uppercase text-sub">Lane</th>
              {data.days.map((d, i) => (
                <th
                  key={d}
                  className={`px-0.5 text-center text-[10px] font-medium text-sub ${dense ? 'min-w-[18px]' : 'min-w-[44px]'} ${
                    d === data.today ? 'text-cmx-blue' : ''
                  }`}
                >
                  {dense ? (i % 5 === 0 || d === data.today ? d.slice(8) : '') : formatDay(d).replace(/^\w+, /, '')}
                </th>
              ))}
              <th className="pl-2 text-right text-[10.5px] font-medium uppercase text-sub">Avg</th>
            </tr>
          </thead>
          <tbody>
            {data.lanes.map(lane => (
              <tr key={lane.laneNo}>
                <th className="sticky left-0 z-10 whitespace-nowrap bg-white pr-2 text-[12px] font-semibold text-navy">
                  Lane {lane.laneNo}
                </th>
                {lane.cells.map(c => {
                  const label = `Lane ${lane.laneNo} · ${formatDay(c.date)} — ${
                    c.pct === null ? 'no bookable slots' : `${c.booked} of ${c.bookable} slots booked (${c.pct}%)`
                  }`;
                  return (
                    <td key={c.date} className="px-0.5">
                      <div aria-label={label} className={`h-6 rounded-sm ${shade(c.pct)}`} title={label} />
                    </td>
                  );
                })}
                <td className="pl-2 text-right text-[12px] font-semibold tabular-nums text-navy">
                  {lane.avgPct === null ? '—' : `${lane.avgPct}%`}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
