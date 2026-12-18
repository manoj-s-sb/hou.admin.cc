import React from 'react';

import { Document } from '@react-pdf/renderer';

import { BLOCK_BY_ID, SECTION_LABEL, type SectionKey } from './blocks';
import { renderBlock } from './pdfBlocks';
import { ReportPage, SectionBanner } from './pdfShared';

import type { PdfBundle } from './reportPdfData';

/** One PDF made of the chosen blocks, in the order the admin arranged them. The header
 * (who / when / filters / date range) is printed once; a section heading appears
 * whenever the blocks move on to a different report section. */
const ReportPdf: React.FC<{ bundle: PdfBundle }> = ({ bundle }) => {
  const { header, blocks } = bundle;

  const content: React.ReactNode[] = [];
  let prevSection: SectionKey | null = null;
  blocks.forEach(id => {
    const node = renderBlock(id, bundle);
    if (!node) return;
    const { section } = BLOCK_BY_ID[id];
    if (section !== prevSection) {
      content.push(<SectionBanner key={`banner-${id}`} title={SECTION_LABEL[section]} />);
      prevSection = section;
    }
    content.push(node);
  });

  return (
    <Document author={header.exportedBy} subject={`${header.scope} · ${header.periodLabel}`} title={header.title}>
      <ReportPage header={header}>{content}</ReportPage>
    </Document>
  );
};

export default ReportPdf;
