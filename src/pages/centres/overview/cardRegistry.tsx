import React from 'react';

import { ACCESS_SCOPES } from '../../../rbac/constants';

import { AlertsCard } from './cards/alerts';
import { BookingListCard } from './cards/bookingList';
import { LaneSlotsBookedCard } from './cards/bookings';
import { LaneGridCard } from './cards/laneGrid';
import { LaneSlotsLeftCard } from './cards/laneSlots';
import { MaintenanceCard } from './cards/maintenance';
import { MembersCard } from './cards/members';
import { PaymentsCard } from './cards/payments';
import { KpiCard } from './cards/range';
import { BookingsTrendCard } from './cards/trend';
import { LaneUtilisationCard } from './cards/utilisation';
import { defineCard, RegisteredCard } from './types';
import { formatDay } from './utils';

/**
 * The Overview page's cards, in display order — the single list the page renders from.
 *
 * Adding a card = (1) a backend section in overview_service.py, (2) a component in ./cards,
 * (3) one defineCard() entry here. The page, loading/error/Retry handling, permission hiding
 * and the date picker all come for free.
 *
 * `size` decides the grid slot (stat = quarter width, wide = two thirds, side = one third).
 * `scope` hides the card for users who cannot read that module (the backend also marks the
 * section `forbidden`, so the data never leaves the server for them).
 */
