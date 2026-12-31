/**
 * Maintenance & Tasks — UI constants. Enum lists mirror the backend
 * (work_items/domain/constants.py); display meta (labels, colours, badges) is
 * frontend-only. Keep the enum arrays in sync with the backend.
 */
import { getFacilityCode, getLocalUser } from '../../constants/user';
import { ACCESS_SCOPES } from '../../rbac/constants';
import { getRole, isGlobalScope, isSuperAdmin, canWrite } from '../../rbac/permissions';

import type {
  FreqUnit,
  TaskType,
  TemplatePriority,
  TaskTemplate,
  TemplateEnrich,
  WorkCategory,
} from '../../store/maintenance/types';

export { getFacilityCode, getLocalUser };

export const ALL_LANES = [1, 2, 3, 4, 5, 6, 7];

// Template CRUD + scheduling are admin-only server-side by role identity
// (ADMIN_ROLES: superadmin, super_admin, admin) OR by an explicit write grant
// on the Maintenance module's own permission override -- same OR the backend
// now enforces in work_item_routes.py. A staff/coach account with no special
// role but explicit Maintenance write access (granted via Staff Management)
// must get the same buttons an admin does; a plain read-only grant (or no
// grant at all) keeps them read-only. Route the superadmin half through the
// canonical isSuperAdmin() (checks userType[] as well as role, unlike a raw
// string match) so a superadmin whose `role` field doesn't literally say
// "superadmin" isn't incorrectly denied here.
const MAINTENANCE_EXTRA_ADMIN_ROLES = ['super_admin', 'admin'];
export const canManageTasks = (): boolean =>
  isSuperAdmin() ||
  MAINTENANCE_EXTRA_ADMIN_ROLES.includes(getRole().toLowerCase()) ||
  canWrite(ACCESS_SCOPES.maintenance);

export const EQUIPMENT_CUSTOM_SENTINEL = 'Other (custom)';
export const EQUIPMENT_OPTIONS: string[] = [
  'SD BM',
  'Display',
  'Gym Equipment',
  'HVAC',
  'Network',
  'General',
  EQUIPMENT_CUSTOM_SENTINEL,
];

export const CATEGORY_OPTIONS: { value: string; label: string }[] = [
  { value: 'machine', label: 'Machine' },
  { value: 'electrical', label: 'Electrical' },
  { value: 'general', label: 'General' },
  { value: 'other', label: 'Other' },
];

export const TASK_TYPES: { value: TaskType; label: string; icon: string; badge: string }[] = [
  { value: 'mech', label: 'Mechanical', icon: '⚙', badge: 'bg-amber-50 text-amber-700 border border-amber-200' },
  { value: 'elec', label: 'Electrical', icon: '⚡', badge: 'bg-blue-50 text-blue-700 border border-blue-200' },
  { value: 'other', label: 'Other', icon: '📋', badge: 'bg-gray-100 text-gray-600 border border-gray-200' },
];

/** Type badge meta. When `t` is 'other' and a custom name was entered, that name
 * replaces the generic "Other" label so the badge reads e.g. "Camera" instead. */
export const taskTypeMeta = (t: TaskType, custom?: string | null) => {
  const meta = TASK_TYPES.find(x => x.value === t) ?? TASK_TYPES[2];
  if (t === 'other' && custom?.trim()) return { ...meta, label: custom.trim() };
  return meta;
};

/* ── Work categories ── */

export const CATEGORY_ORDER: WorkCategory[] = ['general', 'membership_sales', 'machines_lanes'];

export const WORK_CATEGORIES: Record<
  WorkCategory,
  {
    label: string;
    short: string;
    pickerTitle: string;
    desc: string;
    color: string;
    dot: string;
    chip: string;
    chipActive: string;
  }
> = {
  general: {
    label: 'General',
    short: 'General',
    pickerTitle: 'General',
    desc: 'Everyday centre tasks: cleaning, safety, opening and closing checks.',
    color: '#7c3aed',
    dot: 'bg-violet-500',
    chip: 'bg-violet-50 text-violet-700 border border-violet-200',
    chipActive: 'border-violet-600 bg-violet-600 text-white',
  },
  membership_sales: {
    label: 'Memberships & Sales',
    short: 'Memberships & Sales',
    pickerTitle: 'Memberships & Sales',
    desc: 'Member follow-ups, renewals, sales and front-desk routines.',
    color: '#ea580c',
    dot: 'bg-orange-500',
    chip: 'bg-orange-50 text-orange-700 border border-orange-200',
    chipActive: 'border-orange-600 bg-orange-600 text-white',
  },
  machines_lanes: {
    label: 'Machines & Lanes',
    short: 'Machines & Lanes',
    pickerTitle: 'Machines & Lanes',
    desc: 'Lane, machine and equipment upkeep, with steps, photos and video.',
    color: '#2563eb',
    dot: 'bg-blue-500',
    chip: 'bg-blue-50 text-blue-700 border border-blue-200',
    chipActive: 'border-blue-600 bg-blue-600 text-white',
  },
};

