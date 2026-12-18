import type { ApiProduct } from '../../store/centres/types';

/**
 * A pay-per-booking room (podcast / meeting / gaming / custom) keeps its hourly price in
 * `slotPricing.default.price`. A room saved before that change may still have it only in
 * `pricing.perHour`, so fall back to that until the room is next saved.
 */
export const hourlyPriceOf = (p?: ApiProduct | null): number | null => {
  const price = p?.slotPricing?.default?.price;
  if (typeof price === 'number') return price;
  const legacy = (p?.pricing as { perHour?: number } | undefined)?.perHour;
  return typeof legacy === 'number' ? legacy : null;
};

export const hourlyCurrencyOf = (p: ApiProduct | null | undefined, fallback: string): string =>
  p?.slotPricing?.default?.currency || (p?.pricing as { currency?: string } | undefined)?.currency || fallback;
