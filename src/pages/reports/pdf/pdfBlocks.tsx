import React from 'react';

import { Path, StyleSheet, Svg, Text, View } from '@react-pdf/renderer';

import { BLOCK_BY_ID, type BlockId } from './blocks';
import { ChartLegend, GroupedBarChart } from './PdfCharts';
import {
  Badge,
  BarList,
  BlockFrame,
  C,
  Donut,
  KpiStrip,
  PdfTable,
  Sparkline,
  rateColor,
  s,
  type TableColumn,
} from './pdfShared';

import type { PdfBundle, PdfCentre, PdfSlice, PdfStat, PdfUtilisationData } from './reportPdfData';

const m = StyleSheet.create({
  statusRow: { flexDirection: 'row', gap: 8 },
  statusCard: { flex: 1, borderWidth: 1, borderRadius: 6, padding: 10 },
  statusLabel: { fontSize: 8, fontFamily: 'Helvetica-Bold' },
  statusNum: { fontSize: 24, fontFamily: 'Helvetica-Bold', marginTop: 2 },
  statusPct: { fontSize: 8, color: C.sub, marginTop: 1 },

  sliceWrap: { flexDirection: 'row', alignItems: 'center' },
  sliceList: { marginLeft: 16, flex: 1 },
  sliceRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  sliceName: { flex: 1, fontSize: 9, color: C.ink },
  sliceCount: { fontSize: 9, fontFamily: 'Helvetica-Bold', width: 44, textAlign: 'right' },
  slicePct: { fontSize: 8, color: C.sub, width: 36, textAlign: 'right' },

  codeChip: {
    fontSize: 6.5,
    fontFamily: 'Helvetica-Bold',
    color: C.gray,
    backgroundColor: '#f1f5f9',
    borderRadius: 3,
    paddingHorizontal: 3,
    paddingVertical: 1,
  },
  progressTrack: { height: 6, backgroundColor: '#eef2f7', borderRadius: 3, flex: 1, marginRight: 4 },

  insightRow: { flexDirection: 'row', gap: 10, marginTop: 10 },
  insightCard: { flex: 1, borderWidth: 1, borderRadius: 6, padding: 12 },
  insightTitle: { fontSize: 9, fontFamily: 'Helvetica-Bold', marginBottom: 3 },
  insightBody: { fontSize: 8.5, color: C.ink, lineHeight: 1.4 },
});

// ─── shared little pieces ──────────────────────────────────────────────

/** Stat cards in even rows of at most 4 (5 plans → 3 + 2, never a lonely wide card). */
const StatRows: React.FC<{ stats: PdfStat[] }> = ({ stats }) => {
  if (stats.length === 0) return <Text style={s.empty}>No data for the selected filters.</Text>;
  const perRow = Math.ceil(stats.length / Math.ceil(stats.length / 4));
  const rows: PdfStat[][] = [];
  for (let i = 0; i < stats.length; i += perRow) rows.push(stats.slice(i, i + perRow));
  return (
    <View>
      {rows.map((row, i) => (
        <View key={i} style={i > 0 ? { marginTop: 8 } : undefined}>
          <KpiStrip flush kpis={row} />
        </View>
      ))}
    </View>
  );
};

/** Donut with a name · count · % legend beside it. */
const SliceDonut: React.FC<{ slices: PdfSlice[] }> = ({ slices }) => {
  if (slices.length === 0) return <Text style={s.empty}>No data for the selected filters.</Text>;
  return (
    <View style={m.sliceWrap}>
      <Donut regions={slices} />
      <View style={m.sliceList}>
        {slices.map(sl => (
          <View key={sl.name} style={m.sliceRow}>
            <View style={[s.sq, { backgroundColor: sl.color }]} />
            <Text style={m.sliceName}>{sl.name}</Text>
            <Text style={m.sliceCount}>{sl.count.toLocaleString()}</Text>
            <Text style={m.slicePct}>{sl.pct}%</Text>
          </View>
        ))}
      </View>
    </View>
  );
};

// ─── membership: centre summary ────────────────────────────────────────
const TINT: Record<string, { bg: string; border: string; text: string }> = {
  active: { bg: '#eafaf3', border: '#a7e8cd', text: C.green },
  inactive: { bg: '#f3f4f6', border: '#d1d5db', text: C.gray },
};

// column widths (sum 100): Centre 28, Total/Active/Inactive 12 each, Active Rate 14, Top Plan 12, Trend 10.
const W = { centre: '28%', count: '12%', rate: '14%', mix: '12%', trend: '10%' };