/** A task with no `workCategory` (every task created before categories existed) is Machines & Lanes. */
export const categoryOf = (t: { workCategory?: WorkCategory | null }): WorkCategory =>
  t.workCategory || 'machines_lanes';

/** General and Memberships & Sales get the new engine behaviour; Machines & Lanes keeps today's. */
export const isLightCategory = (c: WorkCategory): boolean => c !== 'machines_lanes';

export const FREQ_UNITS: { value: FreqUnit; label: string }[] = [
  { value: 'day', label: 'Day(s)' },
  { value: 'week', label: 'Week(s)' },
  { value: 'month', label: 'Month(s)' },
  { value: 'year', label: 'Year(s)' },
];

export const PRIORITIES: { value: TemplatePriority; label: string; dot: string; text: string; pill: string }[] = [
  {
    value: 'high',
    label: 'High',
    dot: 'bg-red-500',
    text: 'text-red-600',
    pill: 'bg-red-50 text-red-700 border border-red-200',
  },
  {
    value: 'medium',
    label: 'Medium',
    dot: 'bg-amber-500',
    text: 'text-amber-600',
    pill: 'bg-amber-50 text-amber-700 border border-amber-200',
  },
  {
    value: 'low',
    label: 'Low',
    dot: 'bg-emerald-500',
    text: 'text-emerald-600',
    pill: 'bg-emerald-50 text-emerald-700 border border-emerald-200',
  },
];

export const priorityMeta = (p: TemplatePriority) => PRIORITIES.find(x => x.value === p) ?? PRIORITIES[1];

/** Human-readable frequency label, e.g. "Weekly", "Every 2 Weeks", "Quarterly". */
export const freqLabel = (freqN: number, freqUnit: FreqUnit): string => {
  if (freqUnit === 'once') return 'One-time';
  if (freqUnit === 'day') return freqN === 1 ? 'Daily' : `Every ${freqN} Days`;
  if (freqUnit === 'week') {
    if (freqN === 1) return 'Weekly';
    if (freqN === 2) return 'Every 2 Weeks';
    return `Every ${freqN} Weeks`;
  }
  if (freqUnit === 'month') {
    if (freqN === 1) return 'Monthly';
    if (freqN === 3) return 'Quarterly';
    if (freqN === 6) return 'Half-Yearly';
    return `Every ${freqN} Months`;
  }
  return freqN === 1 ? 'Yearly' : `Every ${freqN} Years`;
};

/**
 * The next occurrence date after `fromISO`, advancing by the task frequency
 * (e.g. a Weekly task on 2026-07-17 → 2026-07-24). Returns an ISO yyyy-mm-dd
 * string. Month/year steps clamp naturally via the Date API.
 */
export const nextOccurrence = (fromISO: string, freqN: number, freqUnit: FreqUnit): string => {
  if (freqUnit === 'once') return fromISO;
  const d = new Date(`${fromISO}T00:00:00`);
  const n = Math.max(1, freqN || 1);
  if (freqUnit === 'day') d.setDate(d.getDate() + n);
  else if (freqUnit === 'week') d.setDate(d.getDate() + n * 7);
  else if (freqUnit === 'month') d.setMonth(d.getMonth() + n);
  else d.setFullYear(d.getFullYear() + n);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
};

/** Coloured pill class for a frequency badge on cards. */
export const freqBadgeCls = (freqN: number, freqUnit: FreqUnit): string => {
  if (freqUnit === 'once') return 'bg-gray-100 text-gray-600 border border-gray-200';
  if (freqUnit === 'day') return 'bg-sky-50 text-sky-700 border border-sky-200';
  if (freqUnit === 'week') {
    return freqN === 2
      ? 'bg-violet-50 text-violet-700 border border-violet-200'
      : 'bg-teal-50 text-teal-700 border border-teal-200';
  }
  return 'bg-orange-50 text-orange-700 border border-orange-200';
};

/* ── Frequency buckets (tab filters) ── */

export type GlobalBucket = 'all' | 'once' | 'daily' | 'weekly' | 'monthly' | 'quarterly' | 'halfyearly' | 'yearly';
export type CentreBucket =
  | 'all'
  | 'once'
  | 'daily'
  | 'weekly'
  | 'biweekly'
  | 'monthly'
  | 'quarterly'
  | 'halfyearly'
  | 'yearly';

