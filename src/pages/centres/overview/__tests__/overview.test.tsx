import React from 'react';

import { render, screen } from '@testing-library/react';

import { OVERVIEW_CARDS } from '../cardRegistry';
import { AlertsCard } from '../cards/alerts';
import { LaneGridCard } from '../cards/laneGrid';
import { MembersCard } from '../cards/members';
import { Delta, KpiCard } from '../cards/range';
import { addDays, formatClock, formatHour, pct } from '../utils';

import type { OverviewCtx } from '../types';

const ctx: OverviewCtx = {
  facilityCode: 'HOU01',
  date: '2026-12-30',
  isToday: true,
  isPast: false,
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
  it('shows alerts in both views but day cards only in the day view', () => {
    const inRange = OVERVIEW_CARDS.filter(c => c.modes.includes('range')).map(c => c.key);
    expect(inRange).toEqual(expect.arrayContaining(['rangeAlerts', 'bookingsTrend', 'laneUtilisation']));
    expect(inRange).not.toContain('members');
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
    wrap(<LaneGridCard ctx={ctx} data={{ state: 'closed', hours: [], lanes: [], nowHour: null }} />);
    expect(screen.getByText('Closed')).toBeInTheDocument();
  });

  it('lane grid: lane health is shown on the label', () => {
    const cells = [{ hour: 9, state: 'free' as const }];
    wrap(
      <LaneGridCard
        ctx={ctx}
        data={{
          state: 'ok',
          hours: [9],
          nowHour: null,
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

describe('comparison arrows', () => {
  it('colours by whether the change is good', () => {
    const { rerender } = render(<Delta cur={12} metric="laneSlotsBooked" prev={10} />);
    expect(screen.getByText(/▲ 20%/)).toHaveClass('text-cmx-green');
    rerender(<Delta cur={12} metric="noShowPct" prev={10} />); // more no-shows is bad
    expect(screen.getByText(/▲ 2 pts/)).toHaveClass('text-cmx-red');
    rerender(<Delta cur={5} metric="avgFixHours" prev={10} />); // faster fixes are good
    expect(screen.getByText(/▼ 50%/)).toHaveClass('text-cmx-green');
  });
  it('handles no earlier period and no change', () => {
    const { rerender } = render(<Delta cur={5} metric="laneSlotsBooked" prev={null} />);
    expect(screen.getByText('No earlier period to compare')).toBeInTheDocument();
    rerender(<Delta cur={5} metric="laneSlotsBooked" prev={5} />);
    expect(screen.getByText('No change')).toBeInTheDocument();
  });
  it('KPI card shows a dash and a reason when there is nothing to measure', () => {
    const none = { laneSlotsBooked: 0, utilisationPct: null, noShowPct: null, avgFixHours: null, ticketsClosed: 0 };
    render(
      <KpiCard
        data={{
          from: '2026-12-24',
          to: '2026-12-30',
          days: 7,
          previousFrom: '2026-12-17',
          previousTo: '2026-12-23',
          current: none,
          previous: none,
        }}
        metric="avgFixHours"
      />
    );
    expect(screen.getByText('—')).toBeInTheDocument();
    expect(screen.getByText('No tickets closed in this period')).toBeInTheDocument();
  });
});