const CountRow: React.FC<{ c: PdfCentre; alt: boolean; bold?: boolean }> = ({ c, alt, bold }) => {
  const font = bold ? 'Helvetica-Bold' : 'Helvetica';
  return (
    <View style={[s.tr, alt ? s.trAlt : {}]} wrap={false}>
      {/* Code chip above the name so a long centre name always has the full cell width to wrap into. */}
      <View style={[{ width: W.centre, padding: 6, overflow: 'hidden' }]}>
        {!bold && (
          <Text style={[m.codeChip, { alignSelf: 'flex-start', marginBottom: 2 }]}>{c.code.toUpperCase()}</Text>
        )}
        <Text style={[{ fontSize: 10, fontFamily: font, color: C.ink }]}>{c.name}</Text>
      </View>
      <Text style={[s.td, { width: W.count, fontFamily: font }]}>{c.total.toLocaleString()}</Text>
      <Text style={[s.td, { width: W.count, fontFamily: font, color: C.green }]}>{c.active.toLocaleString()}</Text>
      <Text style={[s.td, { width: W.count, fontFamily: font }]}>{c.inactive.toLocaleString()}</Text>
      <View style={[{ width: W.rate, flexDirection: 'row', alignItems: 'center', padding: 6 }]}>
        <View style={m.progressTrack}>
          <View
            style={{ height: 6, borderRadius: 3, width: `${c.activeRate}%`, backgroundColor: rateColor(c.activeRate) }}
          />
        </View>
        <Text style={{ fontSize: 8, fontFamily: 'Helvetica-Bold', color: rateColor(c.activeRate) }}>
          {c.activeRate}%
        </Text>
      </View>
      <View style={[{ width: W.mix, padding: 6 }]}>
        {c.planMix.label !== '—' ? (
          <Badge color={c.planMix.color} label={c.planMix.label} />
        ) : (
          <Text style={s.td}>—</Text>
        )}
      </View>
      <View style={[{ width: W.trend, padding: 6, overflow: 'hidden' }]}>
        {!bold && <Sparkline values={c.trend} />}
      </View>
    </View>
  );
};

const CentreMembership: React.FC<{ data: NonNullable<PdfBundle['membership']> }> = ({ data }) => {
  const totalsRow: PdfCentre = {
    code: '',
    name: 'All Centres',
    total: data.centres.reduce((a, c) => a + c.total, 0),
    active: data.centres.reduce((a, c) => a + c.active, 0),
    inactive: data.centres.reduce((a, c) => a + c.inactive, 0),
    activeRate: 0,
    planMix: { label: '—', color: C.gray },
    trend: [],
  };
  totalsRow.activeRate = totalsRow.total ? Math.round((totalsRow.active / totalsRow.total) * 100) : 0;

  return (
    <View>
      <KpiStrip flush kpis={data.summaryKpis} />

      <View style={[m.statusRow, { marginTop: 10 }]}>
        {data.statuses.map(st => {
          const t = TINT[st.key];
          return (
            <View key={st.key} style={[m.statusCard, { backgroundColor: t.bg, borderColor: t.border }]}>
              <Text style={[m.statusLabel, { color: t.text }]}>{st.label}</Text>
              <Text style={[m.statusNum, { color: t.text }]}>{st.count.toLocaleString()}</Text>
              <Text style={m.statusPct}>{st.pct}% of total members</Text>
            </View>
          );
        })}
      </View>

      <View style={[s.table, { marginTop: 10 }]}>
        <View style={s.thead}>
          <Text style={[s.th, { width: W.centre }]}>CENTRE</Text>
          <Text style={[s.th, { width: W.count }]}>TOTAL</Text>
          <Text style={[s.th, { width: W.count }]}>ACTIVE</Text>
          <Text style={[s.th, { width: W.count }]}>INACTIVE</Text>
          <Text style={[s.th, { width: W.rate }]}>ACTIVE RATE</Text>
          <Text style={[s.th, { width: W.mix }]}>TOP PLAN</Text>
          <Text style={[s.th, { width: W.trend }]}>TREND</Text>
        </View>
        {data.centres.map((c, i) => (
          <CountRow key={c.code} alt={i % 2 === 1} c={c} />
        ))}
        <CountRow bold alt={false} c={totalsRow} />
      </View>

      <View style={m.insightRow} wrap={false}>
        <View style={[m.insightCard, { backgroundColor: '#eafaf3', borderColor: '#a7e8cd' }]}>
          {/* An SVG triangle, not the "▲" Unicode character — Helvetica (the only font
              this PDF embeds) has no glyph for it, so it was rendering as a stray "²". */}
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 3 }}>
            <Svg height={7} width={8}>
              <Path d="M0,7 L4,0 L8,7 Z" fill={C.green} />
            </Svg>
            <Text style={[m.insightTitle, { color: C.green, marginBottom: 0 }]}>Strong Performers</Text>
          </View>
          <Text style={m.insightBody}>{data.insights.top}</Text>
        </View>
        <View style={[m.insightCard, { backgroundColor: '#fdf6e6', borderColor: '#f3d998' }]}>
          <Text style={[m.insightTitle, { color: C.amber }]}>! Needs Attention</Text>
          <Text style={m.insightBody}>{data.insights.warn}</Text>
        </View>
      </View>
    </View>
  );
};