export const GLOBAL_BUCKETS: { key: GlobalBucket; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'once', label: 'One-time' },
  { key: 'daily', label: 'Daily' },
  { key: 'weekly', label: 'Weekly' },
  { key: 'monthly', label: 'Monthly' },
  { key: 'quarterly', label: 'Quarterly' },
  { key: 'halfyearly', label: 'Half-Yearly' },
  { key: 'yearly', label: 'Yearly' },
];

export const CENTRE_BUCKETS: { key: CentreBucket; label: string }[] = [
  { key: 'all', label: 'All' },
  { key: 'once', label: 'One-time' },
  { key: 'daily', label: 'Daily' },
  { key: 'weekly', label: 'Weekly' },
  { key: 'biweekly', label: 'Every 2 Weeks' },
  { key: 'monthly', label: 'Monthly' },
  { key: 'quarterly', label: 'Quarterly' },
  { key: 'halfyearly', label: 'Half-Yearly' },
  { key: 'yearly', label: 'Yearly' },
];

type FreqSource = Pick<TaskTemplate, 'freqN' | 'freqUnit'> | Pick<TemplateEnrich, 'freqN' | 'freqUnit'>;

// Mirrors freqLabel's own 3/6-month special-casing (MT-8) — a 6-month task
// used to collapse into the same "quarterly" bucket as a 3-month one, with no
// Half-Yearly tab to file it under at all.
const monthBucket = (freqN: number): 'monthly' | 'quarterly' | 'halfyearly' => {
  if (freqN < 3) return 'monthly';
  if (freqN === 6) return 'halfyearly';
  return 'quarterly';
};

export const globalBucket = (t: FreqSource): GlobalBucket => {
  if (t.freqUnit === 'once') return 'once';
  if (t.freqUnit === 'day') return 'daily';
  if (t.freqUnit === 'week') return 'weekly';
  if (t.freqUnit === 'year') return 'yearly';
  return monthBucket(t.freqN); // month
};

export const centreBucket = (t: FreqSource): CentreBucket => {
  if (t.freqUnit === 'once') return 'once';
  if (t.freqUnit === 'day') return 'daily';
  if (t.freqUnit === 'week') return t.freqN === 2 ? 'biweekly' : 'weekly';
  if (t.freqUnit === 'year') return 'yearly';
  return monthBucket(t.freqN); // month
};

/* ── Shared Tailwind class fragments ── */

export const inputCls =
  'w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-[13px] text-gray-700 outline-none transition focus:border-[#21295A] focus:bg-white focus:ring-2 focus:ring-[#21295A]/10';

export const labelCls = 'mb-1 block text-[11px] font-semibold uppercase tracking-wider text-gray-500';

export const scheduleStatusMeta: Record<string, { label: string; pill: string }> = {
  pending: { label: 'Pending', pill: 'bg-gray-100 text-gray-600' },
  done: { label: 'Done', pill: 'bg-emerald-100 text-emerald-700' },
  overdue: { label: 'Overdue', pill: 'bg-red-100 text-red-700' },
  cleared: { label: 'Missed · cleared', pill: 'bg-gray-100 text-gray-500' },
};

/* ── Dates ── */

export const toISODate = (d: Date): string => {
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
};

export const addDaysISO = (iso: string, n: number): string => {
  const d = new Date(`${iso}T00:00:00`);
  d.setDate(d.getDate() + n);
  return toISODate(d);
};

export const fmtShortDate = (d: string | null | undefined): string =>
  d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '—';

export const fmtDayDate = (d: string): string =>
  new Date(`${d}T00:00:00`).toLocaleDateString('en-US', { weekday: 'short', month: 'short', day: 'numeric' });

/** Initials for the "done by" chip on a card. */
export const initialsOf = (name: string | null | undefined): string =>
  (name || '')
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map(w => w[0]?.toUpperCase())
    .join('');

/** Weekly / every-2-weeks tasks can run as an "any day" window. */
export const canAnyDay = (freqN: number, freqUnit: FreqUnit): boolean =>
  freqUnit === 'week' && (freqN === 1 || freqN === 2);

/** Today's date (YYYY-MM-DD) in the centre's time zone; falls back to the browser's. */
export const todayInTz = (tz?: string | null): string => {
  try {
    if (tz) return new Intl.DateTimeFormat('en-CA', { timeZone: tz }).format(new Date());
  } catch {
    // bad zone name — fall through
  }
  return toISODate(new Date());
};

/**
 * Who may edit/archive a task: global users edit everything; a centre manager only edits the
 * tasks their own centre created (`centres` is exactly [their centre]). The server enforces the same.
 */
export const canEditTemplate = (t: Pick<TaskTemplate, 'centres'>, facilityCode?: string): boolean => {
  if (isGlobalScope()) return true;
  return (
    Array.isArray(t.centres) &&
    t.centres.length === 1 &&
    Boolean(facilityCode) &&
    t.centres[0].toUpperCase() === (facilityCode ?? '').toUpperCase()
  );
};
