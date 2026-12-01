import { pdf } from '@react-pdf/renderer';

import endpoints from '../../../constants/endpoints';
import api from '../../../services';

import ReportPdf from './ReportPdf';
import { buildPdfBundle, requiredTabs, type PdfBundle, type RawTabs, type SectionKey } from './reportPdfData';

import type { ReportTab, ReportsRequest } from '../../../store/reports/types';

// Fetch a tab's report data directly (bypassing the store, so the on-screen tab
// isn't disturbed) using the currently-applied filters — the same filters for every
// section, so every number in the PDF is for the same scope and date range.
const fetchTab = async (req: ReportsRequest, tab: ReportTab) => {
  const res = await api.get<{ data: unknown }>(endpoints.reports, {
    params: {
      tab,
      view: req.view,
      centreId: req.centreId || undefined,
      country: req.country || undefined,
      period: req.period,
      startDate: req.startDate || undefined,
      endDate: req.endDate || undefined,
      includeNonActive: req.includeNonActive || undefined,
    },
  });
  return res.data?.data;
};

/** Fetch only the tabs the chosen sections need, then shape them for the PDF. */
export async function fetchReportBundle(
  req: ReportsRequest,
  sections: SectionKey[],
  exportedBy: string,
  scopeLabel: string
): Promise<PdfBundle> {
  const tabs = requiredTabs(sections);
  const results = await Promise.all(tabs.map(t => fetchTab(req, t)));
  const raw: RawTabs = {};
  tabs.forEach((t, i) => {
    (raw as Record<string, unknown>)[t] = results[i];
  });
  return buildPdfBundle(raw, sections, req, exportedBy, scopeLabel);
}

/** Render the report to a blob and trigger a download. */
export async function downloadReportPdf(bundle: PdfBundle): Promise<void> {
  const blob = await pdf(<ReportPdf bundle={bundle} />).toBlob();
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const date = new Date().toISOString().slice(0, 10);
  // Name the file after its content: one section → that section; several → combined.
  a.download =
    bundle.sections.length === 1 ? `${bundle.sections[0]}-report-${date}.pdf` : `reports-combined-${date}.pdf`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}
