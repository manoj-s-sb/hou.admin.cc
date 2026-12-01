import React from 'react';

import { KpiStrip, PdfTable, SectionPage, type TableColumn } from './pdfShared';

import type { PdfHeaderData, PdfOverviewData } from './reportPdfData';

const CENTRE_COLS: TableColumn[] = [
  { label: 'Centre', width: '24%' },
  { label: 'Country', width: '9%' },
  { label: 'Members', width: '11%', align: 'right' },
  { label: 'Active', width: '11%', align: 'right' },
  { label: 'Booking Hrs', width: '13%', align: 'right' },
  { label: 'Utilisation', width: '12%', align: 'right' },
  { label: 'No-show', width: '10%', align: 'right' },
  { label: 'Status', width: '10%' },
];

const GROWTH_COLS: TableColumn[] = [
  { label: 'Month', width: '40%' },
  { label: 'New members', width: '20%', align: 'right' },
  { label: 'Cancelled', width: '20%', align: 'right' },
  { label: 'Net', width: '20%', align: 'right' },
];

const OverviewReportPdf: React.FC<{ header: PdfHeaderData; data: PdfOverviewData; first: boolean }> = ({
  header,
  data,
  first,
}) => (
  <SectionPage
    first={first}
    header={header}
    subtitle="Active members, bookings, utilisation and no-shows"
    title="Overview"
  >
    <KpiStrip kpis={data.kpis} />
    <PdfTable columns={CENTRE_COLS} rows={data.centreRows} title="Centre Summary" />
    <PdfTable columns={GROWTH_COLS} rows={data.growthRows} title="Membership Growth (new vs cancelled, by month)" />
  </SectionPage>
);

export default OverviewReportPdf;
