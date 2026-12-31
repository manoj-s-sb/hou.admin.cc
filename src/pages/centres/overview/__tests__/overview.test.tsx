import React from 'react';

import { render, screen } from '@testing-library/react';

import { OVERVIEW_CARDS } from '../cardRegistry';
import { AlertsCard } from '../cards/alerts';
import { LaneSlotsBookedCard } from '../cards/bookings';
import { LaneGridCard } from '../cards/laneGrid';
import { LaneSlotsLeftCard } from '../cards/laneSlots';
import { MaintenanceCard } from '../cards/maintenance';
import { MembersCard } from '../cards/members';
import { PaymentsCard } from '../cards/payments';
import { RangeAlertsCard } from '../cards/rangeAlerts';
import { LaneUtilisationCard } from '../cards/utilisation';
import { addDays, formatClock, formatHour, pct } from '../utils';

import type { OverviewCtx } from '../types';

const ctx: OverviewCtx = {
  facilityCode: 'HOU01',
  date: '2026-12-30',
  isToday: true,
  isPast: false,
  isRange: false,
  rangeFrom: '2026-12-30',
  rangeTo: '2026-12-30',
  base: '/centres/HOU01',
  openMember: jest.fn(),
};

// react-router v7 ships ESM-only "exports" that CRA's jest cannot resolve — a link is all the cards need.
jest.mock(
  'react-router-dom',
  () => ({
    Link: ({ to, children, ...rest }: { to: string; children: React.ReactNode }) => (
      <a href={to} {...rest}>
        {children}
      </a>
    ),
    useNavigate: () => jest.fn(),
  }),
  { virtual: true }
);
jest.mock('../../../reports/components/BarChart', () => ({ __esModule: true, default: () => null }));

const wrap = (ui: React.ReactElement) => render(ui);

describe('utils', () => {
  it('does calendar arithmetic without drift', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
  });
  it('formats hours and stored wall-clock times', () => {
    expect(formatHour(0)).toBe('12 AM');
    expect(formatHour(13)).toBe('1 PM');
    expect(formatClock('2026-12-30T09:00:00-06:00')).toBe('9:00 AM');
    expect(formatClock(null)).toBe('');
  });
  it('never divides by zero', () => expect(pct(1, 0)).toBe(0));
});

describe('registry', () => {
  it('has unique keys and every card belongs to a view', () => {
    const keys = OVERVIEW_CARDS.map(c => c.key);
    expect(new Set(keys).size).toBe(keys.length);
    OVERVIEW_CARDS.forEach(c => expect(c.modes.length).toBeGreaterThan(0));
  });
  it('period views share the four headline cards; the lane grid and bookings list are Day-only', () => {
    const inRange = OVERVIEW_CARDS.filter(c => c.modes.includes('range')).map(c => c.key);
    expect(inRange).toEqual(
      expect.arrayContaining([
        'members',
        'payments',
        'rangeAlerts',
        'bookingsTrend',
        'laneUtilisation',
        'rangeMaintenance',
      ])
    );
    expect(inRange).not.toContain('laneGrid');
    expect(inRange).not.toContain('bookingList');
  });
});

