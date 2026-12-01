import React from 'react';

import { View } from '@react-pdf/renderer';

import { BarCard, KpiStrip, PdfTable, SectionPage, s, type TableColumn } from './pdfShared';

import type { PdfCapacityData, PdfHeaderData } from './reportPdfData';

const CENTRE_COLS: TableColumn[] = [
  { label: 'Centre', width: '22%' },
  { label: 'Members', width: '11%', align: 'right' },
  { label: 'Capacity', width: '12%', align: 'right' },
  { label: 'Fill', width: '10%', align: 'right' },
  { label: 'Plan breakdown (used / max)', width: '45%' },
];

const CapacityReportPdf: React.FC<{ header: PdfHeaderData; data: PdfCapacityData; first: boolean }> = ({
  header,
  data,
  first,
}) => (
  <SectionPage
    first={first}
    header={header}
    subtitle="Slots, centre capacity, plan fill rates and waitlist"
    title="Capacity"
  >
    <KpiStrip kpis={data.kpis} />
    <PdfTable columns={CENTRE_COLS} rows={data.centreRows} title="Centre Capacity" />
    <View style={s.twoCol} wrap={false}>
      <BarCard bars={data.planBars} title="Plan Fill Rates (members vs capacity)" />
      <BarCard bars={data.waitlistBars} title="Waitlist (by centre)" />
    </View>
  </SectionPage>
);

export default CapacityReportPdf;
