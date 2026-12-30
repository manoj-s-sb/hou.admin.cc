import React, { useMemo, useState } from 'react';

import { useNavigate } from 'react-router-dom';

import { EVENT_TYPE_CONFIG } from '../../../../store/calendar/eventTypeConfig';
import { titleCase, formatClock } from '../utils';

import type { BookingItemStatus, BookingListItem, BookingListSection } from '../../../../store/overview/types';
import type { OverviewCtx } from '../types';

const STATUS_PILL: Record<BookingItemStatus, { label: string; cls: string }> = {
  upcoming: { label: 'Upcoming', cls: 'cmx-pill cmx-pill-blue' },
  past: { label: 'Past', cls: 'cmx-pill bg-gray-100 text-gray-500' },
  noshow: { label: 'No-show', cls: 'cmx-pill cmx-pill-red' },
};

const matches = (item: BookingListItem, q: string): boolean => {
  if (!q) return true;
  const hay = `${item.name} ${item.laneNo ? `lane ${item.laneNo}` : ''}`.toLowerCase();
  return hay.includes(q);
};

export const BookingListCard: React.FC<{ data: BookingListSection; ctx: OverviewCtx }> = ({ data, ctx }) => {
  const navigate = useNavigate();
  const [query, setQuery] = useState('');
  const q = query.trim().toLowerCase();
  const rows = useMemo(() => data.items.filter(i => matches(i, q)), [data.items, q]);

  if (data.total === 0) return <p className="m-0 py-6 text-center text-[13px] text-muted">No bookings on this date</p>;

  // Member rows open the member; tour / induction rows open their own page.
  const open = (item: BookingListItem): void => {
    if (item.type === 'tour') navigate(`${ctx.base}/tours`);
    else if (item.type === 'induction') navigate(`${ctx.base}/induction`);
    else if (item.userId) ctx.openMember(item.userId);
  };
  const clickable = (item: BookingListItem): boolean =>
    item.type === 'tour' || item.type === 'induction' || Boolean(item.userId);

  return (
    <div className="flex min-h-0 flex-col gap-2">
      <input
        aria-label="Search bookings by member or lane"
        className="cmx-field w-full"
        placeholder={`Search ${data.total} bookings by member or lane`}
        type="search"
        value={query}
        onChange={e => setQuery(e.target.value)}
      />
      <ul className="m-0 max-h-[340px] list-none divide-y divide-cmx-border overflow-y-auto p-0">
        {rows.length === 0 && <li className="py-6 text-center text-[13px] text-muted">No bookings match “{query}”</li>}
        {rows.map(item => {
          const cfg = EVENT_TYPE_CONFIG[item.type];
          const pill = STATUS_PILL[item.status];
          const can = clickable(item);
          return (
            <li key={`${item.type}-${item.id}`}>
              <button
                className={`flex w-full items-center gap-3 px-1 py-2 text-left ${can ? 'hover:bg-gray-50' : 'cursor-default'}`}
                disabled={!can}
                type="button"
                onClick={() => open(item)}
              >
                <span className="w-[74px] flex-shrink-0 text-[12px] font-semibold tabular-nums text-navy">
                  {formatClock(item.startTime)}
                </span>
                <span className="h-8 w-1 flex-shrink-0 rounded-full" style={{ backgroundColor: cfg.color }} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold text-navy">
                    {item.name}
                    {item.plan && (
                      <span className="ml-1.5 text-[11px] font-medium text-sub">{titleCase(item.plan)}</span>
                    )}
                  </span>
                  <span className="block truncate text-[11.5px] text-sub">
                    <span style={{ color: cfg.color }}>{cfg.label}</span>
                    {item.laneNo ? ` · Lane ${item.laneNo}` : ''}
                    {item.guests > 0 ? ` · +${item.guests} guest${item.guests === 1 ? '' : 's'}` : ''}
                  </span>
                </span>
                <span className={`${pill.cls} flex-shrink-0`}>{pill.label}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </div>
  );
};
