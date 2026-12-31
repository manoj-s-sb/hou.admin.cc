import React, { useState } from 'react';

import { Link } from 'react-router-dom';

import { plural } from '../utils';

import type { AlertItem, AlertsSection, SummaryAlert, TicketAlert } from '../../../../store/overview/types';
import type { OverviewCtx } from '../types';

const VISIBLE = 6;

const STATUS_LABEL: Record<string, string> = {
  open: 'Open',
  inprogress: 'In progress',
  noc: 'With NOC',
  verify: 'Verify',
};

const SUMMARY_TEXT: Record<SummaryAlert['kind'], (n: number) => string> = {
  tailgate: n => `${plural(n, 'tailgate')} to review`,
  payments: n => `${plural(n, 'member')} with a failed payment`,
  tasks: n => `${plural(n, 'overdue maintenance task')}`,
};

const summaryLink = (kind: SummaryAlert['kind'], base: string): string => {
  if (kind === 'tailgate') return `${base}/tailgate?type=Tailgate&status=pending`;
  if (kind === 'payments') return `${base}/members?status=past_due`;
  return `${base}/maintenance`;
};

const Row: React.FC<{ to: string; severity: 'high' | 'medium'; children: React.ReactNode }> = ({
  to,
  severity,
  children,
}) => (
  <li>
    <Link className="flex items-start gap-2.5 px-1 py-2 hover:bg-gray-50" to={to}>
      <span
        aria-label={severity === 'high' ? 'Urgent' : 'Needs attention'}
        className={`mt-1.5 h-2 w-2 flex-shrink-0 rounded-full ${severity === 'high' ? 'bg-cmx-red' : 'bg-cmx-amber'}`}
      />
      <span className="min-w-0 flex-1">{children}</span>
    </Link>
  </li>
);

const isTicket = (a: AlertItem): a is TicketAlert => a.kind === 'ticket';

export const AlertsCard: React.FC<{ data: AlertsSection; ctx: OverviewCtx }> = ({ data, ctx }) => {
  const [expanded, setExpanded] = useState(false);
  const shown = expanded ? data.items : data.items.slice(0, VISIBLE);
  const hidden = Math.max(data.total - shown.length, 0);

  return (
    <div className="flex flex-col gap-1">
      {data.items.length === 0 && data.unavailable.length === 0 && (
        <p className="m-0 py-6 text-center text-[13px] font-medium text-cmx-green">All clear</p>
      )}
      <ul className="m-0 list-none divide-y divide-cmx-border p-0">
        {shown.map(a =>
          isTicket(a) ? (
            <Row key={`t-${a.id}`} severity={a.severity} to={`${ctx.base}/tickets`}>
              <span className="block truncate text-[13px] font-semibold text-navy">{a.title}</span>
              <span className="block truncate text-[11.5px] text-sub">
                {a.laneNo ? `Lane ${a.laneNo} · ` : ''}
                {STATUS_LABEL[a.status] ?? a.status}
                {a.overdue ? ' · past deadline' : ''}
              </span>
            </Row>
          ) : (
            <Row key={a.kind} severity={a.severity} to={summaryLink(a.kind, ctx.base)}>
              <span className="block truncate text-[13px] font-semibold text-navy">
                {SUMMARY_TEXT[a.kind](a.count)}
              </span>
            </Row>
          )
        )}
      </ul>
      {hidden > 0 && (
        <button
          className="self-start px-1 py-1 text-[12px] font-semibold text-cmx-blue hover:underline"
          type="button"
          onClick={() => setExpanded(true)}
        >
          {hidden} more
        </button>
      )}
      {expanded && data.total > VISIBLE && (
        <button
          className="self-start px-1 py-1 text-[12px] font-semibold text-cmx-blue hover:underline"
          type="button"
          onClick={() => setExpanded(false)}
        >
          Show less
        </button>
      )}
      {data.unavailable.length > 0 && (
        <p className="m-0 px-1 pt-1 text-[11px] text-muted">
          Some alerts couldn&apos;t be loaded — use Refresh to try again.
        </p>
      )}
    </div>
  );
};
