import React from 'react';

import { Circle, Font, Page, Path, Rect, StyleSheet, Svg, Text, View } from '@react-pdf/renderer';

import type { PdfBar, PdfHeaderData, PdfRow, PdfStat } from './reportPdfData';

// Disable automatic hyphenation network-wide for this PDF — react-pdf's default
// hyphenation engine was breaking short words mid-syllable in narrow cells
// ("Pre-mi-um", "Stan-dard") instead of keeping them on one line.
Font.registerHyphenationCallback(word => [word]);

export const C = {
  headerBlue: '#0C447C',
  green: '#1baf7a',
  amber: '#eda100',
  red: '#e34948',
  gray: '#6b7280',
  border: '#e5e7eb',
  ink: '#111827',
  sub: '#6b7280',
  lightBlue: '#bcd3ef',
};

export const rateColor = (r: number) => (r >= 75 ? C.green : r >= 60 ? C.amber : C.red);

export const s = StyleSheet.create({
  // paddingBottom is deliberately larger than the footer's own height + its
  // `bottom` offset (20) — the footer is position:absolute and reserves no
  // space of its own, so without this the last content block could render
  // underneath it instead of above it.
  page: {
    paddingHorizontal: 32,
    paddingTop: 20,
    paddingBottom: 54,
    fontFamily: 'Helvetica',
    fontSize: 10,
    color: C.ink,
  },

  // header band (first page only)
  header: {
    backgroundColor: C.headerBlue,
    borderRadius: 6,
    padding: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  pill: {
    alignSelf: 'flex-start',
    color: C.headerBlue,
    backgroundColor: '#ffffff',
    fontSize: 7,
    fontFamily: 'Helvetica-Bold',
    letterSpacing: 1,
    paddingVertical: 2,
    paddingHorizontal: 6,
    borderRadius: 8,
    marginBottom: 6,
  },
  hTitle: { color: '#ffffff', fontSize: 20, fontFamily: 'Helvetica-Bold' },
  hSub: { color: C.lightBlue, fontSize: 10, marginTop: 3 },
  hMetaRow: { flexDirection: 'row', justifyContent: 'flex-end', marginBottom: 2 },
  hMetaLabel: { color: C.lightBlue, fontSize: 8 },
  hMetaVal: { color: '#ffffff', fontSize: 9, fontFamily: 'Helvetica-Bold', marginLeft: 4 },

  // applied-filters strip under the header band
  filters: {
    marginTop: 8,
    borderWidth: 1,
    borderColor: C.border,
    borderRadius: 6,
    backgroundColor: '#f8fafc',
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  filtersTitle: {
    fontSize: 7,
    fontFamily: 'Helvetica-Bold',
    letterSpacing: 0.8,
    color: C.sub,
    marginBottom: 4,
  },
  filterRow: { flexDirection: 'row', marginBottom: 2 },
  filterLabel: { width: 82, fontSize: 8.5, color: C.sub },
  filterVal: { flex: 1, fontSize: 8.5, fontFamily: 'Helvetica-Bold', color: C.ink },

  // section banner (when the blocks move on to a new section)
  sectionBanner: {
    marginTop: 18,
    borderBottomWidth: 1.5,
    borderBottomColor: C.headerBlue,
    paddingBottom: 4,
  },
  sectionBannerTitle: { fontSize: 14, fontFamily: 'Helvetica-Bold', color: C.headerBlue },

  // one titled block (card)
  block: { marginTop: 14, borderWidth: 1, borderColor: C.border, borderRadius: 6, padding: 12 },
  blockHead: { flexDirection: 'row', alignItems: 'baseline', marginBottom: 8 },
  blockTitle: { fontSize: 10, fontFamily: 'Helvetica-Bold', color: C.ink },
  blockSub: { fontSize: 8, color: C.sub, marginLeft: 6 },

  // KPI strip
  kpiStrip: { flexDirection: 'row', borderWidth: 1, borderColor: C.border, borderRadius: 6, marginTop: 14 },
  kpiCol: { flex: 1, padding: 10, borderRightWidth: 1, borderRightColor: C.border },
  kpiColLast: { flex: 1, padding: 10 },
  kpiLabel: { fontSize: 7, letterSpacing: 0.6, color: C.sub, fontFamily: 'Helvetica-Bold' },
  kpiNum: { fontSize: 20, fontFamily: 'Helvetica-Bold', color: C.ink, marginTop: 3 },
  kpiSub: { fontSize: 7, color: C.sub, marginTop: 2 },
  deltaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
  deltaTxt: { fontSize: 7, marginLeft: 3, color: C.sub },

  // cards
  twoCol: { flexDirection: 'row', gap: 10, marginTop: 14 },
  card: { flex: 1, borderWidth: 1, borderColor: C.border, borderRadius: 6, padding: 12 },
  cardTitle: { fontSize: 9, fontFamily: 'Helvetica-Bold', marginBottom: 8 },
  sq: { width: 8, height: 8, borderRadius: 2, marginRight: 6 },

  // tables
  tableTitle: { fontSize: 9, fontFamily: 'Helvetica-Bold', marginTop: 14, marginBottom: 5 },
  table: { marginTop: 14, borderWidth: 1, borderColor: C.border, borderRadius: 6 },
  thead: { flexDirection: 'row', backgroundColor: '#f8fafc', borderBottomWidth: 1, borderBottomColor: C.border },
  th: { fontSize: 7.5, fontFamily: 'Helvetica-Bold', color: C.sub, letterSpacing: 0.3, padding: 6 },
  tr: { flexDirection: 'row', borderBottomWidth: 1, borderBottomColor: '#f1f5f9', alignItems: 'center' },
  trAlt: { backgroundColor: '#fbfcfe' },
  td: { fontSize: 9, padding: 6, color: C.ink },
  empty: { fontSize: 9, color: C.sub, paddingVertical: 8 },

  badge: {
    fontSize: 7,
    fontFamily: 'Helvetica-Bold',
    borderRadius: 8,
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderWidth: 1,
    alignSelf: 'flex-start',
  },

  // horizontal bar list
  barRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 6 },
  barLabel: { width: 110, fontSize: 8.5, color: C.ink },
  barTrack: { flex: 1, height: 7, backgroundColor: '#eef2f7', borderRadius: 3, marginHorizontal: 6 },
  barVal: { width: 70, fontSize: 8.5, fontFamily: 'Helvetica-Bold', textAlign: 'right' },

  // footer
  footer: {
    position: 'absolute',
    bottom: 20,
    left: 32,
    right: 32,
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    borderTopWidth: 1,
    borderTopColor: C.border,
    paddingTop: 6,
  },
  footTxt: { fontSize: 7, color: C.sub },
  pagePill: {
    fontSize: 7,
    fontFamily: 'Helvetica-Bold',
    color: '#ffffff',
    backgroundColor: C.headerBlue,
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
});

// ─── small visuals ─────────────────────────────────────────────────────

// delta is null/undefined when there's no genuine trend value for this KPI — the
// row is omitted entirely rather than showing an arrow with no number next to it.
export const Delta: React.FC<{ delta: number | null | undefined }> = ({ delta }) => {
  if (delta === null || delta === undefined) return null;
  const color = delta > 0 ? C.green : delta < 0 ? C.red : C.gray;
  return (
    <View style={s.deltaRow}>
      <Svg height={6} width={7}>
        {delta > 0 ? (
          <Path d="M0,6 L3.5,0 L7,6 Z" fill={color} />
        ) : delta < 0 ? (
          <Path d="M0,0 L3.5,6 L7,0 Z" fill={color} />
        ) : (
          <Rect fill={color} height={1.6} width={7} y={2.2} />
        )}
      </Svg>
      <Text style={[s.deltaTxt, { color }]}>
        {delta > 0 ? '+' : ''}
        {delta}% vs last period
      </Text>
    </View>
  );
};

// Sized to fit inside the membership table's Trend column (see MembershipReportPdf).
export const Sparkline: React.FC<{ values: number[] }> = ({ values }) => {
  // A genuinely flat zero series reads as "data broken" rendered as bars — show "—".
  if (values.every(v => v === 0)) return <Text style={{ fontSize: 9, color: C.sub }}>—</Text>;
  const max = Math.max(...values, 1);
  return (
    <Svg height={16} width={24}>
      {values.map((v, i) => {
        const h = Math.max(1, (v / max) * 14);
        return <Rect key={i} fill={C.headerBlue} height={h} rx={1} width={3} x={i * 4.5} y={16 - h} />;
      })}
    </Svg>
  );
};

export const Donut: React.FC<{ regions: Array<{ count: number; color: string }> }> = ({ regions }) => {
  const total = regions.reduce((a, r) => a + r.count, 0) || 1;
  const cx = 45;
  const cy = 45;
  const r = 34;
  const xy = (deg: number): [number, number] => {
    const rad = ((deg - 90) * Math.PI) / 180; // start at the top
    return [cx + r * Math.cos(rad), cy + r * Math.sin(rad)];
  };
  let start = 0;
  return (
    <Svg height={90} width={90}>
      {regions.map((rg, i) => {
        const frac = rg.count / total;
        // A single region (or ~100%) can't be drawn as an arc — use a full ring.
        if (frac >= 0.999) {
          return <Circle key={i} cx="45" cy="45" fill="none" r="34" stroke={rg.color} strokeWidth="16" />;
        }
        const end = start + frac * 360;
        const [x0, y0] = xy(start);
        const [x1, y1] = xy(end);
        const large = end - start > 180 ? 1 : 0;
        const d = `M ${x0.toFixed(2)} ${y0.toFixed(2)} A ${r} ${r} 0 ${large} 1 ${x1.toFixed(2)} ${y1.toFixed(2)}`;
        start = end;
        return <Path key={i} d={d} fill="none" stroke={rg.color} strokeWidth="16" />;
      })}
    </Svg>
  );
};

export const Badge: React.FC<{ label: string; color: string }> = ({ label, color }) => (
  <Text style={[s.badge, { color, borderColor: color, backgroundColor: `${color}18` }]}>{label}</Text>
);

// ─── composite blocks ──────────────────────────────────────────────────

/** Row of headline stat cards. */
export const KpiStrip: React.FC<{ kpis: PdfStat[]; flush?: boolean }> = ({ kpis, flush }) => (
  <View style={flush ? [s.kpiStrip, { marginTop: 0 }] : s.kpiStrip}>
    {kpis.map((k, i) => (
      <View key={k.label} style={i === kpis.length - 1 ? s.kpiColLast : s.kpiCol}>
        <Text style={s.kpiLabel}>{k.label.toUpperCase()}</Text>
        <Text style={s.kpiNum}>{k.value}</Text>
        {k.sub ? <Text style={s.kpiSub}>{k.sub}</Text> : null}
        <Delta delta={k.delta} />
      </View>
    ))}
  </View>
);

export interface TableColumn {
  label: string;
  /** Percentage width, e.g. '22%'. Columns should add up to 100%. */
  width: string;
  align?: 'left' | 'right';
}

/** Generic data table: header row + body rows. Cells are plain text or {text,color,bold}. */
export const PdfTable: React.FC<{ columns: TableColumn[]; rows: PdfRow[]; title?: string; flush?: boolean }> = ({
  columns,
  rows,
  title,
  flush,
}) => (
  <View>
    {title ? <Text style={s.tableTitle}>{title}</Text> : null}
    <View style={title || flush ? [s.table, { marginTop: 0 }] : s.table}>
      <View style={s.thead}>
        {columns.map(c => (
          <Text key={c.label} style={[s.th, { width: c.width, textAlign: c.align ?? 'left' }]}>
            {c.label.toUpperCase()}
          </Text>
        ))}
      </View>
      {rows.length === 0 ? (
        <Text style={[s.empty, { paddingHorizontal: 6 }]}>No data for the selected filters.</Text>
      ) : (
        rows.map((row, ri) => (
          <View key={ri} style={[s.tr, ri % 2 === 1 ? s.trAlt : {}]} wrap={false}>
            {columns.map((c, ci) => {
              const cell = row[ci];
              const text = typeof cell === 'string' ? cell : (cell?.text ?? '');
              const color = typeof cell === 'string' ? undefined : cell?.color;
              const bold = typeof cell === 'string' ? false : cell?.bold;
              return (
                <Text
                  key={ci}
                  style={[
                    s.td,
                    {
                      width: c.width,
                      textAlign: c.align ?? 'left',
                      fontFamily: bold ? 'Helvetica-Bold' : 'Helvetica',
                      ...(color ? { color } : {}),
                    },
                  ]}
                >
                  {text}
                </Text>
              );
            })}
          </View>
        ))
      )}
    </View>
  </View>
);

/** Horizontal progress bars (label · bar · value). The block frame supplies the title. */
export const BarList: React.FC<{ bars: PdfBar[] }> = ({ bars }) => (
  <View>
    {bars.length === 0 ? (
      <Text style={s.empty}>No data for the selected filters.</Text>
    ) : (
      bars.map(b => (
        <View key={b.label} style={s.barRow} wrap={false}>
          <Text style={s.barLabel}>{b.label}</Text>
          <View style={s.barTrack}>
            <View style={{ height: 7, borderRadius: 3, width: `${b.pct}%`, backgroundColor: b.color }} />
          </View>
          <Text style={s.barVal}>{b.value}</Text>
        </View>
      ))
    )}
  </View>
);

// ─── page chrome ───────────────────────────────────────────────────────

const ReportHeader: React.FC<{ header: PdfHeaderData }> = ({ header }) => (
  <View>
    <View style={s.header}>
      <View style={{ flex: 1 }}>
        <Text style={s.pill}>REPORTS ANALYTICS</Text>
        <Text style={s.hTitle}>{header.title}</Text>
        <Text style={s.hSub}>
          {header.scope} · {header.periodLabel}
        </Text>
      </View>
      <View>
        <View style={s.hMetaRow}>
          <Text style={s.hMetaLabel}>Exported by</Text>
          <Text style={s.hMetaVal}>{header.exportedBy}</Text>
        </View>
        <View style={s.hMetaRow}>
          <Text style={s.hMetaLabel}>Exported on</Text>
          <Text style={s.hMetaVal}>{header.exportedAt}</Text>
        </View>
        <View style={s.hMetaRow}>
          <Text style={s.hMetaLabel}>Report ID</Text>
          <Text style={s.hMetaVal}>{header.reportId}</Text>
        </View>
      </View>
    </View>

    {/* Exactly which data this export was pulled with */}
    <View style={s.filters}>
      <Text style={s.filtersTitle}>FILTERS APPLIED</Text>
      <View style={s.filterRow}>
        <Text style={s.filterLabel}>Location</Text>
        <Text style={s.filterVal}>{header.scope}</Text>
      </View>
      <View style={s.filterRow}>
        <Text style={s.filterLabel}>Period</Text>
        <Text style={s.filterVal}>{header.periodLabel}</Text>
      </View>
      <View style={s.filterRow}>
        <Text style={s.filterLabel}>Date range</Text>
        <Text style={s.filterVal}>{header.dateRange}</Text>
      </View>
      {header.options.map(o => (
        <View key={o} style={s.filterRow}>
          <Text style={s.filterLabel}>Options</Text>
          <Text style={s.filterVal}>{o}</Text>
        </View>
      ))}
      <View style={s.filterRow}>
        <Text style={s.filterLabel}>Sections</Text>
        <Text style={s.filterVal}>{header.sections.join(', ')}</Text>
      </View>
    </View>
  </View>
);

/** Section heading, shown when the blocks move on to a new report section. */
export const SectionBanner: React.FC<{ title: string }> = ({ title }) => (
  <View minPresenceAhead={140} style={s.sectionBanner} wrap={false}>
    <Text style={s.sectionBannerTitle}>{title}</Text>
  </View>
);

/**
 * A titled block of the report (chart, table, stat row). Cards never split across a
 * page break unless `wrap` is set (long tables), so a chart is never cut in half.
 */
export const BlockFrame: React.FC<{
  title: string;
  subtitle?: string;
  wrap?: boolean;
  children: React.ReactNode;
}> = ({ title, subtitle, wrap = false, children }) => (
  <View style={s.block} wrap={wrap}>
    <View style={s.blockHead}>
      <Text style={s.blockTitle}>{title}</Text>
      {subtitle ? <Text style={s.blockSub}>{subtitle}</Text> : null}
    </View>
    {children}
  </View>
);

/** The whole report: one flowing A4 page set — header once, the blocks, a fixed footer. */
export const ReportPage: React.FC<{ header: PdfHeaderData; children: React.ReactNode }> = ({ header, children }) => (
  <Page size="A4" style={s.page}>
    <ReportHeader header={header} />
    {children}
    <View fixed style={s.footer}>
      <Text style={s.footTxt}>
        Confidential · For internal use only · {header.scope} · {header.periodLabel} ({header.dateRange})
      </Text>
      <Text render={({ pageNumber, totalPages }) => `Page ${pageNumber} of ${totalPages}`} style={s.pagePill} />
    </View>
  </Page>
);
