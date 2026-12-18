import { useCallback, useEffect, useMemo, useState } from 'react';

import { toast } from 'react-hot-toast';
import { useDispatch, useSelector } from 'react-redux';

import FilterBar, { FilterBarField } from '../../components/FilterBar';
import DataTable from '../../components/Table/DataTable';
import { ColumnDef, TableColumn } from '../../components/Table/types';
import { useScopedFacilityCode } from '../../hooks/useScopedFacilityCode';
import { fetchNamedPermissions, getNamedPermission } from '../../rbac/namedPermissions';
import {
  addLeadNote,
  addWaitlistNote,
  createLead,
  deleteLead,
  deleteLeadNote,
  deleteWaitlistEntry,
  deleteWaitlistNote,
  getCentreLeads,
  getCentreWaitlist,
  updateLeadStatus,
  updateWaitlistStatus,
} from '../../store/centres/api';
import { AdminNote, ContactStatus, LeadEntry, StatusHistoryEntry, WaitlistEntry } from '../../store/centres/types';
import { getMemberships } from '../../store/memberships/api';
import { AppDispatch, RootState } from '../../store/store';
import { avatarColor, initials } from '../../utils/avatar';
import { billingCycleLabel } from '../../utils/billingCycle';
import { formatDate } from '../../utils/dateUtils';
import { EMAIL_RE } from '../../utils/validation';

import ImportWaitlistModal from './components/ImportWaitlistModal';
import MemberDetailDrawer, {
  DetailField,
  formatFollowUpDate,
  isFollowUpDue,
  isFollowUpOverdue,
  LEAD_STATUS_META,
  LEAD_STATUS_ORDER,
  STATUS_META,
  STATUS_ORDER,
  StatusMeta,
} from './components/MemberDetailDrawer';

const PAGE_SIZE = 20;

// A handful of raw funnel actions read too literally once merely title-cased
// (e.g. "checkout_session_created" → "Checkout Session Created" — accurate,
// but an admin has to already know what a "checkout session" is). These get
// a friendlier, plain-language override instead; anything else still falls
// through to the generic title-casing below.
const ACTION_LABEL_OVERRIDES: Record<string, string> = {
  checkout_session_created: 'Checkout Started, Not Paid',
  checkout_session_creation_attempted: 'Checkout Started, Not Paid',
  manual_lead_created: 'Added Manually',
  tour_lead_created: 'Tour Visitor',
};

// "payment_receipt_captured" → "Payment Receipt Captured"
const titleCase = (raw: string): string =>
  ACTION_LABEL_OVERRIDES[raw] ??
  raw
    .replace(/[_-]+/g, ' ')
    .trim()
    .replace(/\b\w/g, c => c.toUpperCase());

// "3 Nov 2024" — falls back to a muted dash when the date is missing/invalid.
const readableDate = (value?: string): string =>
  value ? formatDate(value, { day: 'numeric', month: 'short', year: 'numeric' }, 'en-GB') : '—';

type RecencyOrder = 'newest' | 'oldest';

// A missing/invalid date sorts as if it were the oldest possible entry, rather
// than throwing it to a random spot — Array.sort is stable, so ties (including
// two missing dates) keep their original relative order.
const sortByRecency = <T,>(rows: T[], order: RecencyOrder, dateOf: (row: T) => string | undefined): T[] =>
  [...rows].sort((a, b) => {
    const at = new Date(dateOf(a) || 0).getTime() || 0;
    const bt = new Date(dateOf(b) || 0).getTime() || 0;
    return order === 'newest' ? bt - at : at - bt;
  });