describe('cards', () => {
  it('members: big number is ACTIVE, with the total and the joined/cancelled line', () => {
    wrap(
      <MembersCard
        ctx={ctx}
        data={{
          active: 10,
          onHold: 2,
          pending: 3,
          paymentFailed: 1,
          total: 16,
          byPlan: { premium: 7 },
          joined: 2,
          cancelled: 1,
        }}
      />
    );
    // the big number is the first link; the legend repeats the count per status
    expect(screen.getAllByText('10')[0]).toHaveClass('text-[28px]');
    expect(screen.getByText(/of 16 total members/)).toBeInTheDocument();
    expect(screen.getByText('+2 joined')).toBeInTheDocument();
    expect(screen.getByText('−1 cancelled')).toBeInTheDocument();
  });

  it('members: a past date carries the "current status" caption', () => {
    wrap(
      <MembersCard
        ctx={{ ...ctx, isToday: false, isPast: true }}
        data={{ active: 1, onHold: 0, pending: 0, paymentFailed: 0, total: 1, byPlan: {}, joined: 0, cancelled: 0 }}
      />
    );
    expect(screen.getByText(/not for the selected date/)).toBeInTheDocument();
  });

  it('alerts: all clear when empty; "N more" past six lines', () => {
    const { unmount } = wrap(<AlertsCard ctx={ctx} data={{ items: [], total: 0, unavailable: [] }} />);
    expect(screen.getByText('All clear')).toBeInTheDocument();
    unmount();
    const items = Array.from({ length: 8 }, (_, i) => ({
      kind: 'ticket' as const,
      severity: 'medium' as const,
      id: `t${i}`,
      title: `Ticket ${i}`,
      priority: null,
      status: 'open',
      laneNo: null,
      overdue: false,
    }));
    wrap(<AlertsCard ctx={ctx} data={{ items, total: 8, unavailable: [] }} />);
    expect(screen.getByText('Ticket 5')).toBeInTheDocument();
    expect(screen.queryByText('Ticket 6')).not.toBeInTheDocument();
    expect(screen.getByText('2 more')).toBeInTheDocument();
  });

  it('lane grid: closed and empty days explain themselves', () => {
    wrap(<LaneGridCard ctx={ctx} data={{ state: 'closed', slots: [], lanes: [], nowSlot: null }} />);
    expect(screen.getByText('Closed')).toBeInTheDocument();
  });

  it('lane grid: lane health is shown on the label', () => {
    const cells = [{ start: '09:00', state: 'free' as const }];
    wrap(
      <LaneGridCard
        ctx={ctx}
        data={{
          state: 'ok',
          slots: ['09:00'],
          nowSlot: null,
          lanes: [
            { laneNo: 1, laneType: null, health: 'down', blocked: 1, free: 0, cells },
            { laneNo: 2, laneType: null, health: 'partial', blocked: 3, free: 1, cells },
          ],
        }}
      />
    );
    expect(screen.getByText('Offline')).toBeInTheDocument();
    expect(screen.getByText('3 blocked')).toBeInTheDocument();
  });
});

