/**
 * Shapes the reports API responses into the display-ready models the PDF renderers
 * consume — one builder per exportable section (Overview, Membership, Utilisation,
 * Sessions, Capacity) plus the shared header (who exported it, when, and exactly
 * which filters / date range the figures were pulled with).
 *
 * The analytics API tracks Active vs. Inactive members per centre; Suspended /
 * Expired member states aren't exposed, so they are deliberately NOT shown in the
 * PDF (Inactive is derived as Total − Active) rather than printed as a made-up 0.
 */
import type {
  CapacityData,
  MembershipData,
  OverviewData,
  ReportTab,
  ReportsRequest,
  SessionsData,
  UtilisationData,
} from '../../../store/reports/types';

// ─── sections ──────────────────────────────────────────────────────────
export type SectionKey = ReportTab;

/** Fixed order the sections appear in inside a combined PDF (same as the tab order). */
export const SECTION_ORDER: SectionKey[] = ['overview', 'membership', 'utilisation', 'sessions', 'capacity'];

export const SECTION_LABEL: Record<SectionKey, string> = {
  overview: 'Overview',
  membership: 'Membership',
  utilisation: 'Utilisation',
  sessions: 'Sessions',
  capacity: 'Capacity',
};

export const SECTION_DESCRIPTION: Record<SectionKey, string> = {
  overview: 'Active members, bookings, utilisation and the per-centre summary',
  membership: 'Member status, plan distribution and the per-centre breakdown',
  utilisation: 'Utilisation heatmap, per-centre utilisation and capacity usage',
  sessions: 'Session types, totals and per-centre session detail',
  capacity: 'Slots, centre capacity, plan fill rates and waitlist',
};

/** Which API tabs have to be fetched to build the chosen sections. Membership also
 * needs the Overview tab (its per-centre active/total counts come from there). */
export const requiredTabs = (sections: SectionKey[]): ReportTab[] => {
  const need = new Set<ReportTab>();
  sections.forEach(sec => {
    need.add(sec);
    if (sec === 'membership') need.add('overview');
  });
  return SECTION_ORDER.filter(t => need.has(t));
};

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

export interface PdfHeaderData {
  /** "Reports" for a combined export, "<Section> Report" for a single section. */
  title: string;
  /** "Network-wide (12 centres)" or the picked centre's name. */
  scope: string;
  periodLabel: string;
  /** "1 Nov 2026 – 30 Nov 2026" (or "All time · up to …" for Full Summary). */
  dateRange: string;
  /** Extra applied options worth stating (e.g. non-active centres included). */
  options: string[];
  /** Labels of the sections included, in PDF order. */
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
export interface PdfPlan {
  name: string;
  color: string;
  count: number;
  pct: number;
}
export interface PdfRegion {
  name: string;
  count: number;
  color: string;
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
  kpis: PdfStat[];
  statuses: PdfStatus[];
  plans: PdfPlan[];
  regions: PdfRegion[];
  centres: PdfCentre[];
  insights: { top: string; warn: string };
}

// ─── other sections ────────────────────────────────────────────────────
export interface PdfOverviewData {
  kpis: PdfStat[];
  centreRows: PdfRow[];
  growthRows: PdfRow[];
}
export interface PdfUtilisationData {
  kpis: PdfStat[];
  heatmap: { days: string[]; hours: string[]; data: number[][] };
  centreBars: PdfBar[];
  usageRows: PdfRow[];
}
export interface PdfSessionsData {
  kpis: PdfStat[];
  distribution: PdfBar[];
  centreRows: PdfRow[];
}
export interface PdfCapacityData {
  kpis: PdfStat[];
  centreRows: PdfRow[];
  planBars: PdfBar[];
  waitlistBars: PdfBar[];
}

export interface PdfBundle {
  header: PdfHeaderData;
  /** Sections included, already in PDF order. */
  sections: SectionKey[];
  membership?: PdfMembershipData;
  overview?: PdfOverviewData;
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
const PLAN_PALETTE = ['#1baf7a', '#6b7280', '#eda100', '#e34948', '#6366f1'];
const REGION_PALETTE = ['#0C447C', '#1baf7a', '#eda100', '#e34948', '#6366f1', '#8b5cf6', '#06b6d4'];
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

/** "2026-11-30" → "30 Nov 2026" (parsed as a plain date so no timezone shift). */
const fmtIsoDate = (iso: string): string => {
  const [y, m, d] = iso.split('-').map(Number);
  if (!y || !m || !d) return iso;
  return new Date(y, m - 1, d).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });
};

