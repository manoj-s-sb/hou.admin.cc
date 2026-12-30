import React from 'react';

import { Link } from 'react-router-dom';

import { WORK_CATEGORIES } from '../../../maintenance/constants';
import { plural } from '../utils';

import type { MaintenanceSection } from '../../../../store/overview/types';
import type { OverviewCtx } from '../types';

export const MaintenanceCard: React.FC<{ data: MaintenanceSection; ctx: OverviewCtx }> = ({ data, ctx }) => {
  const hasAttention = data.overdue.length > 0 || (data.tickets?.length ?? 0) > 0;
  const moreOverdue = Math.max(data.overdueCount - data.overdue.length, 0);
  const moreTickets = Math.max((data.ticketCount ?? 0) - (data.tickets?.length ?? 0), 0);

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
                  </span>
                ) : (
                  <span className="text-muted">No tasks scheduled</span>
                )}
              </div>
              <div aria-hidden="true" className="h-1.5 w-full overflow-hidden rounded-full bg-gray-100">
                <div className="h-full rounded-full" style={{ width: `${width}%`, backgroundColor: cfg.color }} />
              </div>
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
            {data.overdue.map(t => (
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
            {data.tickets?.map(t => (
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
    </div>
  );
};
