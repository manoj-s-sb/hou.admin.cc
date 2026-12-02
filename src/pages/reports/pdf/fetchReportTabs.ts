// Light module (deliberately NO @react-pdf/renderer import) so the export builder can
// fetch report data without pulling the heavy PDF engine into its bundle.
import endpoints from '../../../constants/endpoints';
import api from '../../../services';

import type { RawTabs } from './reportPdfData';
import type { ReportTab, ReportsRequest } from '../../../store/reports/types';

const TABS: ReportTab[] = ['overview', 'membership', 'utilisation', 'sessions', 'capacity'];

// Fetch a tab's report data directly (bypassing the store, so the on-screen tab
// isn't disturbed) using the currently-applied filters — the same filters for every
// tab, so every number in the export is for the same scope and date range.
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

/** Fetch all five tabs in parallel for the applied filters. */
export async function fetchAllTabs(req: ReportsRequest): Promise<Required<RawTabs>> {
  const results = await Promise.all(TABS.map(t => fetchTab(req, t)));
  const raw: Record<string, unknown> = {};
  TABS.forEach((t, i) => {
    raw[t] = results[i];
  });
  return raw as unknown as Required<RawTabs>;
}
