/**
 * Reverse of `buildCreatePayload` — maps a backend `CentreBundle` (returned by
 * /admin/centres/details) back onto the flat `WizardState` so the New Centre
 * wizard can open pre-filled for editing / activating an existing draft.
 *
 * Best-effort: fields the wizard never persisted to the bundle (the facilities
 * chip list, additional bookable facilities) fall back to sensible defaults —
 * the bundle is the source of truth for everything else.
 */
import { COUNTRY_ISO3_TO_CODE, DAYS } from '../constants';
import { annualOverrideOf, gapHoursByPlanOf, gymDiscountPctOf, gymModelOf, isGymProduct } from '../gymProduct';
import { hourlyPriceOf } from '../roomProduct';

import { makeAdditionalFacility } from './AdditionalFacilitiesStep';

import type {
  AdditionalFacility,
  AdditionalFacilityType,
  ApiGymPricing,
  ApiMembership,
  ApiProduct,
  CentreBundle,
  OperatingHoursDay,
  OperatingHoursMap,
  WizardPlanRow,
  WizardState,
} from '../../../store/centres/types';

const DAY_KEYS: (keyof OperatingHoursMap)[] = [
  'monday',
  'tuesday',
  'wednesday',
  'thursday',
  'friday',
  'saturday',
  'sunday',
];

const num = (v: unknown): number => {
  const n = typeof v === 'number' ? v : parseFloat(String(v ?? ''));
  return Number.isFinite(n) ? n : 0;
};

/** Present (not null/undefined) — used to keep guest-pricing blank when unset. */
const hasVal = (v: unknown): boolean => v !== undefined && v !== null;

/** Products already surfaced via the Lanes step — never reconstructed as additional facilities. */
const LANE_PRODUCT_CODES = new Set(['batting', 'bowling', 'hybrid', 'multipurpose']);

/** Map a product's `code` back to the wizard's facility type — mirrors productCodeFor in buildCreatePayload.ts. */
const facilityTypeFromCode = (code: string): AdditionalFacilityType => {
  const c = code.toLowerCase();
  if (c === 'gym') return 'gym';
  if (c === 'gaming') return 'gaming';
  if (c.startsWith('podcastroom')) return 'podcast';
  if (c.startsWith('meetingroom')) return 'meeting';
  return 'custom';
};

/**
 * Rebuild the wizard's additional-facilities list from the real `product` docs
 * (bundle.products) so editing a centre shows the ones already configured. Best-effort:
 * the real docs' nested shape (slotPricing/sessionRules/guestPolicy) is mapped back onto
 * the wizard's flatter fields — see buildCreatePayload.ts's buildProducts for the forward
 * direction. Note products are CREATE-ONLY on save (see facility_models.py), so re-saving
 * an unchanged facility here never overwrites its real DB values.
 */
const gymPricingOf = (p: ApiProduct): ApiGymPricing => (p.pricing ?? {}) as ApiGymPricing;

