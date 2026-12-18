/**
 * Single source of truth for a membership plan's colour.
 *
 * Every screen (Membership Plans, Plans & Pricing, New Centre wizard, Slot
 * Allocation bar, centre cards, reports) must call `getPlanColour` so a plan
 * looks the same everywhere.
 *
 *  - The five original plans keep the colours they always had.
 *  - Any other plan is auto-assigned a colour from a fixed palette, picked by
 *    a stable hash of its code — the same plan always gets the same colour,
 *    regardless of list order, centre or screen.
 *
 * The key is normalised (lower-case, letters/digits only) so a plan code
 * ("nightowl") and its display name ("Night Owl") resolve to the same colour.
 */

const LEGACY_PLAN_COLOURS: Record<string, string> = {
  premium: '#21295A',
  standard: '#008482',
  offpeak: '#d97706',
  nightowl: '#0891b2',
  family: '#7c3aed',
};

// Distinct from the five legacy colours and from each other.
const AUTO_PALETTE = [
  '#d42b2b',
  '#059669',
  '#be185d',
  '#2563eb',
  '#ca8a04',
  '#0d9488',
  '#c2410c',
  '#4f46e5',
  '#65a30d',
  '#9333ea',
  '#e11d48',
  '#0284c7',
];

const normalise = (key: string): string => key.toLowerCase().replace(/[^a-z0-9]/g, '');

const hash = (s: string): number => {
  let h = 0;
  for (let i = 0; i < s.length; i++) h = (h * 31 + s.charCodeAt(i)) >>> 0;
  return h;
};

export const getPlanColour = (codeOrName: string): string => {
  const key = normalise(codeOrName || '');
  return LEGACY_PLAN_COLOURS[key] ?? AUTO_PALETTE[hash(key) % AUTO_PALETTE.length];
};
