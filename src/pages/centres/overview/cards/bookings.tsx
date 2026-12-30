import React from 'react';

import { Link } from 'react-router-dom';

import { plural } from '../utils';

import { SlotDayNote } from './laneSlots';

import type { BookingsSection, LaneSlotsSection } from '../../../../store/overview/types';
import type { OverviewCtx } from '../types';

const Metric: React.FC<{ label: string; value: string; hint?: string }> = ({ label, value, hint }) => (
  <div className="flex flex-col gap-0.5" title={hint}>
    <span className={`text-base font-bold tabular-nums ${value === '—' ? 'text-muted' : 'text-navy'}`}>{value}</span>
    <span className="text-[10.5px] font-medium uppercase tracking-[0.03em] text-sub">{label}</span>
  </div>
);

interface Props {
  data: BookingsSection;
  /** Lane-slot day state — decides whether the empty message reads "closed" or "no slots". */
  dayState?: LaneSlotsSection['state'];
  ctx: OverviewCtx;
}

export const LaneSlotsBookedCard: React.FC<Props> = ({ data, dayState, ctx }) => {
  const others: string[] = [];
  if (data.tours) others.push(plural(data.tours, 'tour'));
  if (data.inductions) others.push(plural(data.inductions, 'induction'));
  const extras: string[] = [];
  if (data.coach) extras.push(`${data.coach} coach`);
  if (data.gym) extras.push(`${data.gym} gym`);
  if (data.podcast) extras.push(`${data.podcast} podcast`);
  if (data.meeting) extras.push(`${data.meeting} meeting`);

  return (
    <div className="flex flex-col gap-2.5">
      <div>
        <Link
          className="text-[28px] font-extrabold tabular-nums leading-none text-navy hover:underline"
          to={`${ctx.base}/slot-bookings`}
        >
          {data.laneSlotsBooked.toLocaleString()}
        </Link>
        <div className="mt-1 text-[12px] text-sub">
          booked
          {data.guests > 0 && <span> · {plural(data.guests, 'guest')}</span>}
        </div>
      </div>

      {(others.length > 0 || extras.length > 0) && (
        <div className="space-y-0.5 text-[12px] text-sub">
          {others.length > 0 && <div>+ {others.join(' · ')}</div>}
          {extras.length > 0 && <div>+ {extras.join(' / ')}</div>}
        </div>
      )}

      {data.laneSlotsBooked === 0 && dayState && dayState !== 'ok' ? (
        <SlotDayNote state={dayState} />
      ) : (
        data.lanes > 0 && (
          <p className="m-0 text-[12px] text-sub">
            Across {plural(data.lanes, 'lane')}
            {data.lanesWithBlocked > 0 && (
              <span className="text-cmx-amber"> ({data.lanesWithBlocked} with blocked slots)</span>
            )}
          </p>
        )
      )}

      <div className="mt-auto grid grid-cols-2 gap-3 border-t border-cmx-border pt-2.5">
        <Metric
          hint="Booked lane slots against the lane-hours this centre is open"
          label="Utilisation"
          value={data.utilisationPct === null ? '—' : `${data.utilisationPct}%`}
        />
        <Metric
          hint="Lane bookings marked no-show ÷ lane bookings that day"
          label="No-show rate"
          value={data.noShowPct === null ? '—' : `${data.noShowPct}%`}
        />
      </div>
    </div>
  );
};
