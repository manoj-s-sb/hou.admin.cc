import React from 'react';

import { Line, Rect, Svg, Text, View } from '@react-pdf/renderer';

import { C } from './pdfShared';

import type { PdfChartData } from './reportPdfData';

const FONT = 'Helvetica';
const FONT_BOLD = 'Helvetica-Bold';

// "Dec 2025" style month labels are drawn on two short lines — month, then the year
// only where it changes — so a year of months fits side by side (same idea as the
// on-screen chart).
const MONTH_RE = /^([A-Za-z]{3,9})\s+(\d{4})$/;

/** Round an axis maximum up to a "nice" number so the 4 grid steps are tidy (e.g. 8, 10, 25, 200). */
const niceStep = (rawStep: number): number => {
  if (rawStep <= 0) return 1;
  const pow = 10 ** Math.floor(Math.log10(rawStep));
  const n = rawStep / pow;
  const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 2.5 ? 2.5 : n <= 5 ? 5 : 10;
  return nice * pow;
};

const fmt = (v: number): string => (Number.isInteger(v) ? v.toLocaleString() : String(Math.round(v * 10) / 10));

/** Row of coloured swatches naming each series (hidden for a single-series chart). */
export const ChartLegend: React.FC<{ series: PdfChartData['series'] }> = ({ series }) => {
  if (series.length < 2) return null;
  return (
    <View style={{ flexDirection: 'row', justifyContent: 'flex-end', marginBottom: 4 }}>
      {series.map(sr => (
        <View key={sr.label} style={{ flexDirection: 'row', alignItems: 'center', marginLeft: 12 }}>
          <View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: sr.color, marginRight: 4 }} />
          <Text style={{ fontSize: 8, fontFamily: FONT_BOLD, color: C.ink }}>{sr.label}</Text>
        </View>
      ))}
    </View>
  );
};

interface ChartLabel {
  key: string;
  left: number;
  top: number;
  width: number;
  text: string;
  size: number;
  color: string;
  bold?: boolean;
  align: 'left' | 'center' | 'right';
}

/**
 * Grouped vertical bar chart (the PDF twin of the on-screen BarChart): y-axis with
 * dashed grid, one bar per series inside each category, value labels above non-zero
 * bars, and category labels that never overlap (truncated, or month + year on two
 * lines). Bars/grid are SVG; every label is ordinary PDF text positioned over it
 * (react-pdf's SVG <Text> has no typed font props, and this keeps fonts consistent).
 */
export const GroupedBarChart: React.FC<{ data: PdfChartData; width?: number; height?: number }> = ({
  data,
  width = 500,
  height = 190,
}) => {
  const { categories, series, values, pointColors } = data;
  if (categories.length === 0) {
    return <Text style={{ fontSize: 9, color: C.sub, paddingVertical: 8 }}>No data for the selected filters.</Text>;
  }

  const monthMode = categories.every(c => MONTH_RE.test(c));
  const left = 30;
  const right = 6;
  const top = 14;
  const bottom = monthMode ? 30 : 22;
  const plotW = width - left - right;
  const plotH = height - top - bottom;

  const maxVal = Math.max(1, ...values.flat());
  const step = niceStep(maxVal / 4);
  const axisMax = step * 4;
  const y = (v: number) => top + plotH - (v / axisMax) * plotH;

  const slot = plotW / categories.length;
  const gap = 2;
  const barW = Math.max(3, Math.min(26, (slot * 0.74 - (series.length - 1) * gap) / series.length));
  const groupW = series.length * barW + (series.length - 1) * gap;
  const maxChars = Math.max(3, Math.floor(slot / 3.8));

  const labels: ChartLabel[] = [];
  const bars: Array<{ key: string; x: number; y: number; w: number; h: number; fill: string }> = [];

  // y axis labels
  [0, 1, 2, 3, 4].forEach(i => {
    labels.push({
      key: `y${i}`,
      left: 0,
      top: y(step * i) - 4,
      width: left - 4,
      text: fmt(step * i),
      size: 7,
      color: C.sub,
      align: 'right',
    });
  });

  categories.forEach((cat, ci) => {
    const slotX = left + ci * slot;
    const startX = slotX + (slot - groupW) / 2;

    series.forEach((sr, si) => {
      const v = values[ci]?.[si] ?? 0;
      if (v <= 0) return;
      const x = startX + si * (barW + gap);
      const fill = pointColors && series.length === 1 ? (pointColors[ci] ?? sr.color) : sr.color;
      bars.push({ key: `b${ci}-${si}`, x, y: y(v), w: barW, h: Math.max(1, (v / axisMax) * plotH), fill });
      if (barW >= 7) {
        labels.push({
          key: `v${ci}-${si}`,
          left: x - 10,
          top: y(v) - 10,
          width: barW + 20,
          text: fmt(v),
          size: 6.5,
          color: C.sub,
          align: 'center',
        });
      }
    });

    // category label
    let label1 = cat;
    let label2: string | null = null;
    if (monthMode) {
      const m = MONTH_RE.exec(cat);
      const prev = ci > 0 ? MONTH_RE.exec(categories[ci - 1]) : null;
      if (m) {
        label1 = m[1].slice(0, 3);
        label2 = ci === 0 || !prev || prev[2] !== m[2] ? m[2] : null;
      }
    } else if (cat.length > maxChars) {
      label1 = `${cat.slice(0, Math.max(1, maxChars - 1))}…`;
    }
    labels.push({
      key: `c${ci}`,
      left: slotX,
      top: top + plotH + 4,
      width: slot,
      text: label1,
      size: 6.5,
      color: C.sub,
      bold: true,
      align: 'center',
    });
    if (label2) {
      labels.push({
        key: `cy${ci}`,
        left: slotX,
        top: top + plotH + 13,
        width: slot,
        text: label2,
        size: 6,
        color: '#9ca3af',
        align: 'center',
      });
    }
  });

  return (
    <View style={{ width, height }}>
      <Svg height={height} width={width}>
        {[0, 1, 2, 3, 4].map(i => (
          <Line
            key={i}
            stroke={i === 0 ? '#9ca3af' : '#e5e7eb'}
            strokeDasharray={i === 0 ? undefined : '3 3'}
            strokeWidth={0.6}
            x1={left}
            x2={width - right}
            y1={y(step * i)}
            y2={y(step * i)}
          />
        ))}
        {bars.map(b => (
          <Rect key={b.key} fill={b.fill} height={b.h} rx={1.5} width={b.w} x={b.x} y={b.y} />
        ))}
      </Svg>
      {labels.map(l => (
        <Text
          key={l.key}
          style={{
            position: 'absolute',
            left: l.left,
            top: l.top,
            width: l.width,
            textAlign: l.align,
            fontSize: l.size,
            fontFamily: l.bold ? FONT_BOLD : FONT,
            color: l.color,
          }}
        >
          {l.text}
        </Text>
      ))}
    </View>
  );
};
