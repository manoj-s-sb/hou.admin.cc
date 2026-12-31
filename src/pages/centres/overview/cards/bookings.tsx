import React from 'react';

import { Link } from 'react-router-dom';

import { plural } from '../utils';

import { SlotDayNote } from './laneSlots';

import type { BookingsSection, LaneSlotsSection } from '../../../../store/overview/types';
import type { OverviewCtx } from '../types';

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

  const empty = data.laneSlotsBooked === 0 && dayState && dayState !== 'ok';

  return (
    <div className="flex flex-col gap-2.5">
      <div>
        <Link
          className="inline-flex items-baseline gap-1.5 hover:underline"
          title="Booked lane slots (a 2-hour booking counts as 2)"
          to={`${ctx.base}/slot-bookings`}
        >
          <span className="text-[28px] font-extrabold tabular-nums leading-none text-navy">
            {data.laneSlotsBooked.toLocaleString()}
          </span>
          <span className="text-[13px] font-semibold text-sub">
            lane {data.laneSlotsBooked === 1 ? 'slot' : 'slots'}
          </span>
        </Link>
        {data.guests > 0 && <div className="mt-1 text-[12px] text-sub">{plural(data.guests, 'guest')} included</div>}
      </div>

      {empty ? (
        <SlotDayNote state={dayState} />
      ) : (
        (others.length > 0 || extras.length > 0) && (
          <div className="space-y-0.5 text-[12px] text-sub">
            {others.length > 0 && <div>+ {others.join(' · ')}</div>}
            {extras.length > 0 && <div>+ {extras.join(' / ')}</div>}
          </div>
        )
      )}
    </div>
  );
};
