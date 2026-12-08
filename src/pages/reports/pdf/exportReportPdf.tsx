import { pdf } from '@react-pdf/renderer';

import ReportPdf from './ReportPdf';

import type { PdfBundle } from './reportPdfData';

/** Render the report to a blob and trigger a download. */
export async function downloadReportPdf(bundle: PdfBundle): Promise<void> {
  const blob = await pdf(<ReportPdf bundle={bundle} />).toBlob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const date = new Date().toISOString().slice(0, 10);
  // Name the file after its content: one section → that section; several → combined.
  const sections = new Set(bundle.blocks.map(b => b.split('.')[0]));
  a.download = sections.size === 1 ? `${Array.from(sections)[0]}-report-${date}.pdf` : `reports-combined-${date}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