const productsToAdditional = (products: ApiProduct[] | undefined): AdditionalFacility[] => {
  const out: AdditionalFacility[] = [];
  (products ?? []).forEach((p, i) => {
    const code = (p.code ?? '').toLowerCase();
    if (!code || LANE_PRODUCT_CODES.has(code)) return;
    const type = facilityTypeFromCode(code);
    const base = makeAdditionalFacility(type, i + 1);

    const images = (p.images ?? []).map(img => ({ blobName: img.blobName, previewUrl: img.url }));

    if (isGymProduct(p)) {
      // Membership add-on shape (addonPricing/freeTrial/ageRules/pinRules) —
      // distinct from the pay-per-slot mapping below. See buildProducts in
      // buildCreatePayload.ts for the forward direction.
      out.push({
        ...base,
        name: p.name || base.name,
        description: p.description ?? base.description,
        images,
        bookingModel: 'membership_addon',
        annualDiscountPct: hasVal(gymDiscountPctOf(p)) ? num(gymDiscountPctOf(p)) : base.annualDiscountPct,
        gymModel: gymModelOf(p),
        openTime: p.openTime ?? base.openTime,
        closeTime: p.closeTime ?? base.closeTime,
        fortnightlyPrice: hasVal(
          (p.pricing as { individual?: { fortnightly?: number } } | undefined)?.individual?.fortnightly
        )
          ? num((p.pricing as { individual?: { fortnightly?: number } } | undefined)?.individual?.fortnightly)
          : base.fortnightlyPrice,
        // No override flag is stored any more: a saved annual price that differs from the
        // calculated one is an admin-typed override (legacy docs still carry the flag).
        annualPrice: hasVal(p.addonPricing?.annualPriceOverride)
          ? num(p.addonPricing?.annualPriceOverride)
          : (annualOverrideOf(
              gymPricingOf(p).individual?.fortnightly,
              gymDiscountPctOf(p),
              gymPricingOf(p).individual?.annual
            ) ?? base.annualPrice),
        bundledFortnightlyPrice: hasVal(gymPricingOf(p).bundled?.fortnightly)
          ? num(gymPricingOf(p).bundled?.fortnightly)
          : base.bundledFortnightlyPrice,
        bundledAnnualPrice:
          annualOverrideOf(
            gymPricingOf(p).bundled?.fortnightly,
            gymDiscountPctOf(p),
            gymPricingOf(p).bundled?.annual
          ) ?? base.bundledAnnualPrice,
        bundledMinMembers: hasVal(gymPricingOf(p).bundled?.minMembers)
          ? num(gymPricingOf(p).bundled?.minMembers)
          : base.bundledMinMembers,
        bundledMaxMembers: hasVal(gymPricingOf(p).bundled?.maxMembers)
          ? num(gymPricingOf(p).bundled?.maxMembers)
          : base.bundledMaxMembers,
        slotDuration: hasVal(p.sessionRules?.durationMinutes)
          ? `${p.sessionRules?.durationMinutes} minutes`
          : base.slotDuration,
        slotStartIntervalMinutes: hasVal(p.sessionRules?.slotIncrementMinutes)
          ? num(p.sessionRules?.slotIncrementMinutes)
          : base.slotStartIntervalMinutes,
        maxMembersPerSlot: hasVal(p.sessionRules?.slotCapacity)
          ? num(p.sessionRules?.slotCapacity)
          : base.maxMembersPerSlot,
        gapHoursByPlan: p.sessionRules?.bookingFrequency
          ? gapHoursByPlanOf(p.sessionRules.bookingFrequency)
          : base.gapHoursByPlan,
        advanceBookingDays: hasVal(p.sessionRules?.advanceBookingDays)
          ? num(p.sessionRules?.advanceBookingDays)
          : base.advanceBookingDays,
        guestSessionPrice: hasVal(p.guestPolicy?.additionalGuestPrice)
          ? num(p.guestPolicy?.additionalGuestPrice)
          : base.guestSessionPrice,
        freeGuestVisits: hasVal(p.guestPolicy?.freeGuestsPerBillingCycle)
          ? num(p.guestPolicy?.freeGuestsPerBillingCycle)
          : base.freeGuestVisits,
        freeGymEntryWithLaneBooking: p.guestPolicy?.laneGuestFreeGymSameDay ?? base.freeGymEntryWithLaneBooking,
        freeTrialSlots: (p.freeTrial?.slotsPerMembershipLifetime ?? base.freeTrialSlots) as 0 | 1 | 2,
        minimumAge: hasVal(p.ageRules?.minAge) ? num(p.ageRules?.minAge) : base.minimumAge,
        parentPresentFrom: hasVal(p.ageRules?.supervisedRange?.min)
          ? num(p.ageRules?.supervisedRange?.min)
          : base.parentPresentFrom,
        parentPresentTo: hasVal(p.ageRules?.supervisedRange?.max)
          ? num(p.ageRules?.supervisedRange?.max)
          : base.parentPresentTo,
        consentFrom: hasVal(p.ageRules?.consentRange?.min) ? num(p.ageRules?.consentRange?.min) : base.consentFrom,
        consentTo: hasVal(p.ageRules?.consentRange?.max) ? num(p.ageRules?.consentRange?.max) : base.consentTo,
        gymPinBefore: hasVal(
          (p.accessControl as Record<string, { preAccessTime?: number }> | undefined)?.[p.code ?? '']?.preAccessTime
        )
          ? num(
              (p.accessControl as Record<string, { preAccessTime?: number }> | undefined)?.[p.code ?? '']?.preAccessTime
            )
          : base.gymPinBefore,
        facilityPinBefore: hasVal(
          (p.accessControl as Record<string, { preAccessTime?: number }> | undefined)?.mainDoor?.preAccessTime
        )
          ? num((p.accessControl as Record<string, { preAccessTime?: number }> | undefined)?.mainDoor?.preAccessTime)
          : base.facilityPinBefore,
        inductionRequired: p.inductionRequired ?? base.inductionRequired,
      });
      return;
    }

    // Pay-per-slot is hourly on every stored doc now (pricing.perHour, a member
    // picks any whole hour count in sessionRules.minHours..maxHours) — and
    // accessControl is the SAME per-door map shape addon facilities use.
    // The hourly price is in slotPricing.default.price (older rooms: pricing.perHour).
    const hourlyPrice = hourlyPriceOf(p);
    const bookingLimits = {
      sessionDurationMinutes: hasVal(p.sessionRules?.durationMinutes)
        ? num(p.sessionRules?.durationMinutes)
        : undefined,
      maxActiveBookings: hasVal(p.sessionRules?.maxActiveBookings) ? num(p.sessionRules?.maxActiveBookings) : undefined,
      editCancelCutoffMinutes: hasVal(p.sessionRules?.editCancelCutoffMinutes)
        ? num(p.sessionRules?.editCancelCutoffMinutes)
        : undefined,
    };
    const access = p.accessControl as Record<string, { preAccessTime?: number }> | undefined;
    const doorPinBefore = hasVal(access?.[p.code ?? '']?.preAccessTime)
      ? num(access?.[p.code ?? '']?.preAccessTime)
      : base.doorPinBefore;
    const roomFacilityPinBefore = hasVal(access?.mainDoor?.preAccessTime)
      ? num(access?.mainDoor?.preAccessTime)
      : base.roomFacilityPinBefore;

    if (type === 'gaming') {
      // Gaming's own fields (psUnits/chargePerHour/minSession/maxSession) are
      // the wizard's UI for the same hourly pricing — see buildCreatePayload.ts's
      // toHours for the forward (hours → "N minutes") direction.
      out.push({
        ...base,
        name: p.name || base.name,
        description: p.description ?? base.description,
        images,
        bookingModel: 'pay_per_slot',
        chargePerHour: hasVal(hourlyPrice) ? num(hourlyPrice) : base.chargePerHour,
        ...bookingLimits,
        psUnits: hasVal(p.totalCapacity) ? num(p.totalCapacity) : base.psUnits,
        minSession: hasVal(p.sessionRules?.minHours)
          ? `${num(p.sessionRules?.minHours) * 60} minutes`
          : base.minSession,
        maxSession: hasVal(p.sessionRules?.maxHours)
          ? `${num(p.sessionRules?.maxHours) * 60} minutes`
          : base.maxSession,
        doorPinBefore,
        roomFacilityPinBefore,
      });
      return;
    }

    // podcast / meeting / custom-pay-per-slot.
    out.push({
      ...base,
      name: p.name || base.name,
      description: p.description ?? base.description,
      images,
      bookingModel: 'pay_per_slot',
      fortnightlyPrice: hasVal(hourlyPrice) ? num(hourlyPrice) : base.fortnightlyPrice,
      ...bookingLimits,
      guestSessionPrice: hasVal(p.guestPolicy?.additionalGuestPrice)
        ? num(p.guestPolicy?.additionalGuestPrice)
        : base.guestSessionPrice,
      totalCapacity: hasVal(p.totalCapacity) ? num(p.totalCapacity) : base.totalCapacity,
      concurrentCapacity: hasVal(p.sessionRules?.slotCapacity)
        ? num(p.sessionRules?.slotCapacity)
        : base.concurrentCapacity,
      maxBookableHours: hasVal(p.sessionRules?.maxHours) ? num(p.sessionRules?.maxHours) : base.maxBookableHours,
      maxBookingsPerDay: hasVal(p.sessionRules?.maxBookingsPerDay)
        ? num(p.sessionRules?.maxBookingsPerDay)
        : base.maxBookingsPerDay,
      advanceBookingDays: hasVal(p.sessionRules?.advanceBookingDays)
        ? num(p.sessionRules?.advanceBookingDays)
        : base.advanceBookingDays,
      doorPinBefore,
      roomFacilityPinBefore,
    });
  });
  return out;
};

