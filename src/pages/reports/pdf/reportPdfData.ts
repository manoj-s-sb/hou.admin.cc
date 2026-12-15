/**
 * Shapes the reports API responses into the display-ready models the PDF renderers
 * consume — one builder per report section (Overview, Membership, Utilisation,
 * Sessions, Capacity) plus the shared header (who exported it, when, and exactly
 * which filters / date range the figures were pulled with).
 *
 * The export is made of "blocks" (see blocks.ts). A section's data is built only
 * when at least one of its blocks was picked.
 *
 * The analytics API tracks Active vs. Inactive members per centre; Suspended /
 * Expired member states aren't exposed, so they are deliberately NOT shown in the
 * PDF (Inactive is derived as Total − Active) rather than printed as a made-up 0.
 */
import { getPlanColour } from '../../../utils/planColour';

import { SECTION_LABEL, sectionsOf, type BlockId, type SectionKey } from './blocks';

import type {
  CapacityData,
  MembershipData,
  OverviewData,
  ReportsRequest,
  SessionsData,
  UtilisationData,
} from '../../../store/reports/types';

// ─── shared models ─────────────────────────────────────────────────────
export interface PdfStat {
  label: string;
  value: string;
  /** Real trend % vs the previous period; null/undefined when there's no genuine
   * trend value (no fabricated 0%/arrow — the card just omits the delta row). */
  delta?: number | null;
  sub?: string;
}
export interface PdfCell {
  text: string;
  color?: string;
  bold?: boolean;
}
export type PdfRow = Array<string | PdfCell>;
export interface PdfBar {
  label: string;
  value: string;
  /** 0–100 */
  pct: number;
  color: string;
}
/** Data for the grouped bar chart. `values[categoryIndex][seriesIndex]`. */
export interface PdfChartData {
  categories: string[];
  series: Array<{ label: string; color: string }>;
  values: number[][];
  /** Single-series charts coloured per category (e.g. Bookings by Centre). */
  pointColors?: string[];
}
export interface PdfSlice {
  name: string;
  count: number;
  color: string;
  pct: number;
}

export interface PdfHeaderData {
  /** "Reports" for a multi-section export, "<Section> Report" when it's one section. */
  title: string;
  /** "Network-wide (12 centres)" or the picked centre's name. */
  scope: string;
  periodLabel: string;
  /** "1 Nov 2026 – 30 Nov 2026" (or "All time · up to …" for Full Summary). */
  dateRange: string;
  /** Extra applied options worth stating (e.g. non-active centres included). */
  options: string[];
  /** "Overview (3)", "Capacity (2)" … sections included with their block counts. */
  sections: string[];
  exportedBy: string;
  /** Export date AND time. */
  exportedAt: string;
  reportId: string;
}

// ─── membership ────────────────────────────────────────────────────────
export interface PdfStatus {
  key: 'active' | 'inactive';
  label: string;
  count: number;
  pct: number;
}
export interface PdfBadge {
  label: string;
  color: string;
}
/** One row in the breakdown table — a single, real centre (not a country rollup). */
export interface PdfCentre {
  code: string;
  name: string;
  total: number;
  active: number;
  inactive: number;
  activeRate: number;
  planMix: PdfBadge;
  trend: number[];
}
export interface PdfMembershipData {
  /** Members per plan — one stat card per plan. */
  planCards: PdfStat[];
  /** Plan share donut (+ legend). */
  plans: PdfSlice[];
  planTotal: number;
  /** Members per plan, per centre. */
  planBreakdown: PdfChartData;
  /** The "Centre Membership Summary" block: status split, centre table, insights. */
  summaryKpis: PdfStat[];
  statuses: PdfStatus[];
  centres: PdfCentre[];
  insights: { top: string; warn: string };
}

// ─── other sections ────────────────────────────────────────────────────
export interface PdfOverviewData {
  kpis: PdfStat[];
  growth: PdfChartData;
  bookings: PdfChartData;
  centreRows: PdfRow[];
}
export interface PdfUtilisationData {
  kpis: PdfStat[];
  heatmap: { days: string[]; hours: string[]; data: number[][] };
  centreBars: PdfBar[];
  usage: PdfChartData;
}
export interface PdfSessionsData {
  kpis: PdfStat[];
  distribution: PdfSlice[];
  distributionTotal: number;
  hours: PdfChartData;
  centreRows: PdfRow[];
  coachRows: PdfRow[];
}
export interface PdfCapacityData {
  kpis: PdfStat[];
  centreRows: PdfRow[];
  planBars: PdfBar[];
  waitlistBars: PdfBar[];
}

