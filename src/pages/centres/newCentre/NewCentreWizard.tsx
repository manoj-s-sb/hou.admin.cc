import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { toast } from 'react-hot-toast';
import { useDispatch, useSelector } from 'react-redux';

import NumberInput from '../../../components/NumberInput';
import PhoneCodeSearchSelect from '../../../components/PhoneCodeSearchSelect';
import endpoints from '../../../constants/endpoints';
import api from '../../../services';
import { createCentre, updateCentre } from '../../../store/centres/api';
import { getFxRates, getMemberships } from '../../../store/memberships/api';
import { AppDispatch, RootState } from '../../../store/store';
import { EMAIL_RE } from '../../../utils/validation';
import { CURRENCIES } from '../../membership/constants';
import {
  COUNTRIES,
  COUNTRY_DIAL_CODES,
  COUNTRY_ISO_CODES,
  DAYS,
  dynamicPlanCountryChips,
  FACILITY_OPTIONS,
  labelForTag,
  isValidPhoneLength,
  isValidPostcode,
  SLOT_DURATIONS,
  TIMEZONES,
  timezonesForCountry,
  WIZARD_STEPS,
  type PlanMeta,
} from '../constants';

import AdditionalFacilitiesStep from './AdditionalFacilitiesStep';
import AllocationBar from './AllocationBar';
import { buildCreatePayload, centreCurrency } from './buildCreatePayload';
import { bundleToWizardState } from './bundleToWizardState';
import { downloadCentrePdf } from './centrePdf';
import { defaultPlanRow, toPlanCatalogue } from './liveCatalogue';

import type { CentreApiStatus, CentreBundle, WizardPlanRow, WizardState } from '../../../store/centres/types';

// Toggle a country chip: picking 'all' clears specifics; picking a specific clears 'all'.
const toggleCountry = (current: string[], code: string): string[] => {
  if (code === 'all') return ['all'];
  const next = current.filter(c => c !== 'all');
  const out = next.includes(code) ? next.filter(c => c !== code) : [...next, code];
  return out.length ? out : ['all'];
};

const initialState = (): WizardState => ({
  wizardId: null,
  name: '',
  shortCode: '',
  status: 'draft',
  addressLine1: '',
  addressLine2: '',
  city: '',
  state: '',
  postcode: '',
  country: '',
  timezone: '',
  phone: '',
  email: '',
  is24x7: false,
  operatingHours: DAYS.map((_, day) => ({
    day,
    openTime: day >= 5 ? '08:00' : '06:00',
    closeTime: day >= 5 ? '20:00' : '23:00',
    isOpen: true,
  })),
  overallCapacity: '',
  foundationPool: '',
  freeSlots: '',
  battingLanes: 4,
  multipurposeLanes: 1,
  facilities: ['Batting Lanes', 'Hybrid Lanes'],
  slotDurationMinutes: 45,
  advanceBookingWindowDays: 7,
  additionalFacilities: [],
  // Seeded once the live global-plan catalogue loads — see the merge effect below.
  plans: [],
  firstGuestFee: null,
  additionalGuestDiscountPct: null,
  extraSessionCost: null,
  keyDates: {},
  rulesAndTerms: '',
  rulesReviewed: false,
  rulesReviewedAt: '',
  rulesReviewedBy: '',
});

// Auto-generate short code: first 3 letters of city + 001 (e.g. DAL001).
const genShortCode = (city: string): string => {
  const letters = city.replace(/[^a-zA-Z]/g, '').toUpperCase();
  if (!letters) return '';
  return `${letters.substring(0, 3)}001`;
};

// ── Draft autosave (new-centre flow only; editing an existing centre never
// touches this — it has its own persisted record) ──
const DRAFT_KEY = 'newCentreWizardDraft';

const loadDraft = (): WizardState | null => {
  try {
    const raw = localStorage.getItem(DRAFT_KEY);
    // Merge over defaults so a draft saved before Rules / Terms existed still loads.
    return raw ? { ...initialState(), ...(JSON.parse(raw) as WizardState) } : null;
  } catch {
    return null; // corrupt/old-shape draft — fall back to a blank wizard rather than crash
  }
};

const saveDraft = (state: WizardState) => {
  try {
    localStorage.setItem(DRAFT_KEY, JSON.stringify(state));
  } catch {
    // localStorage unavailable/full — autosave is best-effort only
  }
};

const clearDraft = () => {
  try {
    localStorage.removeItem(DRAFT_KEY);
  } catch {
    // ignore
  }
};

// ── Postcode → City/State/Country lookup (zippopotam.us, free & keyless) ──
interface ZippopotamPlace {
  'place name'?: string;
  state?: string;
  'state abbreviation'?: string;
}
interface ZippopotamResponse {
  places?: ZippopotamPlace[];
}

// Our original 7 markets — the blind-guess fallback below is capped to just
// these rather than all ~250 world countries now in COUNTRY_ISO_CODES, since
// sequentially querying every country in the world against a free, unauthed
// API when nothing's been picked yet would be impractically slow.
const PRIMARY_MARKET_CODES = ['AU', 'US', 'UK', 'UAE', 'IN', 'NZ', 'ZA'];

// Tries the already-selected country first (fast path + avoids surprising a
// deliberate choice), then our original markets as a fallback — there's no
// country-less reverse lookup on this API, so this is how we can still fill
// Country from just a postcode when nothing's picked yet.
const lookupPostcode = async (postcode: string, preferredCountryCode: string) => {
  const entries = Object.entries(COUNTRY_ISO_CODES);
  const fallbackCodes = new Set(PRIMARY_MARKET_CODES);
  const ordered = preferredCountryCode
    ? [
        ...entries.filter(([c]) => c === preferredCountryCode),
        ...entries.filter(([c]) => c !== preferredCountryCode && fallbackCodes.has(c)),
      ]
    : entries.filter(([c]) => fallbackCodes.has(c));
  for (const [code, iso] of ordered) {
    try {
      const res = await fetch(`https://api.zippopotam.us/${iso}/${encodeURIComponent(postcode)}`);
      if (!res.ok) continue;
      const data = (await res.json()) as ZippopotamResponse;
      const place = data.places?.[0];
      if (!place) continue;
      return {
        countryCode: code,
        city: place['place name'] ?? '',
        state: place['state abbreviation'] || place.state || '',
      };
    } catch {
      // network error / CORS for this one country — try the next
    }
  }
  return null;
};

// Dial code prefix already on a phone string (e.g. "+1" from "+1 555 000 0000").
const dialCodeOf = (phone: string): string => /^\+\d{1,3}/.exec(phone.trim())?.[0] ?? '';
const stripDialCode = (phone: string): string => phone.trim().replace(/^\+\d{1,3}\s*/, '');

const SHORT_CODE_RE = /^[A-Z0-9]{3,6}$/;
const toNum = (v: number | '') => (v === '' ? 0 : Number(v));

// "HH:mm" → minutes since 00:00. Returns NaN on bad input.
const minutesOf = (hhmm: string): number => {
  const m = /^(\d{2}):(\d{2})$/.exec(hhmm);
  if (!m) return NaN;
  return Number(m[1]) * 60 + Number(m[2]);
};

// ── Key Dates: local wall-clock (in the centre's own timezone) ↔ UTC ISO 8601 ──
// No timezone library in this codebase yet — done by hand via Intl.DateTimeFormat.
const tzPartsOf = (date: Date, timezone: string, withSeconds: boolean): Record<string, string> => {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: timezone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    ...(withSeconds ? { second: '2-digit' } : {}),
    hourCycle: 'h23',
  }).formatToParts(date);
  return Object.fromEntries(parts.filter(p => p.type !== 'literal').map(p => [p.type, p.value]));
};

// "YYYY-MM-DDTHH:mm" (as typed into a <input type="datetime-local">), interpreted as
// wall-clock time IN `timezone` → UTC ISO string. '' → undefined (not scheduled).
const localToUtcIso = (local: string, timezone: string): string | undefined => {
  if (!local) return undefined;
  const guessAsUtc = new Date(`${local}:00Z`);
  if (Number.isNaN(guessAsUtc.getTime()) || !timezone) return undefined;
  const p = tzPartsOf(guessAsUtc, timezone, true);
  const guessDisplayedAsUtc = Date.UTC(
    Number(p.year),
    Number(p.month) - 1,
    Number(p.day),
    Number(p.hour),
    Number(p.minute),
    Number(p.second)
  );
  // guessAsUtc is off from the true instant by exactly `timezone`'s offset at that
  // moment; that offset is (guessDisplayedAsUtc - guessAsUtc), so subtract it back out.
  return new Date(guessAsUtc.getTime() - (guessDisplayedAsUtc - guessAsUtc.getTime())).toISOString();
};

// UTC ISO string → "YYYY-MM-DDTHH:mm" for a <input type="datetime-local">, displayed
// in `timezone`. undefined/invalid → '' (not scheduled).
const utcIsoToLocal = (iso: string | undefined, timezone: string): string => {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime()) || !timezone) return '';
  const p = tzPartsOf(d, timezone, false);
  return `${p.year}-${p.month}-${p.day}T${p.hour}:${p.minute}`;
};

// Read-only display for the Review step — "Not scheduled" when unset.
const displayKeyDate = (iso: string | undefined, timezone: string): string => {
  if (!iso) return 'Not scheduled';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Not scheduled';
  return new Intl.DateTimeFormat('en-US', {
    timeZone: timezone || undefined,
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  }).format(d);
};

const STATUS_LABEL: Record<string, string> = {
  draft: 'Draft',
  staging: 'Staging',
  active: 'Active',
  suspended: 'Suspended',
};

// Clean read-only cell for the 24/7 operating-hours grid — plain text (no native
// time-picker chrome), matching the reference.
const readonlyTimeBox: React.CSSProperties = {
  width: '100%',
  padding: '5px 8px',
  border: '1px solid var(--border)',
  borderRadius: 6,
  fontSize: 12.5,
  color: 'var(--sub)',
  background: '#fff',
};

type SaveStatus = 'draft' | 'staging' | 'active' | 'suspended';

// Copy for each selectable "Set Centre Status on Save" radio. The `active`
// title flips to "Reactivate" when the centre is currently suspended.
const SAVE_STATUS_META: Record<SaveStatus, { title: string; desc: string }> = {
  draft: {
    title: 'Save as Draft',
    desc: 'Centre is saved but invisible to all users including centre staff. Complete setup before going live.',
  },
  staging: {
    title: 'Send to Staging',
    desc: 'Centre is saved and ready for internal review/verification before going live — still invisible to members.',
  },
  active: {
    title: 'Save & Activate',
    desc: 'Centre goes live immediately. Visible to centre staff and available for member sign-ups.',
  },
  suspended: {
    title: 'Suspend Centre',
    desc: 'Centre is taken offline — hidden from members and closed to new bookings. Existing data is preserved and it can be re-activated anytime.',
  },
};

// Which status radios to offer, given the wizard mode + the centre's current status:
//  • New / draft / staging centre → Draft, Staging, Active.
//  • Active / suspended           → Active, Suspend (toggle live ↔ offline).
const saveStatusOptions = (isEdit: boolean, current?: CentreApiStatus): SaveStatus[] => {
  if (isEdit && (current === 'active' || current === 'suspended')) return ['active', 'suspended'];
  return ['draft', 'staging', 'active'];
};

interface Props {
  onClose: () => void;
  onSaved: (activated: boolean) => void;
  /** When provided, the wizard opens in edit mode, pre-filled from this bundle. */
  initialBundle?: CentreBundle;
}