// ─── utilisation: heatmap ──────────────────────────────────────────────

// Solid colour blended from near-white to the dashboard's indigo by utilisation %
// (same intensity idea as the on-screen heatmap, without relying on rgba support).
const cellColor = (pct: number): string => {
  if (pct <= 0) return '#f8fafc';
  const t = 0.12 + (Math.min(pct, 100) / 100) * 0.88;
  const from = [0xf8, 0xfa, 0xfc];
  const to = [0x63, 0x66, 0xf1];
  const mix = from.map((f, i) => Math.round(f + (to[i] - f) * t));
  return `#${mix.map(v => v.toString(16).padStart(2, '0')).join('')}`;
};

const Heatmap: React.FC<{ data: PdfUtilisationData['heatmap'] }> = ({ data }) => {
  if (data.days.length === 0 || data.hours.length === 0) {
    return <Text style={s.empty}>No data for the selected filters.</Text>;
  }
  return (
    <View>
      <View style={{ flexDirection: 'row', marginBottom: 2 }}>
        <View style={{ width: 28 }} />
        {data.hours.map(h => (
          <Text key={h} style={{ flex: 1, fontSize: 6.5, textAlign: 'center', color: C.sub }}>
            {h.slice(0, 2)}
          </Text>
        ))}
      </View>
      {data.days.map((day, r) => (
        <View key={day} style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 2 }}>
          <Text style={{ width: 28, fontSize: 7.5, color: C.sub }}>{day}</Text>
          {data.hours.map((h, c) => (
            <View key={`${day}-${h}`} style={{ flex: 1, paddingHorizontal: 0.5 }}>
              <View style={{ height: 11, borderRadius: 2, backgroundColor: cellColor(data.data?.[r]?.[c] ?? 0) }} />
            </View>
          ))}
        </View>
      ))}
      <Text style={{ fontSize: 7, color: C.sub, marginTop: 4 }}>Darker = more of the available slots filled.</Text>
    </View>
  );
};

// ─── tables ────────────────────────────────────────────────────────────
const OVERVIEW_COLS: TableColumn[] = [
  { label: 'Centre', width: '24%' },
  { label: 'Country', width: '9%' },
  { label: 'Members', width: '11%', align: 'right' },
  { label: 'Active', width: '11%', align: 'right' },
  { label: 'Booking Hrs', width: '13%', align: 'right' },
  { label: 'Utilisation', width: '12%', align: 'right' },
  { label: 'No-show', width: '10%', align: 'right' },
  { label: 'Status', width: '10%' },
];

const SESSIONS_COLS: TableColumn[] = [
  { label: 'Centre', width: '30%' },
  { label: 'Total', width: '12%', align: 'right' },
  { label: 'Batting', width: '12%', align: 'right' },
  { label: 'Bowling', width: '12%', align: 'right' },
  { label: 'Coaching', width: '12%', align: 'right' },
  { label: 'Avg Dur. (hrs)', width: '12%', align: 'right' },
  { label: 'No-show', width: '10%', align: 'right' },
];

const COACH_COLS: TableColumn[] = [
  { label: 'Coach', width: '28%' },
  { label: 'Centre', width: '28%' },
  { label: 'Total Slots', width: '15%', align: 'right' },
  { label: 'Booked', width: '14%', align: 'right' },
  { label: 'Utilisation', width: '15%', align: 'right' },
];

const CAPACITY_COLS: TableColumn[] = [
  { label: 'Centre', width: '22%' },
  { label: 'Members', width: '11%', align: 'right' },
  { label: 'Capacity', width: '12%', align: 'right' },
  { label: 'Fill', width: '10%', align: 'right' },
  { label: 'Members by plan', width: '45%' },
];

