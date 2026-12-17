import React, { useEffect, useRef, useState } from 'react';

import { Bar, CartesianGrid, Cell, BarChart as ReBarChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts';

export interface BarSeries {
  key: string;
  name: string;
  color: string;
  stackId?: string; // shared stackId ⇒ stacked bars
}

interface BarChartProps {
  /* eslint-disable-next-line @typescript-eslint/no-explicit-any -- chart rows are dynamic */
  data: any[];
  xKey: string;
  bars: BarSeries[];
  height?: number;
  // Per-bar colors from a `color` field on each row (single-series charts).
  colorByPoint?: boolean;
  showLegend?: boolean;
  showValueLabels?: boolean;
  // Every series bar is present in each data row (defaulted to 0 when a
  // category doesn't have it), so the default tooltip lists every series
  // for every category -- e.g. a centre that only offers 3 of 5 plans still
  // shows the other 2 at "0". Set this to only list the series that
  // actually have a non-zero value for the hovered category.
  hideZeroSeriesInTooltip?: boolean;
}

const tooltipStyle = {
  backgroundColor: '#fff',
  border: '1px solid #e5e7eb',
  borderRadius: '12px',
  boxShadow: '0 4px 6px -1px rgba(0,0,0,0.1)',
  fontSize: '13px',
} as const;

interface TooltipPayloadEntry {
  name?: string;
  value?: number;
  color?: string;
}

const NonZeroTooltip = ({
  active,
  label,
  payload,
}: {
  active?: boolean;
  label?: string;
  payload?: TooltipPayloadEntry[];
}) => {
  if (!active || !payload?.length) return null;
  const nonZero = payload.filter(p => (p.value ?? 0) > 0);
  if (nonZero.length === 0) return null;
  return (
    <div style={{ ...tooltipStyle, padding: '10px 12px' }}>
      <p style={{ margin: '0 0 6px', fontWeight: 700, color: '#111827' }}>{label}</p>
      {nonZero.map(p => (
        <p key={p.name} style={{ margin: '2px 0', color: p.color ?? '#374151' }}>
          {p.name} : {p.value}
        </p>
      ))}
    </div>
  );
};

const axisStyle = { fontSize: '12px', fontWeight: 600 } as const;

// Truncate long category labels so every tick fits (full value stays in the tooltip).
const truncate = (s: string, n = 15): string => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

// "Dec 2025" style month labels (the Membership Growth chart) are drawn on two
// short lines — month, then the year only where it changes — so 13+ months fit
// side by side without rotating.
const MONTH_RE = /^([A-Za-z]{3,9})\s+(\d{4})$/;
const isMonthLabel = (v: unknown): boolean => MONTH_RE.test(String(v ?? ''));

// Rough rendered width of one category label (11px semi-bold ≈ 6.3px / char).
const CHAR_PX = 6.3;
const labelWidth = (labels: string[], monthMode: boolean): number =>
  monthMode ? 3 * CHAR_PX : Math.min(Math.max(...labels.map(l => l.length), 1), 15) * CHAR_PX;

// Plot-area padding recharts leaves for the Y axis + margins — subtracted from the
// container width before deciding whether labels fit.
const PLOT_PADDING = 56;

/* eslint-disable-next-line @typescript-eslint/no-explicit-any -- recharts injects x/y/payload/index */
const CategoryTick = ({ x, y, payload, index, rotate, monthMode, data, xKey }: any) => {
  const raw = String(payload?.value ?? '');
  if (monthMode && !rotate) {
    const m = MONTH_RE.exec(raw);
    if (m) {
      const [, monthName, year] = m;
      const month = monthName.slice(0, 3);
      // Show the year under the first month and wherever the year changes — enough to
      // read the timeline without repeating it 13 times.
      const prev = index > 0 ? MONTH_RE.exec(String(data?.[index - 1]?.[xKey] ?? '')) : null;
      const showYear = index === 0 || !prev || prev[2] !== year;
      return (
        <text fill="#6b7280" fontSize={11} fontWeight={600} textAnchor="middle" x={x} y={y + 12}>
          <tspan x={x}>{month}</tspan>
          {showYear && (
            <tspan dy={13} fill="#9ca3af" fontSize={10} x={x}>
              {year}
            </tspan>
          )}
        </text>
      );
    }
  }
  return rotate ? (
    <text
      fill="#6b7280"
      fontSize={11}
      fontWeight={600}
      textAnchor="end"
      transform={`translate(${x},${y + 6}) rotate(-35)`}
    >
      {truncate(raw, 18)}
    </text>
  ) : (
    <text fill="#6b7280" fontSize={11} fontWeight={600} textAnchor="middle" x={x} y={y + 12}>
      {truncate(raw)}
    </text>
  );
};

// Legend drawn in series order (New, then Cancelled) with colour swatches, placed
// ABOVE the plot so it can never collide with the X-axis labels.
const SeriesLegend: React.FC<{ bars: BarSeries[] }> = ({ bars }) => (
  // flex-wrap: with many series (e.g. 9 membership plans) one row is wider than
  // the card — right-aligned, it used to overflow to the LEFT, into the
  // neighbouring card. Wrapping keeps every entry inside its own card.
  <div
    style={{
      display: 'flex',
      flexWrap: 'wrap',
      justifyContent: 'flex-end',
      gap: '4px 16px',
      padding: '0 8px 4px',
      fontSize: 12,
      minWidth: 0,
    }}
  >
    {bars.map(b => (
      <span
        key={b.key}
        style={{ display: 'inline-flex', alignItems: 'center', gap: 6, fontWeight: 600, color: '#374151' }}
        title={b.name}
      >
        <span style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: b.color, display: 'inline-block' }} />
        {b.name}
      </span>
    ))}
  </div>
);