/** Parse a "HH:MM-HH:MM" range into [open, close]; falls back to sane defaults. */
const splitRange = (range: string | undefined): [string, string] => {
  const m = /^(\d{2}:\d{2})-(\d{2}:\d{2})$/.exec(range ?? '');
  return m ? [m[1], m[2]] : ['06:00', '23:00'];
};

const toWizardHours = (hours: OperatingHoursMap | undefined): OperatingHoursDay[] =>
  DAYS.map((_, day) => {
    const ranges = hours?.[DAY_KEYS[day]] ?? [];
    const [openTime, closeTime] = splitRange(ranges[0]);
    return { day, openTime, closeTime, isOpen: ranges.length > 0 };
  });

const is24x7Hours = (hours: OperatingHoursMap | undefined): boolean =>
  !!hours &&
  DAY_KEYS.every(k => {
    const [range] = hours[k] ?? [];
    return range === '00:00-24:00' || range === '00:00-23:59';
  });

/** Inverse of buildCreatePayload.ts's toIso3 — maps a stored ISO alpha-3 code
 * (either case) back to the wizard dropdown's code so the Country <select>
 * shows the right option when editing an existing centre. */
const fromIso3 = (code: string): string => COUNTRY_ISO3_TO_CODE[code.toUpperCase()] ?? code;