export interface PdfBundle {
  header: PdfHeaderData;
  /** Blocks to render, in the order the admin arranged them. */
  blocks: BlockId[];
  overview?: PdfOverviewData;
  membership?: PdfMembershipData;
  utilisation?: PdfUtilisationData;
  sessions?: PdfSessionsData;
  capacity?: PdfCapacityData;
}

/** Raw API payloads, keyed by the tab they came from. */
export interface RawTabs {
  overview?: OverviewData;
  membership?: MembershipData;
  utilisation?: UtilisationData;
  sessions?: SessionsData;
  capacity?: CapacityData;
}

// ─── helpers ───────────────────────────────────────────────────────────
// Same colours the on-screen tabs use, so a chart looks the same in the preview and the PDF.
const SESSION_COLORS: Record<string, string> = { batting: '#6366f1', bowling: '#3b82f6', coaching: '#10b981' };
const BAR_PALETTE = ['#0C447C', '#1baf7a', '#eda100', '#6366f1', '#e34948', '#8b5cf6', '#06b6d4'];

const GREEN = '#1baf7a';
const AMBER = '#eda100';
const RED = '#e34948';
const GRAY = '#6b7280';

const PERIOD_LABEL: Record<string, string> = {
  all: 'Full Summary',
  today: 'Today',
  yesterday: 'Yesterday',
  '7d': 'Last 7 days',
  '30d': 'Last 30 days',
  '90d': 'Last 90 days',
  '6m': 'Last 6 months',
  '1y': 'Last 12 months',
  this_month: 'This Month',
  last_month: 'Last Month',
  ytd: 'This Year',
  custom: 'Custom Range',
};

const num = (n: number | null | undefined) => (n ?? 0).toLocaleString();
const pctText = (n: number | null | undefined) => (n === null || n === undefined ? '—' : `${n}%`);
const pctOf = (part: number, whole: number) => (whole ? Math.round((part / whole) * 1000) / 10 : 0);
const clampPct = (n: number | null | undefined) => Math.max(0, Math.min(100, n ?? 0));

// Utilisation: higher is better. No-show: lower is better.
const utilColor = (n: number | null | undefined) =>
  n === null || n === undefined ? GRAY : n >= 75 ? GREEN : n >= 50 ? AMBER : RED;
const noshowColor = (n: number) => (n <= 5 ? GREEN : n <= 12 ? AMBER : RED);
// Same cut-offs as the on-screen Coach Utilisation pill.
const coachUtilColor = (n: number) => (n >= 60 ? GREEN : n >= 30 ? AMBER : RED);

/** "2026-11-30" → "30 Nov 2026" (parsed as a plain date so no timezone shift). */
const fmtIsoDate = (iso: string): string => {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

const titleCase = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : s);

// ─── filters / header ──────────────────────────────────────────────────
export interface FilterSummary {
  periodLabel: string;
  dateRange: string;
  options: string[];
}

/** What the export was pulled with — shown in the builder's top bar and the PDF header. */
export function describeFilters(raw: RawTabs, req: ReportsRequest): FilterSummary {
  // Every fetched tab carries the same resolved window in `meta` — read it from
  // whichever one we have, so the PDF states the real from–to dates even for
  // presets like "Last 30 days".
  const meta = (raw.overview ?? raw.membership ?? raw.utilisation ?? raw.sessions ?? raw.capacity)?.meta;
  const periodLabel = PERIOD_LABEL[req.period] ?? 'Last 30 days';

  let dateRange = '—';
  if (meta?.startDate && meta?.endDate) {
    dateRange =
      req.period === 'all'
        ? `All time · up to ${fmtIsoDate(meta.endDate)}`
        : meta.startDate === meta.endDate
          ? fmtIsoDate(meta.startDate)
          : `${fmtIsoDate(meta.startDate)} – ${fmtIsoDate(meta.endDate)}`;
  } else if (req.period === 'custom' && req.startDate && req.endDate) {
    dateRange = `${fmtIsoDate(req.startDate)} – ${fmtIsoDate(req.endDate)}`;
  }

  const options: string[] = [];
  if (req.includeNonActive) options.push('Includes Draft / Staging / Suspended centres');

  return { periodLabel, dateRange, options };
}

