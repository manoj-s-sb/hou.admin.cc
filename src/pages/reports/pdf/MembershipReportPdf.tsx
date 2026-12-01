import React from 'react';

import { Path, StyleSheet, Svg, Text, View } from '@react-pdf/renderer';

import { Badge, C, Donut, KpiStrip, SectionPage, Sparkline, rateColor, s } from './pdfShared';

import type { PdfCentre, PdfHeaderData, PdfMembershipData } from './reportPdfData';

// status-card tints
const TINT: Record<string, { bg: string; border: string; text: string }> = {
  active: { bg: '#eafaf3', border: '#a7e8cd', text: C.green },
  inactive: { bg: '#f3f4f6', border: '#d1d5db', text: C.gray },
};

const m = StyleSheet.create({
  statusRow: { flexDirection: 'row', gap: 8, marginTop: 14 },
  statusCard: { flex: 1, borderWidth: 1, borderRadius: 6, padding: 10 },
  statusLabel: { fontSize: 8, fontFamily: 'Helvetica-Bold' },
  statusNum: { fontSize: 24, fontFamily: 'Helvetica-Bold', marginTop: 2 },
  statusPct: { fontSize: 8, color: C.sub, marginTop: 1 },

  stackBar: { flexDirection: 'row', height: 12, borderRadius: 3, overflow: 'hidden', marginBottom: 8 },
  planRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 4 },
  planName: { flex: 1, fontSize: 9, color: C.ink },
  planCount: { fontSize: 9, fontFamily: 'Helvetica-Bold', width: 34, textAlign: 'right' },
  planPct: { fontSize: 8, color: C.sub, width: 34, textAlign: 'right' },
  donutWrap: { flexDirection: 'row', alignItems: 'center' },
  legendCol: { marginLeft: 12, flex: 1 },
  legendRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 3 },
  legendName: { flex: 1, fontSize: 8.5, color: C.ink },
  legendCount: { fontSize: 8.5, fontFamily: 'Helvetica-Bold' },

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

  insightRow: { flexDirection: 'row', gap: 10, marginTop: 14 },
  insightCard: { flex: 1, borderWidth: 1, borderRadius: 6, padding: 12 },
  insightTitle: { fontSize: 9, fontFamily: 'Helvetica-Bold', marginBottom: 3 },
  insightBody: { fontSize: 8.5, color: C.ink, lineHeight: 1.4 },
});

// column widths (sum 100): Centre 28, Total/Active/Inactive 12 each (=36), Active Rate 14,
// Top Plan 12, Trend 10. Top Plan is wide enough that short plan names ("Premium")
// never wrap; Trend is wide enough for the 24pt-wide sparkline plus cell padding.
const W = { centre: '28%', count: '12%', rate: '14%', mix: '12%', trend: '10%' };

const CountRow: React.FC<{ c: PdfCentre; alt: boolean; bold?: boolean }> = ({ c, alt, bold }) => {
  const font = bold ? 'Helvetica-Bold' : 'Helvetica';
  return (
    <View style={[s.tr, alt ? s.trAlt : {}]} wrap={false}>
      {/* Code chip above the name (not side-by-side) so a long centre name always
          has the cell's full width to wrap into. */}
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

const MembershipReportPdf: React.FC<{ header: PdfHeaderData; data: PdfMembershipData; first: boolean }> = ({
  header,
  data,
  first,
}) => {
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

  const planTotal = data.plans.reduce((a, p) => a + p.count, 0) || 1;

  return (
    <SectionPage
      first={first}
      header={header}
      subtitle="Member status, plan distribution and per-centre breakdown"
      title="Membership"
    >
      <KpiStrip kpis={data.kpis} />

      {/* status cards */}
      <View style={m.statusRow}>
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

      {/* two-column breakdown */}
      <View style={s.twoCol} wrap={false}>
        <View style={s.card}>
          <Text style={s.cardTitle}>Plan Type Distribution</Text>
          <View style={m.stackBar}>
            {data.plans.map(p => (
              <View key={p.name} style={{ width: `${(p.count / planTotal) * 100}%`, backgroundColor: p.color }} />
            ))}
          </View>
          {data.plans.map(p => (
            <View key={p.name} style={m.planRow}>
              <View style={[s.sq, { backgroundColor: p.color }]} />
              <Text style={m.planName}>{p.name}</Text>
              <Text style={m.planCount}>{p.count.toLocaleString()}</Text>
              <Text style={m.planPct}>{p.pct}%</Text>
            </View>
          ))}
        </View>
        <View style={s.card}>
          <Text style={s.cardTitle}>Members by Centre</Text>
          <View style={m.donutWrap}>
            <Donut regions={data.regions} />
            <View style={m.legendCol}>
              {data.regions.map(r => (
                <View key={r.name} style={m.legendRow}>
                  <View style={[s.sq, { backgroundColor: r.color }]} />
                  <Text style={m.legendName}>{r.name}</Text>
                  <Text style={m.legendCount}>{r.count.toLocaleString()}</Text>
                </View>
              ))}
            </View>
          </View>
        </View>
      </View>

      {/* centre summary table */}
      <View style={s.table}>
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

      {/* insight callouts */}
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
    </SectionPage>
  );
};

export default MembershipReportPdf;