const BarChart: React.FC<BarChartProps> = ({
  data,
  xKey,
  bars,
  height = 300,
  colorByPoint = false,
  showLegend = true,
  showValueLabels = false,
  hideZeroSeriesInTooltip = false,
}) => {
  // Measure the chart so labels are rotated only when they truly don't fit
  // (instead of by a fixed category count, which rotated 13 short month labels).
  const wrapRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return undefined;
    setWidth(el.clientWidth);
    if (typeof ResizeObserver === 'undefined') return undefined;
    const ro = new ResizeObserver(entries => setWidth(Math.round(entries[0].contentRect.width)));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  const labels = data.map(d => String(d?.[xKey] ?? ''));
  const monthMode = labels.length > 0 && labels.every(isMonthLabel);
  const perCategory = width ? (width - PLOT_PADDING) / Math.max(labels.length, 1) : Infinity;
  const rotate = perCategory < labelWidth(labels, monthMode) + 8;
  const grouped = bars.length > 1 && !bars.some(b => b.stackId);

  return (
    <div ref={wrapRef} style={{ width: '100%', minWidth: 0 }}>
      {showLegend && bars.length > 1 && <SeriesLegend bars={bars} />}
      <ResponsiveContainer height={height} width="100%">
        <ReBarChart
          barCategoryGap={grouped ? '22%' : '10%'}
          barGap={grouped ? 3 : 0}
          data={data}
          margin={{ top: 16, right: 8, left: -8, bottom: rotate ? 28 : 0 }}
        >
          <CartesianGrid stroke="#f0f0f0" strokeDasharray="3 3" vertical={false} />
          <XAxis
            dataKey={xKey}
            height={rotate ? 64 : monthMode ? 44 : 30}
            interval={0}
            stroke="#6b7280"
            style={axisStyle}
            tick={<CategoryTick data={data} monthMode={monthMode} rotate={rotate} xKey={xKey} />}
            tickLine={false}
          />
          <YAxis allowDecimals={false} stroke="#6b7280" style={axisStyle} tickLine={false} />
          <Tooltip
            content={hideZeroSeriesInTooltip ? <NonZeroTooltip /> : undefined}
            contentStyle={tooltipStyle}
            cursor={{ fill: 'rgba(99,102,241,0.06)' }}
          />
          {bars.map(series => (
            <Bar
              key={series.key}
              dataKey={series.key}
              fill={series.color}
              label={
                showValueLabels
                  ? {
                      position: 'top',
                      fontSize: 11,
                      fill: '#6b7280',
                      // Empty months would otherwise print a row of "0"s.
                      formatter: (v: unknown) => (Number(v) > 0 ? String(v) : ''),
                    }
                  : undefined
              }
              maxBarSize={grouped ? 26 : 56}
              name={series.name}
              radius={series.stackId ? [0, 0, 0, 0] : [6, 6, 0, 0]}
              stackId={series.stackId}
            >
              {colorByPoint && data.map((entry, i) => <Cell key={i} fill={entry.color || series.color} />)}
            </Bar>
          ))}
        </ReBarChart>
      </ResponsiveContainer>
    </div>
  );
};

export default BarChart;