function buildHeader(
  raw: RawTabs,
  blocks: BlockId[],
  req: ReportsRequest,
  exportedBy: string,
  scopeLabel: string
): PdfHeaderData {
  const filters = describeFilters(raw, req);
  const sections = sectionsOf(blocks);
  return {
    title: sections.length === 1 ? `${SECTION_LABEL[sections[0]]} Report` : 'Reports',
    scope: scopeLabel,
    ...filters,
    sections: sections.map(sec => {
      const n = blocks.filter(b => b.startsWith(`${sec}.`)).length;
      return `${SECTION_LABEL[sec]} (${n})`;
    }),
    exportedBy,
    // Date AND time (the old header only had the date).
    exportedAt: new Date().toLocaleString('en-US', {
      year: 'numeric',
      month: 'short',
      day: 'numeric',
      hour: 'numeric',
      minute: '2-digit',
      timeZoneName: 'short',
    }),
    // Timestamp + short random suffix so two exports on the same day never collide.
    reportId: `RPT-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`,
  };
}

// ─── overview ──────────────────────────────────────────────────────────
export function buildOverview(d: OverviewData): PdfOverviewData {
  const st = d.stats;
  return {
    kpis: [
      { label: 'Active Members', value: num(st.totalMembers), delta: st.membersTrendPct, sub: 'vs previous period' },
      { label: 'Bookings', value: num(st.totalBookings), delta: st.bookingsTrendPct, sub: 'vs previous period' },
      { label: 'Utilisation', value: pctText(st.utilisationPct), sub: 'slots filled' },
      { label: 'No-show Rate', value: pctText(st.noshowPct), sub: 'of bookings' },
    ],
    growth: {
      categories: d.membershipGrowth.map(g => g.month),
      series: [
        { label: 'New', color: '#6366f1' },
        { label: 'Cancelled', color: '#ef4444' },
      ],
      values: d.membershipGrowth.map(g => [g.newMembers, g.cancelled]),
    },
    bookings: {
      categories: d.centreBookings.map(c => c.centreId),
      series: [{ label: 'Booking hrs', color: '#6366f1' }],
      values: d.centreBookings.map(c => [c.bookingHrs]),
      pointColors: d.centreBookings.map(c => c.color || '#6366f1'),
    },
    centreRows: d.centreSummary.map(c => [
      { text: c.centreName, bold: true },
      c.country ? c.country.toUpperCase() : '—',
      num(c.members),
      num(c.active),
      num(c.bookingHrs),
      { text: pctText(c.utilisationPct), color: utilColor(c.utilisationPct), bold: true },
      { text: pctText(c.noshowPct), color: noshowColor(c.noshowPct), bold: true },
      titleCase(c.status || '—'),
    ]),
  };
}

// ─── membership ────────────────────────────────────────────────────────
const badgeForPlan = (label: string): PdfBadge => {
  const l = label.toLowerCase();
  if (l.includes('premium')) return { label, color: GREEN };
  if (l.includes('standard')) return { label, color: GRAY };
  if (l.includes('family')) return { label, color: AMBER };
  return { label, color: RED };
};

