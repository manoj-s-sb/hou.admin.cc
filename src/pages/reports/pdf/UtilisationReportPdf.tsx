import React from 'react';

import { Text, View } from '@react-pdf/renderer';

import { BarCard, C, KpiStrip, PdfTable, SectionPage, s, type TableColumn } from './pdfShared';

import type { PdfHeaderData, PdfUtilisationData } from './reportPdfData';

const USAGE_COLS: TableColumn[] = [
  { label: 'Centre', width: '40%' },
  { label: 'Capacity', width: '20%', align: 'right' },
  { label: 'Active', width: '20%', align: 'right' },
  { label: 'No-shows', width: '20%', align: 'right' },
];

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

const Heatmap: React.FC<{ data: PdfUtilisationData['heatmap'] }> = ({ data }) => (
  <View style={s.card}>
    <Text style={s.cardTitle}>Utilisation Heatmap (intensity by day and hour)</Text>
    {data.days.length === 0 || data.hours.length === 0 ? (
      <Text style={s.empty}>No data for the selected filters.</Text>
    ) : (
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
    )}
  </View>
);

const UtilisationReportPdf: React.FC<{ header: PdfHeaderData; data: PdfUtilisationData; first: boolean }> = ({
  header,
  data,
  first,
}) => (
  <SectionPage
    first={first}
    header={header}
    subtitle="Utilisation heatmap, per-centre utilisation and capacity usage"
    title="Utilisation"
  >
    <KpiStrip kpis={data.kpis} />
    {/* Cards are `flex: 1`, so they must sit in a row container (s.twoCol) — in a plain
        column wrapper they collapse to zero height and overlap what follows. */}
    <View style={s.twoCol} wrap={false}>
      <Heatmap data={data.heatmap} />
    </View>
    <View style={s.twoCol} wrap={false}>
      <BarCard bars={data.centreBars} title="Per-Centre Utilisation (slots filled vs available)" />
    </View>
    <PdfTable columns={USAGE_COLS} rows={data.usageRows} title="Capacity Usage (capacity vs active vs no-shows)" />
  </SectionPage>
);

export default UtilisationReportPdf;