/** Real membership docs nest guest pricing under guestBookingRules.pricing
 * (firstGuest / additionalGuests.discount), and the extra-session cost under
 * a SIBLING slotPurchaseRules.price — not flat fields directly on
 * guestBookingRules. Matches the shape centres/plans/index.tsx, the
 * Membership Plans "Guest Charges" tab, and mapApiPlan.ts all already read
 * (see buildCreatePayload.ts's buildMemberships, which writes this same shape). */
const guestRulesOf = (
  m: ApiMembership
): { firstGuestFee: unknown; additionalGuestDiscountPct: unknown; extraSessionCost: unknown } => {
  const bookingRules = (m.bookingRules ?? {}) as {
    guestBookingRules?: { pricing?: { firstGuest?: unknown; additionalGuests?: { discount?: unknown } } };
    slotPurchaseRules?: { price?: unknown };
  };
  const pricing = bookingRules.guestBookingRules?.pricing ?? {};
  return {
    firstGuestFee: pricing.firstGuest,
    additionalGuestDiscountPct: pricing.additionalGuests?.discount,
    extraSessionCost: bookingRules.slotPurchaseRules?.price,
  };
};

export function bundleToWizardState(bundle: CentreBundle): WizardState {
  const { facility, lanes, memberships, membershipSalesFlow } = bundle;
  const addr = facility.address;
  const slotCfg = (facility.slotScheduleConfig ?? {}) as Record<string, unknown>;
  const capacityPlans = membershipSalesFlow?.capacity?.plans ?? {};
  const reg = memberships[0]
    ? guestRulesOf(memberships[0])
    : { firstGuestFee: undefined, additionalGuestDiscountPct: undefined, extraSessionCost: undefined };

  const laneCount = (type: string) => lanes.filter(l => l.laneType === type).length;
  // Capacity source of truth is the sales-flow doc; fall back to the value mirrored
  // onto the facility doc (facility.capacity.overallCapacity) when the sales-flow is absent.
  const totalCapacity = num(membershipSalesFlow?.capacity?.total) || num(facility.capacity?.overallCapacity);

  // The saved per-plan allocation lives in capacity.plans. Backends may key it by
  // plan id, membership code, or name — try each. Returns null when truly absent
  // (vs. 0) so we never confuse "unallocated" with "missing data".
  const lookupAlloc = (planId: string, m: ApiMembership): number | null => {
    for (const key of [planId, m.code, m.name]) {
      if (key && Object.prototype.hasOwnProperty.call(capacityPlans, key)) {
        return num(capacityPlans[key]);
      }
    }
    return null;
  };

  // Pass 1: one row per ACTUAL enabled membership on this centre — not filtered
  // through any fixed catalogue, so a plan created after this centre was set up
  // (or one whose code was never in the old static PLAN_CATALOGUE) still shows
  // up correctly when editing. Record which ones had no saved allocation.
  // The currency this centre's prices are actually saved in — read back from its
  // own plans so editing never relabels (or reinterprets) existing amounts.
  const savedCurrency =
    memberships
      .map(m => String((m.pricing?.regular as { currency?: unknown } | undefined)?.currency ?? '').toUpperCase())
      .find(Boolean) || undefined;
  const unknownAlloc: string[] = [];
  let knownAllocSum = 0;
  const plans: WizardPlanRow[] = memberships.map(m => {
    const regular = (m.pricing?.regular ?? {}) as Record<string, unknown>;
    const guest = guestRulesOf(m);
    const countries = ((m.accessControl as Record<string, unknown>)?.availableCountries as string[]) ?? ['all'];
    const alloc = lookupAlloc(m.code, m);
    if (alloc === null) unknownAlloc.push(m.code);
    else knownAllocSum += alloc;
    const allocatedSlots = alloc ?? 0;
    return {
      planId: m.code,
      enabled: true,
      fortnightlyPrice: num(regular.fortnightly),
      // This centre's OWN saved choice — distinct from the global template's
      // offersAnnual, since a centre can turn annual off even where the
      // template offers it (default to offered when the doc predates this field).
      offersAnnual: (m.pricing?.billingCycles ?? ['fortnightly', 'annual']).includes('annual'),
      annualPrice: num(regular.annual),
      allocatedSlots,
      // registrationFee is an object on real docs ({enabled, amount, ...}, see
      // buildCreatePayload.ts's buildMemberships) — a bare number is only ever a
      // legacy/malformed doc, tolerated as a fallback.
      joiningFee: num((m.registrationFee as { amount?: unknown })?.amount ?? m.registrationFee),
      // Not carried on ApiMembership — best-effort default; user can re-set in step 4.
      isFoundationEligible: false,
      availableCountries: countries.length ? countries : ['all'],
      firstGuestFee: hasVal(guest.firstGuestFee) ? num(guest.firstGuestFee) : null,
      additionalGuestDiscountPct: hasVal(guest.additionalGuestDiscountPct)
        ? num(guest.additionalGuestDiscountPct)
        : null,
      extraSessionCost: hasVal(guest.extraSessionCost) ? num(guest.extraSessionCost) : null,
    };
  });

  // Pass 2: for plans with no saved allocation, share out the remaining capacity
  // rather than each defaulting to its (large) catalogue slot count — which would
  // otherwise blow past a small total and falsely trip over-allocation on load.
  if (unknownAlloc.length && totalCapacity > 0) {
    const leftover = Math.max(totalCapacity - knownAllocSum, 0);
    const per = Math.floor(leftover / unknownAlloc.length);
    plans.forEach(p => {
      if (unknownAlloc.includes(p.planId)) p.allocatedSlots = per;
    });
  }

  return {
    wizardId: null,
    name: facility.name ?? '',
    shortCode: (facility.code ?? '').toUpperCase(),
    status: facility.status === 'active' ? 'active' : facility.status === 'suspended' ? 'suspended' : 'draft',
    addressLine1: addr?.street ?? '',
    addressLine2: '',
    city: addr?.city ?? facility.cityCode ?? '',
    state: addr?.state ?? facility.stateCode ?? '',
    postcode: addr?.postcode ?? '',
    country: fromIso3(addr?.country || facility.countryCode || ''),
    timezone: facility.timezone ?? '',
    phone: facility.contact?.phones?.[0]?.phone ?? '',
    email: facility.contact?.email ?? '',
    is24x7: is24x7Hours(facility.operatingHours),
    operatingHours: toWizardHours(facility.operatingHours),
    overallCapacity: totalCapacity || '',
    foundationPool:
      num(facility.freeSolts) ||
      num((membershipSalesFlow?.foundationMembership as Record<string, unknown>)?.pool) ||
      '',
    freeSlots: num(facility.freeSlots) || '',
    rulesAndTerms: facility.rulesAndTerms ?? '',
    rulesReviewed: Boolean(facility.rulesAndTerms?.trim() && facility.rulesReviewedAt),
    rulesReviewedAt: facility.rulesReviewedAt ?? '',
    rulesReviewedBy: facility.rulesReviewedBy ?? '',
    battingLanes: laneCount('batting'),
    // Real lane documents use "hybrid" — see buildCreatePayload.ts.
    multipurposeLanes: laneCount('hybrid'),
    facilities: facility.amenities?.length ? facility.amenities : ['Batting Lanes', 'Hybrid Lanes'],
    slotDurationMinutes: num(slotCfg.slotDurationMinutes) || 45,
    advanceBookingWindowDays: num(slotCfg.advanceBookingWindowDays) || 7,
    additionalFacilities: productsToAdditional(bundle.products),
    plans,
    currency: savedCurrency,
    firstGuestFee: hasVal(reg.firstGuestFee) ? num(reg.firstGuestFee) : null,
    additionalGuestDiscountPct: hasVal(reg.additionalGuestDiscountPct) ? num(reg.additionalGuestDiscountPct) : null,
    extraSessionCost: hasVal(reg.extraSessionCost) ? num(reg.extraSessionCost) : null,
    keyDates: facility.keyDates ?? {},
  };
}