const NewCentreWizard: React.FC<Props> = ({ onClose, onSaved, initialBundle }) => {
  const dispatch = useDispatch<AppDispatch>();
  // Read-only: whatever centre list is already loaded in Redux (populated by the
  // Centre Management list page, which the admin came from) — deliberately NOT
  // re-dispatched here, since getCentres shares state.centres.facilities with that
  // list page's own pagination/filter/search and re-fetching here would clobber it.
  const existingCentres = useSelector((state: RootState) => state.centres.facilities);
  const availablePlanCountryChips = useMemo(() => dynamicPlanCountryChips(existingCentres), [existingCentres]);
  // Live global plan templates (Membership Plans page) — replaces the old hardcoded
  // PLAN_CATALOGUE so a plan created there is selectable here without a redeploy.
  useEffect(() => {
    dispatch(getMemberships());
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dispatch]);
  const membershipPlans = useSelector((state: RootState) => state.memberships.plans);
  const adminEmail = useSelector((state: RootState) => state.auth.user?.email) ?? '';
  const rulesCardRef = useRef<HTMLDivElement>(null);
  const catalogue: PlanMeta[] = useMemo(() => toPlanCatalogue(membershipPlans), [membershipPlans]);

  const isEdit = Boolean(initialBundle);
  // Edit mode jumps straight to Review (step 6) with all steps already unlocked.
  const [step, setStep] = useState(isEdit ? 6 : 1);
  const [maxStepReached, setMaxStepReached] = useState(isEdit ? 6 : 1);
  const [demo, setDemo] = useState('all');
  // Restored a saved draft from an earlier, not-yet-created session? (new-centre flow only)
  const restoredDraftRef = useRef(false);
  const [s, setS] = useState<WizardState>(() => {
    if (initialBundle) return bundleToWizardState(initialBundle);
    const draft = loadDraft();
    if (draft) {
      restoredDraftRef.current = true;
      return draft;
    }
    return initialState();
  });
  // ── Currency ──
  // Every price on this centre is in the currency of its country (INR for India…),
  // not always USD. A saved centre keeps the currency its prices were saved in.
  // The global plan templates stay USD reference prices — they're converted
  // below at the live FX rate (static fallback offline) as an editable starting point.
  const currencyCode = centreCurrency(s).toUpperCase();
  const currencySymbol = CURRENCIES.find(c => c.code === currencyCode)?.symbol ?? `${currencyCode} `;
  const [fxRates, setFxRates] = useState<Record<string, number> | null>(null);
  useEffect(() => {
    dispatch(getFxRates())
      .unwrap()
      .then(r => setFxRates(r.rates ?? null))
      .catch(() => setFxRates(null));
  }, [dispatch]);
  const convertUsd = (usd: number, code: string): number => {
    if (code === 'USD') return usd;
    const rate = fxRates?.[code] ?? CURRENCIES.find(c => c.code === code)?.rate ?? 1;
    return Math.round(usd * rate * 100) / 100;
  };

  const [saving, setSaving] = useState(false);
  const [showErrors, setShowErrors] = useState(false);
  const [postcodeLooking, setPostcodeLooking] = useState(false);
  // Live short-code uniqueness — previously only caught at Create, after the
  // admin had filled out every step. Checked against the server (not the list
  // page's own, paginated `state.centres.facilities`, which may not include
  // every centre) so this is accurate regardless of how many centres exist.
  const [shortCodeTaken, setShortCodeTaken] = useState(false);
  const [checkingShortCode, setCheckingShortCode] = useState(false);
  const ownCode = (initialBundle?.facility?.code ?? '').toUpperCase();
  // Tracks the last code a toast already fired for, so re-renders (or simply
  // not having changed the input) don't re-toast the same duplicate — only a
  // genuinely new duplicate code gets a fresh toast.
  const toastedDuplicateCodeRef = useRef<string | null>(null);
  useEffect(() => {
    const code = s.shortCode.trim().toUpperCase();
    if (!code || !SHORT_CODE_RE.test(code) || code === ownCode) {
      setShortCodeTaken(false);
      setCheckingShortCode(false);
      return;
    }
    let cancelled = false;
    setCheckingShortCode(true);
    const timer = setTimeout(async () => {
      try {
        const res = await api.post<{ data?: { facilities?: { code: string }[] } }>(endpoints.centres.centresList, {
          search: code,
          skip: 0,
          limit: 5,
        });
        const facilities = res.data?.data?.facilities ?? [];
        const taken = facilities.some(f => (f.code ?? '').toUpperCase() === code);
        if (cancelled) return;
        setShortCodeTaken(taken);
        if (taken && toastedDuplicateCodeRef.current !== code) {
          toastedDuplicateCodeRef.current = code;
          toast.error(`"${code}" is already used by another centre — pick a different short code.`);
        } else if (!taken) {
          toastedDuplicateCodeRef.current = null;
        }
      } catch {
        // A lookup failure shouldn't block typing or falsely flag a duplicate —
        // the server still enforces uniqueness for real at Create either way.
        if (!cancelled) setShortCodeTaken(false);
      } finally {
        if (!cancelled) setCheckingShortCode(false);
      }
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [s.shortCode, ownCode]);
  // Live duplicate-name warning (R2) — a toast only, not a blocker like the
  // short-code check above: two centres can legitimately share a name (e.g.
  // "Downtown" in two different cities), so this is advisory, not enforced.
  const ownName = (initialBundle?.facility?.name ?? '').trim().toLowerCase();
  const toastedDuplicateNameRef = useRef<string | null>(null);
  useEffect(() => {
    const name = s.name.trim();
    const key = name.toLowerCase();
    if (!name || key === ownName) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const res = await api.post<{ data?: { facilities?: { name: string }[] } }>(endpoints.centres.centresList, {
          search: name,
          skip: 0,
          limit: 5,
        });
        const facilities = res.data?.data?.facilities ?? [];
        const taken = facilities.some(f => (f.name ?? '').trim().toLowerCase() === key);
        if (cancelled) return;
        if (taken && toastedDuplicateNameRef.current !== key) {
          toastedDuplicateNameRef.current = key;
          toast.error(`A centre named "${name}" already exists — double-check this isn't a duplicate.`);
        } else if (!taken) {
          toastedDuplicateNameRef.current = null;
        }
      } catch {
        // Advisory only — a lookup failure here should never block typing.
      }
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [s.name, ownName]);
  // Free-text entry for a "Facilities Available" option not in FACILITY_OPTIONS —
  // added facilities live in the same s.facilities: string[], no separate field.
  const [customFacilityInput, setCustomFacilityInput] = useState('');
  const [customFacilityError, setCustomFacilityError] = useState('');
  // Current persisted status of the centre being edited (undefined when creating).
  const currentStatus = initialBundle?.facility?.status;
  // Status the "Create Centre" / "Save Changes" button will persist (Review step radio).
  const [saveStatus, setSaveStatus] = useState<SaveStatus>(() =>
    currentStatus === 'active'
      ? 'active'
      : currentStatus === 'suspended'
        ? 'suspended'
        : currentStatus === 'staging'
          ? 'staging'
          : 'draft'
  );
  // After a successful save we show a success modal before returning to the grid.
  const [savedAs, setSavedAs] = useState<SaveStatus | null>(null);
  const firstFieldRef = useRef<HTMLInputElement | null>(null);
  const dirtyRef = useRef(false);
  const stepContentRef = useRef<HTMLDivElement | null>(null);

  // Finds the first field currently showing a red error border (every error
  // style in this file uses the same #dc2626, which the browser normalizes to
  // this rgb value) and scrolls it into view — rather than leaving the admin
  // to hunt for the problem across a long step after a toast flashes by.
  // Falls back to scrolling the step to the top when the error isn't on a
  // single field (e.g. the lane/facility mismatch warning, or a step
  // reached from elsewhere via `save`'s own jump). Run one frame later so
  // this sees the just-applied `showErrors`/`setStep` styling, not the stale
  // pre-render state.
  const scrollToFirstError = useCallback(() => {
    requestAnimationFrame(() => {
      const container = stepContentRef.current;
      if (!container) return;
      const fields = container.querySelectorAll<HTMLElement>('input, select, textarea');
      const firstBad = Array.from(fields).find(el => getComputedStyle(el).borderColor === 'rgb(220, 38, 38)');
      if (firstBad) {
        firstBad.scrollIntoView({ behavior: 'smooth', block: 'center' });
        firstBad.focus({ preventScroll: true });
      } else {
        container.scrollIntoView({ behavior: 'smooth', block: 'start' });
      }
    });
  }, []);

  const set = (patch: Partial<WizardState>) => {
    dirtyRef.current = true;
    setS(prev => {
      const next = { ...prev, ...patch };
      if (!isEdit) saveDraft(next);
      return next;
    });
  };

  // Seed a default (disabled) row for any live catalogue plan not already present
  // in s.plans — additive only, never touches an existing row. Covers: a brand-new
  // wizard (starts with plans: []), a resumed draft, and editing an existing centre
  // (bundleToWizardState only returns rows for plans it actually has — this adds
  // the rest of the catalogue as selectable-but-off, including any plan created
  // after the centre was originally set up).
  useEffect(() => {
    if (!catalogue.length) return;
    setS(prev => {
      const existingIds = new Set(prev.plans.map(p => p.planId));
      const missing = catalogue.filter(c => !existingIds.has(c.id)).map(defaultPlanRow);
      if (!missing.length) return prev;
      return { ...prev, plans: [...prev.plans, ...missing] };
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [catalogue]);

  // Country → currency changed (new centre only; a saved centre's currency is
  // fixed): amounts typed so far are in the OLD currency, so start the plan
  // prices over from the template's USD reference converted to the new one.
  const prevCurrencyRef = useRef(currencyCode);
  useEffect(() => {
    const prev = prevCurrencyRef.current;
    if (prev === currencyCode) return;
    prevCurrencyRef.current = currencyCode;
    const hadEnabled = s.plans.some(row => row.enabled);
    setS(p => ({
      ...p,
      plans: p.plans.map(row => {
        const meta = catalogue.find(c => c.id === row.planId);
        if (!meta) return row;
        return {
          ...row,
          fortnightlyPrice: convertUsd(meta.fortnightly, currencyCode),
          annualPrice: row.offersAnnual ? convertUsd(meta.annual, currencyCode) : 0,
          joiningFee: 0,
          firstGuestFee: null,
          extraSessionCost: null,
        };
      }),
    }));
    if (hadEnabled) toast(`Currency is now ${currencyCode} — plan prices were reset to the converted defaults.`);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [currencyCode]);

  const requestClose = useCallback(() => {
    if (
      dirtyRef.current &&
      !window.confirm(
        isEdit
          ? 'Discard unsaved changes and close the wizard?'
          : 'Close for now? Your progress is saved automatically — you can pick up where you left off next time.'
      )
    )
      return;
    onClose();
  }, [onClose, isEdit]);

  // New-centre flow only — wipes the autosaved draft and resets every field
  // back to blank, so the next time this wizard opens it starts fresh instead
  // of auto-filling whatever was last typed.
  const handleClearDraft = useCallback(() => {
    if (!window.confirm('Clear your saved draft? This empties every field on this form — it cannot be undone.')) return;
    clearDraft();
    restoredDraftRef.current = false;
    dirtyRef.current = false;
    setS(initialState());
    setStep(1);
    setMaxStepReached(1);
    toast('Draft cleared', { icon: '🗑️' });
  }, []);

  // Autofocus the first field on open.
  useEffect(() => {
    firstFieldRef.current?.focus();
  }, []);

  // Let the user know their earlier progress came back, once, on open.
  useEffect(() => {
    if (restoredDraftRef.current) toast('Restored your saved draft', { icon: '📝' });
  }, []);

  // Esc to close (with the same confirm flow as the overlay).
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') requestClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [requestClose]);

  // ── Derived ──
  const capacity = toNum(s.overallCapacity);
  const foundation = toNum(s.foundationPool);
  const normalPool = Math.max(capacity - foundation, 0);
  const allocatedTotal = s.plans.filter(p => p.enabled).reduce((sum, p) => sum + (Number(p.allocatedSlots) || 0), 0);
  const overAllocated = capacity > 0 && allocatedTotal > capacity;
  const foundationOverflow = foundation > capacity && capacity > 0;
  // A lane type ticked under "Facilities Available" with a 0 count for that
  // type — real data, not hypothetical (e.g. "Hybrid Lanes" ticked, 0
  // hybrid lanes). Shown as a warning the moment it happens; only actually
  // blocks saving as Active (see `save`) — ticking a planned amenity before
  // its count is finalised is fine while still setting up.
  const laneFacilityMismatches = [
    { label: 'Batting Lanes', count: toNum(s.battingLanes) },
    { label: 'Hybrid Lanes', count: toNum(s.multipurposeLanes) },
  ].filter(({ label, count }) => s.facilities.includes(label) && count < 1);
  // A plan priced at $0 fortnightly with a real annual price (e.g. $9,999) is
  // nonsensical — the fortnightly rate is what the annual price is supposed to
  // be a discount OFF of (26 fortnights/year), so annual can never legitimately
  // exceed fortnightly × 26, and a free plan with a paid annual option makes no
  // sense at all.
  const invalidPlanPricing = (p: WizardPlanRow): boolean =>
    p.enabled &&
    (p.fortnightlyPrice <= 0 || (p.offersAnnual && (p.annualPrice <= 0 || p.annualPrice > p.fortnightlyPrice * 26)));
  const hasInvalidPlanPricing = s.plans.some(invalidPlanPricing);
  // Go-live is optional (leave blank to not schedule one), but a date that IS
  // set can't be in the past — ISO 8601 strings sort lexicographically, so
  // plain string comparison against the current instant is safe here.
  const goLiveInPast = Boolean(s.keyDates.goLiveAt && s.keyDates.goLiveAt < new Date().toISOString());

  const shortCodeValid = !s.shortCode || SHORT_CODE_RE.test(s.shortCode);
  const postcodeValid = isValidPostcode(s.postcode, s.country);
  const phoneLengthValid = isValidPhoneLength(stripDialCode(s.phone), s.country);
  // State matters most for a US address (shipping, tax/legal, how the centre
  // shows up in reports) — Houston was saved with none at all, showing only
  // "USA" on its list card instead of "Houston, TX, USA".
  const stateRequired = s.country === 'US';

  const emailValid = !s.email || EMAIL_RE.test(s.email);
  const hoursValid =
    s.is24x7 ||
    s.operatingHours.every(h => {
      if (!h.isOpen) return true;
      const o = minutesOf(h.openTime);
      const c = minutesOf(h.closeTime);
      if (Number.isNaN(o) || Number.isNaN(c) || o === c) return false;
      // overnight allowed (close < open). Reject windows shorter than 30 min either way.
      const span = c > o ? c - o : 24 * 60 - o + c;
      return span >= 30;
    });

  // ── Per-step validation ──
  const stepValid = (n: number): boolean => {
    switch (n) {
      case 1:
        return Boolean(
          s.name.trim() &&
          s.shortCode.trim() &&
          shortCodeValid &&
          !shortCodeTaken &&
          s.addressLine1.trim() &&
          s.city.trim() &&
          (!stateRequired || s.state.trim()) &&
          s.postcode.trim() &&
          postcodeValid &&
          s.country &&
          s.timezone &&
          s.phone.trim() &&
          phoneLengthValid &&
          s.email.trim() &&
          emailValid &&
          hoursValid
        );
      case 2:
        return capacity > 0 && !foundationOverflow && toNum(s.battingLanes) >= 0;
      case 3:
        // Optional step — but an enabled gym / membership add-on needs a display name
        // (the saved facility's name is what the admin types there).
        return s.additionalFacilities.every(
          f =>
            !f.enabled ||
            !(f.type === 'gym' || (f.type === 'custom' && f.bookingModel === 'membership_addon')) ||
            f.name.trim() !== ''
        );
      case 4:
        return capacity > 0 && s.plans.some(p => p.enabled) && !overAllocated && !hasInvalidPlanPricing;
      case 5:
        return !goLiveInPast;
      default:
        return true;
    }
  };

  const goStep = (n: number) => {
    // Moving forward requires the current step to be valid.
    if (n > step && !stepValid(step)) {
      setShowErrors(true);
      // A fixed `id` makes repeat clicks update the same toast instead of
      // stacking a new one each time.
      toast.error('Please complete the required fields before continuing.', { id: 'wizard-step-error' });
      scrollToFirstError();
      return;
    }
    setShowErrors(false);
    setStep(n);
    setMaxStepReached(m => Math.max(m, n));
  };

  // ── Field helpers ──
  // Short code auto-generates from the City field. Once the user manually edits
  // the short code, we stop overwriting it (tracked by prevCityRef).
  const prevCityRef = useRef('');
  const onCityChange = (city: string) => {
    const userEdited = s.shortCode && s.shortCode !== genShortCode(prevCityRef.current);
    set({ city, shortCode: userEdited ? s.shortCode : genShortCode(city) });
    prevCityRef.current = city;
  };

  const toggleFacility = (f: string) =>
    set({ facilities: s.facilities.includes(f) ? s.facilities.filter(x => x !== f) : [...s.facilities, f] });

  const setHour = (day: number, patch: Partial<{ openTime: string; closeTime: string; isOpen: boolean }>) =>
    set({ operatingHours: s.operatingHours.map(h => (h.day === day ? { ...h, ...patch } : h)) });

  // Upserts so a click is never dropped on the rare race where the catalogue's
  // merge effect (above) hasn't run yet for a given plan.
  const setPlan = (planId: string, patch: Partial<WizardPlanRow>) =>
    set({
      plans: s.plans.some(p => p.planId === planId)
        ? s.plans.map(p => (p.planId === planId ? { ...p, ...patch } : p))
        : [
            ...s.plans,
            {
              ...defaultPlanRow(
                catalogue.find(c => c.id === planId) ?? {
                  id: planId,
                  name: planId,
                  colour: '#9ca3af',
                  access: '',
                  fortnightly: 0,
                  offersAnnual: false,
                  annual: 0,
                  defaultSlots: 0,
                  defaultFoundation: false,
                  demographics: [],
                }
              ),
              ...patch,
            },
          ],
    });

  const visiblePlans = useMemo(() => {
    if (demo === 'all') return catalogue;
    return catalogue.filter(p => p.demographics.includes(demo));
  }, [demo, catalogue]);

  // MP-10: built from whatever tags the live catalogue's plans actually carry —
  // not a fixed list — so a brand-new eligibility tag typed on the Membership
  // Plans page becomes a real filter option here immediately, same pattern as
  // the Waitlist Type filter. "All plans" is always the fixed first option.
  const dynamicDemographics = useMemo(() => {
    const tags = new Set<string>();
    catalogue.forEach(p => p.demographics.forEach(d => tags.add(d)));
    return [
      { key: 'all', label: 'All Plans' },
      ...Array.from(tags)
        .sort()
        .map(key => ({ key, label: labelForTag(key) })),
    ];
  }, [catalogue]);

  const save = async () => {
    if (!stepValid(4)) {
      setShowErrors(true);
      toast.error('Resolve plan & capacity validation before saving.', { id: 'wizard-step-error' });
      setStep(4);
      scrollToFirstError();
      return;
    }
    // A lane type ticked in "Facilities Available" with a 0 count for that type
    // is a real, live inconsistency today (e.g. "Hybrid Lanes" ticked, 0
    // hybrid lanes) — allowed while still setting up (Draft/Staging), since an
    // admin may tick a planned amenity before finalising its count, but blocked
    // the moment the centre is saved as Active: a member-facing centre can't
    // advertise a lane type it has none of.
    if (saveStatus === 'active') {
      const [laneMismatch] = laneFacilityMismatches;
      if (laneMismatch) {
        toast.error(
          `"${laneMismatch.label}" is enabled under Facilities Available, but its lane count is 0 — set at least 1 or untick it before going Active.`,
          { id: 'wizard-step-error' }
        );
        setStep(2);
        scrollToFirstError();
        return;
      }
    }
    // Rules / Terms: a new centre must have the text AND the reviewed tick. An existing
    // centre may stay without it, but once text is present it must be reviewed too.
    const rulesText = s.rulesAndTerms.trim();
    if ((!isEdit || rulesText) && (!rulesText || !s.rulesReviewed)) {
      setShowErrors(true);
      toast.error(
        !rulesText
          ? 'Add the centre Rules / Terms before saving.'
          : 'Tick "I have reviewed the rules and terms" before saving.',
        { id: 'wizard-step-error' }
      );
      rulesCardRef.current?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      return;
    }
    setSaving(true);
    const finalState: WizardState = { ...s, status: saveStatus };
    const payload = buildCreatePayload(finalState, catalogue, initialBundle);
    // Centres are addressed by their (uppercase) short code everywhere in this API
    // — /details is fetched by code, and the lookup is case-sensitive — so the
    // update endpoint's centreId is the facility code, not the facility doc id
    // (which is "<code>-facility").
    const centreId =
      (initialBundle?.facility?.code ?? '').toUpperCase() ||
      (initialBundle?.facility?.id ?? '').replace(/-facility$/i, '');
    try {
      if (isEdit) await dispatch(updateCentre({ payload, centreId })).unwrap();
      else await dispatch(createCentre(payload)).unwrap();
      if (!isEdit) clearDraft(); // centre now exists for real — stop offering this draft to resume
      setSavedAs(saveStatus); // success modal → grid on dismiss
    } catch (e) {
      // 401 is handled globally (session-expired modal); the thunk rejects with a
      // ready-to-show message (via handleApiError) otherwise.
      toast.error(typeof e === 'string' ? e : 'Could not save the centre. Please try again.');
    } finally {
      setSaving(false);
    }
  };

  const onDownloadPdf = () => {
    if (!downloadCentrePdf(s, catalogue, currencySymbol)) {
      toast.error('Could not open the PDF — please allow pop-ups for this site.');
    }
  };

  const err = (cond: boolean) => (showErrors && cond ? { borderColor: '#dc2626' } : undefined);

  return (
    <div className="font-sans text-sm text-cmx-text">
      <button
        style={{
          display: 'inline-flex',
          alignItems: 'center',
          gap: 6,
          background: 'none',
          border: 'none',
          cursor: 'pointer',
          color: 'var(--sub)',
          fontSize: 12.5,
          fontWeight: 600,
          padding: 0,
          marginBottom: 12,
        }}
        type="button"
        onClick={requestClose}
      >
        <svg fill="none" height={14} stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" width={14}>
          <polyline points="15 18 9 12 15 6" />
        </svg>
        Back to Centres
      </button>
      <div
        aria-label="New Centre wizard"
        className="relative w-full animate-cmx-fade-in overflow-hidden rounded-xl border border-cmx-border bg-white text-cmx-text"
        role="dialog"
      >
        {/* Header */}
        <div
          style={{
            position: 'sticky',
            top: 0,
            background: '#fff',
            borderBottom: '1px solid var(--border)',
            padding: '18px 26px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            zIndex: 10,
          }}
        >
          <div>
            <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--navy)' }}>
              {isEdit ? `Edit Centre${s.name ? ` — ${s.name}` : ''}` : 'New Centre'}
            </div>
            <div style={{ fontSize: 12, color: 'var(--sub)', marginTop: 2 }}>
              {isEdit
                ? 'Review the pre-filled configuration, then save or activate the centre'
                : 'Complete all steps to create and activate the centre'}
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            {!isEdit && (
              <button
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: 8,
                  background: '#fff',
                  cursor: 'pointer',
                  color: 'var(--sub)',
                  fontSize: 12.5,
                  fontWeight: 600,
                  padding: '7px 12px',
                }}
                type="button"
                onClick={handleClearDraft}
              >
                Clear Draft
              </button>
            )}
            <button
              aria-label="Close"
              style={{
                width: 32,
                height: 32,
                border: '1px solid var(--border)',
                borderRadius: 8,
                background: '#fff',
                cursor: 'pointer',
                color: 'var(--sub)',
                fontSize: 18,
              }}
              type="button"
              onClick={requestClose}
            >
              ×
            </button>
          </div>
        </div>

        {/* Step pills */}
        <div
          style={{
            display: 'flex',
            alignItems: 'center',
            padding: '14px 26px',
            borderBottom: '1px solid var(--border)',
            background: '#f9fafb',
            overflowX: 'auto',
          }}
        >
          {WIZARD_STEPS.map((label, i) => {
            const n = i + 1;
            const cls = n === step ? 'active' : n < step ? 'done' : '';
            // Allow jumping back freely; forward jumps require every prior step to still be valid.
            const canJump =
              n <= step || (n <= maxStepReached && Array.from({ length: n - 1 }, (_, k) => k + 1).every(stepValid));
            return (
              <React.Fragment key={label}>
                <button
                  className={`cursor-pointer whitespace-nowrap rounded-full border px-3 py-[5px] text-[11.5px] font-semibold transition-all ${
                    cls === 'active'
                      ? 'border-navy bg-navy text-white'
                      : cls === 'done'
                        ? 'border-cmx-green bg-cmx-green-bg text-cmx-green'
                        : 'border-cmx-border bg-white text-sub'
                  }`}
                  disabled={!canJump}
                  style={canJump ? undefined : { opacity: 0.5, cursor: 'not-allowed' }}
                  type="button"
                  onClick={() => (canJump ? setStep(n) : goStep(n))}
                >
                  {n} · {label}
                </button>
                {i < WIZARD_STEPS.length - 1 && (
                  <div style={{ flex: 1, minWidth: 8, height: 2, background: 'var(--border)', margin: '0 4px' }} />
                )}
              </React.Fragment>
            );
          })}
        </div>

        <div ref={stepContentRef} style={{ padding: 26 }}>
          {/* ══ STEP 1 ══ */}
          {step === 1 && (
            <div>
              <div className="cmx-eyebrow" style={{ marginBottom: 14 }}>
                Centre Identity
              </div>
              <div className="flex flex-col gap-1" style={{ marginBottom: 14 }}>
                <span className="cmx-field-label">
                  Centre Name <span style={{ color: '#d42b2b', fontSize: '14px', fontWeight: 700 }}>*</span>
                </span>
                <input
                  ref={firstFieldRef}
                  className="cmx-field"
                  placeholder="e.g. Future of Cricket Centre — Dallas"
                  style={err(!s.name.trim())}
                  type="text"
                  value={s.name}
                  onChange={e => set({ name: e.target.value })}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
                <div className="flex flex-col gap-1">
                  <span className="cmx-field-label">
                    Short Code <span style={{ color: '#d42b2b', fontSize: '14px', fontWeight: 700 }}>*</span>
                  </span>
                  <input
                    className="cmx-field"
                    maxLength={6}
                    placeholder="e.g. DAL001"
                    style={{
                      textTransform: 'uppercase',
                      ...(err(!shortCodeValid || !s.shortCode) || {}),
                      // Shown immediately, not gated behind showErrors like the rest of
                      // this form's validation — a duplicate code is a known fact the
                      // moment the lookup confirms it, not a "you left this blank" nudge
                      // that should wait for a Next attempt.
                      ...(shortCodeTaken ? { borderColor: '#dc2626' } : {}),
                    }}
                    type="text"
                    value={s.shortCode}
                    onChange={e => set({ shortCode: e.target.value.toUpperCase() })}
                  />
                  <div className="cmx-hint">
                    Used in booking references. 3–6 uppercase letters/numbers. Immutable after activation.
                    {checkingShortCode && ' Checking availability…'}
                  </div>
                  {showErrors && s.shortCode && !shortCodeValid && (
                    <div style={{ fontSize: 11, color: '#dc2626' }}>Must be 3–6 uppercase letters/numbers.</div>
                  )}
                  {shortCodeValid && shortCodeTaken && (
                    <div style={{ fontSize: 11, color: '#dc2626' }}>
                      &quot;{s.shortCode}&quot; is already used by another centre — pick a different code.
                    </div>
                  )}
                </div>
                <div className="flex flex-col gap-1">
                  <span className="cmx-field-label">Status</span>
                  <select
                    className="cmx-field"
                    value={s.status}
                    onChange={e => set({ status: e.target.value as SaveStatus })}
                  >
                    <option value="draft">Draft (not visible to members)</option>
                    <option value="staging">Staging (ready for internal review)</option>
                    <option value="active">Active (go live immediately)</option>
                    <option value="suspended">Suspended (taken offline)</option>
                  </select>
                </div>
              </div>

              <div className="cmx-eyebrow" style={{ margin: '20px 0 14px' }}>
                Address
              </div>
              <div className="flex flex-col gap-1" style={{ marginBottom: 14 }}>
                <span className="cmx-field-label">
                  Address Line 1 <span style={{ color: '#d42b2b', fontSize: '14px', fontWeight: 700 }}>*</span>
                </span>
                <input
                  className="cmx-field"
                  placeholder="Street address"
                  style={err(!s.addressLine1.trim())}
                  type="text"
                  value={s.addressLine1}
                  onChange={e => set({ addressLine1: e.target.value })}
                />
              </div>
              <div className="flex flex-col gap-1" style={{ marginBottom: 14 }}>
                <span className="cmx-field-label">
                  Address Line 2 <span className="font-normal normal-case text-gray-400">(optional)</span>
                </span>
                <input
                  className="cmx-field"
                  placeholder="Suite, unit, floor"
                  type="text"
                  value={s.addressLine2}
                  onChange={e => set({ addressLine2: e.target.value })}
                />
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 14, marginBottom: 14 }}>
                <div className="flex flex-col gap-1">
                  <span className="cmx-field-label">
                    City <span style={{ color: '#d42b2b', fontSize: '14px', fontWeight: 700 }}>*</span>
                  </span>
                  <input
                    className="cmx-field"
                    placeholder="e.g. Dallas"
                    style={err(!s.city.trim())}
                    type="text"
                    value={s.city}
                    onChange={e => onCityChange(e.target.value)}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <span className="cmx-field-label">
                    State / Province
                    {stateRequired && <span style={{ color: '#d42b2b', fontSize: '14px', fontWeight: 700 }}> *</span>}
                  </span>
                  <input
                    className="cmx-field"
                    placeholder="e.g. TX"
                    style={err(stateRequired && !s.state.trim())}
                    type="text"
                    value={s.state}
                    onChange={e => set({ state: e.target.value })}
                  />
                  {showErrors && stateRequired && !s.state.trim() && (
                    <div style={{ fontSize: 11, color: '#dc2626' }}>Required for a US address.</div>
                  )}
                </div>
                <div className="flex flex-col gap-1">
                  <span className="cmx-field-label">
                    Postcode <span style={{ color: '#d42b2b', fontSize: '14px', fontWeight: 700 }}>*</span>
                  </span>
                  <input
                    className="cmx-field"
                    placeholder="e.g. 75201"
                    style={err(!s.postcode.trim() || !postcodeValid)}
                    type="text"
                    value={s.postcode}
                    onBlur={async e => {
                      const postcode = e.target.value.trim();
                      if (!postcode) return;
                      setPostcodeLooking(true);
                      const found = await lookupPostcode(postcode, s.country);
                      setPostcodeLooking(false);
                      if (found) {
                        set({
                          city: s.city.trim() ? s.city : found.city || s.city,
                          state: found.state || s.state,
                          country: found.countryCode || s.country,
                        });
                      }
                    }}
                    onChange={e => set({ postcode: e.target.value })}
                  />
                  {/* Always rendered (never conditionally removed) so this row's height
                      never changes when the lookup finishes — otherwise the Country
                      dropdown just below jumps up at that exact moment, and a click
                      already in flight can land on a different, nearby option
                      (reported as "United States" turning into "US Minor Outlying
                      Islands", its alphabetical neighbour). */}
                  <div className="cmx-hint" style={{ visibility: postcodeLooking ? 'visible' : 'hidden' }}>
                    Looking up city/state/country…
                  </div>
                  {showErrors && s.postcode.trim() && !postcodeValid && (
                    <div style={{ fontSize: 11, color: '#dc2626' }}>
                      Doesn&apos;t look like a valid postcode for the selected country.
                    </div>
                  )}
                </div>
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
                <div className="flex flex-col gap-1">
                  <span className="cmx-field-label">
                    Country <span style={{ color: '#d42b2b', fontSize: '14px', fontWeight: 700 }}>*</span>
                  </span>
                  <CountrySearchSelect
                    hasError={!!err(!s.country)}
                    value={s.country}
                    onChange={code => {
                      // Changing country invalidates a timezone that belonged to
                      // the old one — never silently leave a mismatched pair.
                      const stillValid = timezonesForCountry(code).some(tz => tz.value === s.timezone);
                      set({ country: code, timezone: stillValid ? s.timezone : '' });
                    }}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <span className="cmx-field-label">
                    Time Zone <span style={{ color: '#d42b2b', fontSize: '14px', fontWeight: 700 }}>*</span>
                  </span>
                  <select
                    className="cmx-field"
                    style={err(!s.timezone)}
                    value={s.timezone}
                    onChange={e => set({ timezone: e.target.value })}
                  >
                    <option value="">{s.country ? 'Select timezone…' : 'Select a country first…'}</option>
                    {(s.country ? timezonesForCountry(s.country) : TIMEZONES).map(tz => (
                      <option key={tz.value} value={tz.value}>
                        {tz.label}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              <div className="cmx-eyebrow" style={{ margin: '20px 0 14px' }}>
                Contact
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
                <div className="flex flex-col gap-1">
                  <span className="cmx-field-label">
                    Phone <span style={{ color: '#d42b2b', fontSize: '14px', fontWeight: 700 }}>*</span>
                  </span>
                  <div style={{ display: 'flex', gap: 8 }}>
                    <PhoneCodeSearchSelect
                      className="cmx-field"
                      preferredIso={s.country}
                      value={dialCodeOf(s.phone) || COUNTRY_DIAL_CODES[s.country] || ''}
                      onChange={code => set({ phone: `${code} ${stripDialCode(s.phone)}`.trim() })}
                    />
                    <input
                      className="cmx-field"
                      inputMode="tel"
                      placeholder="555 000 0000"
                      style={{ flex: 1, ...(err(!s.phone.trim() || !phoneLengthValid) || {}) }}
                      type="tel"
                      value={stripDialCode(s.phone)}
                      onChange={e => {
                        // Digits + spaces/hyphens/parens for formatting — no letters.
                        const digitsOnly = e.target.value.replace(/[^\d\s\-().]/g, '');
                        const code = dialCodeOf(s.phone) || COUNTRY_DIAL_CODES[s.country] || '';
                        set({ phone: code ? `${code} ${digitsOnly}`.trim() : digitsOnly });
                      }}
                    />
                  </div>
                  {showErrors && s.phone.trim() && !phoneLengthValid && (
                    <div style={{ fontSize: 11, color: '#dc2626' }}>
                      That doesn&apos;t look like a complete phone number for the selected country.
                    </div>
                  )}
                </div>
                <div className="flex flex-col gap-1">
                  <span className="cmx-field-label">
                    Email <span style={{ color: '#d42b2b', fontSize: '14px', fontWeight: 700 }}>*</span>
                  </span>
                  <input
                    className="cmx-field"
                    placeholder="dallas@centurycricket.com"
                    style={err(!s.email.trim() || !emailValid)}
                    type="email"
                    value={s.email}
                    onChange={e => set({ email: e.target.value })}
                  />
                  {showErrors && s.email && !emailValid && (
                    <div style={{ fontSize: 11, color: '#dc2626' }}>Enter a valid email address.</div>
                  )}
                </div>
              </div>

              <div className="cmx-eyebrow" style={{ margin: '20px 0 14px' }}>
                Operating Hours
              </div>
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  padding: '12px 16px',
                  background: '#e6f4f4',
                  border: '1px solid #99d9d8',
                  borderRadius: 8,
                  marginBottom: 12,
                }}
              >
                <div>
                  <div style={{ fontSize: 13, fontWeight: 600, color: '#006e6c' }}>Open 24/7</div>
                  <div style={{ fontSize: 11, color: '#008482', marginTop: 2 }}>
                    Centre operates around the clock — no closing hours
                  </div>
                </div>
                <label className="relative inline-block h-[22px] w-10 flex-shrink-0 cursor-pointer">
                  <input
                    aria-label="Open 24/7"
                    checked={s.is24x7}
                    className="peer sr-only"
                    type="checkbox"
                    onChange={e => set({ is24x7: e.target.checked })}
                  />
                  <span className="absolute inset-0 rounded-full bg-gray-300 transition-colors peer-checked:bg-cmx-green" />
                  <span className="absolute left-[3px] top-[3px] h-4 w-4 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.2)] transition-transform peer-checked:translate-x-[18px]" />
                </label>
              </div>

              <div
                style={{ border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden', marginBottom: 16 }}
              >
                <div
                  style={{
                    display: 'grid',
                    gridTemplateColumns: '100px 1fr 1fr 60px',
                    background: '#f9fafb',
                    padding: '8px 14px',
                    fontSize: 11,
                    fontWeight: 600,
                    color: 'var(--sub)',
                    textTransform: 'uppercase',
                    letterSpacing: '.04em',
                  }}
                >
                  <div>Day</div>
                  <div>Open</div>
                  <div>Close</div>
                  <div>Open?</div>
                </div>
                {s.operatingHours.map((h, i) => {
                  // A close time at or before the open time is accepted as an overnight
                  // window (hoursValid above already computes its real span correctly) —
                  // but previously that happened completely silently. A typo like meaning
                  // "06:00 AM–05:00 PM" but mistyping "05:00 AM" would be read as a
                  // 23-hour overnight stretch with no indication anything unusual was
                  // even detected. This note makes the interpretation visible so the
                  // admin can catch a typo instead of just trusting it was intentional.
                  const openMin = minutesOf(h.openTime);
                  const closeMin = minutesOf(h.closeTime);
                  const isOvernight =
                    !s.is24x7 && h.isOpen && !Number.isNaN(openMin) && !Number.isNaN(closeMin) && closeMin <= openMin;
                  return (
                    <React.Fragment key={h.day}>
                      <div
                        style={{
                          display: 'grid',
                          gridTemplateColumns: '100px 1fr 1fr 60px',
                          padding: '8px 14px',
                          borderTop: '1px solid var(--border)',
                          alignItems: 'center',
                        }}
                      >
                        <div style={{ fontSize: 13, fontWeight: 500, color: 'var(--navy)' }}>{DAYS[i]}</div>
                        <div style={{ paddingRight: 10 }}>
                          {s.is24x7 ? (
                            <div style={readonlyTimeBox}>12:00 AM</div>
                          ) : (
                            <input
                              disabled={!h.isOpen}
                              style={{
                                width: '100%',
                                padding: '5px 8px',
                                border: '1px solid var(--border)',
                                borderRadius: 6,
                                fontSize: 12.5,
                                opacity: h.isOpen ? 1 : 0.4,
                              }}
                              type="time"
                              value={h.openTime}
                              onChange={e => setHour(h.day, { openTime: e.target.value })}
                            />
                          )}
                        </div>
                        <div style={{ paddingRight: 10 }}>
                          {s.is24x7 ? (
                            <div style={readonlyTimeBox}>11:59 PM</div>
                          ) : (
                            <input
                              disabled={!h.isOpen}
                              style={{
                                width: '100%',
                                padding: '5px 8px',
                                border: '1px solid var(--border)',
                                borderRadius: 6,
                                fontSize: 12.5,
                                opacity: h.isOpen ? 1 : 0.4,
                              }}
                              type="time"
                              value={h.closeTime}
                              onChange={e => setHour(h.day, { closeTime: e.target.value })}
                            />
                          )}
                        </div>
                        <div style={{ display: 'flex', justifyContent: 'center' }}>
                          <label className="relative inline-block h-[22px] w-10 flex-shrink-0 cursor-pointer">
                            <input
                              aria-label={`${DAYS[i]} open`}
                              checked={s.is24x7 || h.isOpen}
                              className="peer sr-only"
                              disabled={s.is24x7}
                              type="checkbox"
                              onChange={e => setHour(h.day, { isOpen: e.target.checked })}
                            />
                            {/* Track/knob coloured via inline style so the 24/7 (disabled)
                              toggle stays solid teal instead of the browser's dimmed look. */}
                            <span
                              className="absolute inset-0 rounded-full transition-colors"
                              style={{ background: s.is24x7 || h.isOpen ? '#008482' : '#d1d5db' }}
                            />
                            <span
                              className="absolute left-[3px] top-[3px] h-4 w-4 rounded-full bg-white shadow-[0_1px_3px_rgba(0,0,0,0.2)] transition-transform"
                              style={{ transform: s.is24x7 || h.isOpen ? 'translateX(18px)' : 'none' }}
                            />
                          </label>
                        </div>
                      </div>
                      {isOvernight && (
                        <div
                          style={{
                            padding: '0 14px 8px',
                            fontSize: 11,
                            color: '#6b7280',
                            fontStyle: 'italic',
                          }}
                        >
                          Closes at {h.closeTime} the next day (overnight).
                        </div>
                      )}
                    </React.Fragment>
                  );
                })}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <button className="cmx-btn cmx-btn-navy" type="button" onClick={() => goStep(2)}>
                  Next: Facilities →
                </button>
              </div>
            </div>
          )}

          {/* ══ STEP 2 ══ */}
          {step === 2 && (
            <div>
              <div className="cmx-eyebrow" style={{ marginBottom: 14 }}>
                Overall Capacity
              </div>
              <div className="cmx-note" style={{ marginBottom: 16 }}>
                Overall capacity is the total number of concurrent member slots for this centre. Per-plan allocations
                are set in step 4 and must not exceed this total.
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 20 }}>
                <div className="flex flex-col gap-1">
                  <span className="cmx-field-label">
                    Overall Capacity <span style={{ color: '#d42b2b', fontSize: '14px', fontWeight: 700 }}>*</span>
                  </span>
                  <NumberInput
                    className="cmx-field"
                    emptyValue={0}
                    min={1}
                    placeholder="e.g. 450"
                    style={err(capacity <= 0)}
                    value={typeof s.overallCapacity === 'number' ? s.overallCapacity : 0}
                    onValueChange={v => set({ overallCapacity: v })}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <span className="cmx-field-label">Foundation Membership Pool</span>
                  <NumberInput
                    className="cmx-field"
                    min={0}
                    placeholder="e.g. 100"
                    style={err(foundationOverflow)}
                    value={typeof s.foundationPool === 'number' ? s.foundationPool : 0}
                    onValueChange={v => set({ foundationPool: v })}
                  />
                  <div className="cmx-hint">
                    Subset of overall capacity reserved for foundation members. Leave blank if N/A.
                  </div>
                  {foundationOverflow && (
                    <div style={{ fontSize: 11, color: '#dc2626' }}>
                      Foundation pool cannot exceed overall capacity.
                    </div>
                  )}
                </div>
                <div className="flex flex-col gap-1">
                  <span className="cmx-field-label">Free Slots</span>
                  <NumberInput
                    className="cmx-field"
                    min={0}
                    placeholder="e.g. 3"
                    value={typeof s.freeSlots === 'number' ? s.freeSlots : 0}
                    onValueChange={v => set({ freeSlots: v })}
                  />
                </div>
              </div>

              {/* Live capacity bar */}
              {capacity > 0 && (
                <div
                  style={{
                    background: '#f9fafb',
                    border: '1px solid var(--border)',
                    borderRadius: 10,
                    padding: 16,
                    marginBottom: 20,
                  }}
                >
                  <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--navy)', marginBottom: 10 }}>
                    Capacity Overview
                  </div>
                  <div style={{ display: 'flex', gap: 16, flexWrap: 'wrap' }}>
                    <div style={{ textAlign: 'center', flex: 1 }}>
                      <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--blue)' }}>{capacity}</div>
                      <div style={{ fontSize: 11, color: 'var(--sub)' }}>Total Capacity</div>
                    </div>
                    <div style={{ textAlign: 'center', flex: 1 }}>
                      <div style={{ fontSize: 22, fontWeight: 700, color: '#d97706' }}>{foundation || '0'}</div>
                      <div style={{ fontSize: 11, color: 'var(--sub)' }}>Foundation Pool</div>
                    </div>
                    <div style={{ textAlign: 'center', flex: 1 }}>
                      <div style={{ fontSize: 22, fontWeight: 700, color: 'var(--green)' }}>{normalPool || '—'}</div>
                      <div style={{ fontSize: 11, color: 'var(--sub)' }}>Normal Pool</div>
                    </div>
                  </div>
                  <div
                    style={{
                      marginTop: 12,
                      height: 10,
                      background: 'var(--border)',
                      borderRadius: 5,
                      overflow: 'hidden',
                      display: 'flex',
                    }}
                  >
                    <div
                      style={{
                        height: '100%',
                        background: '#d97706',
                        width: `${capacity ? (foundation / capacity) * 100 : 0}%`,
                        transition: 'width .3s',
                      }}
                    />
                    <div
                      style={{
                        height: '100%',
                        background: 'var(--blue)',
                        width: `${capacity ? (normalPool / capacity) * 100 : 0}%`,
                        transition: 'width .3s',
                      }}
                    />
                  </div>
                  <div style={{ display: 'flex', gap: 12, marginTop: 6, fontSize: 11 }}>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'var(--sub)' }}>
                      <span style={{ width: 8, height: 8, borderRadius: 2, background: '#d97706' }} />
                      Foundation (amber)
                    </span>
                    <span style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'var(--sub)' }}>
                      <span style={{ width: 8, height: 8, borderRadius: 2, background: 'var(--blue)' }} />
                      Normal Pool (blue)
                    </span>
                  </div>
                </div>
              )}

              <div className="cmx-eyebrow" style={{ marginBottom: 14 }}>
                Lanes
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 14 }}>
                <div className="flex flex-col gap-1">
                  <span className="cmx-field-label">
                    Batting Lanes <span style={{ color: '#d42b2b', fontSize: '14px', fontWeight: 700 }}>*</span>
                  </span>
                  <NumberInput
                    className="cmx-field"
                    min={0}
                    value={typeof s.battingLanes === 'number' ? s.battingLanes : 0}
                    onValueChange={v => set({ battingLanes: v })}
                  />
                </div>
                <div className="flex flex-col gap-1">
                  <span className="cmx-field-label">Hybrid Lanes</span>
                  <NumberInput
                    className="cmx-field"
                    min={0}
                    value={typeof s.multipurposeLanes === 'number' ? s.multipurposeLanes : 0}
                    onValueChange={v => set({ multipurposeLanes: v })}
                  />
                </div>
              </div>

              <div className="cmx-eyebrow" style={{ marginBottom: 14 }}>
                Slot Configuration
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14, marginBottom: 20 }}>
                <div className="flex flex-col gap-1">
                  <span className="cmx-field-label">
                    Slot Duration (minutes){' '}
                    <span style={{ color: '#d42b2b', fontSize: '14px', fontWeight: 700 }}>*</span>
                  </span>
                  <select
                    className="cmx-field"
                    value={s.slotDurationMinutes}
                    onChange={e => set({ slotDurationMinutes: Number(e.target.value) })}
                  >
                    {SLOT_DURATIONS.map(d => (
                      <option key={d} value={d}>
                        {d} minutes
                      </option>
                    ))}
                  </select>
                  <div className="cmx-hint">Network standard: 45 mins</div>
                </div>
                <div className="flex flex-col gap-1">
                  <span className="cmx-field-label">Advance Booking Window (days)</span>
                  <NumberInput
                    className="cmx-field"
                    max={30}
                    min={1}
                    value={s.advanceBookingWindowDays}
                    onValueChange={v => set({ advanceBookingWindowDays: v })}
                  />
                  <div className="cmx-hint">Network default: 7 days</div>
                </div>
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <button className="cmx-btn cmx-btn-outline" type="button" onClick={() => goStep(1)}>
                  ← Back
                </button>
                <button className="cmx-btn cmx-btn-navy" type="button" onClick={() => goStep(3)}>
                  Next: Add. Facilities →
                </button>
              </div>
            </div>
          )}

          {/* ══ STEP 3 ══ */}
          {step === 3 && (
            <div>
              <AdditionalFacilitiesStep
                currencySymbol={currencySymbol}
                facilities={s.additionalFacilities}
                facilityCode={s.shortCode.toUpperCase()}
                plans={s.plans.filter(p => p.enabled)}
                onChange={next => set({ additionalFacilities: next })}
              />

              <div style={{ height: 20 }} />
              <div className="cmx-eyebrow" style={{ marginBottom: 14 }}>
                Facilities Available
              </div>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8, marginBottom: 10 }}>
                {FACILITY_OPTIONS.map(f => {
                  const on = s.facilities.includes(f);
                  return (
                    <label
                      key={f}
                      className={`inline-flex cursor-pointer select-none items-center gap-1.5 rounded-[7px] border border-cmx-border bg-white px-2.5 py-1.5 text-xs font-medium text-sub transition-all ${
                        on ? 'border-[#9096be] bg-cmx-blue-light text-cmx-blue' : ''
                      }`}
                    >
                      <input
                        checked={on}
                        className="h-[13px] w-[13px] accent-cmx-blue"
                        type="checkbox"
                        onChange={() => toggleFacility(f)}
                      />{' '}
                      {f}
                    </label>
                  );
                })}
                {/* Custom facilities the admin has typed in below — not part of the
                    fixed FACILITY_OPTIONS list, so shown as removable chips instead
                    of checkboxes (nothing to "uncheck" them back to). */}
                {s.facilities
                  .filter(f => !FACILITY_OPTIONS.includes(f))
                  .map(f => (
                    <span
                      key={f}
                      className="inline-flex items-center gap-1.5 rounded-[7px] border border-[#9096be] bg-cmx-blue-light py-1.5 pl-2.5 pr-1.5 text-xs font-medium text-cmx-blue"
                    >
                      {f}
                      <button
                        aria-label={`Remove ${f}`}
                        className="flex h-3.5 w-3.5 items-center justify-center rounded-full text-cmx-blue/70 hover:text-cmx-blue"
                        type="button"
                        onClick={() => toggleFacility(f)}
                      >
                        ×
                      </button>
                    </span>
                  ))}
              </div>
              {laneFacilityMismatches.length > 0 && (
                <div
                  style={{
                    fontSize: 11.5,
                    color: '#92400e',
                    background: '#fffbeb',
                    border: '1px solid #fde68a',
                    borderRadius: 8,
                    padding: '8px 12px',
                    marginBottom: 14,
                  }}
                >
                  {laneFacilityMismatches.map(({ label }) => label).join(', ')} ticked here, but its lane count in Step
                  2 is 0. Fine for now while setting up, but set at least 1 (or untick it) before saving as Active.
                </div>
              )}
              <div style={{ display: 'flex', gap: 8, marginBottom: 20 }}>
                <input
                  className="cmx-field"
                  placeholder="Add a facility not listed above…"
                  style={{ maxWidth: 340 }}
                  type="text"
                  value={customFacilityInput}
                  onChange={e => {
                    setCustomFacilityInput(e.target.value);
                    if (customFacilityError) setCustomFacilityError('');
                  }}
                  onKeyDown={e => {
                    if (e.key !== 'Enter') return;
                    e.preventDefault();
                    const trimmed = customFacilityInput.trim();
                    if (!trimmed) return;
                    if (s.facilities.some(f => f.toLowerCase() === trimmed.toLowerCase())) {
                      setCustomFacilityError('That facility is already added');
                      return;
                    }
                    set({ facilities: [...s.facilities, trimmed] });
                    setCustomFacilityInput('');
                  }}
                />
                <button
                  className="cmx-btn cmx-btn-outline"
                  type="button"
                  onClick={() => {
                    const trimmed = customFacilityInput.trim();
                    if (!trimmed) return;
                    if (s.facilities.some(f => f.toLowerCase() === trimmed.toLowerCase())) {
                      setCustomFacilityError('That facility is already added');
                      return;
                    }
                    set({ facilities: [...s.facilities, trimmed] });
                    setCustomFacilityInput('');
                  }}
                >
                  + Add
                </button>
              </div>
              {customFacilityError && (
                <div style={{ fontSize: 11, color: '#dc2626', marginTop: -14, marginBottom: 20 }}>
                  {customFacilityError}
                </div>
              )}

              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 20 }}>
                <button className="cmx-btn cmx-btn-outline" type="button" onClick={() => goStep(2)}>
                  ← Back
                </button>
                <button className="cmx-btn cmx-btn-navy" type="button" onClick={() => goStep(4)}>
                  Next: Plans & Pricing →
                </button>
              </div>
            </div>
          )}

          {/* ══ STEP 4 ══ */}
          {step === 4 && (
            <div>
              <div className="cmx-note" style={{ marginBottom: 16 }}>
                Select which global plans to offer at this centre. Set the local price and allocate capacity slots for
                each. The sum of allocated slots must not exceed the overall centre capacity.
              </div>

              {/* Demographic filter */}
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  flexWrap: 'wrap',
                  gap: 10,
                  padding: '12px 14px',
                  background: '#f9fafb',
                  border: '1px solid var(--border)',
                  borderRadius: 10,
                  marginBottom: 14,
                }}
              >
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                  <span
                    style={{
                      fontSize: 11,
                      fontWeight: 600,
                      color: 'var(--sub)',
                      textTransform: 'uppercase',
                      letterSpacing: '.05em',
                    }}
                  >
                    Filter by demographic:
                  </span>
                  <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                    {dynamicDemographics.map(d => (
                      <button
                        key={d.key}
                        className={`cursor-pointer whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium transition-all ${
                          demo === d.key ? 'border-navy bg-navy text-white' : 'border-cmx-border bg-white text-sub'
                        }`}
                        type="button"
                        onClick={() => setDemo(d.key)}
                      >
                        {d.label}
                      </button>
                    ))}
                  </div>
                </div>
                <div style={{ fontSize: 11, color: 'var(--sub)' }}>
                  Showing {visiblePlans.length} plan{visiblePlans.length === 1 ? '' : 's'}
                </div>
              </div>

              {/* Plan rows */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: 12, marginBottom: 16 }}>
                {catalogue.map(meta => {
                  const row = s.plans.find(p => p.planId === meta.id);
                  const visible = visiblePlans.some(p => p.id === meta.id);
                  if (!visible || !row) return null;
                  return (
                    <div
                      key={meta.id}
                      style={{
                        border: `2px solid ${row.enabled ? meta.colour : 'var(--border)'}`,
                        borderRadius: 10,
                        padding: '14px 16px',
                        background: '#fff',
                        transition: 'border-color .15s',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                        <label style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', flex: 1 }}>
                          <input
                            checked={row.enabled}
                            style={{ width: 16, height: 16, accentColor: meta.colour }}
                            type="checkbox"
                            onChange={e => {
                              const enabled = e.target.checked;
                              // Still the template's USD default (e.g. the row was seeded
                              // before the currency was known)? Start from its conversion.
                              const untouched = row.fortnightlyPrice === meta.fortnightly;
                              setPlan(
                                meta.id,
                                enabled && untouched && currencyCode !== 'USD'
                                  ? {
                                      enabled,
                                      fortnightlyPrice: convertUsd(meta.fortnightly, currencyCode),
                                      annualPrice: row.offersAnnual ? convertUsd(meta.annual, currencyCode) : 0,
                                    }
                                  : { enabled }
                              );
                            }}
                          />
                          <span
                            style={{
                              width: 10,
                              height: 10,
                              borderRadius: '50%',
                              background: meta.colour,
                              flexShrink: 0,
                            }}
                          />
                          <span style={{ fontSize: 13, fontWeight: 700, color: 'var(--navy)' }}>{meta.name}</span>
                          <span style={{ fontSize: 11, color: 'var(--sub)' }}>· {meta.access}</span>
                        </label>
                        <div style={{ fontSize: 12, color: 'var(--sub)' }}>
                          Global price: ${meta.fortnightly} · Annual: ${meta.annual.toLocaleString()} (USD)
                          {currencyCode !== 'USD' &&
                            ` ≈ ${currencySymbol}${convertUsd(meta.fortnightly, currencyCode).toLocaleString()} · ${currencySymbol}${convertUsd(meta.annual, currencyCode).toLocaleString()}`}
                        </div>
                      </div>

                      {row.enabled && (
                        <div style={{ marginTop: 12, paddingTop: 12, borderTop: '1px solid var(--border)' }}>
                          <div
                            style={{
                              display: 'grid',
                              gridTemplateColumns: '1fr 1fr 1fr 1fr',
                              gap: 12,
                              alignItems: 'end',
                            }}
                          >
                            <div className="flex flex-col gap-1">
                              <span className="cmx-field-label">
                                Every 2 Weeks Price ({currencySymbol}){' '}
                                <span style={{ color: '#d42b2b', fontSize: '14px', fontWeight: 700 }}>*</span>
                              </span>
                              <NumberInput
                                className="cmx-field"
                                min={0}
                                step={0.01}
                                style={err(row.fortnightlyPrice <= 0) || undefined}
                                value={row.fortnightlyPrice}
                                onValueChange={v => setPlan(meta.id, { fortnightlyPrice: v })}
                              />
                              {showErrors && row.fortnightlyPrice <= 0 && (
                                <div style={{ fontSize: 11, color: '#dc2626' }}>Must be above {currencySymbol}0.</div>
                              )}
                            </div>
                            <div className="flex flex-col gap-1">
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                                <span className="cmx-field-label">Annual Price ({currencySymbol})</span>
                                <label
                                  style={{
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: 4,
                                    fontSize: 11,
                                    fontWeight: 500,
                                    color: 'var(--sub)',
                                    cursor: 'pointer',
                                  }}
                                >
                                  <input
                                    checked={row.offersAnnual}
                                    style={{ width: 13, height: 13 }}
                                    type="checkbox"
                                    onChange={e => {
                                      const offersAnnual = e.target.checked;
                                      // MP-8: clear a stale price when turned off at this centre —
                                      // mirrors the same fix on the Membership Plans template page.
                                      setPlan(meta.id, {
                                        offersAnnual,
                                        annualPrice: offersAnnual ? row.annualPrice : 0,
                                      });
                                    }}
                                  />
                                  Offered here
                                </label>
                              </div>
                              <NumberInput
                                className="cmx-field"
                                disabled={!row.offersAnnual}
                                min={0}
                                placeholder={row.offersAnnual ? undefined : 'Not offered'}
                                step={0.01}
                                style={
                                  err(
                                    row.offersAnnual &&
                                      (row.annualPrice <= 0 || row.annualPrice > row.fortnightlyPrice * 26)
                                  ) || undefined
                                }
                                value={row.annualPrice}
                                onValueChange={v => setPlan(meta.id, { annualPrice: v })}
                              />
                              {showErrors && row.offersAnnual && row.annualPrice <= 0 && (
                                <div style={{ fontSize: 11, color: '#dc2626' }}>Must be above {currencySymbol}0.</div>
                              )}
                              {showErrors && row.offersAnnual && row.annualPrice > row.fortnightlyPrice * 26 && (
                                <div style={{ fontSize: 11, color: '#dc2626' }}>
                                  Can&apos;t exceed 26 × the Every 2 Weeks price ({currencySymbol}
                                  {(row.fortnightlyPrice * 26).toFixed(2)}).
                                </div>
                              )}
                            </div>
                            <div className="flex flex-col gap-1">
                              <span className="cmx-field-label">
                                Allocated Slots{' '}
                                <span style={{ color: '#d42b2b', fontSize: '14px', fontWeight: 700 }}>*</span>
                              </span>
                              <NumberInput
                                className="cmx-field"
                                min={1}
                                value={row.allocatedSlots}
                                onValueChange={v => setPlan(meta.id, { allocatedSlots: v })}
                              />
                            </div>
                            <div className="flex flex-col gap-1">
                              <span className="cmx-field-label">Foundation Eligible</span>
                              <select
                                className="cmx-field"
                                value={row.isFoundationEligible ? 'yes' : 'no'}
                                onChange={e => setPlan(meta.id, { isFoundationEligible: e.target.value === 'yes' })}
                              >
                                <option value="yes">Yes — included</option>
                                <option value="no">No — not included</option>
                              </select>
                            </div>
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 10 }}>
                            <div className="flex flex-col gap-1">
                              <span className="cmx-field-label">First Guest Fee ({currencyCode})</span>
                              <input
                                className="cmx-field"
                                min={0}
                                placeholder="Blank = not set"
                                step={0.01}
                                type="number"
                                value={row.firstGuestFee ?? ''}
                                onChange={e =>
                                  setPlan(meta.id, {
                                    firstGuestFee: e.target.value === '' ? null : Math.max(0, Number(e.target.value)),
                                  })
                                }
                              />
                            </div>
                            <div className="flex flex-col gap-1">
                              <span className="cmx-field-label">Add. Guest Discount (%)</span>
                              <input
                                className="cmx-field"
                                max={100}
                                min={0}
                                placeholder="Blank = not set"
                                type="number"
                                value={row.additionalGuestDiscountPct ?? ''}
                                onChange={e =>
                                  setPlan(meta.id, {
                                    additionalGuestDiscountPct:
                                      e.target.value === '' ? null : Math.min(100, Math.max(0, Number(e.target.value))),
                                  })
                                }
                              />
                            </div>
                          </div>
                          <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginTop: 10 }}>
                            <div className="flex flex-col gap-1">
                              <span className="cmx-field-label">Extra Session Cost ({currencyCode})</span>
                              <input
                                className="cmx-field"
                                min={0}
                                placeholder="Blank = not set"
                                step={0.01}
                                type="number"
                                value={row.extraSessionCost ?? ''}
                                onChange={e =>
                                  setPlan(meta.id, {
                                    extraSessionCost:
                                      e.target.value === '' ? null : Math.max(0, Number(e.target.value)),
                                  })
                                }
                              />
                            </div>
                            <div className="flex flex-col gap-1">
                              <span className="cmx-field-label">Joining Fee ({currencyCode})</span>
                              <NumberInput
                                className="cmx-field"
                                min={0}
                                placeholder="0 = no joining fee"
                                step={0.01}
                                value={row.joiningFee}
                                onValueChange={v => setPlan(meta.id, { joiningFee: v })}
                              />
                            </div>
                          </div>
                          <div style={{ marginTop: 10 }}>
                            <span className="cmx-field-label">Available in</span>
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 6 }}>
                              {availablePlanCountryChips.map(c => {
                                const active = row.availableCountries.includes(c.code);
                                return (
                                  <button
                                    key={c.code}
                                    className={`inline-flex cursor-pointer select-none items-center gap-1 whitespace-nowrap rounded-full border border-cmx-border bg-white px-2.5 py-1 text-xs font-medium text-sub transition-all ${
                                      active ? 'border-[#9096be] bg-[#ecedf4] text-[#21295a]' : ''
                                    }`}
                                    type="button"
                                    onClick={() =>
                                      setPlan(meta.id, {
                                        availableCountries: toggleCountry(row.availableCountries, c.code),
                                      })
                                    }
                                  >
                                    {c.label}
                                  </button>
                                );
                              })}
                            </div>
                            <div className="cmx-hint">
                              Select specific countries or keep &quot;All countries&quot; to offer this plan everywhere.
                            </div>
                          </div>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Live allocation bar */}
              <div style={{ marginBottom: 20 }}>
                <AllocationBar capacity={capacity} catalogue={catalogue} plans={s.plans} />
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 24 }}>
                <button className="cmx-btn cmx-btn-outline" type="button" onClick={() => goStep(3)}>
                  ← Back
                </button>
                <button className="cmx-btn cmx-btn-navy" type="button" onClick={() => goStep(5)}>
                  Next: Key Dates →
                </button>
              </div>
            </div>
          )}

          {/* ══ STEP 5 ══ */}
          {step === 5 && (
            <div>
              <div className="cmx-eyebrow" style={{ marginBottom: 14 }}>
                Key Dates
              </div>
              <div
                className="rounded-lg border border-[#b3b7d4] bg-[#ecedf4] px-3.5 py-3 text-xs text-[#21295a]"
                style={{ marginBottom: 16 }}
              >
                All optional — leave any date blank to leave that behavior unscheduled. Times are in this centre&apos;s
                own timezone ({s.timezone || 'not set yet'}).
              </div>

              <div style={{ marginBottom: 14 }}>
                <KeyDateField
                  errorMessage={showErrors && goLiveInPast ? "Can't be in the past." : undefined}
                  label="Centre Go-Live Date"
                  timezone={s.timezone}
                  value={s.keyDates.goLiveAt}
                  onChange={v => set({ keyDates: { ...s.keyDates, goLiveAt: v } })}
                />
              </div>

              <KeyDateRange
                endLabel="Waitlist close date"
                endValue={s.keyDates.waitlistCloseAt}
                startLabel="Waitlist open date"
                startValue={s.keyDates.waitlistOpenAt}
                timezone={s.timezone}
                onChangeEnd={v => set({ keyDates: { ...s.keyDates, waitlistCloseAt: v } })}
                onChangeStart={v => set({ keyDates: { ...s.keyDates, waitlistOpenAt: v } })}
              />

              <KeyDateRange
                endLabel="Membership sales end date"
                endValue={s.keyDates.salesEndAt}
                startLabel="Membership sales start date"
                startValue={s.keyDates.salesStartAt}
                timezone={s.timezone}
                onChangeEnd={v => set({ keyDates: { ...s.keyDates, salesEndAt: v } })}
                onChangeStart={v => set({ keyDates: { ...s.keyDates, salesStartAt: v } })}
              />

              <KeyDateRange
                endLabel="Promotional sale end date"
                endValue={s.keyDates.promoEndAt}
                startLabel="Promotional sale start date"
                startValue={s.keyDates.promoStartAt}
                timezone={s.timezone}
                onChangeEnd={v => set({ keyDates: { ...s.keyDates, promoEndAt: v } })}
                onChangeStart={v => set({ keyDates: { ...s.keyDates, promoStartAt: v } })}
              />

              <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 24 }}>
                <button className="cmx-btn cmx-btn-outline" type="button" onClick={() => goStep(4)}>
                  ← Back
                </button>
                <button className="cmx-btn cmx-btn-navy" type="button" onClick={() => goStep(6)}>
                  Next: Review →
                </button>
              </div>
            </div>
          )}

          {/* ══ STEP 6 ══ */}
          {step === 6 && (
            <div>
              <div className="cmx-eyebrow" style={{ marginBottom: 14 }}>
                Review Centre Configuration
              </div>

              <ReviewCard title="Centre Details" onEdit={() => setStep(1)}>
                <ReviewGrid
                  rows={[
                    ['Name', s.name || '—'],
                    ['Short Code', s.shortCode || '—'],
                    ['Status', STATUS_LABEL[s.status] ?? s.status],
                    ['Address', [s.addressLine1, s.city, s.state, s.postcode].filter(Boolean).join(', ') || '—'],
                    ['Country', COUNTRIES.find(c => c.code === s.country)?.label || '—'],
                    ['Timezone', TIMEZONES.find(t => t.value === s.timezone)?.label || s.timezone || '—'],
                    ['Phone', s.phone || '—'],
                    ['Email', s.email || '—'],
                    ['Hours', s.is24x7 ? 'Open 24/7' : `${s.operatingHours.filter(h => h.isOpen).length} days/week`],
                  ]}
                />
              </ReviewCard>

              <ReviewCard title="Facilities & Capacity" onEdit={() => setStep(2)}>
                <ReviewGrid
                  rows={[
                    ['Overall Capacity', String(capacity || '—')],
                    ['Foundation Pool', String(foundation || '—')],
                    ['Lanes', `${toNum(s.battingLanes)} batting · ${toNum(s.multipurposeLanes)} hybrid`],
                    ['Slot Duration', `${s.slotDurationMinutes} min`],
                    ['Booking Window', `${s.advanceBookingWindowDays} days`],
                    ['Facilities', s.facilities.join(', ') || '—'],
                  ]}
                />
              </ReviewCard>

              <ReviewCard title="Additional Bookable Facilities" onEdit={() => setStep(3)}>
                {s.additionalFacilities.length === 0 ? (
                  <div style={{ color: 'var(--sub)' }}>No additional facilities configured.</div>
                ) : (
                  <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                    {s.additionalFacilities.map(f => (
                      <div key={f.id} style={{ fontSize: 12.5 }}>
                        <strong>{f.name}</strong>
                        {f.type === 'gaming'
                          ? ` — ${f.psUnits ?? 0} units · ${currencySymbol}${f.chargePerHour ?? 0}/hr · ${f.openTime}–${f.closeTime}`
                          : ` — ${currencySymbol}${f.fortnightlyPrice}/slot · ${f.slotDuration} · ${f.openTime}–${f.closeTime}`}
                      </div>
                    ))}
                  </div>
                )}
              </ReviewCard>

              <ReviewCard title="Membership Plans & Capacity Allocation" onEdit={() => setStep(4)}>
                <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                  <thead>
                    <tr style={{ borderBottom: '1px solid var(--border)' }}>
                      <th
                        style={{
                          textAlign: 'left',
                          padding: '6px 8px',
                          fontSize: 11,
                          color: 'var(--sub)',
                          textTransform: 'uppercase',
                        }}
                      >
                        Plan
                      </th>
                      <th
                        style={{
                          textAlign: 'left',
                          padding: '6px 8px',
                          fontSize: 11,
                          color: 'var(--sub)',
                          textTransform: 'uppercase',
                        }}
                      >
                        Every 2 Weeks
                      </th>
                      <th
                        style={{
                          textAlign: 'left',
                          padding: '6px 8px',
                          fontSize: 11,
                          color: 'var(--sub)',
                          textTransform: 'uppercase',
                        }}
                      >
                        Slots
                      </th>
                      <th
                        style={{
                          textAlign: 'left',
                          padding: '6px 8px',
                          fontSize: 11,
                          color: 'var(--sub)',
                          textTransform: 'uppercase',
                        }}
                      >
                        Foundation?
                      </th>
                    </tr>
                  </thead>
                  <tbody>
                    {s.plans
                      .filter(p => p.enabled)
                      .map(p => {
                        const meta = catalogue.find(m => m.id === p.planId) ?? {
                          name: p.planId,
                          colour: '#9ca3af',
                        };
                        return (
                          <tr key={p.planId} style={{ borderBottom: '1px solid #f3f4f6' }}>
                            <td style={{ padding: '6px 8px' }}>
                              <span
                                style={{
                                  display: 'inline-block',
                                  width: 8,
                                  height: 8,
                                  borderRadius: '50%',
                                  background: meta.colour,
                                  marginRight: 6,
                                }}
                              />
                              {meta.name}
                            </td>
                            <td style={{ padding: '6px 8px' }}>
                              {currencySymbol}
                              {p.fortnightlyPrice}
                            </td>
                            <td style={{ padding: '6px 8px' }}>{p.allocatedSlots}</td>
                            <td style={{ padding: '6px 8px' }}>{p.isFoundationEligible ? 'Yes' : 'No'}</td>
                          </tr>
                        );
                      })}
                    {s.plans.every(p => !p.enabled) && (
                      <tr>
                        <td colSpan={4} style={{ padding: '10px 8px', color: '#dc2626' }}>
                          No plans enabled — enable at least one in step 4.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </ReviewCard>

              <ReviewCard title="Key Dates" onEdit={() => setStep(5)}>
                <ReviewGrid
                  rows={[
                    ['Centre go-live date', displayKeyDate(s.keyDates.goLiveAt, s.timezone)],
                    ['Waitlist open date', displayKeyDate(s.keyDates.waitlistOpenAt, s.timezone)],
                    ['Waitlist close date', displayKeyDate(s.keyDates.waitlistCloseAt, s.timezone)],
                    ['Membership sales start date', displayKeyDate(s.keyDates.salesStartAt, s.timezone)],
                    ['Membership sales end date', displayKeyDate(s.keyDates.salesEndAt, s.timezone)],
                    ['Promotional sale start date', displayKeyDate(s.keyDates.promoStartAt, s.timezone)],
                    ['Promotional sale end date', displayKeyDate(s.keyDates.promoEndAt, s.timezone)],
                  ]}
                />
              </ReviewCard>

              {/* Set Centre Status on Save */}
              <div
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: 12,
                  padding: 22,
                  marginBottom: 22,
                }}
              >
                <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--navy)', marginBottom: 16 }}>
                  Set Centre Status on Save
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
                  {saveStatusOptions(isEdit, currentStatus).map(opt => {
                    const meta = SAVE_STATUS_META[opt];
                    // A suspended centre going back live reads better as "Reactivate".
                    const title = opt === 'active' && currentStatus === 'suspended' ? 'Reactivate Centre' : meta.title;
                    return (
                      <StatusOption
                        key={opt}
                        checked={saveStatus === opt}
                        desc={meta.desc}
                        title={title}
                        onSelect={() => setSaveStatus(opt)}
                      />
                    );
                  })}
                </div>
              </div>

              {/* Centre-level Rules / Terms — replaces the per-facility Rules and Guidelines */}
              <div
                ref={rulesCardRef}
                style={{
                  border: '1px solid var(--border)',
                  borderRadius: 12,
                  padding: 22,
                  marginBottom: 22,
                }}
              >
                <div style={{ fontSize: 15, fontWeight: 700, color: 'var(--navy)', marginBottom: 4 }}>
                  Rules / Terms{' '}
                  {!isEdit && <span style={{ color: '#d42b2b', fontSize: '14px', fontWeight: 700 }}>*</span>}
                </div>
                <div className="cmx-hint" style={{ marginBottom: 12 }}>
                  One set of rules and terms for the whole centre — cancellation policy, facility rules, usage
                  guidelines.
                </div>
                <textarea
                  className="cmx-field"
                  placeholder="Write the rules and terms for this centre…"
                  rows={6}
                  style={{
                    width: '100%',
                    resize: 'vertical',
                    ...(showErrors && !isEdit && !s.rulesAndTerms.trim() ? { borderColor: '#dc2626' } : {}),
                  }}
                  value={s.rulesAndTerms}
                  onChange={e =>
                    // Editing the text un-ticks "reviewed" so the new wording is re-confirmed.
                    set({
                      rulesAndTerms: e.target.value,
                      rulesReviewed: false,
                      rulesReviewedAt: '',
                      rulesReviewedBy: '',
                    })
                  }
                />
                <label style={{ display: 'flex', alignItems: 'center', gap: 8, marginTop: 12, cursor: 'pointer' }}>
                  <input
                    checked={s.rulesReviewed}
                    className="h-[14px] w-[14px] accent-cmx-blue"
                    disabled={!s.rulesAndTerms.trim()}
                    type="checkbox"
                    onChange={e =>
                      set({
                        rulesReviewed: e.target.checked,
                        rulesReviewedAt: e.target.checked ? new Date().toISOString() : '',
                        rulesReviewedBy: e.target.checked ? adminEmail : '',
                      })
                    }
                  />
                  <span style={{ fontSize: 13, color: 'var(--navy)', fontWeight: 600 }}>
                    I have reviewed the rules and terms
                  </span>
                </label>
                {showErrors && s.rulesAndTerms.trim() && !s.rulesReviewed && (
                  <div style={{ color: '#dc2626', fontSize: 12, marginTop: 6 }}>
                    Tick the box to confirm you have reviewed the rules and terms.
                  </div>
                )}
                {s.rulesReviewed && s.rulesReviewedAt && (
                  <div className="cmx-hint" style={{ marginTop: 6 }}>
                    Reviewed{s.rulesReviewedBy ? ` by ${s.rulesReviewedBy}` : ''} on{' '}
                    {new Date(s.rulesReviewedAt).toLocaleString()}
                  </div>
                )}
              </div>

              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8 }}>
                <button className="cmx-btn cmx-btn-outline" type="button" onClick={() => goStep(4)}>
                  ← Back
                </button>
                <div style={{ display: 'flex', gap: 8 }}>
                  <button className="cmx-btn cmx-btn-outline" type="button" onClick={onDownloadPdf}>
                    <svg
                      fill="none"
                      height={14}
                      stroke="currentColor"
                      strokeWidth={2}
                      style={{ marginRight: 6 }}
                      viewBox="0 0 24 24"
                      width={14}
                    >
                      <path d="M21 15v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4" strokeLinecap="round" strokeLinejoin="round" />
                      <polyline points="7 10 12 15 17 10" strokeLinecap="round" strokeLinejoin="round" />
                      <line strokeLinecap="round" x1="12" x2="12" y1="15" y2="3" />
                    </svg>
                    Download PDF
                  </button>
                  <button className="cmx-btn cmx-btn-outline" disabled={saving} type="button" onClick={requestClose}>
                    Cancel
                  </button>
                  <button
                    className="cmx-btn cmx-btn-navy"
                    disabled={saving}
                    style={{ padding: '8px 20px' }}
                    type="button"
                    onClick={save}
                  >
                    <svg
                      fill="none"
                      height={14}
                      stroke="currentColor"
                      strokeWidth={2}
                      style={{ marginRight: 6 }}
                      viewBox="0 0 24 24"
                      width={14}
                    >
                      <path
                        d="M19 21H5a2 2 0 01-2-2V5a2 2 0 012-2h11l5 5v11a2 2 0 01-2 2z"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                      />
                      <polyline points="17 21 17 13 7 13 7 21" strokeLinecap="round" strokeLinejoin="round" />
                      <polyline points="7 3 7 8 15 8" strokeLinecap="round" strokeLinejoin="round" />
                    </svg>
                    {saving ? 'Saving…' : isEdit ? 'Save Changes' : 'Create Centre'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Success modal — shown on 201, then returns to the grid + refreshes the list */}
      {savedAs && (
        <div
          aria-modal="true"
          role="dialog"
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 600, // must sit above the drawer (z-index 501), else it's hidden behind the form
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            background: 'rgba(15,23,42,0.5)',
          }}
        >
          <div
            style={{
              width: 'min(440px, 92vw)',
              background: '#fff',
              borderRadius: 16,
              padding: '28px 26px',
              textAlign: 'center',
              boxShadow: '0 20px 50px rgba(0,0,0,0.25)',
            }}
          >
            <div
              style={{
                width: 56,
                height: 56,
                margin: '0 auto 14px',
                borderRadius: 16,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                background:
                  savedAs === 'active'
                    ? '#d0f0f0'
                    : savedAs === 'suspended'
                      ? '#fee2e2'
                      : savedAs === 'staging'
                        ? '#ecedf4'
                        : '#fef3c7',
                color:
                  savedAs === 'active'
                    ? '#008482'
                    : savedAs === 'suspended'
                      ? '#dc2626'
                      : savedAs === 'staging'
                        ? '#21295a'
                        : '#d97706',
              }}
            >
              <svg fill="none" height={28} stroke="currentColor" strokeWidth={2.2} viewBox="0 0 24 24" width={28}>
                {savedAs === 'active' ? (
                  <path d="M20 6L9 17l-5-5" strokeLinecap="round" strokeLinejoin="round" />
                ) : savedAs === 'suspended' ? (
                  <>
                    <circle cx="12" cy="12" r="9" />
                    <line strokeLinecap="round" x1="9" x2="9" y1="9" y2="15" />
                    <line strokeLinecap="round" x1="15" x2="15" y1="9" y2="15" />
                  </>
                ) : (
                  <path
                    d="M14 2H6a2 2 0 00-2 2v16a2 2 0 002 2h12a2 2 0 002-2V8l-6-6zM14 2v6h6"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                  />
                )}
              </svg>
            </div>
            <p style={{ fontSize: 17, fontWeight: 700, color: 'var(--navy)' }}>
              {savedAs === 'active'
                ? isEdit
                  ? currentStatus === 'suspended'
                    ? 'Centre Reactivated!'
                    : 'Centre Activated!'
                  : 'Centre Created!'
                : savedAs === 'suspended'
                  ? 'Centre Suspended'
                  : savedAs === 'staging'
                    ? 'Centre Sent to Staging'
                    : isEdit
                      ? 'Changes Saved'
                      : 'Centre Saved as Draft'}
            </p>
            <p style={{ marginTop: 6, fontSize: 13, lineHeight: 1.6, color: 'var(--sub)' }}>
              {savedAs === 'active'
                ? 'The centre is live and visible to assigned staff.'
                : savedAs === 'suspended'
                  ? 'The centre is suspended and hidden from members. You can re-activate it anytime.'
                  : savedAs === 'staging'
                    ? 'The centre is staged for review — still invisible to members until activated.'
                    : 'The centre is saved as a draft. Complete setup and activate it when ready.'}
            </p>
            <button
              className="cmx-btn cmx-btn-navy"
              style={{ marginTop: 18, width: '100%', justifyContent: 'center' }}
              type="button"
              onClick={() => onSaved(savedAs === 'active')}
            >
              {isEdit ? 'Back to Centre' : 'Back to Centres'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};

