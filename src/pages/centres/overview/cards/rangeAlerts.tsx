import React from 'react';

import { Link } from 'react-router-dom';

import { formatDay, plural } from '../utils';

import type { RangeAlertTicket, RangeAlertTile, RangeAlertsSection } from '../../../../store/overview/types';
import type { OverviewCtx } from '../types';

const TILE_TITLE: Record<RangeAlertTile['kind'], string> = {
  ticket: 'Tickets',
  tailgate: 'Tailgates',
  payments: 'Payments',
};

const tileLink = (kind: RangeAlertTile['kind'], base: string): string => {
  if (kind === 'tailgate') return `${base}/tailgate?type=Tailgate&status=pending`;
  if (kind === 'payments') return `${base}/members?status=past_due`;
  return `${base}/tickets`;
};

const tileSubtitle = (t: RangeAlertTile, days: string): string => {
  if (t.kind === 'payments') return 'failing right now';
  const raised = `${t.raised ?? 0} raised ${days}`;
  return t.kind === 'ticket' && t.olderOpen ? `${raised} · +${t.olderOpen} older open` : raised;
};

const STATUS_LABEL: Record<string, string> = {
  open: 'Open',
  inprogress: 'In progress',
  noc: 'With NOC',
  verify: 'Verify',
};

const Pill: React.FC<{ tone: 'warn' | 'ok' | 'bad'; children: React.ReactNode }> = ({ tone, children }) => {
  const cls =
    tone === 'ok'
      ? 'border-green-200 text-cmx-green'
      : tone === 'bad'
        ? 'border-red-200 text-cmx-red'
        : 'border-amber-200 text-cmx-amber';
  return (
    <span
      className={`flex-shrink-0 whitespace-nowrap rounded-full border px-2.5 py-0.5 text-[11.5px] font-bold ${cls}`}
    >
      {children}
    </span>
  );
};

const dot = (t: RangeAlertTicket): string =>
  t.resolved ? 'bg-cmx-green' : t.severity === 'high' ? 'bg-cmx-red' : 'bg-cmx-amber';

export const RangeAlertsCard: React.FC<{ data: RangeAlertsSection; ctx: OverviewCtx }> = ({ data, ctx }) => {
  const days = 'in this period';
  return (
    <div className="flex flex-col gap-3">
      {data.tiles.length > 0 && (
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
          {data.tiles.map(t => (
            <Link
              key={t.kind}
              className="flex items-center justify-between gap-2 rounded-xl border border-cmx-border px-3 py-2.5 hover:bg-gray-50"
              to={tileLink(t.kind, ctx.base)}
            >
              <span className="min-w-0">
                <span className="block text-[13px] font-bold text-navy">{TILE_TITLE[t.kind]}</span>
                <span className="block text-[11px] text-sub">{tileSubtitle(t, days)}</span>
              </span>
              {t.open > 0 ? (
                <Pill tone={t.kind === 'payments' || t.kind === 'ticket' ? 'bad' : 'warn'}>{t.open} open</Pill>
              ) : (
                <Pill tone="ok">✓ All clear</Pill>
              )}
            </Link>
          ))}
        </div>
      )}

      {data.items.length > 0 && (
        <ul className="m-0 list-none divide-y divide-cmx-border border-t border-cmx-border p-0">
          {data.items.map(t => (
            <li key={t.id}>
              <Link className="flex items-center gap-2.5 px-1 py-2 hover:bg-gray-50" to={`${ctx.base}/tickets`}>
                <span aria-hidden="true" className={`h-2 w-2 flex-shrink-0 rounded-full ${dot(t)}`} />
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-[13px] font-semibold text-navy">{t.title}</span>
                  <span className="block truncate text-[11.5px] text-sub">
                    {t.laneNo ? `Lane ${t.laneNo} · ` : ''}
                    {t.createdAt ? `Raised ${formatDay(t.createdAt.slice(0, 10))}` : ''}
                    {t.overdue ? ' · past deadline' : ''}
                  </span>
                </span>
                <Pill tone={t.resolved ? 'ok' : t.severity === 'high' ? 'bad' : 'warn'}>
                  {t.resolved ? 'Resolved' : (STATUS_LABEL[t.status] ?? t.status)}
                </Pill>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {data.items.length === 0 && data.unavailable.length === 0 && data.tiles.every(t => t.open === 0) && (
        <p className="m-0 py-2 text-center text-[13px] font-medium text-cmx-green">All clear</p>
      )}

      {data.more > 0 && (
        <Link
          className="self-start px-1 text-[12px] font-semibold text-cmx-blue hover:underline"
          to={`${ctx.base}/tickets`}
        >
          View all · {plural(data.more, 'more ticket')}
        </Link>
      )}
      {data.unavailable.length > 0 && (
        <p className="m-0 px-1 text-[11px] text-muted">
          Some alerts couldn&apos;t be loaded — use Refresh to try again.
        </p>
      )}
    </div>
  );
};
