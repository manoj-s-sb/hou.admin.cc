import React from 'react';

import { Link } from 'react-router-dom';

import { formatDay, plural } from '../utils';

import type { PaymentsSection } from '../../../../store/overview/types';
import type { OverviewCtx } from '../types';

export const PaymentsCard: React.FC<{ data: PaymentsSection; ctx: OverviewCtx }> = ({ data, ctx }) => (
  <div className="flex flex-col gap-2.5">
    <div>
      <Link
        className={`text-[28px] font-extrabold tabular-nums leading-none hover:underline ${
          data.paymentFailed > 0 ? 'text-cmx-red' : 'text-navy'
        }`}
        to={`${ctx.base}/members?status=past_due`}
      >
        {data.paymentFailed.toLocaleString()}
      </Link>
      <div className="mt-1 text-[12px] text-sub">
        {data.paymentFailed === 1 ? 'member' : 'members'} with a failed payment
      </div>
    </div>
    <div className="space-y-1 text-[12px] text-sub">
      <div className="flex justify-between">
        <Link className="hover:text-navy hover:underline" to={`${ctx.base}/members?status=paused`}>
          On hold
        </Link>
        <span className="font-semibold tabular-nums text-navy">{data.onHold.toLocaleString()}</span>
      </div>
      <div
        className="flex justify-between"
        title="Members whose billing period ends on this date — it does not say whether the charge went through"
      >
        <span>Due on {formatDay(ctx.date)}</span>
        <span className="font-semibold tabular-nums text-navy">{plural(data.dueOnDate, 'member')}</span>
      </div>
    </div>
    {!ctx.isToday && <p className="m-0 text-[11px] italic text-muted">Failed and on-hold counts are current</p>}
  </div>
);