/* ── Searchable Country select (Details step) — a text input that filters
   COUNTRIES as you type, instead of a plain native <select>. COUNTRIES now
   covers every real-world country (see constants.ts), so search is what
   makes the list usable rather than a nice-to-have. ── */
const CountrySearchSelect: React.FC<{
  value: string;
  onChange: (code: string) => void;
  hasError?: boolean;
}> = ({ value, onChange, hasError }) => {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const wrapRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const onDocMouseDown = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) {
        setOpen(false);
        setQuery('');
      }
    };
    document.addEventListener('mousedown', onDocMouseDown);
    return () => document.removeEventListener('mousedown', onDocMouseDown);
  }, []);

  const selected = COUNTRIES.find(c => c.code === value);
  const filtered = COUNTRIES.filter(c => c.label.toLowerCase().includes(query.trim().toLowerCase()));

  return (
    <div ref={wrapRef} style={{ position: 'relative' }}>
      <input
        autoComplete="off"
        className="cmx-field"
        placeholder="Search country…"
        style={hasError ? { borderColor: '#dc2626' } : undefined}
        type="text"
        value={open ? query : (selected?.label ?? '')}
        onChange={e => setQuery(e.target.value)}
        onFocus={() => {
          setOpen(true);
          setQuery('');
        }}
      />
      {open && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            zIndex: 20,
            background: '#fff',
            border: '1px solid var(--border)',
            borderRadius: 8,
            maxHeight: 220,
            overflowY: 'auto',
            boxShadow: '0 8px 20px rgba(0,0,0,.1)',
          }}
        >
          {filtered.length === 0 && (
            <div style={{ padding: '10px 12px', fontSize: 12.5, color: 'var(--sub)' }}>No matching country</div>
          )}
          {filtered.map(c => (
            <button
              key={c.code}
              style={{
                display: 'block',
                width: '100%',
                textAlign: 'left',
                padding: '9px 12px',
                background: c.code === value ? 'rgba(37,99,235,0.06)' : '#fff',
                border: 'none',
                cursor: 'pointer',
                fontSize: 13,
                color: 'var(--navy)',
              }}
              type="button"
              onClick={() => {
                onChange(c.code);
                setOpen(false);
                setQuery('');
              }}
            >
              {c.label}
            </button>
          ))}
        </div>
      )}
    </div>
  );
};

