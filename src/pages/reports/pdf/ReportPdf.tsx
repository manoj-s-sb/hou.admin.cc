import React from 'react';

import { Document } from '@react-pdf/renderer';

import CapacityReportPdf from './CapacityReportPdf';
import MembershipReportPdf from './MembershipReportPdf';
import OverviewReportPdf from './OverviewReportPdf';
import SessionsReportPdf from './SessionsReportPdf';
import UtilisationReportPdf from './UtilisationReportPdf';

import type { PdfBundle } from './reportPdfData';

/** One PDF made of whichever sections were picked, in a fixed order. The first
 * section's page carries the full header (who / when / filters / date range). */
const ReportPdf: React.FC<{ bundle: PdfBundle }> = ({ bundle }) => {
  const { header, sections } = bundle;
  return (
    <Document author={header.exportedBy} subject={`${header.scope} · ${header.periodLabel}`} title={header.title}>
      {sections.map((key, i) => {
        const first = i === 0;
        switch (key) {
          case 'overview':
            return (
              bundle.overview && <OverviewReportPdf key={key} data={bundle.overview} first={first} header={header} />
            );
          case 'membership':
            return (
              bundle.membership && (
                <MembershipReportPdf key={key} data={bundle.membership} first={first} header={header} />
              )
            );
          case 'utilisation':
            return (
              bundle.utilisation && (
                <UtilisationReportPdf key={key} data={bundle.utilisation} first={first} header={header} />
              )
            );
          case 'sessions':
            return (
              bundle.sessions && <SessionsReportPdf key={key} data={bundle.sessions} first={first} header={header} />
            );
          case 'capacity':
            return (
              bundle.capacity && <CapacityReportPdf key={key} data={bundle.capacity} first={first} header={header} />
            );
          default:
            return null;
        }
      })}
    </Document>
  );
};

export default ReportPdf;
