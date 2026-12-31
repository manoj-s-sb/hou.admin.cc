import React from 'react';

import { formatDay } from '../utils';

import type { LaneUtilisationSection, UtilisationCell } from '../../../../store/overview/types';

// Navy, in steps — the deeper the colour, the fuller the lane. `dark` = needs white text.
const shade = (pct: number | null): { bg: string; dark: boolean } => {
  if (pct === null) return { bg: 'bg-gray-50', dark: false };
  if (pct === 0) return { bg: 'bg-gray-100', dark: false };
  if (pct < 20) return { bg: 'bg-[#d4d8ea]', dark: false };
  if (pct < 40) return { bg: 'bg-[#a9afd0]', dark: false };
  if (pct < 60) return { bg: 'bg-[#7e87b6]', dark: true };
  if (pct < 80) return { bg: 'bg-[#4c5590]', dark: true };
  return { bg: 'bg-cmx-blue', dark: true };
};

const cellLabel = (laneNo: number, c: UtilisationCell): string => {
  const at = `Lane ${laneNo} · ${formatDay(c.date)}`;
  if (c.offline) return `${at} — offline (all slots blocked)`;
  if (c.pct === null) return `${at} — no bookable slots`;
  return `${at} — ${c.booked} of ${c.bookable} slots booked (${c.pct}%)`;
};

export const LaneUtilisationCard: React.FC<{ data: LaneUtilisationSection }> = ({ data }) => {
  if (data.lanes.length === 0) {
    return <p className="m-0 py-6 text-center text-[13px] text-muted">No slots created in this period</p>;
  }
  // Up to two weeks there is room to print the % in each box; longer ranges show colour only (% on hover).
  const dense = data.days.length > 14;
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center justify-end gap-3 text-[11px] text-sub">
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm bg-gray-100" />
          Quiet
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm bg-cmx-blue" />
          Full
        </span>
        <span className="inline-flex items-center gap-1">
          <span className="h-2.5 w-2.5 rounded-sm bg-cmx-red" />
          Offline
        </span>
      </div>
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-1 text-left">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-white pr-2 text-[10.5px] font-medium uppercase text-sub">Lane</th>
              {data.days.map((d, i) => (
                <th
                  key={d}
                  className={`px-0.5 text-center text-[10.5px] font-medium ${dense ? 'min-w-[18px]' : 'min-w-[48px]'} ${
                    d === data.today ? 'font-bold text-cmx-blue' : 'text-sub'
                  }`}
                  title={formatDay(d)}
                >
                  {dense
                    ? i % 5 === 0 || d === data.today
                      ? d.slice(8)
                      : ''
                    : formatDay(d).replace(/,.*$/, '').concat(' ', d.slice(8).replace(/^0/, ''))}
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
                  const label = cellLabel(lane.laneNo, c);
                  const { bg, dark } = c.offline ? { bg: 'bg-cmx-red', dark: true } : shade(c.pct);
                  const text = c.offline ? 'Off' : c.pct === null ? '' : `${c.pct}%`;
                  return (
                    <td key={c.date} className="p-0">
                      <div
                        aria-label={label}
                        className={`flex items-center justify-center rounded-md text-[12px] font-semibold tabular-nums ${bg} ${
                          dense ? 'h-6' : 'h-9'
                        } ${dark ? 'text-white' : c.pct === 0 ? 'text-gray-400' : 'text-navy'}`}
                        title={label}
                      >
                        {dense ? '' : text}
                      </div>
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