/** Membership needs the Overview payload too (per-centre active / total counts live there). */
export function buildMembership(overview: OverviewData | undefined, membership: MembershipData): PdfMembershipData {
  const summary = overview?.centreSummary ?? [];
  // True total (incl. inactive) comes from the per-centre `members` sum, not
  // `stats.totalMembers` — that field is the Overview KPI's headline number and
  // is itself active-only (RP-2), so reusing it would silently zero out Inactive.
  const total = summary.reduce((s, c) => s + c.members, 0);
  const active = summary.reduce((s, c) => s + c.active, 0);
  const inactive = Math.max(0, total - active);

  const summaryKpis: PdfStat[] = [
    // Only Total Members has a genuine network-wide trend source today.
    { label: 'Total Members', value: num(total), delta: overview?.stats.membersTrendPct ?? null },
    { label: 'Active', value: num(active) },
    { label: 'Inactive', value: num(inactive) },
  ];

  const statuses: PdfStatus[] = [
    { key: 'active', label: 'Active', count: active, pct: pctOf(active, total) },
    { key: 'inactive', label: 'Inactive', count: inactive, pct: pctOf(inactive, total) },
  ];

  const planByCentre: Record<string, Record<string, number>> = {};
  membership.centreBreakdown.forEach(b => {
    const m = planByCentre[b.centreId] || (planByCentre[b.centreId] = {});
    m.Premium = (m.Premium || 0) + b.premium;
    m.Standard = (m.Standard || 0) + b.standard;
    m.Family = (m.Family || 0) + b.family;
    m['Off-Peak'] = (m['Off-Peak'] || 0) + b.offPeak;
  });
  const dominantPlan = (centreId: string): PdfBadge => {
    const m = planByCentre[centreId];
    if (!m) return { label: '—', color: GRAY };
    const [top] = Object.entries(m).sort((a, b) => b[1] - a[1]);
    return top && top[1] > 0 ? badgeForPlan(top[0]) : { label: '—', color: GRAY };
  };

  const centres: PdfCentre[] = summary.map(c => {
    // This centre's own growth series, not one network-wide array shared by every row.
    const centreTrend = (c.growth ?? []).slice(-5).map(g => g.newMembers);
    while (centreTrend.length < 5) centreTrend.unshift(0);
    return {
      code: c.centreId,
      name: c.centreName,
      total: c.members,
      active: c.active,
      inactive: Math.max(0, c.members - c.active),
      activeRate: c.members ? Math.round((c.active / c.members) * 100) : 0,
      planMix: dominantPlan(c.centreId),
      trend: centreTrend,
    };
  });

  const byRate = [...centres].sort((a, b) => b.activeRate - a.activeRate);
  const topNames = byRate
    .slice(0, 2)
    .filter(c => c.activeRate >= 75)
    .map(c => `${c.name} (${c.activeRate}%)`);
  const lowNames = byRate.filter(c => c.activeRate < 60).map(c => `${c.name} (${c.activeRate}%)`);

  return {
    planCards: membership.planCards.map(p => ({
      label: p.planName,
      value: num(p.count),
      delta: p.growthPct,
      sub: `${p.percentageOfTotal}% of total`,
    })),
    plans: membership.donutData.plans.map(p => ({
      name: p.planName,
      count: p.count,
      pct: p.pct,
      color: getPlanColour(p.planName),
    })),
    planTotal: membership.donutData.total,
    planBreakdown: {
      categories: membership.centreBreakdown.map(c => c.centreId),
      series: membership.planSeries.map(p => ({ label: p.label, color: p.color })),
      values: membership.centreBreakdown.map(c => membership.planSeries.map(p => Number(c[p.key]) || 0)),
    },
    summaryKpis,
    statuses,
    centres,
    insights: {
      top: topNames.length
        ? `Top active rate: ${topNames.join(', ')}.`
        : 'No centres above the 75% active-rate target.',
      warn: lowNames.length
        ? `Low active rate: ${lowNames.join(', ')} — review renewals.`
        : 'No centres below the 60% active-rate threshold.',
    },
  };
}

// ─── utilisation ───────────────────────────────────────────────────────
export function buildUtilisation(d: UtilisationData): PdfUtilisationData {
  const st = d.stats;
  return {
    kpis: [
      { label: 'Avg Daily Utilisation', value: pctText(st.avgUtilisation), sub: 'slots filled' },
      {
        label: 'Peak Hour',
        value: st.peakHour || '—',
        sub:
          st.peakHourPct === null || st.peakHourPct === undefined
            ? 'busiest slot'
            : `${st.peakHourPct}% · busiest slot`,
      },
      { label: 'Off-Peak Utilisation', value: pctText(st.offPeakAvg), sub: 'non-peak hours' },
      { label: 'Total Capacity Hours', value: num(st.totalCapacityHrs), sub: 'in period' },
    ],
    heatmap: d.heatmap,
    centreBars: d.centreProgress.map(c => ({
      label: c.centreName,
      // Null (not configured) is an empty bar with a "—" label, never "0%".
      value: pctText(c.utilPct),
      pct: clampPct(c.utilPct),
      color: c.color || utilColor(c.utilPct),
    })),
    usage: {
      categories: d.capacityUsage.map(c => c.centreId),
      series: [
        { label: 'Capacity', color: '#c7d2fe' },
        { label: 'Active', color: '#6366f1' },
        { label: 'No-shows', color: '#ef4444' },
      ],
      values: d.capacityUsage.map(c => [c.capacity, c.active, c.noShows]),
    },
  };
}

// ─── sessions ──────────────────────────────────────────────────────────
export function buildSessions(d: SessionsData): PdfSessionsData {
  const st = d.stats;
  return {
    kpis: [
      { label: 'Total Sessions', value: num(st.totalSessions), sub: 'in period' },
      { label: 'Batting Sessions', value: pctText(st.battingPct), sub: 'of sessions' },
      { label: 'Bowling Sessions', value: pctText(st.bowlingPct), sub: 'of sessions' },
      { label: 'Coaching Sessions', value: pctText(st.coachingPct), sub: 'of sessions' },
    ],
    distribution: d.donutData.map(s => ({
      name: s.type.charAt(0).toUpperCase() + s.type.slice(1),
      count: s.count,
      pct: s.pct,
      color: SESSION_COLORS[s.type] || '#6366f1',
    })),
    distributionTotal: st.totalSessions,
    hours: {
      categories: d.centreBarData.map(c => c.centreId),
      series: [
        { label: 'Batting', color: '#6366f1' },
        { label: 'Bowling', color: '#3b82f6' },
      ],
      values: d.centreBarData.map(c => [c.battingHrs, c.bowlingHrs]),
    },
    centreRows: d.centreTable.map(c => [
      { text: c.centreName, bold: true },
      { text: num(c.total), bold: true },
      num(c.batting),
      num(c.bowling),
      num(c.coaching),
      String(c.avgDuration),
      { text: pctText(c.noshowPct), color: noshowColor(c.noshowPct), bold: true },
    ]),
    coachRows: (d.coachBreakdown ?? []).map(c => [
      { text: c.coachName, bold: true },
      c.centreName,
      num(c.totalSlots),
      num(c.booked),
      { text: pctText(c.utilisationPct), color: coachUtilColor(c.utilisationPct), bold: true },
    ]),
  };
}

