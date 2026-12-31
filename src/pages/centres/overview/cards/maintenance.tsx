import React from 'react';

import { Link } from 'react-router-dom';

import { WORK_CATEGORIES } from '../../../maintenance/constants';
import { plural } from '../utils';

const formatHours = (h: number | null | undefined): string => {
  if (h === null || h === undefined) return '—';
  return h >= 48 ? `${Math.round(h / 24)}d` : `${h % 1 === 0 ? h : h.toFixed(1)}h`;
};

import type { MaintenanceSection } from '../../../../store/overview/types';
import type { OverviewCtx } from '../types';

export const MaintenanceCard: React.FC<{ data: MaintenanceSection; ctx: OverviewCtx }> = ({ data, ctx }) => {
  const isRange = Boolean(data.rangeEnd);
  const dueWord = isRange ? 'in period' : ctx.isToday ? 'today' : 'that day';
  // Range view: the Alerts card already lists the period's tickets, so keep this card short.
  const overdue = isRange ? data.overdue.slice(0, 3) : data.overdue;
  const tickets = isRange ? [] : data.tickets;
  const hasAttention = overdue.length > 0 || (tickets?.length ?? 0) > 0;
  const moreOverdue = Math.max(data.overdueCount - overdue.length, 0);
  const moreTickets = isRange ? 0 : Math.max((data.ticketCount ?? 0) - (data.tickets?.length ?? 0), 0);

  return (
    <div className="flex flex-col gap-3">
      <ul className="m-0 list-none space-y-2.5 p-0">
        {data.categories.map(c => {
          const cfg = WORK_CATEGORIES[c.key];
          const width = c.total > 0 ? Math.round((c.done * 100) / c.total) : 0;
          return (
            <li key={c.key}>
              <div className="mb-1 flex items-baseline justify-between text-[12px]">
                <span className="font-semibold" style={{ color: cfg.color }}>
                  {cfg.label}
                </span>
                {c.total > 0 ? (
                  <span className="font-semibold tabular-nums text-navy">
                    {c.done} / {c.total}
                    <span className="font-medium text-sub"> {dueWord} · </span>
                    {width}%
                  </span>
                ) : (
                  <span className="text-muted">{c.overdue > 0 ? `Nothing due ${dueWord}` : 'No tasks scheduled'}</span>
                )}
              </div>
              <div aria-hidden="true" className="h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
                <div className="h-full rounded-full" style={{ width: `${width}%`, backgroundColor: cfg.color }} />
              </div>
              {c.overdue > 0 && (
                <Link
                  className="mt-1 block text-[11px] font-semibold text-cmx-red hover:underline"
                  to={`${ctx.base}/maintenance`}
                >
                  + {c.overdue} overdue
                </Link>
              )}
            </li>
          );
        })}
      </ul>

      <div className="border-t border-cmx-border pt-2.5">
        <h3 className="m-0 mb-1.5 text-[11px] font-semibold uppercase tracking-[0.04em] text-sub">Needs attention</h3>
        {!hasAttention ? (
          <p className="m-0 text-[12.5px] font-medium text-cmx-green">Nothing overdue</p>
        ) : (
          <ul className="m-0 list-none space-y-1.5 p-0">
            {overdue.map(t => (
              <li key={t.id}>
                <Link className="flex items-start gap-2 hover:bg-gray-50" to={`${ctx.base}/maintenance`}>
                  <span className="mt-1.5 h-2 w-2 flex-shrink-0 rounded-full bg-cmx-red" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] font-semibold text-navy">{t.title}</span>
                    <span className="block truncate text-[11px] text-sub">
                      {t.laneNo ? `Lane ${t.laneNo} · ` : ''}
                      {t.daysOverdue ? `${plural(t.daysOverdue, 'day')} overdue` : 'Overdue'}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
            {moreOverdue > 0 && (
              <li>
                <Link
                  className="text-[12px] font-semibold text-cmx-blue hover:underline"
                  to={`${ctx.base}/maintenance`}
                >
                  {moreOverdue} more overdue
                </Link>
              </li>
            )}
            {tickets?.map(t => (
              <li key={t.id}>
                <Link className="flex items-start gap-2 hover:bg-gray-50" to={`${ctx.base}/tickets`}>
                  <span className="mt-1.5 h-2 w-2 flex-shrink-0 rounded-full bg-cmx-amber" />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[12.5px] font-semibold text-navy">
                      <span className="mr-1.5 rounded bg-gray-100 px-1 py-0.5 text-[10px] font-semibold text-gray-600">
                        Ticket
                      </span>
                      {t.title}
                    </span>
                  </span>
                </Link>
              </li>
            ))}
            {moreTickets > 0 && (
              <li>
                <Link className="text-[12px] font-semibold text-cmx-blue hover:underline" to={`${ctx.base}/tickets`}>
                  {moreTickets} more tickets
                </Link>
              </li>
            )}
          </ul>
        )}
      </div>

      {isRange && (
        <p className="m-0 flex flex-wrap gap-x-3 gap-y-1 border-t border-cmx-border pt-2.5 text-[12px] text-sub">
          <span>
            Overdue now: <b className={data.overdueCount > 0 ? 'text-cmx-red' : 'text-navy'}>{data.overdueCount}</b>
          </span>
          {data.ticketsRaised !== undefined && (
            <span>
              Tickets raised:{' '}
              <b className="text-navy">
                {data.ticketsRaised} ({data.ticketsOpen ?? 0} open)
              </b>
            </span>
          )}
          {data.avgFixHours !== undefined && (
            <span>
              Avg fix time: <b className="text-navy">{formatHours(data.avgFixHours)}</b>
            </span>
          )}
        </p>
      )}
    </div>
  );
};
