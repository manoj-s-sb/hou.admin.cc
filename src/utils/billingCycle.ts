/**
 * The name admins see for a billing cycle. The stored/API value for the 2-week cycle is
 * still `fortnightly` (database, Stripe and the mobile app all depend on it), so only the
 * wording shown on screen goes through here — never rename the stored value.
 */
export const EVERY_2_WEEKS = 'Every 2 Weeks';

export const billingCycleLabel = (cycle: string | null | undefined): string => {
  const raw = (cycle ?? '').trim();
  const key = raw.toLowerCase().replace(/[\s_-]+/g, '');
  if (key === 'fortnightly' || key === 'biweekly') return EVERY_2_WEEKS;
  if (key === 'annual') return 'Annual';
  return raw;
};