describe('cards rebuilt in the review round', () => {
  it('payments card leads with renewals due, then failed / on hold', () => {
    wrap(<PaymentsCard ctx={ctx} data={{ paymentFailed: 2, onHold: 1, dueOnDate: 5 }} />);
    expect(screen.getByText('5')).toBeInTheDocument();
    expect(screen.getByText(/members due for renewal today/)).toBeInTheDocument();
    expect(screen.getByText('Payment failed').closest('a')).toHaveAttribute(
      'href',
      '/centres/HOU01/members?status=past_due'
    );
    expect(screen.getByText('On hold').closest('a')).toHaveAttribute('href', '/centres/HOU01/members?status=paused');
  });

  it('bookings card shows lane slots, guests and extras — no utilisation / no-show', () => {
    wrap(
      <LaneSlotsBookedCard
        ctx={ctx}
        data={{
          laneSlotsBooked: 14,
          guests: 2,
          coach: 1,
          tours: 3,
          inductions: 2,
          gym: 1,
          podcast: 0,
          meeting: 0,
        }}
      />
    );
    expect(screen.getByText('14')).toBeInTheDocument();
    expect(screen.getByText('lane slots')).toBeInTheDocument();
    expect(screen.getByText('2 guests included')).toBeInTheDocument();
    expect(screen.getByText(/3 tours · 2 inductions/)).toBeInTheDocument();
    expect(screen.getByText(/1 coach \/ 1 gym/)).toBeInTheDocument();
    expect(screen.queryByText(/utilisation/i)).not.toBeInTheDocument();
    expect(screen.queryByText(/no-show/i)).not.toBeInTheDocument();
  });

  it('lane slots left says "slots" for the blocked count, so it is not read as lanes', () => {
    wrap(
      <LaneSlotsLeftCard
        ctx={ctx}
        data={{
          state: 'ok',
          total: 218,
          booked: 1,
          free: 217,
          blocked: 6,
          bookedPct: 0,
          lanes: 7,
          lanesWithBlocked: 2,
        }}
      />
    );
    expect(screen.getByText(/slots free to book today · 7 lanes/)).toBeInTheDocument();
    expect(screen.getByText('6 slots blocked')).toBeInTheDocument();
  });

  it('lane grid: one column per slot start, booked cells keep their colour once past', () => {
    wrap(
      <LaneGridCard
        ctx={ctx}
        data={{
          state: 'ok',
          slots: ['10:30', '11:15', '12:00'],
          nowSlot: '11:15',
          lanes: [
            {
              laneNo: 1,
              laneType: null,
              health: 'ok',
              blocked: 0,
              free: 1,
              cells: [
                { start: '10:30', state: 'booked', bookingId: 'b', userId: 'u', member: 'Sachin', plan: null },
                { start: '11:15', state: 'free' },
                { start: '12:00', state: 'blocked', reason: 'Repair' },
              ],
            },
          ],
        }}
      />
    );
    expect(screen.getByLabelText('Lane 1 · 10:30 AM — Sachin')).toHaveClass('bg-cmx-blue');
    expect(screen.getByLabelText('Lane 1 · 10:30 AM — Sachin')).not.toHaveClass('opacity-50'); // no fading when past
    expect(screen.getByLabelText('Lane 1 · 12:00 PM — Blocked: Repair')).toHaveClass('bg-cmx-red');
    expect(screen.getByLabelText('Lane 1 · 11:15 AM — Free')).toHaveClass('bg-gray-100');
  });

  it('utilisation heatmap prints the % in each box, "Off" for an offline lane', () => {
    const cell = (date: string, pct: number | null, extra = {}) => ({ date, booked: 1, bookable: 4, pct, ...extra });
    wrap(
      <LaneUtilisationCard
        data={{
          today: '2026-12-31',
          days: ['2026-12-30', '2026-12-31'],
          lanes: [
            { laneNo: 1, avgPct: 63, cells: [cell('2026-12-30', 63), cell('2026-12-31', 0)] },
            { laneNo: 2, avgPct: null, cells: [cell('2026-12-30', null, { offline: true }), cell('2026-12-31', null)] },
          ],
        }}
      />
    );
    expect(screen.getAllByText('63%').length).toBeGreaterThan(0);
    expect(screen.getByText('Off')).toBeInTheDocument();
    expect(screen.getByText('Quiet')).toBeInTheDocument();
    expect(screen.getByText('Offline')).toBeInTheDocument();
  });

  it('utilisation heatmap goes colour-only beyond two weeks', () => {
    const days = Array.from({ length: 20 }, (_, i) => `2026-12-${String(i + 1).padStart(2, '0')}`);
    wrap(
      <LaneUtilisationCard
        data={{
          today: '2026-12-20',
          days,
          lanes: [{ laneNo: 1, avgPct: 50, cells: days.map(d => ({ date: d, booked: 2, bookable: 4, pct: 50 })) }],
        }}
      />
    );
    expect(screen.queryAllByText('50%')).toHaveLength(1); // only the AVG column
  });

  it('range alerts: tiles, open-then-resolved list, payments has no "raised" count', () => {
    wrap(
      <RangeAlertsCard
        ctx={ctx}
        data={{
          from: '2026-12-25',
          to: '2026-12-31',
          more: 3,
          unavailable: [],
          tiles: [
            { kind: 'ticket', raised: 4, open: 2, olderOpen: 1 },
            { kind: 'tailgate', raised: 21, open: 0 },
            { kind: 'payments', raised: null, open: 2 },
          ],
          items: [
            {
              id: 'a',
              title: 'Lane 4 offline',
              priority: 'high',
              status: 'noc',
              resolved: false,
              laneNo: 4,
              overdue: true,
              severity: 'high',
              createdAt: '2026-12-26T15:00:00Z',
              closedAt: null,
            },
            {
              id: 'b',
              title: 'Camera calibration',
              priority: 'medium',
              status: 'closed',
              resolved: true,
              laneNo: 2,
              overdue: false,
              severity: 'medium',
              createdAt: '2026-12-27T15:00:00Z',
              closedAt: '2026-12-27T19:00:00Z',
            },
          ],
        }}
      />
    );
    expect(screen.getByText('4 raised in this period · +1 older open')).toBeInTheDocument();
    expect(screen.getByText('failing right now')).toBeInTheDocument();
    expect(screen.getByText('✓ All clear')).toBeInTheDocument(); // tailgates: nothing waiting
    expect(screen.getByText('With NOC')).toBeInTheDocument();
    expect(screen.getByText('Resolved')).toBeInTheDocument();
    expect(screen.getByText(/View all · 3 more tickets/)).toBeInTheDocument();
  });

  it('maintenance: % per category, and the range stats line', () => {
    const base = {
      categories: [
        { key: 'general' as const, total: 104, done: 92, overdue: 3 },
        { key: 'membership_sales' as const, total: 0, done: 0, overdue: 0 },
        { key: 'machines_lanes' as const, total: 10, done: 0, overdue: 23 },
      ],
      overdueCount: 2,
      overdue: [],
      asOf: '2026-12-31',
      ticketCount: null,
      tickets: null,
    };
    const { rerender } = wrap(<MaintenanceCard ctx={ctx} data={base} />);
    expect(screen.getByText(/92 \/ 104/)).toBeInTheDocument();
    expect(screen.getByText(/88%/)).toBeInTheDocument();
    expect(screen.getByText('+ 23 overdue')).toBeInTheDocument(); // backlog is its own number, not inside 0 / 10
    expect(screen.getByText('+ 3 overdue')).toBeInTheDocument();
    expect(screen.queryByText(/Avg fix time/)).not.toBeInTheDocument(); // day view
    rerender(
      <MaintenanceCard
        ctx={ctx}
        data={{ ...base, rangeEnd: '2026-12-31', ticketsRaised: 7, ticketsOpen: 1, avgFixHours: 7 }}
      />
    );
    expect(screen.getByText(/Avg fix time/)).toBeInTheDocument();
    expect(screen.getByText('7h')).toBeInTheDocument();
    expect(screen.getByText('7 (1 open)')).toBeInTheDocument();
  });

  it('the four headline cards also serve the period views, with period wording', () => {
    const week = { ...ctx, isRange: true, isToday: false, rangeFrom: '2026-12-24', rangeTo: '2026-12-30' };
    const range = OVERVIEW_CARDS.filter(c => c.modes.includes('range')).map(c => c.key);
    expect(range).toEqual(expect.arrayContaining(['members', 'laneSlotsLeft', 'laneSlotsBooked', 'payments']));
    expect(range.join()).not.toMatch(/Kpi|rangeBooked|rangeUtilisation|rangeNoShow/);

    const { unmount } = wrap(<PaymentsCard ctx={week} data={{ paymentFailed: 0, onHold: 0, dueOnDate: 12 }} />);
    expect(screen.getByText(/members due for renewal in this period/)).toBeInTheDocument();
    unmount();
    const slots = wrap(
      <LaneSlotsLeftCard
        ctx={week}
        data={{
          state: 'ok',
          total: 1568,
          booked: 78,
          free: 1490,
          blocked: 0,
          bookedPct: 5,
          lanes: 7,
          lanesWithBlocked: 0,
        }}
      />
    );
    expect(screen.getByText(/slots free to book in this period · 7 lanes/)).toBeInTheDocument();
    slots.unmount();
    wrap(
      <MembersCard
        ctx={week}
        data={{ active: 36, onHold: 1, pending: 12, paymentFailed: 0, total: 49, byPlan: {}, joined: 4, cancelled: 1 }}
      />
    );
    expect(screen.getByText(/\+4 joined/)).toBeInTheDocument();
    expect(screen.getByText('in this period')).toBeInTheDocument();
    expect(screen.getByText('Current status, not for the selected date')).toBeInTheDocument();
  });
});