export const OVERVIEW_CARDS: RegisteredCard[] = [
  defineCard({
    key: 'members',
    title: () => 'Active members',
    section: 'members',
    size: 'stat',
    modes: ['day'],
    scope: ACCESS_SCOPES.members,
    skeletonLines: 4,
    render: (data, ctx) => <MembersCard ctx={ctx} data={data} />,
  }),
  defineCard({
    key: 'laneSlotsLeft',
    title: ctx => (ctx.isPast ? 'Lane slots unused' : 'Lane slots left'),
    section: 'laneSlots',
    size: 'stat',
    modes: ['day'],
    scope: ACCESS_SCOPES.slots,
    render: (data, ctx) => <LaneSlotsLeftCard ctx={ctx} data={data} />,
  }),
  defineCard({
    key: 'laneSlotsBooked',
    title: () => 'Lane slots booked',
    section: 'bookings',
    size: 'stat',
    modes: ['day'],
    scope: ACCESS_SCOPES.slots,
    skeletonLines: 4,
    render: (data, ctx, sections) => {
      const slots = sections.laneSlots;
      return (
        <LaneSlotsBookedCard ctx={ctx} data={data} dayState={slots?.status === 'ok' ? slots.data.state : undefined} />
      );
    },
  }),
  defineCard({
    key: 'payments',
    title: () => 'Payments & holds',
    section: 'payments',
    size: 'stat',
    modes: ['day'],
    scope: ACCESS_SCOPES.members,
    render: (data, ctx) => <PaymentsCard ctx={ctx} data={data} />,
  }),
  defineCard({
    key: 'bookingList',
    title: ctx => `Bookings · ${formatDay(ctx.date)}`,
    section: 'bookingList',
    size: 'wide',
    modes: ['day'],
    scope: ACCESS_SCOPES.slots,
    // The Calendar cannot take a date from a link, so this opens it on today.
    link: ctx => ({ label: 'Open Calendar →', to: `${ctx.base}/calendar` }),
    skeletonLines: 5,
    render: (data, ctx) => <BookingListCard ctx={ctx} data={data} />,
  }),
  defineCard({
    key: 'alerts',
    title: () => 'Alerts',
    section: 'alerts',
    size: 'side',
    modes: ['day'],
    // Alerts draw on tickets, tailgate, members and maintenance — shown to anyone who can read any of them.
    scope: ACCESS_SCOPES.overview,
    link: ctx => ({ label: 'Open Tickets →', to: `${ctx.base}/tickets` }),
    badge: data =>
      data.total > 0 ? (
        <span className="rounded-full bg-red-100 px-1.5 py-0.5 text-[10.5px] font-bold text-cmx-red">{data.total}</span>
      ) : null,
    skeletonLines: 5,
    render: (data, ctx) => <AlertsCard ctx={ctx} data={data} />,
  }),
  defineCard({
    key: 'laneGrid',
    title: ctx => `Lane availability · ${formatDay(ctx.date)}`,
    section: 'laneGrid',
    size: 'wide',
    modes: ['day'],
    scope: ACCESS_SCOPES.slots,
    skeletonLines: 5,
    render: (data, ctx) => <LaneGridCard ctx={ctx} data={data} />,
  }),
  defineCard({
    key: 'maintenance',
    title: () => 'Maintenance / Tasks',
    section: 'maintenance',
    size: 'side',
    modes: ['day'],
    scope: ACCESS_SCOPES.maintenance,
    link: ctx => ({ label: 'Open board →', to: `${ctx.base}/maintenance` }),
    skeletonLines: 5,
    render: (data, ctx) => <MaintenanceCard ctx={ctx} data={data} />,
  }),
  // ── Range view (Week / 30 days / Custom) ──
  defineCard({
    key: 'rangeBooked',
    title: () => 'Lane slots booked',
    section: 'rangeKpis',
    size: 'stat',
    modes: ['range'],
    scope: ACCESS_SCOPES.slots,
    render: data => <KpiCard data={data} metric="laneSlotsBooked" />,
  }),
  defineCard({
    key: 'rangeUtilisation',
    title: () => 'Utilisation',
    section: 'rangeKpis',
    size: 'stat',
    modes: ['range'],
    scope: ACCESS_SCOPES.slots,
    render: data => <KpiCard data={data} metric="utilisationPct" />,
  }),
  defineCard({
    key: 'rangeNoShow',
    title: () => 'No-show rate',
    section: 'rangeKpis',
    size: 'stat',
    modes: ['range'],
    scope: ACCESS_SCOPES.slots,
    render: data => <KpiCard data={data} metric="noShowPct" />,
  }),
  defineCard({
    key: 'rangeFixTime',
    title: () => 'Avg fix time',
    section: 'rangeKpis',
    size: 'stat',
    modes: ['range'],
    // Ticket fix time: anyone who can read tickets (centre Tickets is governed by Maintenance).
    scope: [...ACCESS_SCOPES.tickets, ...ACCESS_SCOPES.maintenance],
    render: data => <KpiCard data={data} metric="avgFixHours" />,
  }),
  defineCard({
    key: 'bookingsTrend',
    title: ctx => `Bookings · ${formatDay(ctx.rangeFrom)} – ${formatDay(ctx.rangeTo)}`,
    section: 'bookingsTrend',
    size: 'wide',
    modes: ['range'],
    scope: ACCESS_SCOPES.slots,
    skeletonLines: 5,
    render: data => <BookingsTrendCard data={data} />,
  }),
  defineCard({
    key: 'rangeAlerts',
    title: () => 'Alerts',
    section: 'alerts',
    size: 'side',
    modes: ['range'],
    // Alerts draw on tickets, tailgate, members and maintenance — shown to anyone who can read any of them.
    scope: ACCESS_SCOPES.overview,
    link: ctx => ({ label: 'Open Tickets →', to: `${ctx.base}/tickets` }),
    badge: data =>
      data.total > 0 ? (
        <span className="rounded-full bg-red-100 px-1.5 py-0.5 text-[10.5px] font-bold text-cmx-red">{data.total}</span>
      ) : null,
    skeletonLines: 5,
    render: (data, ctx) => <AlertsCard ctx={ctx} data={data} />,
  }),
  defineCard({
    key: 'laneUtilisation',
    title: ctx => `Lane utilisation · ${formatDay(ctx.rangeFrom)} – ${formatDay(ctx.rangeTo)}`,
    section: 'laneUtilisation',
    size: 'full',
    modes: ['range'],
    scope: ACCESS_SCOPES.slots,
    skeletonLines: 5,
    render: data => <LaneUtilisationCard data={data} />,
  }),
];
