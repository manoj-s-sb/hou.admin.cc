import React from 'react';

import { Link } from 'react-router-dom';

import type { PaymentsSection } from '../../../../store/overview/types';
import type { OverviewCtx } from '../types';

const Row: React.FC<{ dot: string; label: string; value: number; to: string }> = ({ dot, label, value, to }) => (
  <Link className="flex items-center justify-between gap-2 py-0.5 text-[12.5px] text-sub hover:text-navy" to={to}>
    <span className="inline-flex items-center gap-2">
      <span aria-hidden="true" className={`h-2.5 w-2.5 rounded-sm ${dot}`} />
      {label}
    </span>
    <span className="inline-flex items-center gap-1.5 font-semibold tabular-nums text-navy">
      {value.toLocaleString()}
      <span aria-hidden="true" className="text-[11px] text-muted">
        ›
      </span>
    </span>
  </Link>
);

/** Renewals first (members whose billing period ends on the chosen day), then the two problem counts. */
export const PaymentsCard: React.FC<{ data: PaymentsSection; ctx: OverviewCtx }> = ({ data, ctx }) => (
  <div className="flex flex-col gap-2.5">
    <div title="Active members (and ones with a failed payment) whose billing period ends on this date. Paused members are not included.">
      <span className="text-[28px] font-extrabold tabular-nums leading-none text-navy">
        {data.dueOnDate.toLocaleString()}
      </span>
      <div className="mt-1 text-[12px] text-sub">
        {data.dueOnDate === 1 ? 'member' : 'members'} due for renewal
        {ctx.isRange ? ' in this period' : ctx.isToday ? ' today' : ''}
      </div>
    </div>
    <div className="space-y-0.5 border-t border-cmx-border pt-2">
      <Row
        dot="bg-cmx-red"
        label="Payment failed"
        to={`${ctx.base}/members?status=past_due`}
        value={data.paymentFailed}
      />
      <Row dot="bg-cmx-amber" label="On hold" to={`${ctx.base}/members?status=paused`} value={data.onHold} />
    </div>
    {(ctx.isRange || !ctx.isToday) && (
      <p className="m-0 text-[11px] italic text-muted">Failed and on-hold counts are current</p>
    )}
  </div>
);
