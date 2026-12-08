import type { ApiGymModel, ApiGymPricing, ApiProduct } from '../../store/centres/types';

/** Options for the "Model" dropdown shown under Booking Model → Membership Add-On. */
export const GYM_MODEL_OPTIONS: { value: ApiGymModel; label: string }[] = [
  { value: 'individual', label: 'Individual' },
  { value: 'bundled', label: 'Bundled' },
  { value: 'both', label: 'Both' },
];

/**
 * A gym / membership add-on is recognised by `subType: "gym"` — the stored doc no longer
 * carries `bookingModel`. The legacy `bookingModel === "membership_addon"` is still
 * honoured so gyms saved before this change keep working until they are next edited.
 */
export const isGymProduct = (p?: Pick<ApiProduct, 'subType' | 'bookingModel'> | null): boolean =>
  p?.subType === 'gym' || p?.bookingModel === 'membership_addon';

const gymPricing = (p?: ApiProduct | null): ApiGymPricing => (p?.pricing ?? {}) as ApiGymPricing;

/** The gym's model: the stored value, else inferred from which price blocks exist. */
export const gymModelOf = (p?: ApiProduct | null): ApiGymModel => {
  if (p?.model === 'individual' || p?.model === 'bundled' || p?.model === 'both') return p.model;
  const pricing = gymPricing(p);
  if (pricing.individual && pricing.bundled) return 'both';
  return pricing.bundled ? 'bundled' : 'individual';
};

/** Annual discount %: stored inside pricing.*.savings (reference shape), else the legacy top-level field. */
export const gymDiscountPctOf = (p?: ApiProduct | null): number | null => {
  const pricing = gymPricing(p);
  const pct = (pricing.individual ?? pricing.bundled)?.savings?.annual?.percentage;
  return typeof pct === 'number' ? pct : (p?.annualDiscountPct ?? null);
};

/**
 * The annual price an admin typed by hand. No separate flag is stored any more, so it is
 * recovered: if the saved annual price differs from fortnightly × 26 less the discount,
 * it must have been typed; if it matches, it was calculated (return null = "use calculated").
 */
export const annualOverrideOf = (
  fortnightly: number | null | undefined,
  discountPct: number | null | undefined,
  annual: number | null | undefined
): number | null => {
  if (typeof annual !== 'number' || typeof fortnightly !== 'number') return null;
  const calculated = Math.round(fortnightly * 26 * (1 - (discountPct ?? 0) / 100) * 100) / 100;
  return Math.abs(annual - calculated) > 0.011 ? annual : null;
};

/** Per-plan minimum gap hours from bookingFrequency, whether stored as a number (old) or
 * `{ maxSessionsPerDay, minGapHours }` (reference shape). */
export const gapHoursByPlanOf = (
  frequency: NonNullable<ApiProduct['sessionRules']>['bookingFrequency'] | undefined
): Record<string, number> => {
  const out: Record<string, number> = {};
  Object.entries(frequency ?? {}).forEach(([plan, value]) => {
    const hours = typeof value === 'number' ? value : value?.minGapHours;
    if (typeof hours === 'number') out[plan] = hours;
  });
  return out;
};