// ─── registry ──────────────────────────────────────────────────────────
const SUBTITLE: Partial<Record<BlockId, string>> = {
  'overview.growth': 'New vs cancelled, by month',
  'overview.bookingsByCentre': 'Total booking hours per centre',
  'overview.centreSummary': 'Per-centre rollup',
  'membership.planCards': 'Active members per plan',
  'membership.planDistribution': 'Share of members by plan',
  'membership.centrePlanBreakdown': 'Members per plan, per centre',
  'membership.centreMembership': 'Status split and per-centre breakdown',
  'utilisation.heatmap': 'Utilisation intensity by day and hour',
  'utilisation.centreUtilisation': 'Slots filled vs available',
  'utilisation.capacityUsage': 'Capacity vs active vs no-shows',
  'sessions.distribution': 'Split by session type',
  'sessions.hoursByCentre': 'Batting vs bowling hours per centre',
  'sessions.centreTable': 'Per-centre session detail',
  'sessions.coachUtilisation': 'Booked slots ÷ total slots per coach',
  'capacity.centreCapacity': 'Fill % with plan breakdown per centre',
  'capacity.planFill': 'Members vs capacity across network',
  'capacity.waitlist': 'Prospective members waiting, by centre',
};

/** Render one block of the PDF, or null when its data isn't in the bundle. */
export function renderBlock(id: BlockId, b: PdfBundle): React.ReactNode {
  const { label } = BLOCK_BY_ID[id];
  const frame = (children: React.ReactNode, wrap = false) => (
    <BlockFrame key={id} subtitle={SUBTITLE[id]} title={label} wrap={wrap}>
      {children}
    </BlockFrame>
  );

  switch (id) {
    // overview
    case 'overview.kpis':
      return b.overview && frame(<KpiStrip flush kpis={b.overview.kpis} />);
    case 'overview.growth':
      return (
        b.overview &&
        frame(
          <View>
            <ChartLegend series={b.overview.growth.series} />
            <GroupedBarChart data={b.overview.growth} />
          </View>
        )
      );
    case 'overview.bookingsByCentre':
      return b.overview && frame(<GroupedBarChart data={b.overview.bookings} />);
    case 'overview.centreSummary':
      return b.overview && frame(<PdfTable flush columns={OVERVIEW_COLS} rows={b.overview.centreRows} />, true);

    // membership
    case 'membership.planCards':
      return b.membership && frame(<StatRows stats={b.membership.planCards} />);
    case 'membership.planDistribution':
      return b.membership && frame(<SliceDonut slices={b.membership.plans} />);
    case 'membership.centrePlanBreakdown':
      return (
        b.membership &&
        frame(
          <View>
            <ChartLegend series={b.membership.planBreakdown.series} />
            <GroupedBarChart data={b.membership.planBreakdown} />
          </View>
        )
      );
    case 'membership.centreMembership':
      return b.membership && frame(<CentreMembership data={b.membership} />, true);

    // utilisation
    case 'utilisation.kpis':
      return b.utilisation && frame(<KpiStrip flush kpis={b.utilisation.kpis} />);
    case 'utilisation.heatmap':
      return b.utilisation && frame(<Heatmap data={b.utilisation.heatmap} />);
    case 'utilisation.centreUtilisation':
      return b.utilisation && frame(<BarList bars={b.utilisation.centreBars} />);
    case 'utilisation.capacityUsage':
      return (
        b.utilisation &&
        frame(
          <View>
            <ChartLegend series={b.utilisation.usage.series} />
            <GroupedBarChart data={b.utilisation.usage} />
          </View>
        )
      );

    // sessions
    case 'sessions.kpis':
      return b.sessions && frame(<KpiStrip flush kpis={b.sessions.kpis} />);
    case 'sessions.distribution':
      return b.sessions && frame(<SliceDonut slices={b.sessions.distribution} />);
    case 'sessions.hoursByCentre':
      return (
        b.sessions &&
        frame(
          <View>
            <ChartLegend series={b.sessions.hours.series} />
            <GroupedBarChart data={b.sessions.hours} />
          </View>
        )
      );
    case 'sessions.centreTable':
      return b.sessions && frame(<PdfTable flush columns={SESSIONS_COLS} rows={b.sessions.centreRows} />, true);
    case 'sessions.coachUtilisation':
      return b.sessions && frame(<PdfTable flush columns={COACH_COLS} rows={b.sessions.coachRows} />, true);

    // capacity
    case 'capacity.kpis':
      return b.capacity && frame(<KpiStrip flush kpis={b.capacity.kpis} />);
    case 'capacity.centreCapacity':
      return b.capacity && frame(<PdfTable flush columns={CAPACITY_COLS} rows={b.capacity.centreRows} />, true);
    case 'capacity.planFill':
      return b.capacity && frame(<BarList bars={b.capacity.planBars} />);
    case 'capacity.waitlist':
      return b.capacity && frame(<BarList bars={b.capacity.waitlistBars} />);
    default:
      return null;
  }
}
