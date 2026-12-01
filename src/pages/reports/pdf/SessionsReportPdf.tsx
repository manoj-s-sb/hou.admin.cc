import React from 'react';

import { View } from '@react-pdf/renderer';

import { BarCard, KpiStrip, PdfTable, SectionPage, s, type TableColumn } from './pdfShared';

import type { PdfHeaderData, PdfSessionsData } from './reportPdfData';

const CENTRE_COLS: TableColumn[] = [
  { label: 'Centre', width: '24%' },
  { label: 'Country', width: '9%' },
  { label: 'Total', width: '11%', align: 'right' },
  { label: 'Batting', width: '11%', align: 'right' },
  { label: 'Bowling', width: '11%', align: 'right' },
  { label: 'Coaching', width: '12%', align: 'right' },
  { label: 'Avg Dur. (hrs)', width: '12%', align: 'right' },
  { label: 'No-show', width: '10%', align: 'right' },
];

const SessionsReportPdf: React.FC<{ header: PdfHeaderData; data: PdfSessionsData; first: boolean }> = ({
  header,
  data,
  first,
}) => (
  <SectionPage first={first} header={header} subtitle="Session types, totals and per-centre detail" title="Sessions">
    <KpiStrip kpis={data.kpis} />
    {/* Cards are `flex: 1` — keep them inside a row container (see UtilisationReportPdf). */}
    <View style={s.twoCol} wrap={false}>
      <BarCard bars={data.distribution} title="Session Distribution (split by session type)" />
    </View>
    <PdfTable columns={CENTRE_COLS} rows={data.centreRows} title="Centre Sessions" />
  </SectionPage>
);

export default SessionsReportPdf;
