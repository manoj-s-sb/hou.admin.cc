import React from 'react';

import { formatDay } from '../utils';

import type { PeriodStats, RangeKpisSection } from '../../../../store/overview/types';

type Metric = 'laneSlotsBooked' | 'utilisationPct' | 'noShowPct' | 'avgFixHours';

interface MetricCfg {
  format: (n: number) => string;
  /** Does a drop make things better (no-shows, fix time)? */
  lowerIsBetter: boolean;
  /** Percent metrics compare in points, counts / hours in percent change. */
  kind: 'points' | 'relative';
  empty: string;
}

const CFG: Record<Metric, MetricCfg> = {
  laneSlotsBooked: {
    format: n => n.toLocaleString(),
    lowerIsBetter: false,
    kind: 'relative',
    empty: 'No bookings in this period',
  },
  utilisationPct: { format: n => `${n}%`, lowerIsBetter: false, kind: 'points', empty: 'Not enough set-up to measure' },
  noShowPct: { format: n => `${n}%`, lowerIsBetter: true, kind: 'points', empty: 'No bookings in this period' },
  avgFixHours: {
    format: n => (n >= 48 ? `${Math.round(n / 24)} d` : `${n} h`),
    lowerIsBetter: true,
    kind: 'relative',
    empty: 'No tickets closed in this period',
  },
};

/** "▲ 12%" / "▼ 3 pts" vs the previous period, coloured good / bad (grey when unchanged or not comparable). */
export const Delta: React.FC<{ metric: Metric; cur: number | null; prev: number | null }> = ({ metric, cur, prev }) => {
  const cfg = CFG[metric];
  if (cur === null || prev === null)
    return <span className="text-[11.5px] text-muted">No earlier period to compare</span>;
  const diff = cur - prev;
  if (diff === 0) return <span className="text-[11.5px] text-muted">No change</span>;
  let text: string;
  if (cfg.kind === 'points') text = `${Math.abs(Math.round(diff * 10) / 10)} pts`;
  else if (prev === 0) text = 'new';
  else text = `${Math.abs(Math.round((diff * 100) / prev))}%`;
  const good = cfg.lowerIsBetter ? diff < 0 : diff > 0;
  return (
    <span className={`text-[11.5px] font-semibold ${good ? 'text-cmx-green' : 'text-cmx-red'}`}>
      {diff > 0 ? '▲' : '▼'} {text}
    </span>
  );
};

export const KpiCard: React.FC<{ metric: Metric; data: RangeKpisSection }> = ({ metric, data }) => {
  const cfg = CFG[metric];
  const cur = data.current[metric as keyof PeriodStats];
  const prev = data.previous[metric as keyof PeriodStats];
  return (
    <div className="flex flex-col gap-1.5">
      <span
        className={`text-[28px] font-extrabold tabular-nums leading-none ${cur === null ? 'text-muted' : 'text-navy'}`}
      >
        {cur === null ? '—' : cfg.format(cur)}
      </span>
      {cur === null ? (
        <span className="text-[12px] text-sub">{cfg.empty}</span>
      ) : (
        <>
          <Delta cur={cur} metric={metric} prev={prev} />
          <span className="text-[11px] text-muted">
            vs {prev === null ? 'previous period' : cfg.format(prev)} · {formatDay(data.previousFrom)} –{' '}
            {formatDay(data.previousTo)}
          </span>
        </>
      )}
    </div>
  );
};
