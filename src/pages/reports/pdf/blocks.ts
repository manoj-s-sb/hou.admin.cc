/**
 * Catalogue of everything the Reports export can include. A "block" is one
 * selectable piece of a report tab — a stat row, a chart, a table — so an admin
 * can export exactly the parts they need. Block ids are `<section>.<name>`.
 *
 * The on-screen tabs wrap each block in <ExportBlock id=…> (see exportSelection.tsx)
 * and the PDF renders the same ids (see pdfBlocks.tsx), so what is ticked in the
 * preview is what lands in the file.
 */
import type { ReportTab } from '../../../store/reports/types';

export type SectionKey = ReportTab;

/** Order the sections appear in the preview (same as the tab order). */
export const SECTION_ORDER: SectionKey[] = ['overview', 'membership', 'utilisation', 'sessions', 'capacity'];

export const SECTION_LABEL: Record<SectionKey, string> = {
  overview: 'Overview',
  membership: 'Membership',
  utilisation: 'Utilisation',
  sessions: 'Sessions',
  capacity: 'Capacity',
};

export type BlockId =
  | 'overview.kpis'
  | 'overview.growth'
  | 'overview.bookingsByCentre'
  | 'overview.centreSummary'
  | 'membership.planCards'
  | 'membership.planDistribution'
  | 'membership.centrePlanBreakdown'
  | 'membership.centreMembership'
  | 'utilisation.kpis'
  | 'utilisation.heatmap'
  | 'utilisation.centreUtilisation'
  | 'utilisation.capacityUsage'
  | 'sessions.kpis'
  | 'sessions.distribution'
  | 'sessions.hoursByCentre'
  | 'sessions.centreTable'
  | 'sessions.coachUtilisation'
  | 'capacity.kpis'
  | 'capacity.centreCapacity'
  | 'capacity.planFill'
  | 'capacity.waitlist';

export interface BlockDef {
  id: BlockId;
  section: SectionKey;
  label: string;
}

/** In on-screen order. */
export const BLOCKS: BlockDef[] = [
  { id: 'overview.kpis', section: 'overview', label: 'Key figures' },
  { id: 'overview.growth', section: 'overview', label: 'Membership Growth' },
  { id: 'overview.bookingsByCentre', section: 'overview', label: 'Bookings by Centre' },
  { id: 'overview.centreSummary', section: 'overview', label: 'Centre Summary' },

  { id: 'membership.planCards', section: 'membership', label: 'Members per Plan' },
  { id: 'membership.planDistribution', section: 'membership', label: 'Plan Distribution' },
  { id: 'membership.centrePlanBreakdown', section: 'membership', label: 'Per-Centre Plan Breakdown' },
  { id: 'membership.centreMembership', section: 'membership', label: 'Centre Membership Summary' },

  { id: 'utilisation.kpis', section: 'utilisation', label: 'Key figures' },
  { id: 'utilisation.heatmap', section: 'utilisation', label: 'Utilisation Heatmap' },
  { id: 'utilisation.centreUtilisation', section: 'utilisation', label: 'Per-Centre Utilisation' },
  { id: 'utilisation.capacityUsage', section: 'utilisation', label: 'Capacity Usage' },

  { id: 'sessions.kpis', section: 'sessions', label: 'Key figures' },
  { id: 'sessions.distribution', section: 'sessions', label: 'Session Distribution' },
  { id: 'sessions.hoursByCentre', section: 'sessions', label: 'Session Hours by Centre' },
  { id: 'sessions.centreTable', section: 'sessions', label: 'Centre Sessions' },
  { id: 'sessions.coachUtilisation', section: 'sessions', label: 'Coach Utilisation' },

  { id: 'capacity.kpis', section: 'capacity', label: 'Key figures' },
  { id: 'capacity.centreCapacity', section: 'capacity', label: 'Centre Capacity' },
  { id: 'capacity.planFill', section: 'capacity', label: 'Plan Fill Rates' },
  { id: 'capacity.waitlist', section: 'capacity', label: 'Waitlist' },
];

export const BLOCK_BY_ID: Record<BlockId, BlockDef> = BLOCKS.reduce(
  (acc, b) => ({ ...acc, [b.id]: b }),
  {} as Record<BlockId, BlockDef>
);

export const ALL_BLOCK_IDS: BlockId[] = BLOCKS.map(b => b.id);

export const blocksOfSection = (section: SectionKey): BlockDef[] => BLOCKS.filter(b => b.section === section);

/** Sections in first-appearance order for a (possibly reordered) block list. */
export const sectionsOf = (ids: BlockId[]): SectionKey[] => {
  const seen: SectionKey[] = [];
  ids.forEach(id => {
    const sec = BLOCK_BY_ID[id].section;
    if (!seen.includes(sec)) seen.push(sec);
  });
  return seen;
};
