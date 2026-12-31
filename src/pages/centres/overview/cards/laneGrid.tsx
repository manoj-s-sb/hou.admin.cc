import React from 'react';

import { titleCase, formatSlotStart } from '../utils';

import type { GridCell, GridLane, LaneGridSection } from '../../../../store/overview/types';
import type { OverviewCtx } from '../types';

const CELL_CLASS: Record<GridCell['state'], string> = {
  none: 'bg-transparent',
  free: 'bg-gray-100',
  booked: 'bg-cmx-blue',
  blocked: 'bg-cmx-red',
};

const cellTitle = (lane: GridLane, cell: GridCell): string => {
  const at = `Lane ${lane.laneNo} · ${formatSlotStart(cell.start)}`;
  if (cell.state === 'booked') {
    const who = cell.member ? `${cell.member}${cell.plan ? ` (${titleCase(cell.plan)})` : ''}` : 'Booked';
    return `${at} — ${who}`;
  }
  if (cell.state === 'blocked') return `${at} — Blocked${cell.reason ? `: ${cell.reason}` : ''}`;
  if (cell.state === 'free') return `${at} — Free`;
  return at;
};

const Legend: React.FC = () => (
  <div className="flex items-center gap-3 text-[11px] text-sub">
    {(
      [
        ['Free', 'bg-gray-100'],
        ['Booked', 'bg-cmx-blue'],
        ['Blocked', 'bg-cmx-red'],
      ] as const
    ).map(([label, cls]) => (
      <span key={label} className="inline-flex items-center gap-1">
        <span className={`h-2.5 w-2.5 rounded-sm ${cls}`} />
        {label}
      </span>
    ))}
  </div>
);

const HealthNote: React.FC<{ lane: GridLane }> = ({ lane }) => {
  if (lane.health === 'down') return <span className="ml-1 text-[10.5px] font-semibold text-cmx-red">Offline</span>;
  if (lane.health === 'partial')
    return <span className="ml-1 text-[10.5px] font-semibold text-cmx-amber">{lane.blocked} blocked</span>;
  return null;
};

export const LaneGridCard: React.FC<{ data: LaneGridSection; ctx: OverviewCtx }> = ({ data, ctx }) => {
  if (data.state !== 'ok' || data.lanes.length === 0) {
    return (
      <p className="m-0 py-6 text-center text-[13px] text-muted">
        {data.state === 'closed' ? 'Closed' : 'No slots created for this date yet'}
      </p>
    );
  }
  const narrow = data.slots.length > 14;
  return (
    <div className="flex flex-col gap-2">
      <Legend />
      <div className="overflow-x-auto">
        <table className="w-full border-separate border-spacing-y-1 text-left">
          <thead>
            <tr>
              <th className="sticky left-0 z-10 bg-white pr-2 text-[10.5px] font-medium uppercase text-sub">Lane</th>
              {data.slots.map((k, i) => (
                <th
                  key={k}
                  className={`px-0.5 text-center text-[9.5px] font-medium text-sub ${narrow ? 'min-w-[28px]' : 'min-w-[48px]'} ${
                    data.nowSlot === k ? 'text-cmx-blue' : ''
                  }`}
                  title={formatSlotStart(k)}
                >
                  {/* Crowded header: label every 2nd slot; the tooltip gives the exact start of each. */}
                  {narrow ? (i % 2 === 0 ? k : null) : formatSlotStart(k)}
                </th>
              ))}
              <th
                className="pl-2 text-right text-[10.5px] font-medium uppercase text-sub"
                title="Slots not booked or blocked today"
              >
                Left
              </th>
            </tr>
          </thead>
          <tbody>
            {data.lanes.map(lane => (
              <tr key={lane.laneNo}>
                <th className="sticky left-0 z-10 whitespace-nowrap bg-white pr-2 text-[12px] font-semibold text-navy">
                  Lane {lane.laneNo}
                  <HealthNote lane={lane} />
                </th>
                {lane.cells.map(cell => {
                  const isNow = data.nowSlot === cell.start;
                  const canOpen = cell.state === 'booked' && Boolean(cell.userId);
                  return (
                    <td key={cell.start} className={`px-0.5 ${isNow ? 'border-l-2 border-cmx-blue' : ''}`}>
                      <div
                        aria-label={cellTitle(lane, cell)}
                        className={`h-6 rounded-sm ${CELL_CLASS[cell.state]} ${
                          canOpen ? 'cursor-pointer hover:ring-2 hover:ring-cmx-green' : ''
                        }`}
                        role={canOpen ? 'button' : undefined}
                        tabIndex={canOpen ? 0 : undefined}
                        title={cellTitle(lane, cell)}
                        onClick={() => {
                          if (cell.state === 'booked' && cell.userId) ctx.openMember(cell.userId);
                        }}
                        onKeyDown={e => {
                          if ((e.key === 'Enter' || e.key === ' ') && cell.state === 'booked' && cell.userId) {
                            e.preventDefault();
                            ctx.openMember(cell.userId);
                          }
                        }}
                      />
                    </td>
                  );
                })}
                <td className="pl-2 text-right text-[12px] font-semibold tabular-nums text-navy">{lane.free}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
};