// Older docs predate the `status` field — treat a missing status as 'not_contacted'.
// Enquiries pass LEAD_STATUS_META (+ followUpDate); the waitlist keeps its own labels.
const StatusBadge: React.FC<{ status?: ContactStatus; metaMap?: StatusMeta; followUpDate?: string | null }> = ({
  status,
  metaMap = STATUS_META,
  followUpDate,
}) => {
  const key = status || 'not_contacted';
  const meta = metaMap[key];
  const overdue = key === 'call_back_later' && !!followUpDate && isFollowUpOverdue(followUpDate);
  return (
    <span className="flex flex-col items-start gap-1.5">
      <span className={`rounded-full border px-2.5 py-0.5 text-[11px] font-semibold ${meta.className}`}>
        {meta.label}
      </span>
      {key === 'call_back_later' && followUpDate && (
        <span
          className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium ${
            overdue ? 'bg-red-50 text-red-600' : 'bg-gray-100 text-gray-600'
          }`}
        >
          <svg fill="none" height={11} stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" width={11}>
            <rect height="18" rx="2" width="18" x="3" y="4" />
            <path d="M16 2v4M8 2v4M3 10h18" />
          </svg>
          {overdue ? 'Overdue · ' : ''}
          {formatFollowUpDate(followUpDate)}
        </span>
      )}
    </span>
  );
};

// Prefixes the country code (e.g. "+1"), when the signup/import captured one.
const waitlistPhoneOf = (e: WaitlistEntry): string => {
  if (!e.phoneNo) return '—';
  const cc = (e.countryCode || '').trim();
  if (!cc) return e.phoneNo;
  return `${cc.startsWith('+') ? cc : `+${cc}`} ${e.phoneNo}`;
};

// Funnel-derived leads carry the plan under `subscription_code`; manually-added
// leads (the "+ Add Lead" form) carry it under `planInterest` instead.
const leadPlanOf = (e: LeadEntry): string => (e.details?.subscription_code || e.details?.planInterest || '').toString();

// Manually-added leads have a `name`; funnel-derived leads don't, so fall back to email.
const leadDisplayNameOf = (e: LeadEntry): string => e.details?.name || e.details?.email || 'Unknown';

// PLAN filter is client-side (the waitlist endpoint takes no plan param).
// Fallback only, for the instant before the real catalogue below has loaded
// (or if that fetch fails) — the real "Plan interest" options come from
// Membership Plans' own global templates (see AddLeadModal), not this list,
// so a newly created plan appears here with no code change needed.
const CUSTOM_PLAN = '__custom__';

const FALLBACK_PLAN_FILTERS: { label: string; value: string }[] = [
  { label: 'Premium', value: 'premium' },
  { label: 'Standard', value: 'standard' },
  { label: 'Off Peak', value: 'offpeak' },
  { label: 'Family', value: 'family' },
  { label: 'Night Owl', value: 'nightowl' },
];

// Known/legacy raw subscriptionSrc spellings → one canonical filter bucket +
// label each (collapses alternate spellings of the same real-world type, e.g.
// every 'launchwaitlist' entry is actually a pre-launch signup — confirmed
// against real data). Marketing keeps launching new campaigns/events with new
// raw source values (see e.g. a "qrcampaign" doc's `source` field) that can't
// be hardcoded ahead of time, so any raw value NOT listed here becomes its own
// bucket automatically (see typeKeyOf/typeMetaFor below) — new types just show
// up, title-cased, no code change needed. See [[project-waitlist-registrationsource]].
const LEGACY_TYPE_BUCKET: Record<string, string> = {
  foundation: 'foundation',
  launchwaitlist: 'prelaunch',
  prelaunch: 'prelaunch',
  prelaunchwaitlist: 'prelaunch',
  postlaunch: 'postlaunch',
  postlaunchwaitlist: 'postlaunch',
  event: 'event',
  eventwaitlist: 'event',
};

const TYPE_BUCKET_META: Record<string, { label: string; className: string }> = {
  foundation: { label: 'Foundation', className: 'bg-amber-100 text-amber-700' },
  prelaunch: { label: 'Pre Launch', className: 'bg-blue-100 text-blue-700' },
  postlaunch: { label: 'Post Launch', className: 'bg-gray-100 text-gray-600' },
  event: { label: 'Event', className: 'bg-violet-100 text-violet-700' },
};

// Legacy QR-campaign codes whose raw registrationSource value doesn't read as a
// name on its own (e.g. "nycaug28" doesn't obviously mean "Aug 28"). Any NEWER
// registrationSource (e.g. one typed into "Import from Excel" → Event Name) is
// handled generically below — "Event - {name}" derived straight from the value,
// no per-campaign code change needed. Only add here if a future QR code's raw
// value needs a friendlier override than its own text.
const CAMPAIGN_TYPE_OVERRIDES: Record<string, { label: string; className: string }> = {
  nycaug28: { label: 'Event - Aug 28', className: 'bg-violet-100 text-violet-700' },
};

// Filter bucket for an entry's raw subscriptionSrc — a known legacy spelling's
// bucket, or (for anything new) the raw value itself, so it filters correctly
// even before anyone's added a label for it. A registrationSource (a specific
// named event/campaign occurrence) always takes priority over the generic
// subscriptionSrc-derived bucket — see typeMetaFor for how it's displayed.
const typeKeyOf = (entry: WaitlistEntry): string => {
  const regSrc = (entry.registrationSource || '').trim();
  if (regSrc) {
    const key = regSrc.toLowerCase();
    return CAMPAIGN_TYPE_OVERRIDES[key] ? key : `event:${regSrc}`;
  }
  const src = (entry.subscriptionSrc || '').toLowerCase();
  if (!src) return 'other';
  return LEGACY_TYPE_BUCKET[src] ?? src;
};

// Display label + badge colour for a bucket key. An "event:{name}" bucket (see
// typeKeyOf) renders as "Event - {name}" directly from the admin-entered name —
// no code change needed per campaign. Any other unknown bucket falls back to a
// title-cased label with a neutral badge.
const typeMetaFor = (bucket: string): { label: string; className: string } => {
  if (CAMPAIGN_TYPE_OVERRIDES[bucket]) return CAMPAIGN_TYPE_OVERRIDES[bucket];
  if (bucket.startsWith('event:')) {
    return { label: `Event - ${bucket.slice('event:'.length)}`, className: 'bg-violet-100 text-violet-700' };
  }
  return TYPE_BUCKET_META[bucket] || { label: titleCase(bucket), className: 'bg-gray-100 text-gray-600' };
};

const mapColumns = (cols: ColumnDef[]): TableColumn[] =>
  cols.map(col => ({
    id: col.field,
    label: col.headerName,
    minWidth: col.minWidth,
    width: col.width,
    sortable: col.sortable !== false,
    renderCell: col.renderCell
      ? (value, row, index) => col.renderCell?.({ value, row, index })
      : col.valueGetter
        ? (value, row, index) => col.valueGetter?.({ value, row, index }) || ''
        : undefined,
  }));

const Chip: React.FC<{ active: boolean; onClick: () => void; children: React.ReactNode }> = ({
  active,
  onClick,
  children,
}) => (
  <button
    className={`inline-flex cursor-pointer select-none items-center gap-1 whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium transition-all ${
      active
        ? 'border-[#9096be] bg-[#ecedf4] text-[#21295a]'
        : 'border-gray-200 bg-white text-gray-500 hover:bg-gray-50'
    }`}
    type="button"
    onClick={onClick}
  >
    {children}
  </button>
);

const ErrorState: React.FC<{ message: string; onRetry: () => void }> = ({ message, onRetry }) => (
  <div className="rounded-xl border border-red-100 bg-red-50 px-6 py-12 text-center">
    <p className="text-[13px] font-semibold text-red-600">{message}</p>
    <button
      className="mt-3 rounded-lg bg-[#21295A] px-4 py-2 text-[12px] font-semibold text-white transition hover:bg-[#2d3570]"
      type="button"
      onClick={onRetry}
    >
      Retry
    </button>
  </div>
);

// ── Export preview / download (real .xlsx, via the same SheetJS build used for import) ──
// `xlsx` is heavy, so it's loaded on demand (only when the user actually exports)
// rather than shipped in the page's bundle.
const downloadXlsx = async (filename: string, sheetName: string, headers: string[], rows: string[][]) => {
  try {
    const XLSX = await import('xlsx');
    const worksheet = XLSX.utils.aoa_to_sheet([headers, ...rows]);
    const workbook = XLSX.utils.book_new();
    // Excel sheet names are capped at 31 chars.
    XLSX.utils.book_append_sheet(workbook, worksheet, sheetName.slice(0, 31));
    XLSX.writeFile(workbook, filename);
  } catch {
    toast.error('Could not generate the Excel file. Please try again.');
  }
};

// "Event - Aug 28" → "event-aug-28", for a readable filename suffix.
const slugify = (text: string): string =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/(^-|-$)/g, '');

interface ExportSourceOption {
  label: string;
  value: string;
}

// Both Waitlist and Enquiries entries carry the same `status` field/type, so the
// Status filter is common to both tabs (unlike Source, which is Waitlist-only).
const STATUS_EXPORT_OPTIONS: ExportSourceOption[] = [
  { label: 'All Statuses', value: 'all' },
  ...STATUS_ORDER.map(s => ({ label: STATUS_META[s].label, value: s })),
];

const LEAD_STATUS_EXPORT_OPTIONS: ExportSourceOption[] = [
  { label: 'All Statuses', value: 'all' },
  ...LEAD_STATUS_ORDER.map(s => ({ label: LEAD_STATUS_META[s].label, value: s })),
];

interface ExportData {
  title: string;
  /** Base filename, no extension — the modal appends a filter-derived suffix + ".xlsx". */
  filename: string;
  headers: string[];
  entries: (WaitlistEntry | LeadEntry)[];
  toRow: (entry: WaitlistEntry | LeadEntry) => string[];
  // Present for Waitlist only — Enquiries has no subscriptionSrc/registrationSource,
  // so it gets a Range/Status control but no Source dropdown.
  sourceOptions?: ExportSourceOption[];
  sourceKeyOf?: (entry: WaitlistEntry | LeadEntry) => string;
  /** Status dropdown options — defaults to the waitlist's; Enquiries pass their own. */
  statusOptions?: ExportSourceOption[];
}

type ExportRange = 'all' | 'first100' | 'custom';

const ExportPreviewModal: React.FC<{ data: ExportData; onClose: () => void }> = ({ data, onClose }) => {
  const statusOptions = data.statusOptions ?? STATUS_EXPORT_OPTIONS;
  const [source, setSource] = useState('all');
  const [status, setStatus] = useState('all');
  const [range, setRange] = useState<ExportRange>('all');
  const [customCount, setCustomCount] = useState(100);

  // Source narrows first (independent of whatever Type filter/search is active on the
  // table itself — this modal is a self-contained view of the full loaded dataset).
  const sourceFiltered = useMemo(() => {
    if (!data.sourceOptions || !data.sourceKeyOf || source === 'all') return data.entries;
    return data.entries.filter(e => data.sourceKeyOf?.(e) === source);
  }, [data, source]);

  const statusFiltered = useMemo(() => {
    if (status === 'all') return sourceFiltered;
    return sourceFiltered.filter(e => (e.status || 'not_contacted') === status);
  }, [sourceFiltered, status]);

  const maxCustomCount = Math.max(1, statusFiltered.length);
  const rangedEntries = useMemo(() => {
    if (range === 'all') return statusFiltered;
    const count = range === 'first100' ? 100 : Math.min(Math.max(1, customCount), maxCustomCount);
    return statusFiltered.slice(0, count);
  }, [statusFiltered, range, customCount, maxCustomCount]);

  const rows = useMemo(() => rangedEntries.map(data.toRow), [rangedEntries, data]);

  const filename = useMemo(() => {
    const parts: string[] = [];
    if (data.sourceOptions && source !== 'all') {
      const label = data.sourceOptions.find(o => o.value === source)?.label || source;
      parts.push(slugify(label));
    }
    if (status !== 'all') parts.push(slugify(statusOptions.find(o => o.value === status)?.label || status));
    if (range === 'first100') parts.push('first100');
    if (range === 'custom') parts.push(`first${Math.min(Math.max(1, customCount), maxCustomCount)}`);
    return `${data.filename}${parts.length ? `-${parts.join('-')}` : ''}.xlsx`;
  }, [data, source, status, statusOptions, range, customCount, maxCustomCount]);

  const preview = rows.slice(0, 50);
  const truncated = rows.length > preview.length;
  return (
    <div
      aria-modal="true"
      className="fixed inset-0 z-[600] flex items-center justify-center bg-black/40 p-4"
      role="dialog"
    >
      <div className="flex max-h-[88vh] w-full max-w-[760px] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-gray-100 px-6 py-4">
          <div>
            <h2 className="text-[16px] font-bold text-[#21295A]">Export Preview — {data.title}</h2>
            <p className="mt-0.5 text-[12px] text-gray-400">
              {rows.length} row{rows.length === 1 ? '' : 's'} selected. Review below, then download.
            </p>
          </div>
          <button
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-50"
            type="button"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div className="flex flex-wrap gap-4 border-b border-gray-100 px-6 py-4">
          <div className="min-w-[220px] flex-1">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-gray-400">Export Range</p>
            <div className="flex flex-col gap-2">
              <label className="flex items-center gap-2 text-[13px] text-gray-700">
                <input checked={range === 'all'} name="export-range" type="radio" onChange={() => setRange('all')} />
                All records — {statusFiltered.length}
              </label>
              <label className="flex items-center gap-2 text-[13px] text-gray-700">
                <input
                  checked={range === 'first100'}
                  disabled={statusFiltered.length <= 100}
                  name="export-range"
                  type="radio"
                  onChange={() => setRange('first100')}
                />
                First 100 records
              </label>
              <label className="flex items-center gap-2 text-[13px] text-gray-700">
                <input
                  checked={range === 'custom'}
                  name="export-range"
                  type="radio"
                  onChange={() => setRange('custom')}
                />
                Custom Range
                {range === 'custom' && (
                  <>
                    <span className="text-gray-400">— first</span>
                    <input
                      className="w-16 rounded-md border border-gray-200 px-2 py-0.5 text-[12px]"
                      max={maxCustomCount}
                      min={1}
                      type="number"
                      value={customCount}
                      onChange={e => setCustomCount(Number(e.target.value) || 1)}
                    />
                    <span className="text-gray-400">of {statusFiltered.length}</span>
                  </>
                )}
              </label>
            </div>
          </div>
          {data.sourceOptions && (
            <div className="min-w-[160px] flex-1">
              <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-gray-400">Source</p>
              <select
                className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px] text-gray-700"
                value={source}
                onChange={e => setSource(e.target.value)}
              >
                {data.sourceOptions.map(o => (
                  <option key={o.value} value={o.value}>
                    {o.label}
                  </option>
                ))}
              </select>
            </div>
          )}
          <div className="min-w-[160px] flex-1">
            <p className="mb-2 text-[11px] font-semibold uppercase tracking-wider text-gray-400">Status</p>
            <select
              className="w-full rounded-lg border border-gray-200 px-3 py-2 text-[13px] text-gray-700"
              value={status}
              onChange={e => setStatus(e.target.value)}
            >
              {statusOptions.map(o => (
                <option key={o.value} value={o.value}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="flex-1 overflow-auto px-6 py-4">
          {rows.length === 0 ? (
            <p className="py-10 text-center text-[13px] text-gray-400">Nothing to export.</p>
          ) : (
            <table className="w-full border-collapse text-left text-[12px]">
              <thead>
                <tr className="border-b border-gray-200">
                  {data.headers.map(h => (
                    <th key={h} className="whitespace-nowrap px-2 py-1.5 font-semibold text-gray-500">
                      {h}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {preview.map((r, i) => (
                  <tr key={i} className="border-b border-gray-50">
                    {r.map((cell, j) => (
                      <td key={j} className="whitespace-nowrap px-2 py-1.5 text-gray-700">
                        {cell || '—'}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          )}
          {truncated && (
            <p className="mt-3 text-[11px] text-gray-400">
              Showing first {preview.length} of {rows.length} rows — all selected rows are included in the download.
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 border-t border-gray-100 px-6 py-4">
          <button
            className="rounded-lg border border-gray-200 px-4 py-2 text-[12px] font-semibold text-gray-600 transition hover:bg-gray-50"
            type="button"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            className="flex items-center gap-1.5 rounded-lg bg-[#21295A] px-4 py-2 text-[12px] font-semibold text-white shadow-sm transition hover:bg-[#2d3570] disabled:opacity-50"
            disabled={rows.length === 0}
            type="button"
            onClick={() => void downloadXlsx(filename, data.title, data.headers, rows)}
          >
            <svg fill="none" height={13} stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24" width={13}>
              <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
              <polyline points="7 10 12 15 17 10" />
              <line x1="12" x2="12" y1="15" y2="3" />
            </svg>
            Download Excel
          </button>
        </div>
      </div>
    </div>
  );
};

/** `initial` lets a caller outside this page (e.g. the Tours "View" detail
 * panel — NS-6/NS-7: still a manual, deliberate click, just pre-filled so
 * staff don't retype a visitor's details) seed the form with known contact info. */
export const AddLeadModal: React.FC<{
  facilityCode: string;
  onClose: () => void;
  onAdded: () => void;
  initial?: { name?: string; email?: string; phone?: string };
  /** 'tour' when opened from the Tour List transfer — tags the enquiry "Tour Visitor". */
  source?: 'tour';
}> = ({ facilityCode, onClose, onAdded, initial, source }) => {
  const dispatch = useDispatch<AppDispatch>();
  const [name, setName] = useState(initial?.name ?? '');
  const [email, setEmail] = useState(initial?.email ?? '');
  const [phone, setPhone] = useState(initial?.phone ?? '');
  const [plan, setPlan] = useState('all');
  // A lead can be interested in a plan that doesn't exist in the catalogue
  // yet (a prospective corporate/custom deal, or simply a name the admin
  // heard from the person and wants noted down) — "Other" reveals a free-text
  // field instead of forcing a pick from this centre's existing plans.
  const [customPlan, setCustomPlan] = useState('');
  const [saving, setSaving] = useState(false);
  // This centre's own offered plans (same source its Plans & Pricing page
  // reads) -- instead of a hardcoded list that goes stale the moment a new
  // plan is created (see FALLBACK_PLAN_FILTERS above), and instead of the
  // global cross-network catalogue (getMemberships with no facilityCode),
  // which pulls in every plan template on the network -- including ones
  // that only exist at other centres, or test/dev templates -- rather than
  // just the plans a lead at THIS centre could actually sign up for.
  const membershipPlans = useSelector((s: RootState) => s.memberships.plans);
  useEffect(() => {
    dispatch(getMemberships(facilityCode));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [facilityCode]);
  const planOptions: { label: string; value: string }[] =
    membershipPlans.length > 0 ? membershipPlans.map(p => ({ label: p.name, value: p.code })) : FALLBACK_PLAN_FILTERS;
  const [tried, setTried] = useState(false);
  // Email is optional, but the backend rejects a lead with neither email nor phone.
  const emailFormatValid = !email.trim() || EMAIL_RE.test(email.trim());
  const nameValid = Boolean(name.trim());
  const contactValid = Boolean(email.trim()) || Boolean(phone.trim());

  const handleSubmit = async () => {
    setTried(true);
    if (!emailFormatValid || !nameValid || !contactValid) return;
    setSaving(true);
    try {
      await dispatch(
        createLead({
          facilityCode,
          name: name.trim(),
          email: email.trim() || undefined,
          phone: phone.trim() || undefined,
          subscriptionCode: plan === 'all' ? undefined : plan === CUSTOM_PLAN ? customPlan.trim() || undefined : plan,
          source,
        })
      ).unwrap();
      toast.success('Enquiry added');
      onAdded();
      onClose();
    } catch (e) {
      toast.error(typeof e === 'string' ? e : 'Could not add the enquiry');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      aria-modal="true"
      className="fixed inset-0 z-[600] flex items-center justify-center bg-black/40 p-4"
      role="dialog"
    >
      <div className="flex max-h-[88vh] w-full max-w-[440px] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-gray-100 px-6 py-4">
          <div>
            <h2 className="text-[16px] font-bold text-[#21295A]">Add Enquiry</h2>
          </div>
          <button
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-50"
            type="button"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          <div>
            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-gray-400">
              Name <span style={{ color: '#d42b2b', fontSize: '14px', fontWeight: 700 }}>*</span>
            </span>
            <input
              className={`w-full rounded-lg border bg-gray-50 px-3 py-2 text-[13px] text-gray-700 outline-none transition focus:bg-white ${
                tried && !nameValid ? 'border-red-400 ring-1 ring-red-300' : 'border-gray-200 focus:border-[#21295A]'
              }`}
              placeholder="e.g. Jordan Smith"
              type="text"
              value={name}
              onChange={e => setName(e.target.value)}
            />
            {tried && !nameValid && <p className="mt-1 text-[11px] text-red-500">Name is required.</p>}
          </div>
          <div>
            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-gray-400">Email</span>
            <input
              className={`w-full rounded-lg border bg-gray-50 px-3 py-2 text-[13px] text-gray-700 outline-none transition focus:bg-white ${
                tried && !emailFormatValid
                  ? 'border-red-400 ring-1 ring-red-300'
                  : 'border-gray-200 focus:border-[#21295A]'
              }`}
              placeholder="jordan@example.com"
              type="email"
              value={email}
              onChange={e => setEmail(e.target.value)}
            />
            {tried && !emailFormatValid && (
              <p className="mt-1 text-[11px] text-red-500">Enter a valid email address.</p>
            )}
          </div>
          <div>
            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-gray-400">Phone</span>
            <input
              className={`w-full rounded-lg border bg-gray-50 px-3 py-2 text-[13px] text-gray-700 outline-none transition focus:bg-white ${
                tried && !contactValid ? 'border-red-400 ring-1 ring-red-300' : 'border-gray-200 focus:border-[#21295A]'
              }`}
              placeholder="+1 555 000 0000"
              type="tel"
              value={phone}
              onChange={e => setPhone(e.target.value)}
            />
            {tried && !contactValid && (
              <p className="mt-1 text-[11px] text-red-500">Provide at least an email or a phone number.</p>
            )}
          </div>
          <div>
            <span className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-gray-400">
              Plan Interest
            </span>
            <select
              className="w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-[13px] text-gray-700 outline-none transition focus:border-[#21295A] focus:bg-white"
              value={plan}
              onChange={e => setPlan(e.target.value)}
            >
              <option value="all">No preference</option>
              {planOptions.map(f => (
                <option key={f.value} value={f.value}>
                  {f.label}
                </option>
              ))}
              <option value={CUSTOM_PLAN}>Other (type your own)</option>
            </select>
            {plan === CUSTOM_PLAN && (
              <input
                className="mt-2 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-[13px] text-gray-700 outline-none transition focus:border-[#21295A] focus:bg-white"
                placeholder="e.g. Corporate team plan"
                type="text"
                value={customPlan}
                onChange={e => setCustomPlan(e.target.value)}
              />
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-gray-100 px-6 py-4">
          <button
            className="rounded-lg border border-gray-200 px-4 py-2 text-[12px] font-semibold text-gray-600 transition hover:bg-gray-50 disabled:opacity-50"
            disabled={saving}
            type="button"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            className="rounded-lg bg-[#21295A] px-5 py-2 text-[12px] font-semibold text-white shadow-sm transition hover:bg-[#2d3570] disabled:opacity-50"
            disabled={saving}
            type="button"
            onClick={handleSubmit}
          >
            {saving ? 'Adding…' : 'Add Enquiry'}
          </button>
        </div>
      </div>
    </div>
  );
};

const WaitlistLeads = () => {
  const dispatch = useDispatch<AppDispatch>();
  const facilityCode = useScopedFacilityCode();
  const { waitlist, waitlistLoading, waitlistError, leads, leadsLoading, leadsError } = useSelector(
    (state: RootState) => state.centres
  );

  const [tab, setTab] = useState<'waitlist' | 'leads'>('waitlist');
  const [typeFilter, setTypeFilter] = useState('all');
  const [waitlistSearch, setWaitlistSearch] = useState('');
  // Newest-first by default so a fresh page load surfaces who just signed up —
  // Position numbers are unaffected either way (see waitlistColumns' Position cell).
  const [waitlistSort, setWaitlistSort] = useState<RecencyOrder>('newest');
  // 'follow_up_due' = call-back-later entries whose date is today or earlier.
  const [waitlistStatusFilter, setWaitlistStatusFilter] = useState<'all' | 'follow_up_due' | ContactStatus>('all');
  // The Waitlist tab always loads the FULL dataset (see fetchAllWaitlist) — both
  // to let the Type filter search everything, not just one page, and to build
  // its filter chips/labels dynamically from whatever types actually exist.
  // Pagination over that full set is therefore client-side, tracked here so the
  // "Position" column can still show a correct absolute number on later pages.
  const [waitlistUiPage, setWaitlistUiPage] = useState(0);
  const [waitlistUiRowsPerPage, setWaitlistUiRowsPerPage] = useState(PAGE_SIZE);
  // The Enquiries (Leads) tab also loads the FULL dataset (see fetchAllLeads) so
  // the search box below can match against every entry, not just one page —
  // same reasoning and pagination approach as the Waitlist tab above.
  const [leadsSearch, setLeadsSearch] = useState('');
  const [leadsSort, setLeadsSort] = useState<RecencyOrder>('newest');
  // 'follow_up_due' = call-back-later enquiries whose date is today or earlier.
  const [leadsStatusFilter, setLeadsStatusFilter] = useState<'all' | 'follow_up_due' | ContactStatus>('all');
  const [leadsUiPage, setLeadsUiPage] = useState(0);
  const [leadsUiRowsPerPage, setLeadsUiRowsPerPage] = useState(PAGE_SIZE);
  const [showExport, setShowExport] = useState(false);
  const [showAddLead, setShowAddLead] = useState(false);
  // Converted people (paying members) are hidden from the working lists; this opens a
  // converted-only view of the tab instead. One flag per tab.
  const [waitlistConvertedView, setWaitlistConvertedView] = useState(false);
  const [leadsConvertedView, setLeadsConvertedView] = useState(false);
  const [showImport, setShowImport] = useState(false);
  // Restricted to specific superadmin logins, not the whole role — see
  // rbac/namedPermissions.ts / backend shared/access_permissions.py. False (hidden)
  // until resolved, so the button never flashes visible then disappears.
  const [canDeleteWaitlist, setCanDeleteWaitlist] = useState(false);

  useEffect(() => {
    fetchNamedPermissions(['canDeleteWaitlist']).then(() =>
      setCanDeleteWaitlist(getNamedPermission('canDeleteWaitlist'))
    );
  }, []);
  const [viewEntry, setViewEntry] = useState<{
    type: 'waitlist' | 'lead';
    id: string;
    title: string;
    name: string;
    email?: string;
    status: ContactStatus;
    statusHistory: StatusHistoryEntry[];
    /** Enquiries only — YYYY-MM-DD while status is 'call_back_later'. */
    followUpDate?: string | null;
    fields: DetailField[];
    notes: AdminNote[];
    /** Only manually-added leads ("+ Add Enquiry") are deletable — funnel-derived ones aren't. */
    isManualLead: boolean;
  } | null>(null);
  // Tracks which row's inline Delete button (in the table, next to View) is
  // in flight — disables just that row's button, distinct from the drawer's
  // own delete (handleDeleteEntry/deletingEntry inside MemberDetailDrawer).
  const [deletingWaitlistId, setDeletingWaitlistId] = useState<string | null>(null);

  const handleDeleteWaitlistRow = async (entry: WaitlistEntry) => {
    if (!facilityCode || !entry.id || deletingWaitlistId) return;
    if (!window.confirm(`Delete ${entry.name || entry.email || 'this entry'}? This can't be undone.`)) return;
    setDeletingWaitlistId(entry.id);
    try {
      await dispatch(deleteWaitlistEntry({ facilityCode, waitlistId: entry.id })).unwrap();
      toast.success('Removed from waitlist');
    } catch (error) {
      const message = error instanceof Error ? error.message : typeof error === 'string' ? error : undefined;
      toast.error(message || 'Failed to delete');
    } finally {
      setDeletingWaitlistId(null);
    }
  };

  // Working lists exclude converted entries (status 'converted', set automatically by the
  // hourly conversion job or manually in the drawer); the Converted button shows those.
  const activeWaitlist = useMemo(() => waitlist.filter(e => e.status !== 'converted'), [waitlist]);
  const convertedWaitlist = useMemo(() => waitlist.filter(e => e.status === 'converted'), [waitlist]);
  const activeLeads = useMemo(() => leads.filter(l => l.status !== 'converted'), [leads]);
  const convertedLeads = useMemo(() => leads.filter(l => l.status === 'converted'), [leads]);

  // Queue position among people still waiting (converted people have left the queue, so the
  // numbers stay consecutive). Undefined for a converted entry. Always derived from the
  // original load order — never from the row's index in the sorted/paginated table, so it
  // stays correct whatever Newest/Oldest sort is active.
  const waitlistPositionOf = useCallback(
    (entry: WaitlistEntry): number | undefined => {
      if (entry.position !== null && entry.position !== undefined) return entry.position;
      const idx = activeWaitlist.indexOf(entry);
      return idx === -1 ? undefined : idx + 1;
    },
    [activeWaitlist]
  );

  const openWaitlistEntry = (entry: WaitlistEntry) => {
    const typeLabel = entry.subscriptionSrc ? typeMetaFor(typeKeyOf(entry)).label : '—';
    const pos = waitlistPositionOf(entry);
    setViewEntry({
      type: 'waitlist',
      id: entry.id || '',
      title: 'Waitlist Member',
      name: entry.name || entry.email || 'Unknown',
      email: entry.email,
      status: entry.status || 'not_contacted',
      statusHistory: entry.statusHistory || [],
      followUpDate: entry.followUpDate ?? null,
      fields: [
        { label: 'Waitlist Type', value: typeLabel },
        { label: 'Email', value: entry.email || '—' },
        { label: 'Phone', value: waitlistPhoneOf(entry) },
        { label: 'Date Added', value: readableDate(entry.createdAt) },
        { label: 'Position', value: pos ? `#${pos}` : '—' },
      ],
      notes: entry.notes || [],
      isManualLead: false,
    });
  };

  const openLeadEntry = (entry: LeadEntry) => {
    const plan = leadPlanOf(entry);
    const cycle = entry.details?.billing_cycle ?? '';
    setViewEntry({
      type: 'lead',
      id: entry.id || '',
      title: 'Enquiry',
      name: leadDisplayNameOf(entry),
      // Only show a separate email line when the name isn't already the email
      // (funnel-derived leads have no name, so name already IS the email).
      email: entry.details?.name ? entry.details?.email : undefined,
      status: entry.status || 'not_contacted',
      statusHistory: entry.statusHistory || [],
      followUpDate: entry.followUpDate ?? null,
      fields: [
        { label: 'Source', value: entry.action ? titleCase(entry.action) : '—' },
        { label: 'Requested Plan', value: plan ? titleCase(plan) : '—' },
        { label: 'Phone', value: entry.details?.phoneNo || '—' },
        { label: 'Billing Cycle', value: cycle ? titleCase(billingCycleLabel(cycle)) : '—' },
        { label: 'Date', value: readableDate(entry.timestamp || entry.createdAt) },
      ],
      notes: entry.notes || [],
      // A Tour Visitor is still a manually-created doc, so it stays deletable too.
      isManualLead: entry.action === 'manual_lead_created' || entry.action === 'tour_lead_created',
    });
  };

  const handleAddNote = async (text: string) => {
    if (!viewEntry || !facilityCode) return;
    if (viewEntry.type === 'waitlist') {
      const updated = await dispatch(addWaitlistNote({ facilityCode, waitlistId: viewEntry.id, text })).unwrap();
      setViewEntry(prev => (prev ? { ...prev, notes: updated.notes || [] } : prev));
    } else {
      const updated = await dispatch(addLeadNote({ facilityCode, leadId: viewEntry.id, text })).unwrap();
      setViewEntry(prev => (prev ? { ...prev, notes: updated.notes || [] } : prev));
    }
    toast.success('Note saved');
  };

  const handleDeleteNote = async (noteId: string) => {
    if (!viewEntry || !facilityCode) return;
    if (viewEntry.type === 'waitlist') {
      const updated = await dispatch(deleteWaitlistNote({ facilityCode, waitlistId: viewEntry.id, noteId })).unwrap();
      setViewEntry(prev => (prev ? { ...prev, notes: updated.notes || [] } : prev));
    } else {
      const updated = await dispatch(deleteLeadNote({ facilityCode, leadId: viewEntry.id, noteId })).unwrap();
      setViewEntry(prev => (prev ? { ...prev, notes: updated.notes || [] } : prev));
    }
  };

  const handleDeleteEntry = async () => {
    if (!viewEntry || !facilityCode) return;
    if (viewEntry.type === 'waitlist') {
      // Soft delete — the entry stops appearing here, but the document stays in Cosmos.
      await dispatch(deleteWaitlistEntry({ facilityCode, waitlistId: viewEntry.id })).unwrap();
      toast.success('Removed from waitlist');
    } else {
      await dispatch(deleteLead({ facilityCode, leadId: viewEntry.id })).unwrap();
      toast.success('Enquiry deleted');
    }
    setViewEntry(null);
  };

  const handleStatusChange = async (status: ContactStatus, followUpDate?: string) => {
    if (!viewEntry || !facilityCode) return;
    if (viewEntry.type === 'waitlist') {
      const updated = await dispatch(
        updateWaitlistStatus({ facilityCode, waitlistId: viewEntry.id, status, followUpDate })
      ).unwrap();
      setViewEntry(prev =>
        prev
          ? {
              ...prev,
              status: updated.status || status,
              statusHistory: updated.statusHistory || prev.statusHistory,
              followUpDate: updated.followUpDate ?? null,
            }
          : prev
      );
    } else {
      const updated = await dispatch(
        updateLeadStatus({ facilityCode, leadId: viewEntry.id, status, followUpDate })
      ).unwrap();
      setViewEntry(prev =>
        prev
          ? {
              ...prev,
              status: updated.status || status,
              statusHistory: updated.statusHistory || prev.statusHistory,
              followUpDate: updated.followUpDate ?? null,
            }
          : prev
      );
    }
    toast.success('Status updated');
  };

  // Fetches EVERY waitlist row (bypasses pagination) — the Waitlist tab always
  // loads the full set, both so the Type filter searches everything (not just
  // one page) and so its chips can be built from the real distinct types below.
  const fetchAllWaitlist = useCallback(() => {
    if (!facilityCode) return;
    dispatch(getCentreWaitlist({ facilityCode, page: 1, limit: PAGE_SIZE, all: true }));
  }, [dispatch, facilityCode]);

  // Fetches EVERY lead row (bypasses pagination) — the Enquiries tab always
  // loads the full set, so the search box below can match every entry, not
  // just the current page (mirrors fetchAllWaitlist above).
  const fetchAllLeads = useCallback(() => {
    if (!facilityCode) return;
    dispatch(getCentreLeads({ facilityCode, page: 1, limit: PAGE_SIZE, all: true }));
  }, [dispatch, facilityCode]);

  // Initial load + tab switch: always fetch the active tab fresh, filters already reset.
  useEffect(() => {
    if (tab === 'waitlist') fetchAllWaitlist();
    else fetchAllLeads();
  }, [tab, fetchAllWaitlist, fetchAllLeads]);

  const switchTab = (next: 'waitlist' | 'leads') => {
    if (next === tab) return;
    setTypeFilter('all');
    setWaitlistSearch('');
    setLeadsSearch('');
    setTab(next);
  };

  const onTypeChange = (value: string) => {
    setTypeFilter(value);
    setWaitlistUiPage(0);
  };

  // Every distinct type actually present in the loaded waitlist, built fresh
  // each time it changes — so a brand new campaign source shows up as its own
  // chip automatically (see typeKeyOf/typeMetaFor above), with no code change.
  const typeFilterOptions = useMemo(() => {
    const seen = new Map<string, string>();
    waitlist.forEach(e => {
      if (!e.subscriptionSrc) return;
      const bucket = typeKeyOf(e);
      if (!seen.has(bucket)) seen.set(bucket, typeMetaFor(bucket).label);
    });
    const dynamic = Array.from(seen, ([value, label]) => ({ value, label })).sort((a, b) =>
      a.label.localeCompare(b.label)
    );
    return [{ label: 'All Types', value: 'all' }, ...dynamic];
  }, [waitlist]);

  // Applied client-side over the full loaded dataset (see fetchAllWaitlist) —
  // Type chip, then a partial match on name/email/phone/status, then the
  // Newest/Oldest sort. This only reorders what's displayed — Position always
  // reflects each entry's true queue position (see waitlistPositionOf).
  // Starts from the active (non-converted) entries, or the converted ones in the Converted view.
  const waitlistRows = useMemo(() => {
    const base = waitlistConvertedView ? convertedWaitlist : activeWaitlist;
    let rows = typeFilter === 'all' ? base : base.filter(e => typeKeyOf(e) === typeFilter);
    // The status dropdown doesn't exist in the Converted view, so it never applies there.
    if (waitlistConvertedView || waitlistStatusFilter === 'all') {
      // no status filter
    } else if (waitlistStatusFilter === 'follow_up_due') {
      rows = rows.filter(e => e.status === 'call_back_later' && !!e.followUpDate && isFollowUpDue(e.followUpDate));
    } else {
      rows = rows.filter(e => (e.status || 'not_contacted') === waitlistStatusFilter);
    }
    const q = waitlistSearch.trim().toLowerCase();
    if (q) {
      rows = rows.filter(e => {
        const name = (e.name || '').toLowerCase();
        const email = (e.email || '').toLowerCase();
        const phone = (e.phoneNo || '').toLowerCase();
        const statusLabel = STATUS_META[e.status || 'not_contacted'].label.toLowerCase();
        return name.includes(q) || email.includes(q) || phone.includes(q) || statusLabel.includes(q);
      });
    }
    return sortByRecency(rows, waitlistSort, e => e.createdAt);
  }, [
    activeWaitlist,
    convertedWaitlist,
    waitlistConvertedView,
    waitlistStatusFilter,
    typeFilter,
    waitlistSearch,
    waitlistSort,
  ]);

  // Reset to page 1 whenever the filtered set changes size, so switching
  // filters (or a fresh import) never leaves the table on an out-of-range page.
  useEffect(() => {
    setWaitlistUiPage(0);
  }, [waitlistRows.length]);

  // Applied client-side over the full loaded dataset (see fetchAllLeads) —
  // matches a partial name, email, phone number, plan or contact status, same idiom as waitlistRows.
  const leadsRows = useMemo(() => {
    const q = leadsSearch.trim().toLowerCase();
    let rows = leadsConvertedView ? convertedLeads : activeLeads;
    // The status dropdown doesn't exist in the Converted view, so it never applies there.
    if (leadsConvertedView || leadsStatusFilter === 'all') {
      // no status filter
    } else if (leadsStatusFilter === 'follow_up_due') {
      rows = rows.filter(l => l.status === 'call_back_later' && !!l.followUpDate && isFollowUpDue(l.followUpDate));
    } else {
      rows = rows.filter(l => (l.status || 'not_contacted') === leadsStatusFilter);
    }
    if (q) {
      rows = rows.filter(l => {
        const name = leadDisplayNameOf(l).toLowerCase();
        const email = (l.details?.email || '').toLowerCase();
        const phone = (l.details?.phoneNo || '').toLowerCase();
        const plan = leadPlanOf(l).toLowerCase();
        const statusLabel = LEAD_STATUS_META[l.status || 'not_contacted'].label.toLowerCase();
        return (
          name.includes(q) || email.includes(q) || phone.includes(q) || plan.includes(q) || statusLabel.includes(q)
        );
      });
    }
    return sortByRecency(rows, leadsSort, l => l.timestamp || l.createdAt);
  }, [activeLeads, convertedLeads, leadsConvertedView, leadsSearch, leadsSort, leadsStatusFilter]);

  // Reset to page 1 whenever the filtered set changes size, so a new search
  // (or a fresh add) never leaves the table on an out-of-range page.
  useEffect(() => {
    setLeadsUiPage(0);
  }, [leadsRows.length]);

  // Export payload for the active tab — the full loaded dataset (not waitlistRows/leadsRows,
  // which reflect the table's on-screen Type filter/search). The export modal has its own
  // Range + Source controls, deliberately independent of whatever's currently on screen.
  const exportData: ExportData = useMemo(() => {
    if (tab === 'waitlist') {
      return {
        title: 'Waitlist',
        filename: `waitlist-${facilityCode || 'centre'}`,
        headers: ['Name', 'Email', 'Phone', 'Waitlist Type', 'Status', 'Follow-up Date', 'Date Added', 'Position'],
        entries: waitlist,
        toRow: entry => {
          const e = entry as WaitlistEntry;
          const typeLabel = e.subscriptionSrc ? typeMetaFor(typeKeyOf(e)).label : '';
          const pos = waitlistPositionOf(e); // blank for converted people (they've left the queue)
          return [
            e.name || '',
            e.email || '',
            e.phoneNo ? waitlistPhoneOf(e) : '',
            typeLabel,
            STATUS_META[e.status || 'not_contacted'].label,
            e.status === 'call_back_later' && e.followUpDate ? formatFollowUpDate(e.followUpDate) : '',
            readableDate(e.createdAt),
            pos ? `#${pos}` : '',
          ];
        },
        sourceOptions: typeFilterOptions.map(o => (o.value === 'all' ? { ...o, label: 'All Sources' } : o)),
        sourceKeyOf: entry => typeKeyOf(entry as WaitlistEntry),
      };
    }
    return {
      title: 'Enquiries',
      filename: `enquiries-${facilityCode || 'centre'}`,
      headers: ['Name', 'Email', 'Phone', 'Source', 'Plan', 'Billing', 'Status', 'Follow-up Date', 'Date'],
      statusOptions: LEAD_STATUS_EXPORT_OPTIONS,
      entries: leads,
      toRow: entry => {
        const l = entry as LeadEntry;
        const plan = leadPlanOf(l);
        const cycle = l.details?.billing_cycle ?? '';
        return [
          l.details?.name || '',
          l.details?.email || '',
          l.details?.phoneNo || '',
          l.action ? titleCase(l.action) : '',
          plan ? titleCase(plan) : '',
          cycle ? titleCase(billingCycleLabel(cycle)) : '',
          LEAD_STATUS_META[l.status || 'not_contacted'].label,
          l.status === 'call_back_later' && l.followUpDate ? formatFollowUpDate(l.followUpDate) : '',
          readableDate(l.timestamp || l.createdAt),
        ];
      },
    };
  }, [tab, waitlist, leads, facilityCode, typeFilterOptions, waitlistPositionOf]);

  const waitlistColumns: ColumnDef[] = [
    {
      field: 'member',
      headerName: 'Member',
      flex: 1.5,
      minWidth: 220,
      sortable: false,
      renderCell: ({ row }) => {
        const name = (row as WaitlistEntry).name || (row as WaitlistEntry).email || 'Unknown';
        return (
          <div className="flex items-center gap-3">
            <span
              className="inline-flex h-[30px] w-[30px] flex-shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
              style={{ background: avatarColor(name) }}
            >
              {initials(name)}
            </span>
            <div>
              <p className="text-[13px] font-semibold text-[#21295A]">{name}</p>
              <p className="text-[11px] text-gray-400">{(row as WaitlistEntry).email || ''}</p>
            </div>
          </div>
        );
      },
    },
    {
      field: 'phoneNo',
      headerName: 'Phone',
      flex: 1,
      minWidth: 120,
      sortable: false,
      renderCell: ({ row }) => (
        <span className="text-[13px] text-gray-700">{waitlistPhoneOf(row as WaitlistEntry)}</span>
      ),
    },
    {
      field: 'createdAt',
      headerName: 'Date Added',
      flex: 1,
      minWidth: 120,
      sortable: false,
      renderCell: ({ row }) => (
        <span className="text-[13px] text-gray-500">{readableDate((row as WaitlistEntry).createdAt)}</span>
      ),
    },
    {
      field: 'subscriptionSrc',
      headerName: 'Waitlist Type',
      flex: 1,
      minWidth: 130,
      sortable: false,
      renderCell: ({ row }) => {
        const entry = row as WaitlistEntry;
        if (!entry.subscriptionSrc) return <span className="text-[13px] text-gray-400">—</span>;
        const meta = typeMetaFor(typeKeyOf(entry));
        return (
          <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${meta.className}`}>{meta.label}</span>
        );
      },
    },
    {
      field: 'status',
      headerName: 'Status',
      flex: 1,
      minWidth: 130,
      sortable: false,
      renderCell: ({ row }) => (
        <StatusBadge followUpDate={(row as WaitlistEntry).followUpDate} status={(row as WaitlistEntry).status} />
      ),
    },
    {
      field: 'position',
      headerName: 'Position',
      flex: 0.7,
      minWidth: 90,
      sortable: false,
      renderCell: ({ row }) => {
        const entry = row as WaitlistEntry;
        // Queue position among people still waiting — independent of the Newest/Oldest
        // sort or pagination applied to the table. Converted people have none.
        const pos = waitlistPositionOf(entry);
        return <span className="text-[13px] font-bold text-[#21295A]">{pos ? `#${pos}` : '—'}</span>;
      },
    },
    {
      field: 'actions',
      headerName: '',
      flex: 1,
      minWidth: 130,
      sortable: false,
      renderCell: ({ row }) => {
        const entry = row as WaitlistEntry;
        return (
          <div className="flex items-center gap-2">
            <button
              className="rounded-lg border border-[#21295A]/20 bg-[#21295A]/5 px-3 py-1.5 text-[12px] font-semibold text-[#21295A] transition-all hover:bg-[#21295A] hover:text-white"
              type="button"
              onClick={() => openWaitlistEntry(entry)}
            >
              View
            </button>
            {canDeleteWaitlist && (
              <button
                aria-label="Delete"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 text-red-500 transition hover:bg-red-50 disabled:opacity-50"
                disabled={deletingWaitlistId === entry.id}
                title="Delete from waitlist"
                type="button"
                onClick={() => handleDeleteWaitlistRow(entry)}
              >
                <svg fill="none" height={14} stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" width={14}>
                  <polyline points="3 6 5 6 21 6" />
                  <path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" />
                </svg>
              </button>
            )}
          </div>
        );
      },
    },
  ];

  const leadsColumns: ColumnDef[] = [
    {
      field: 'member',
      headerName: 'Member',
      flex: 1.4,
      minWidth: 220,
      sortable: false,
      renderCell: ({ row }) => {
        const entry = row as LeadEntry;
        const name = leadDisplayNameOf(entry);
        const email = entry.details?.email;
        return (
          <div className="flex items-center gap-3">
            <span
              className="inline-flex h-[30px] w-[30px] flex-shrink-0 items-center justify-center rounded-full text-[11px] font-bold text-white"
              style={{ background: avatarColor(name) }}
            >
              {initials(name)}
            </span>
            <div>
              <p className="text-[13px] font-semibold text-[#21295A]">{name}</p>
              {email && email !== name && <p className="text-[11px] text-gray-400">{email}</p>}
            </div>
          </div>
        );
      },
    },
    {
      field: 'action',
      headerName: 'Source',
      flex: 1.3,
      minWidth: 200,
      sortable: false,
      renderCell: ({ row }) => {
        const { action } = row as LeadEntry;
        return <span className="text-[13px] text-gray-700">{action ? titleCase(action) : '—'}</span>;
      },
    },
    {
      field: 'plan',
      headerName: 'Plan',
      flex: 0.9,
      minWidth: 120,
      sortable: false,
      renderCell: ({ row }) => {
        const plan = leadPlanOf(row as LeadEntry);
        return <span className="text-[13px] text-gray-700">{plan ? titleCase(plan) : '—'}</span>;
      },
    },
    {
      field: 'billing',
      headerName: 'Billing',
      flex: 0.9,
      minWidth: 120,
      sortable: false,
      renderCell: ({ row }) => {
        const cycle = (row as LeadEntry).details?.billing_cycle;
        return (
          <span className="rounded-md bg-gray-100 px-2 py-0.5 text-[12px] font-medium text-gray-600">
            {cycle ? titleCase(billingCycleLabel(cycle)) : '—'}
          </span>
        );
      },
    },
    {
      field: 'date',
      headerName: 'Date',
      flex: 1,
      minWidth: 120,
      sortable: false,
      renderCell: ({ row }) => {
        const lead = row as LeadEntry;
        return <span className="text-[13px] text-gray-500">{readableDate(lead.timestamp || lead.createdAt)}</span>;
      },
    },
    {
      field: 'status',
      headerName: 'Status',
      flex: 1,
      minWidth: 130,
      sortable: false,
      renderCell: ({ row }) => (
        <StatusBadge
          followUpDate={(row as LeadEntry).followUpDate}
          metaMap={LEAD_STATUS_META}
          status={(row as LeadEntry).status}
        />
      ),
    },
    {
      field: 'actions',
      headerName: '',
      flex: 0.6,
      minWidth: 80,
      sortable: false,
      renderCell: ({ row }) => (
        <button
          className="rounded-lg border border-[#21295A]/20 bg-[#21295A]/5 px-3 py-1.5 text-[12px] font-semibold text-[#21295A] transition-all hover:bg-[#21295A] hover:text-white"
          type="button"
          onClick={() => openLeadEntry(row as LeadEntry)}
        >
          View
        </button>
      ),
    },
  ];

  const convertedView = tab === 'waitlist' ? waitlistConvertedView : leadsConvertedView;
  const toggleConvertedView = () =>
    tab === 'waitlist' ? setWaitlistConvertedView(v => !v) : setLeadsConvertedView(v => !v);

  return (
    <div className="w-full">
      {/* ── Page Header ─────────────────────────────────────── */}
      <div className="mb-5 flex items-start justify-between gap-3 border-b border-gray-100 pb-4">
        <div>
          <h1 className="text-[18px] font-bold tracking-tight text-[#21295A]">Leads</h1>
        </div>
        <div className="flex flex-col items-end gap-2">
          <div className="flex items-center gap-2">
            {tab === 'leads' && (
              <button
                className="flex items-center gap-1.5 rounded-lg border border-[#21295A]/20 bg-white px-4 py-2 text-[12px] font-semibold text-[#21295A] shadow-sm transition hover:bg-[#21295A]/5"
                type="button"
                onClick={() => setShowAddLead(true)}
              >
                Add Enquiry
              </button>
            )}
            {tab === 'waitlist' && (
              <button
                className="flex items-center gap-1.5 rounded-lg border border-[#21295A]/20 bg-white px-4 py-2 text-[12px] font-semibold text-[#21295A] shadow-sm transition hover:bg-[#21295A]/5"
                type="button"
                onClick={() => setShowImport(true)}
              >
                <svg fill="none" height={13} stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24" width={13}>
                  <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
                  <polyline points="17 8 12 3 7 8" />
                  <line x1="12" x2="12" y1="3" y2="15" />
                </svg>
                Import from Excel
              </button>
            )}
            <button
              className="flex items-center gap-1.5 rounded-lg bg-[#21295A] px-4 py-2 text-[12px] font-semibold text-white shadow-sm transition hover:bg-[#2d3570] disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-[#21295A]"
              disabled={exportData.entries.length === 0}
              title={exportData.entries.length === 0 ? 'Nothing to export' : undefined}
              type="button"
              onClick={() => setShowExport(true)}
            >
              <svg fill="none" height={13} stroke="currentColor" strokeWidth={2.5} viewBox="0 0 24 24" width={13}>
                <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" />
                <polyline points="7 10 12 15 17 10" />
                <line x1="12" x2="12" y1="15" y2="3" />
              </svg>
              Export
            </button>
          </div>
          {/* Converted people are hidden from the lists above; this toggles a converted-only view. */}
          <button
            aria-pressed={convertedView}
            // Same navy as Export; a ring marks it as "on" while the converted list is showing.
            className={`rounded-lg bg-[#21295A] px-4 py-2 text-[12px] font-semibold text-white shadow-sm transition hover:bg-[#2d3570] ${
              convertedView ? 'ring-2 ring-[#21295A]/40 ring-offset-2' : ''
            }`}
            title={convertedView ? 'Back to the main list' : 'Show converted members'}
            type="button"
            onClick={toggleConvertedView}
          >
            Converted
          </button>
        </div>
      </div>

      {/* ── Tab switch ──────────────────────────────────────── */}
      <div className="mb-4 flex w-fit gap-0.5 rounded-[10px] bg-gray-100 p-[3px]">
        {(['waitlist', 'leads'] as const).map(t => (
          <button
            key={t}
            className={`rounded-lg px-[18px] py-1.5 text-[13px] transition-all ${
              tab === t
                ? 'bg-[#21295A] font-semibold text-white'
                : 'bg-transparent font-medium text-gray-500 hover:text-gray-700'
            }`}
            type="button"
            onClick={() => switchTab(t)}
          >
            {t === 'waitlist' ? 'Waitlist' : 'Enquiries'}
          </button>
        ))}
      </div>

      {tab === 'waitlist' ? (
        <>
          {/* ── Filter Bar ──────────────────────────────────── */}
          <FilterBar
            fields={
              [
                {
                  kind: 'search',
                  key: 'waitlist-search',
                  label: 'Search',
                  placeholder: 'Search by name, phone, email or status…',
                  value: waitlistSearch,
                  onChange: setWaitlistSearch,
                },
                // Everyone in the Converted view has the same status, so no dropdown there.
                ...(waitlistConvertedView
                  ? []
                  : [
                      {
                        kind: 'select',
                        key: 'waitlist-status',
                        label: 'Status',
                        value: waitlistStatusFilter,
                        onChange: (v: string) => setWaitlistStatusFilter(v as typeof waitlistStatusFilter),
                        options: [
                          { value: 'all', label: 'All Statuses' },
                          ...STATUS_ORDER.filter(s => s !== 'converted').map(s => ({
                            value: s,
                            label: STATUS_META[s].label,
                          })),
                          { value: 'follow_up_due', label: 'Follow-up due' },
                        ],
                      },
                    ]),
              ] as FilterBarField[]
            }
            /* Type/Sort are pill selectors, not dropdowns — kept as-is rather than
               forced into the select grid — and every filter here is a client-side
               useMemo over already-loaded data, so there's no fetch for an Apply
               click to gate; Reset still clears everything back to default. */
            onReset={() => {
              setTypeFilter('all');
              setWaitlistSearch('');
              setWaitlistSort('newest');
              setWaitlistStatusFilter('all');
              setWaitlistConvertedView(false);
            }}
          >
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">Type</span>
                {typeFilterOptions.map(f => (
                  <Chip key={f.value} active={typeFilter === f.value} onClick={() => onTypeChange(f.value)}>
                    {f.label}
                  </Chip>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">Sort</span>
                <Chip active={waitlistSort === 'newest'} onClick={() => setWaitlistSort('newest')}>
                  Newest first
                </Chip>
                <Chip active={waitlistSort === 'oldest'} onClick={() => setWaitlistSort('oldest')}>
                  Oldest first
                </Chip>
              </div>
            </div>
          </FilterBar>

          <div className="mb-2 flex justify-end">
            <span className="text-[11px] text-gray-400">
              {waitlistRows.length} of {(waitlistConvertedView ? convertedWaitlist : activeWaitlist).length}{' '}
              {waitlistConvertedView ? 'converted' : 'entries'}
            </span>
          </div>

          {waitlistError ? (
            <ErrorState message={waitlistError} onRetry={fetchAllWaitlist} />
          ) : (
            <div className="overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm">
              <DataTable
                columns={mapColumns(waitlistColumns)}
                data={waitlistRows}
                emptyState={{
                  subtitle: waitlistConvertedView
                    ? 'People move here automatically once they become paying members'
                    : 'Try adjusting your filters',
                  title: waitlistConvertedView ? 'No converted members yet' : 'No waitlist entries for this centre',
                }}
                getRowId={row => row.id || `${row.email ?? ''}-${row.position ?? ''}`}
                loading={waitlistLoading}
                page={waitlistUiPage}
                rowsPerPage={waitlistUiRowsPerPage}
                onPageChange={setWaitlistUiPage}
                onRowsPerPageChange={rowsPerPage => {
                  setWaitlistUiRowsPerPage(rowsPerPage);
                  setWaitlistUiPage(0);
                }}
              />
            </div>
          )}
        </>
      ) : (
        <>
          {/* ── Filter Bar ──────────────────────────────────── */}
          <FilterBar
            fields={
              [
                {
                  kind: 'search',
                  key: 'leads-search',
                  label: 'Search',
                  placeholder: 'Search by name, phone, email, plan or status…',
                  value: leadsSearch,
                  onChange: setLeadsSearch,
                },
                // Everyone in the Converted view has the same status, so no dropdown there.
                ...(leadsConvertedView
                  ? []
                  : [
                      {
                        kind: 'select',
                        key: 'leads-status',
                        label: 'Status',
                        value: leadsStatusFilter,
                        onChange: (v: string) => setLeadsStatusFilter(v as typeof leadsStatusFilter),
                        options: [
                          { value: 'all', label: 'All Statuses' },
                          ...LEAD_STATUS_ORDER.filter(s => s !== 'converted').map(s => ({
                            value: s,
                            label: LEAD_STATUS_META[s].label,
                          })),
                          { value: 'follow_up_due', label: 'Follow-up due' },
                        ],
                      },
                    ]),
              ] as FilterBarField[]
            }
            onReset={() => {
              setLeadsSearch('');
              setLeadsSort('newest');
              setLeadsStatusFilter('all');
              setLeadsConvertedView(false);
            }}
          >
            <div className="mb-3 flex flex-wrap items-center justify-end gap-2">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-gray-400">Sort</span>
              <Chip active={leadsSort === 'newest'} onClick={() => setLeadsSort('newest')}>
                Newest first
              </Chip>
              <Chip active={leadsSort === 'oldest'} onClick={() => setLeadsSort('oldest')}>
                Oldest first
              </Chip>
            </div>
          </FilterBar>

          <div className="mb-2 flex justify-end">
            <span className="text-[11px] text-gray-400">
              {leadsRows.length} of {(leadsConvertedView ? convertedLeads : activeLeads).length}{' '}
              {leadsConvertedView ? 'converted' : 'entries'}
            </span>
          </div>

          {leadsError ? (
            <ErrorState message={leadsError} onRetry={fetchAllLeads} />
          ) : (
            <div className="overflow-hidden rounded-xl border border-gray-100 bg-white shadow-sm">
              <DataTable
                columns={mapColumns(leadsColumns)}
                data={leadsRows}
                emptyState={{
                  subtitle: leadsSearch
                    ? 'Try a different name, phone or email'
                    : leadsConvertedView
                      ? 'People move here automatically once they become paying members'
                      : 'Enquiries appear here once prospects tour the centre',
                  title: leadsSearch
                    ? 'No matching enquiries'
                    : leadsConvertedView
                      ? 'No converted members yet'
                      : 'No enquiries for this centre',
                }}
                getRowId={row => row.id || row.details?.email || `${row.action ?? ''}-${row.timestamp ?? ''}`}
                loading={leadsLoading}
                page={leadsUiPage}
                rowsPerPage={leadsUiRowsPerPage}
                onPageChange={setLeadsUiPage}
                onRowsPerPageChange={rowsPerPage => {
                  setLeadsUiRowsPerPage(rowsPerPage);
                  setLeadsUiPage(0);
                }}
              />
            </div>
          )}
        </>
      )}

      {showExport && <ExportPreviewModal data={exportData} onClose={() => setShowExport(false)} />}
      {showAddLead && facilityCode && (
        <AddLeadModal facilityCode={facilityCode} onAdded={fetchAllLeads} onClose={() => setShowAddLead(false)} />
      )}
      {showImport && facilityCode && (
        <ImportWaitlistModal
          facilityCode={facilityCode}
          onClose={() => setShowImport(false)}
          onImported={fetchAllWaitlist}
        />
      )}
      {viewEntry && (
        <MemberDetailDrawer
          email={viewEntry.email}
          fields={viewEntry.fields}
          followUpDate={viewEntry.followUpDate}
          name={viewEntry.name}
          notes={viewEntry.notes}
          status={viewEntry.status}
          statusHistory={viewEntry.statusHistory}
          statusMeta={viewEntry.type === 'lead' ? LEAD_STATUS_META : STATUS_META}
          statusOrder={viewEntry.type === 'lead' ? LEAD_STATUS_ORDER : STATUS_ORDER}
          title={viewEntry.title}
          onAddNote={handleAddNote}
          onClose={() => setViewEntry(null)}
          onDeleteEntry={
            // Waitlist deletes are restricted to specific superadmin logins (see
            // canDeleteWaitlist above) — manual-lead deletes are unaffected, same as before.
            viewEntry.type === 'waitlist'
              ? canDeleteWaitlist
                ? handleDeleteEntry
                : undefined
              : viewEntry.isManualLead
                ? handleDeleteEntry
                : undefined
          }
          onDeleteNote={handleDeleteNote}
          onStatusChange={handleStatusChange}
        />
      )}
    </div>
  );
};

export default WaitlistLeads;
