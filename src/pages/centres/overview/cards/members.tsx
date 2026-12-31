import React from 'react';

import { Link } from 'react-router-dom';

import { getPlanColour } from '../../../../utils/planColour';
import { pct, plural, titleCase } from '../utils';

import type { MembersSection } from '../../../../store/overview/types';
import type { OverviewCtx } from '../types';

// Segment colours follow the status colours used elsewhere in the portal.
const SEGMENTS: {
  key: 'active' | 'onHold' | 'pending' | 'paymentFailed';
  label: string;
  colour: string;
  status: string;
}[] = [
  { key: 'active', label: 'Active', colour: '#3b8f3e', status: 'active' },
  { key: 'onHold', label: 'On Hold', colour: '#ea580c', status: 'paused' },
  { key: 'pending', label: 'Pending', colour: '#d97706', status: 'pendingactivation' },
  { key: 'paymentFailed', label: 'Payment Failed', colour: '#d42b2b', status: 'past_due' },
];

export const MembersCard: React.FC<{ data: MembersSection; ctx: OverviewCtx }> = ({ data, ctx }) => {
  const toMembers = (status?: string, plan?: string): string => {
    const q = new URLSearchParams();
    if (status) q.set('status', status);
    if (plan) q.set('subscriptionType', plan);
    const qs = q.toString();
    return `${ctx.base}/members${qs ? `?${qs}` : ''}`;
  };
  const plans = Object.entries(data.byPlan).sort((a, b) => b[1] - a[1]);

  return (
    <div className="flex flex-col gap-3">
      <div>
        <Link
          className="text-[28px] font-extrabold tabular-nums leading-none text-navy hover:underline"
          to={toMembers('active')}
        >
          {data.active.toLocaleString()}
        </Link>
        <div className="mt-1 text-[12px] text-sub">
          of {plural(data.total, 'total member')}
          {(data.joined > 0 || data.cancelled > 0) && (
            <span className="ml-1.5">
              · <span className="font-semibold text-cmx-green">+{data.joined} joined</span>
              {' · '}
              <span className="font-semibold text-cmx-red">−{data.cancelled} cancelled</span>
              {ctx.isRange && <span className="font-normal text-muted"> in this period</span>}
            </span>
          )}
        </div>
      </div>

      {data.total > 0 ? (
        <>
          <div aria-hidden="true" className="flex h-2 w-full overflow-hidden rounded-full bg-gray-100">
            {SEGMENTS.map(seg => {
              const n = data[seg.key];
              return n > 0 ? (
                <Link
                  key={seg.key}
                  className="h-full"
                  style={{ width: `${pct(n, data.total)}%`, backgroundColor: seg.colour }}
                  tabIndex={-1}
                  title={`${seg.label}: ${n}`}
                  to={toMembers(seg.status)}
                />
              ) : null;
            })}
          </div>
          <ul className="m-0 grid list-none grid-cols-2 gap-x-3 gap-y-1 p-0 text-[11.5px]">
            {SEGMENTS.map(seg => (
              <li key={seg.key}>
                <Link className="flex items-center gap-1.5 text-sub hover:text-navy" to={toMembers(seg.status)}>
                  <span className="h-2 w-2 flex-shrink-0 rounded-full" style={{ backgroundColor: seg.colour }} />
                  <span className="truncate">{seg.label}</span>
                  <span className="font-semibold tabular-nums text-navy">{data[seg.key]}</span>
                </Link>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <p className="m-0 text-[12px] text-muted">No members yet</p>
      )}

      {plans.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {plans.map(([code, n]) => (
            <Link
              key={code}
              className="inline-flex items-center gap-1 rounded-full border border-cmx-border px-2 py-0.5 text-[11px] font-medium text-sub hover:bg-gray-50"
              title={`Active ${titleCase(code)} members`}
              to={toMembers('active', code)}
            >
              <span className="h-1.5 w-1.5 rounded-full" style={{ backgroundColor: getPlanColour(code) }} />
              {titleCase(code)} <span className="font-semibold text-navy">{n}</span>
            </Link>
          ))}
        </div>
      )}

      {(ctx.isRange || !ctx.isToday) && (
        <p className="m-0 text-[11px] italic text-muted">Current status, not for the selected date</p>
      )}
    </div>
  );
};
