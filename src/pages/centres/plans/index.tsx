import React, { useEffect } from 'react';

import { useDispatch, useSelector } from 'react-redux';

import { getCentres } from '../../../store/centres/api';
import { has, num } from '../../../utils/format';
import { getPlanColour } from '../../../utils/planColour';
import { centreCurrencyOf, currencySymbolFor } from '../constants';

import type { AppDispatch, RootState } from '../../../store/store';

/** Display label + accent colour + access hours per plan code (mirrors the catalogue). */
const PLAN_META: Record<string, { name: string; color: string; access: string }> = {
  premium: { name: 'Premium', color: '', access: '24/7' },
  standard: { name: 'Standard', color: '', access: '24/7' },
  family: { name: 'Family', color: '', access: '24/7' },
  offpeak: { name: 'Off Peak', color: '', access: '9am–3pm & 11pm–6am' },
  nightowl: { name: 'Night Owl', color: '', access: '11pm–6am' },
};

// Display order matching the reference layout.
const ORDER = ['premium', 'standard', 'family', 'offpeak', 'nightowl'];

const money = (v: unknown, symbol = '$'): string =>
  `${symbol}${num(v).toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const sectionLabel: React.CSSProperties = {
  fontSize: 12,
  fontWeight: 700,
  color: '#000',
  textTransform: 'uppercase',
  letterSpacing: '.06em',
  marginBottom: 12,
};

const colLabel: React.CSSProperties = { fontSize: 11, color: 'var(--sub)' };
const colValue: React.CSSProperties = { fontSize: 14, fontWeight: 700, color: 'var(--navy)', marginTop: 2 };

/**
 * Centre → Plans & Pricing: the plans offered at this centre with local pricing,
 * slot allocation + capacity share, plus guest / extra-session pricing. Reads the
 * loaded centre bundle (state.centres.details) — no extra request.
 */
const PlansPricing: React.FC = () => {
  const bundle = useSelector((s: RootState) => s.centres.details);
  const facilities = useSelector((s: RootState) => s.centres.facilities);
  const dispatch = useDispatch<AppDispatch>();
  const memberships = bundle?.memberships ?? [];
  const symbol = currencySymbolFor(centreCurrencyOf(bundle));
  // Real Cosmos shape is an object per plan ({ planId, maxSlots, includedInFoundation,
  // status }), not a bare number — the allocated slot count is its maxSlots field.
  const caps = (bundle?.membershipSalesFlow?.capacity?.plans ?? {}) as Record<
    string,
    { maxSlots?: number; status?: string } | undefined
  >;

  // Per-plan active-member counts come from the centre-list rollup
  // (stats.activeMembersByPlan — same "active" rule as the Members page) for this
  // facility, when that list is loaded. Absent → occupancy is unknown and we show
  // the allocated total only.
  const summary = facilities.find(f => f.code === bundle?.facility?.code);

  // Opening this page directly (refresh / deep link) skips the centres list, so the
  // per-plan active counts are missing. Load the list once so occupancy can show.
  const needsList = !!bundle?.facility?.code && !summary;
  useEffect(() => {
    if (needsList) void dispatch(getCentres({ skip: 0, limit: 200 }));
  }, [needsList, dispatch]);
  const membersByPlan = (summary?.stats?.activeMembersByPlan ?? {}) as Record<string, number>;
  const hasOccupancy = summary?.stats?.activeMembersByPlan !== undefined;

  // Order the plans, resolving each plan's allocated slots from the sales-flow capacity map.
  const plans = [...memberships]
    .sort((a, b) => {
      const ai = ORDER.indexOf(a.code);
      const bi = ORDER.indexOf(b.code);
      return (ai < 0 ? 99 : ai) - (bi < 0 ? 99 : bi);
    })
    .map(m => {
      const regular = (m.pricing?.regular ?? {}) as Record<string, unknown>;
      const meta = PLAN_META[m.code] ?? { name: m.code, color: '', access: '—' };
      // Allocated slots (network-capacity planning, set per-plan in the New
      // Centre wizard) is the primary source. A centre created before that
      // field existed — or one whose capacity doc otherwise never got filled
      // in for this plan — has nothing here; rather than show a flat,
      // uninformative "0 slots" for every plan, fall back to the plan's own
      // per-member entitlement (bookingRules.generalBookingRules.
      // maxFrothnightlyBookings, the same "Slots per Cycle" field the
      // Membership Plans drawer shows) so this card always shows a real,
      // non-zero number when the plan itself has one.
      const capEntry = caps[m.code] ?? caps[m.name];
      // "notconfigured" means the wizard step was shown but this plan was left
      // unset — treat it the same as missing so the per-member fallback below
      // still kicks in, instead of reading a maxSlots that was never really set.
      const allocated = capEntry?.status === 'notconfigured' ? undefined : capEntry?.maxSlots;
      const perMemberSlots = (
        m.bookingRules as { generalBookingRules?: { maxFrothnightlyBookings?: number } } | undefined
      )?.generalBookingRules?.maxFrothnightlyBookings;
      const slots = has(allocated) ? num(allocated) : num(perMemberSlots);
      const filled = num(membersByPlan[m.code] ?? membersByPlan[m.name]);
      // Name + access hours come from the saved membership doc; the catalogue meta
      // is only a fallback (legacy centres) + the accent colour (presentation).
      const accessHours = ((m.access ?? {}) as { hours?: string }).hours;
      // Guest / extra-session pricing is saved per plan. Real membership docs nest it
      // under guestBookingRules.pricing (firstGuest / additionalGuests.discount) and
      // slotPurchaseRules.price — same shape the Membership Plans "Guest Charges" tab
      // and mapApiPlan.ts already read.
      const rules = (m.bookingRules ?? {}) as {
        guestBookingRules?: {
          pricing?: { firstGuest?: number; additionalGuests?: { type?: string; discount?: number } };
        };
        slotPurchaseRules?: { price?: number };
      };
      const guest = rules.guestBookingRules?.pricing ?? {};
      return {
        firstGuestFee: guest.firstGuest,
        additionalGuestDiscount: guest.additionalGuests?.discount,
        additionalGuestIsPct: guest.additionalGuests?.type === 'percentage',
        extraSessionCost: rules.slotPurchaseRules?.price,
        code: m.code,
        name: m.name || meta.name,
        color: getPlanColour(m.code),
        access: accessHours || meta.access,
        fortnightly: num(regular.fortnightly),
        annual: num(regular.annual),
        slots,
        filled,
      };
    });

  const totalSlots = plans.reduce((sum, p) => sum + p.slots, 0);
  // This plan's allocation as a share of all plans' allocations at the centre.
  // Active members as a % of the plan's own allocated slots (capped at 100 for the bar).
  const usedPct = (filled: number, slots: number): number =>
    slots > 0 ? Math.min(100, Math.round((filled / slots) * 100)) : 0;
  const share = (slots: number): number => (totalSlots > 0 ? Math.round((slots / totalSlots) * 100) : 0);

  return (
    <div>
      <div
        style={{
          marginBottom: 20,
        }}
      >
        <div style={{ fontSize: 16, fontWeight: 700, color: 'var(--navy)' }}>Plans &amp; Pricing</div>
        <div style={{ fontSize: 12, color: 'var(--sub)', marginTop: 2 }}>
          Plans currently offered at this centre with local pricing and slot allocations
        </div>
      </div>

      {plans.length === 0 ? (
        <div
          style={{
            background: '#fff',
            border: '1px solid var(--border)',
            borderRadius: 10,
            padding: 32,
            textAlign: 'center',
            color: 'var(--sub)',
            fontSize: 12.5,
          }}
        >
          No plans configured for this centre yet.
          <div style={{ fontSize: 11, marginTop: 4 }}>
            Add them from the New Centre wizard or Centre Management → Edit.
          </div>
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14, marginBottom: 28 }}>
          {plans.map(p => (
            <div
              key={p.code}
              style={{
                background: '#fff',
                border: '1px solid var(--border)',
                borderLeft: `4px solid ${p.color}`,
                borderRadius: 10,
                padding: '16px 20px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <span style={{ width: 9, height: 9, borderRadius: '50%', background: p.color, flexShrink: 0 }} />
                <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--navy)' }}>{p.name}</span>
                <span
                  style={{
                    fontSize: 11,
                    fontWeight: 600,
                    color: p.color,
                    background: `${p.color}14`,
                    borderRadius: 20,
                    padding: '2px 8px',
                  }}
                >
                  {hasOccupancy ? `${p.filled}/${p.slots} slots` : `${p.slots} slots`}
                </span>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 16, margin: '14px 0 12px' }}>
                <div>
                  <div style={colLabel}>Every 2 Weeks</div>
                  <div style={colValue}>{money(p.fortnightly, symbol)}</div>
                </div>
                <div>
                  <div style={colLabel}>Annual</div>
                  <div style={colValue}>{money(p.annual, symbol)}</div>
                </div>
                <div>
                  <div style={colLabel}>Access hours</div>
                  <div style={colValue}>{p.access}</div>
                </div>
                <div>
                  <div style={colLabel}>Capacity share</div>
                  <div style={colValue}>{share(p.slots)}%</div>
                </div>
              </div>

              {/* Bar = active members out of this plan's allocated slots (same numbers as the pill). */}
              <div style={{ height: 4, borderRadius: 2, background: 'var(--border)', overflow: 'hidden' }}>
                <div
                  style={{
                    height: '100%',
                    width: `${hasOccupancy ? usedPct(p.filled, p.slots) : 0}%`,
                    background: p.color,
                    borderRadius: 2,
                  }}
                />
              </div>
            </div>
          ))}
        </div>
      )}

      <div style={sectionLabel}>Guest &amp; Extra Session Pricing</div>
      {plans.length === 0 ? (
        <div style={{ fontSize: 12, color: 'var(--sub)' }}>No plans configured for this centre yet.</div>
      ) : (
        <div
          style={{
            background: '#fff',
            border: '1px solid var(--border)',
            borderRadius: 10,
            overflow: 'hidden',
          }}
        >
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 13, tableLayout: 'fixed' }}>
            <thead>
              <tr>
                {['Plan', 'First Guest Fee', 'Additional Guest Discount', 'Extra Session Cost'].map((h, i) => (
                  <th
                    key={h}
                    style={{
                      textAlign: i === 0 ? 'left' : 'center',
                      padding: '10px 18px',
                      fontSize: 12,
                      fontWeight: 700,
                      color: '#000',
                      borderBottom: '1px solid var(--border)',
                    }}
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {plans.map(p => (
                <tr key={p.code}>
                  <td style={{ padding: '12px 18px', borderBottom: '1px solid var(--border)' }}>
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 8 }}>
                      <span style={{ width: 9, height: 9, borderRadius: '50%', background: p.color }} />
                      <span style={{ fontWeight: 700, color: 'var(--navy)' }}>{p.name}</span>
                    </span>
                  </td>
                  <td
                    style={{
                      padding: '12px 18px',
                      borderBottom: '1px solid var(--border)',
                      fontWeight: 700,
                      textAlign: 'center',
                    }}
                  >
                    {has(p.firstGuestFee) ? money(p.firstGuestFee, symbol) : '—'}
                  </td>
                  <td
                    style={{
                      padding: '12px 18px',
                      borderBottom: '1px solid var(--border)',
                      fontWeight: 700,
                      textAlign: 'center',
                    }}
                  >
                    {has(p.additionalGuestDiscount)
                      ? p.additionalGuestIsPct
                        ? `${num(p.additionalGuestDiscount)}% off`
                        : money(p.additionalGuestDiscount, symbol)
                      : '—'}
                  </td>
                  <td
                    style={{
                      padding: '12px 18px',
                      borderBottom: '1px solid var(--border)',
                      fontWeight: 700,
                      textAlign: 'center',
                    }}
                  >
                    {has(p.extraSessionCost) ? money(p.extraSessionCost, symbol) : '—'}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
};

export default PlansPricing;
