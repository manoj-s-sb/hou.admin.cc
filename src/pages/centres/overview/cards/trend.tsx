import React, { useMemo } from 'react';

import { Bar, CartesianGrid, BarChart as ReBarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

import { EVENT_TYPE_CONFIG } from '../../../../store/calendar/eventTypeConfig';
import { formatDay } from '../utils';

import type { BookingsTrendSection } from '../../../../store/overview/types';

interface Row {
  date: string;
  day: number;
  weekday: string; // M T W T F S S
  month: string; // Dec
  weekend: boolean;
  isToday: boolean;
  isFirst: boolean; // first bar, or the 1st of a month — gets the month name underneath
  [series: string]: string | number | boolean;
}

const WEEKDAY_LETTER = ['S', 'M', 'T', 'W', 'T', 'F', 'S'];
const MONTH_NAME = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** Day number on top, weekday letter below, month name only where a month starts — easy to scan, never rotated. */
/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- recharts injects x/y/payload */
const DayTick = ({ x, y, payload, rows, showWeekday }: any) => {
  const row: Row | undefined = rows[payload.index];
  if (!row) return null;
  const color = row.isToday ? '#2563eb' : row.weekend ? '#9ca3af' : '#4b5563';
  return (
    <g>
      {row.isToday && <rect fill="#dbeafe" height={showWeekday ? 34 : 20} rx={6} width={26} x={x - 13} y={y + 2} />}
      <text fill={color} fontSize={11} fontWeight={row.isToday ? 800 : 600} textAnchor="middle" x={x} y={y + 16}>
        {row.day}
      </text>
      {showWeekday && (
        <text
          fill={row.isToday ? '#2563eb' : '#9ca3af'}
          fontSize={9.5}
          fontWeight={600}
          textAnchor="middle"
          x={x}
          y={y + 30}
        >
          {row.weekday}
        </text>
      )}
      {row.isFirst && (
        <text fill="#374151" fontSize={10.5} fontWeight={700} textAnchor="middle" x={x} y={y + (showWeekday ? 46 : 34)}>
          {row.month}
        </text>
      )}
    </g>
  );
};

interface TipEntry {
  name?: string;
  value?: number;
  color?: string;
  payload?: Row;
}

const Tip = ({ active, payload }: { active?: boolean; payload?: TipEntry[] }) => {
  if (!active || !payload?.length) return null;
  const row = payload[0].payload;
  const lines = payload.filter(p => (p.value ?? 0) > 0);
  const total = lines.reduce((n, p) => n + (p.value ?? 0), 0);
  return (
    <div className="rounded-xl border border-gray-200 bg-white px-3 py-2 text-[12.5px] shadow-md">
      <p className="m-0 mb-1 font-bold text-gray-900">
        {row ? formatDay(row.date) : ''}
        {row?.isToday ? ' · today' : ''}
      </p>
      {lines.length === 0 && <p className="m-0 text-gray-500">No bookings</p>}
      {lines.map(p => (
        <p key={p.name} className="m-0 flex items-center gap-1.5" style={{ color: p.color }}>
          <span className="inline-block h-2 w-2 rounded-sm" style={{ backgroundColor: p.color }} />
          {p.name}: <b>{p.value}</b>
        </p>
      ))}
      {lines.length > 1 && (
        <p className="m-0 mt-1 border-t border-gray-100 pt-1 font-semibold text-gray-700">Total: {total}</p>
      )}
    </div>
  );
};

/** Stacked bookings per day — lane slots + tours + inductions in the Calendar's own colours. */
export const BookingsTrendCard: React.FC<{ data: BookingsTrendSection }> = ({ data }) => {
  const series = useMemo(
    () =>
      [
        { cfg: EVENT_TYPE_CONFIG.booking, show: true, field: 'lane' as const },
        { cfg: EVENT_TYPE_CONFIG.tour, show: data.hasTours, field: 'tour' as const },
        { cfg: EVENT_TYPE_CONFIG.induction, show: data.hasInductions, field: 'induction' as const },
      ].filter(s => s.show),
    [data.hasTours, data.hasInductions]
  );

  const rows: Row[] = useMemo(
    () =>
      data.days.map((d, i) => {
        const [y, m, dd] = d.date.split('-').map(Number);
        const dow = new Date(Date.UTC(y, m - 1, dd)).getUTCDay();
        const row: Row = {
          date: d.date,
          day: dd,
          weekday: WEEKDAY_LETTER[dow],
          month: MONTH_NAME[m - 1],
          weekend: dow === 0 || dow === 6,
          isToday: d.date === data.today,
          isFirst: i === 0 || dd === 1,
        };
        series.forEach(s => {
          row[s.cfg.label] = d[s.field];
        });
        return row;
      }),
    [data, series]
  );

  const total = data.days.reduce((n, d) => n + d.lane + d.tour + d.induction, 0);
  if (total === 0) return <p className="m-0 py-10 text-center text-[13px] text-muted">No bookings in this period</p>;

  const count = rows.length;
  // Few days: label every bar with its weekday. Many days: label every 2nd/3rd… so numbers never touch.
  const showWeekday = count <= 31;
  const step = count <= 16 ? 1 : count <= 31 ? 2 : count <= 62 ? 3 : 7;
  const visible = (i: number) => i % step === 0 || i === count - 1;

  return (
    <div>
      <div className="mb-1 flex flex-wrap items-center justify-between gap-2 px-1 text-[12px]">
        <span className="font-semibold text-gray-700">{total} bookings</span>
        <span className="flex flex-wrap gap-x-4 gap-y-1">
          {series.map(s => (
            <span key={s.cfg.label} className="inline-flex items-center gap-1.5 font-semibold text-gray-600">
              <span className="inline-block h-2.5 w-2.5 rounded-sm" style={{ backgroundColor: s.cfg.color }} />
              {s.cfg.label}
            </span>
          ))}
        </span>
      </div>
      <ResponsiveContainer height={270} width="100%">
        <ReBarChart barCategoryGap="18%" data={rows} margin={{ top: 12, right: 8, left: -12, bottom: 0 }}>
          <CartesianGrid stroke="#eef0f3" strokeDasharray="3 3" vertical={false} />
          <XAxis
            axisLine={{ stroke: '#d1d5db' }}
            dataKey="date"
            height={showWeekday ? 56 : 44}
            interval={0}
            tick={(p: object) => {
              const idx = (p as { payload: { index: number } }).payload.index;
              return visible(idx) ? <DayTick {...p} rows={rows} showWeekday={showWeekday} /> : <g />;
            }}
            tickLine={false}
          />
          <YAxis
            allowDecimals={false}
            axisLine={false}
            stroke="#6b7280"
            style={{ fontSize: 11, fontWeight: 600 }}
            tickLine={false}
          />
          <Tooltip content={<Tip />} cursor={{ fill: 'rgba(99,102,241,0.07)' }} />
          {series.map(s => (
            <Bar
              key={s.cfg.label}
              dataKey={s.cfg.label}
              fill={s.cfg.color}
              maxBarSize={34}
              name={s.cfg.label}
              stackId="b"
            />
          ))}
        </ReBarChart>
      </ResponsiveContainer>
    </div>
  );
};