const titleCase = (s: string) => (s ? s.charAt(0).toUpperCase() + s.slice(1).toLowerCase() : s);

// ─── header ────────────────────────────────────────────────────────────
function buildHeader(
  raw: RawTabs,
  sections: SectionKey[],
  req: ReportsRequest,
  exportedBy: string,
  scopeLabel: string
): PdfHeaderData {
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

  const single = sections.length === 1;
  return {
    title: single ? `${SECTION_LABEL[sections[0]]} Report` : 'Reports',
    scope: scopeLabel,
    periodLabel,
    dateRange,
    options,
    sections: sections.map(sec => SECTION_LABEL[sec]),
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

// ─── membership ────────────────────────────────────────────────────────
const badgeForPlan = (label: string): PdfBadge => {
  const l = label.toLowerCase();
  if (l.includes('premium')) return { label, color: GREEN };
  if (l.includes('standard')) return { label, color: GRAY };
  if (l.includes('family')) return { label, color: AMBER };
  return { label, color: RED };
};

function buildMembership(
  overview: OverviewData | undefined,
  membership: MembershipData | undefined
): PdfMembershipData {
  const summary = overview?.centreSummary ?? [];
  // True total (incl. inactive) comes from the per-centre `members` sum, not
  // `stats.totalMembers` — that field is the Overview KPI's headline number and
  // is itself active-only (RP-2), so reusing it would silently zero out Inactive.
  const total = summary.reduce((s, c) => s + c.members, 0);
  const active = summary.reduce((s, c) => s + c.active, 0);
  const inactive = Math.max(0, total - active);

  // Only Total Members has a genuine network-wide trend source today.
  const membersTrendPct = overview?.stats.membersTrendPct ?? null;

  const kpis: PdfStat[] = [
    { label: 'Total Members', value: num(total), delta: membersTrendPct },
    { label: 'Active', value: num(active) },
    { label: 'Inactive', value: num(inactive) },
  ];

  const statuses: PdfStatus[] = [
    { key: 'active', label: 'Active', count: active, pct: pctOf(active, total) },
    { key: 'inactive', label: 'Inactive', count: inactive, pct: pctOf(inactive, total) },
  ];

  const plans: PdfPlan[] = (membership?.planCards ?? []).map((p, i) => ({
    name: p.planName,
    count: p.count,
    pct: p.percentageOfTotal,
    color: PLAN_PALETTE[i % PLAN_PALETTE.length],
  }));

  const regions: PdfRegion[] = summary.map((c, i) => ({
    name: c.centreName,
    count: c.members,
    color: REGION_PALETTE[i % REGION_PALETTE.length],
  }));

  const planByCentre: Record<string, Record<string, number>> = {};
  (membership?.centreBreakdown ?? []).forEach(b => {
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
    kpis,
    statuses,
    plans,
    regions,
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

// ─── overview ──────────────────────────────────────────────────────────
function buildOverview(d: OverviewData): PdfOverviewData {
  const st = d.stats;
  return {
    kpis: [
      { label: 'Active Members', value: num(st.totalMembers), delta: st.membersTrendPct, sub: 'vs previous period' },
      { label: 'Bookings', value: num(st.totalBookings), delta: st.bookingsTrendPct, sub: 'vs previous period' },
      { label: 'Utilisation', value: pctText(st.utilisationPct), sub: 'slots filled' },
      { label: 'No-show Rate', value: pctText(st.noshowPct), sub: 'of bookings' },
    ],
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
    growthRows: d.membershipGrowth.map(g => [
      g.month,
      num(g.newMembers),
      num(g.cancelled),
      { text: `${g.newMembers - g.cancelled > 0 ? '+' : ''}${g.newMembers - g.cancelled}`, bold: true },
    ]),
  };
}

// ─── utilisation ───────────────────────────────────────────────────────
function buildUtilisation(d: UtilisationData): PdfUtilisationData {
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
      color: utilColor(c.utilPct),
    })),
    usageRows: d.capacityUsage.map(c => [
      { text: c.centreName, bold: true },
      num(c.capacity),
      num(c.active),
      num(c.noShows),
    ]),
  };
}

// ─── sessions ──────────────────────────────────────────────────────────
function buildSessions(d: SessionsData): PdfSessionsData {
  const st = d.stats;
  return {
    kpis: [
      { label: 'Total Sessions', value: num(st.totalSessions), sub: 'in period' },
      { label: 'Batting Sessions', value: pctText(st.battingPct), sub: 'of sessions' },
      { label: 'Bowling Sessions', value: pctText(st.bowlingPct), sub: 'of sessions' },
      { label: 'Coaching Sessions', value: pctText(st.coachingPct), sub: 'of sessions' },
    ],
    distribution: d.donutData.map((s, i) => ({
      label: s.type,
      value: `${num(s.count)} · ${s.pct}%`,
      pct: clampPct(s.pct),
      color: BAR_PALETTE[i % BAR_PALETTE.length],
    })),
    centreRows: d.centreTable.map(c => [
      { text: c.centreName, bold: true },
      c.country ? c.country.toUpperCase() : '—',
      { text: num(c.total), bold: true },
      num(c.batting),
      num(c.bowling),
      num(c.coaching),
      String(c.avgDuration),
      { text: pctText(c.noshowPct), color: noshowColor(c.noshowPct), bold: true },
    ]),
  };
}

// ─── capacity ──────────────────────────────────────────────────────────
function buildCapacity(d: CapacityData): PdfCapacityData {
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
      { label: 'Unallocated Buffer', value: pctText(st.bufferPct), sub: 'slots not booked' },
      { label: 'Waitlist Total', value: num(st.waitlistTotal), sub: 'across plans' },
    ],
    centreRows: d.centreCapacity.map(c => [
      { text: c.centreName, bold: true },
      num(c.members),
      // Capacity not configured: show it as such, never 0 / 0%.
      c.pct === null ? { text: 'Not set', color: GRAY } : num(c.totalCapacity),
      c.pct === null ? { text: '—', color: GRAY } : { text: `${c.pct}%`, color: utilColor(c.pct), bold: true },
      c.plans.length ? c.plans.map(p => `${p.planName} ${p.used}/${p.max}`).join('  ·  ') : '—',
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

// ─── bundle ────────────────────────────────────────────────────────────
/** Build the full export model for the chosen sections. `raw` must hold every tab
 * returned by `requiredTabs(sections)`. */
export function buildPdfBundle(
  raw: RawTabs,
  selected: SectionKey[],
  req: ReportsRequest,
  exportedBy: string,
  scopeLabel: string
): PdfBundle {
  const sections = SECTION_ORDER.filter(sec => selected.includes(sec));
  const bundle: PdfBundle = {
    header: buildHeader(raw, sections, req, exportedBy, scopeLabel),
    sections,
  };
  if (sections.includes('overview') && raw.overview) bundle.overview = buildOverview(raw.overview);
  if (sections.includes('membership')) bundle.membership = buildMembership(raw.overview, raw.membership);
  if (sections.includes('utilisation') && raw.utilisation) bundle.utilisation = buildUtilisation(raw.utilisation);
  if (sections.includes('sessions') && raw.sessions) bundle.sessions = buildSessions(raw.sessions);
  if (sections.includes('capacity') && raw.capacity) bundle.capacity = buildCapacity(raw.capacity);
  return bundle;
}
