import { GYM_ICON, MEETING_ICON, PODCAST_ICON } from './FacilityIcon';

/** Icon + display label + icon tint, matched against a product's `code` (mirrors the
 * New Centre wizard's AdditionalFacilitiesStep panel icons, so the Facilities page's
 * cards and its add/edit modal visually match the wizard's own facility panels). */
const FEATURE_META: { match: (code: string) => boolean; icon: string; label: string; bg: string }[] = [
  { match: c => c.includes('gym'), icon: GYM_ICON, label: 'Gym / Fitness Area', bg: '#fef9c3' },
  // `p[oa]dcast`: tolerates the misspelt code "padcastroom" that already exists on a live centre.
  { match: c => /p[oa]dcast/.test(c), icon: PODCAST_ICON, label: 'Podcast Room', bg: '#ecedf4' },
  { match: c => c.includes('meeting'), icon: MEETING_ICON, label: 'Meeting Room', bg: '#d0f0f0' },
  { match: c => c.includes('gaming') || c.includes('game'), icon: MEETING_ICON, label: 'Gaming Zone', bg: '#eeedfe' },
];

export const featureMetaFor = (code: string): { icon: string; label: string; bg: string } =>
  FEATURE_META.find(m => m.match(code.toLowerCase())) ?? { icon: MEETING_ICON, label: code, bg: '#d0f0f0' };
