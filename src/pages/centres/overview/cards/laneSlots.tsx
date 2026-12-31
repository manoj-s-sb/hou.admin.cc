import React from 'react';

import { pct, plural } from '../utils';

import type { LaneSlotsSection } from '../../../../store/overview/types';
import type { OverviewCtx } from '../types';

/** Shared "state" lines for a day with no lane slots to count. */
export const SlotDayNote: React.FC<{ state: LaneSlotsSection['state'] }> = ({ state }) => (
  <p className="m-0 text-[12.5px] text-sub">
    {state === 'closed' ? 'Closed today' : 'No slots created for this date yet'}
  </p>
);

export const LaneSlotsLeftCard: React.FC<{ data: LaneSlotsSection; ctx: OverviewCtx }> = ({ data, ctx }) => {
  if (data.state !== 'ok') {
    return (
      <div className="flex flex-col gap-1">
        <span className="text-[28px] font-extrabold leading-none text-muted">—</span>
        <SlotDayNote state={data.state} />
      </div>
    );
  }
  const bookedPct = pct(data.booked, data.total);
  return (
    <div className="flex flex-col gap-2.5">
      <div className="flex items-baseline gap-1.5">
        <span className="text-[28px] font-extrabold tabular-nums leading-none text-navy">
          {data.free.toLocaleString()}
        </span>
        <span className="text-[13px] font-medium tabular-nums text-sub">/ {data.total.toLocaleString()}</span>
      </div>
      <div aria-hidden="true" className="h-2 w-full overflow-hidden rounded-full bg-gray-100">
        <div className="h-full rounded-full bg-cmx-green" style={{ width: `${100 - bookedPct}%` }} />
      </div>
      <div className="flex flex-col gap-0.5">
        <p className="m-0 text-[12px] text-sub">
          {ctx.isPast ? 'slots unused' : 'slots free to book'}
          {ctx.isRange ? ' in this period' : ctx.isToday ? ' today' : ''} · {plural(data.lanes, 'lane')}
        </p>
        {data.blocked > 0 && (
          <p className="m-0 text-[12px] font-medium text-cmx-amber">{plural(data.blocked, 'slot')} blocked</p>
        )}
      </div>
    </div>
  );
};