// ─── capacity ──────────────────────────────────────────────────────────
export function buildCapacity(d: CapacityData): PdfCapacityData {
  const st = d.stats;

  // Same aggregation the on-screen tab uses for "All Types": one row per label
  // (centre), summed across every signup source, biggest first.
  const byLabel = new Map<string, { label: string; count: number }>();
  d.waitlist.forEach(w => {
    const existing = byLabel.get(w.label);
    if (existing) existing.count += w.count;
    else byLabel.set(w.label, { label: w.label, count: w.count });
  });
  const waitlist = Array.from(byLabel.values()).sort((a, b) => b.count - a.count);
  const waitlistMax = waitlist.reduce((sum, r) => sum + r.count, 0);

  return {
    kpis: [
      { label: 'Total Slots', value: num(st.totalSlots), sub: 'in period' },
      { label: 'Filled Slots', value: num(st.filledSlots), sub: 'booked' },
      // Same figure the on-screen card shows: slots not booked.
      { label: 'Unallocated Buffer', value: num(Math.max(0, st.totalSlots - st.filledSlots)), sub: 'slots not booked' },
      { label: 'Waitlist Total', value: num(st.waitlistTotal), sub: 'across plans' },
    ],
    centreRows: d.centreCapacity.map(c => [
      { text: c.centreName, bold: true },
      num(c.members),
      // Capacity not configured: show it as such, never 0 / 0%.
      c.pct === null ? { text: 'Not set', color: GRAY } : num(c.totalCapacity),
      c.pct === null
        ? { text: '—', color: GRAY }
        : { text: `${Math.round(c.pct)}%`, color: capacityColor(c.pct), bold: true },
      c.plans.length ? c.plans.map(p => `${p.planName} ${p.used}`).join('  ·  ') : '—',
    ]),
    planBars: d.planFillRates.map((p, i) => ({
      label: p.planName,
      value: `${num(p.filled)} / ${num(p.max)}`,
      pct: p.max ? clampPct(Math.round((p.filled / p.max) * 100)) : 0,
      color: p.color || BAR_PALETTE[i % BAR_PALETTE.length],
    })),
    waitlistBars: waitlist.map((w, i) => ({
      label: w.label,
      value: num(w.count),
      pct: waitlistMax ? clampPct(Math.round((w.count / waitlistMax) * 100)) : 0,
      color: BAR_PALETTE[i % BAR_PALETTE.length],
    })),
  };
}

// Capacity fill: over 85% (incl. over-capacity) is red, 65–85% amber — same bands as the on-screen rings.
const capacityColor = (n: number) => (n > 85 ? RED : n > 65 ? AMBER : GREEN);

// ─── bundle ────────────────────────────────────────────────────────────
/** Build the export model for the chosen blocks (already in the admin's order).
 * `raw` must hold the tab for every section that has a chosen block. */
export function buildPdfBundle(
  raw: RawTabs,
  blocks: BlockId[],
  req: ReportsRequest,
  exportedBy: string,
  scopeLabel: string
): PdfBundle {
  const sections = new Set<SectionKey>(sectionsOf(blocks));
  const bundle: PdfBundle = { header: buildHeader(raw, blocks, req, exportedBy, scopeLabel), blocks };
  if (sections.has('overview') && raw.overview) bundle.overview = buildOverview(raw.overview);
  if (sections.has('membership') && raw.membership) bundle.membership = buildMembership(raw.overview, raw.membership);
  if (sections.has('utilisation') && raw.utilisation) bundle.utilisation = buildUtilisation(raw.utilisation);
  if (sections.has('sessions') && raw.sessions) bundle.sessions = buildSessions(raw.sessions);
  if (sections.has('capacity') && raw.capacity) bundle.capacity = buildCapacity(raw.capacity);
  return bundle;
}