/* ── Review helpers ── */
const StatusOption: React.FC<{ checked: boolean; title: string; desc: string; onSelect: () => void }> = ({
  checked,
  title,
  desc,
  onSelect,
}) => (
  // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
  <div
    style={{
      display: 'flex',
      gap: 12,
      alignItems: 'flex-start',
      border: `1px solid ${checked ? 'var(--blue)' : 'var(--border)'}`,
      borderRadius: 10,
      padding: '16px 18px',
      cursor: 'pointer',
      background: checked ? 'rgba(37,99,235,0.04)' : '#fff',
      transition: 'border-color .15s, background .15s',
    }}
    onClick={onSelect}
  >
    <span
      style={{
        flexShrink: 0,
        marginTop: 2,
        width: 18,
        height: 18,
        borderRadius: '50%',
        border: `2px solid ${checked ? 'var(--blue)' : 'var(--muted)'}`,
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {checked && <span style={{ width: 9, height: 9, borderRadius: '50%', background: 'var(--blue)' }} />}
    </span>
    <div>
      <div style={{ fontSize: 14, fontWeight: 700, color: 'var(--navy)' }}>{title}</div>
      <div style={{ fontSize: 12.5, color: 'var(--sub)', marginTop: 3, lineHeight: 1.5 }}>{desc}</div>
    </div>
  </div>
);

const ReviewCard: React.FC<{ title: string; onEdit?: () => void; children: React.ReactNode }> = ({
  title,
  onEdit,
  children,
}) => {
  const [open, setOpen] = useState(true);
  return (
    <div style={{ border: '1px solid var(--border)', borderRadius: 10, overflow: 'hidden', marginBottom: 14 }}>
      <div
        style={{
          background: 'var(--navy)',
          padding: '12px 16px',
          display: 'flex',
          justifyContent: 'space-between',
          alignItems: 'center',
        }}
      >
        <button
          style={{
            fontSize: 13,
            fontWeight: 700,
            color: '#fff',
            background: 'none',
            border: 'none',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            gap: 6,
          }}
          type="button"
          onClick={() => setOpen(o => !o)}
        >
          <span style={{ transform: open ? 'rotate(90deg)' : 'none', transition: 'transform .15s' }}>›</span>
          {title}
        </button>
        {onEdit && (
          <button
            style={{ fontSize: 11, color: '#94a3b8', background: 'none', border: 'none', cursor: 'pointer' }}
            type="button"
            onClick={onEdit}
          >
            Edit
          </button>
        )}
      </div>
      {open && <div style={{ padding: '14px 16px', fontSize: 12.5 }}>{children}</div>}
    </div>
  );
};

const ReviewGrid: React.FC<{ rows: [string, string][] }> = ({ rows }) => (
  <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
    {rows.map(([k, v]) => (
      <div key={k}>
        <div style={{ fontSize: 10.5, color: 'var(--muted)', textTransform: 'uppercase', letterSpacing: '.04em' }}>
          {k}
        </div>
        <div style={{ fontSize: 12.5, color: 'var(--navy)', fontWeight: 500 }}>{v}</div>
      </div>
    ))}
  </div>
);

const KeyDateField: React.FC<{
  label: string;
  timezone: string;
  value: string | undefined;
  onChange: (isoOrUndefined: string | undefined) => void;
  errorMessage?: string;
}> = ({ label, timezone, value, onChange, errorMessage }) => (
  <label className="flex flex-col gap-1">
    <span className="cmx-field-label">{label}</span>
    <input
      className="cmx-field"
      style={errorMessage ? { borderColor: '#dc2626' } : undefined}
      type="datetime-local"
      value={utcIsoToLocal(value, timezone)}
      onChange={e => onChange(localToUtcIso(e.target.value, timezone))}
    />
    {errorMessage && <div style={{ fontSize: 11, color: '#dc2626' }}>{errorMessage}</div>}
  </label>
);

const KeyDateRange: React.FC<{
  startLabel: string;
  endLabel: string;
  timezone: string;
  startValue: string | undefined;
  endValue: string | undefined;
  onChangeStart: (isoOrUndefined: string | undefined) => void;
  onChangeEnd: (isoOrUndefined: string | undefined) => void;
}> = ({ startLabel, endLabel, timezone, startValue, endValue, onChangeStart, onChangeEnd }) => {
  // ISO 8601 strings sort lexicographically in chronological order — plain string
  // comparison is safe here, no Date parsing needed.
  const rangeInvalid = Boolean(startValue && endValue && endValue <= startValue);
  return (
    <div style={{ marginBottom: rangeInvalid ? 4 : 14 }}>
      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 14 }}>
        <KeyDateField label={startLabel} timezone={timezone} value={startValue} onChange={onChangeStart} />
        <KeyDateField label={endLabel} timezone={timezone} value={endValue} onChange={onChangeEnd} />
      </div>
      {rangeInvalid && (
        <div style={{ fontSize: 11, color: '#dc2626', marginTop: 4 }}>
          &quot;{endLabel}&quot; must be after &quot;{startLabel}&quot;.
        </div>
      )}
    </div>
  );
};

export default NewCentreWizard;
