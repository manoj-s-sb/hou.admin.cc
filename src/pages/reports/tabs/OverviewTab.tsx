import React from 'react';

import { useNavigate } from 'react-router-dom';

import { DataTable, TableColumn } from '../../../components/Table';
import { buildRoute } from '../../../constants/routes';
import { CentreSummaryRow, OverviewData } from '../../../store/reports/types';
import { centreColour, countryFlag } from '../../centres/constants';
import BarChart from '../components/BarChart';
import ChartCard from '../components/ChartCard';
import StatCard from '../components/StatCard';
import { ExportBlock } from '../pdf/exportSelection';

import type { BlockId } from '../pdf/blocks';

// Rounded chip used for the status / utilisation / no-show cells.
const chip = (text: string, cls: string) => (
  <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${cls}`}>{text}</span>
);

const statusPill = (status: string) => {
  const map: Record<string, string> = {
    active: 'bg-teal-50 text-teal-600',
    staging: 'bg-amber-50 text-amber-600',
    draft: 'bg-gray-100 text-gray-500',
    suspended: 'bg-red-50 text-red-600',
  };
  const cls = map[(status || '').toLowerCase()] || 'bg-gray-100 text-gray-500';
  return (
    <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold capitalize ${cls}`}>
      {status || '—'}
    </span>
  );
};

// Utilisation: healthy (green) → mid (amber) → low/idle (neutral). Null (not configured) → dash.
const utilPill = (v: number | null) =>
  v === null
    ? chip('—', 'bg-slate-100 text-slate-400')
    : chip(
        `${v}%`,
        v >= 75
          ? 'bg-emerald-50 text-emerald-600'
          : v >= 55
            ? 'bg-amber-50 text-amber-600'
            : v > 0
              ? 'bg-slate-100 text-slate-500'
              : 'bg-slate-100 text-slate-400'
      );

// No-show: lower is better — good (green) → watch (amber) → high (red).
const noshowPill = (v: number) =>
  chip(
    `${v}%`,
    v === 0
      ? 'bg-slate-100 text-slate-400'
      : v <= 5
        ? 'bg-emerald-50 text-emerald-600'
        : v <= 6.5
          ? 'bg-amber-50 text-amber-600'
          : 'bg-red-50 text-red-600'
  );

const columns: TableColumn<CentreSummaryRow>[] = [
  {
    id: 'centreName',
    label: 'Centre',
    sortable: true,
    renderCell: (v, row) => (
      <span className="flex items-center gap-2">
        <span className="h-2 w-2 flex-shrink-0 rounded-full" style={{ background: centreColour(row.centreId) }} />
        <span className="text-sm leading-none">{countryFlag(row.country)}</span>
        <span className="font-semibold text-gray-900">{String(v)}</span>
      </span>
    ),
  },
  { id: 'country', label: 'Country', renderCell: v => (v ? String(v).toUpperCase() : '—') },
  {
    id: 'members',
    label: 'Members',
    align: 'right',
    sortable: true,
    renderCell: v => <b className="font-bold text-gray-900">{Number(v).toLocaleString()}</b>,
  },
  { id: 'active', label: 'Active', align: 'right', sortable: true, renderCell: v => Number(v).toLocaleString() },
  {
    // RP-3: this is a sum of booking DURATIONS, not a booking count (that's the
    // Centre Management card's "Bookings · 30d" stat) — label it as such so the
    // two are never mistaken for the same metric.
    id: 'bookingHrs',
    label: 'Booking Hrs',
    align: 'right',
    sortable: true,
    renderCell: v => `${Number(v).toLocaleString()} hrs`,
  },
  {
    id: 'utilisationPct',
    label: 'Utilisation',
    align: 'right',
    sortable: true,
    renderCell: v => utilPill(v === null || v === undefined ? null : Number(v)),
  },
  { id: 'noshowPct', label: 'No-show', align: 'right', sortable: true, renderCell: v => noshowPill(Number(v)) },
  { id: 'status', label: 'Status', renderCell: v => statusPill(String(v)) },
];

const OverviewTab: React.FC<{ data: OverviewData; only?: BlockId }> = ({ data, only }) => {
  const { stats } = data;
  const navigate = useNavigate();

  const block0 = (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
      <StatCard
        accent="from-indigo-500 to-blue-500"
        subtitle="vs previous period"
        title="Active Members"
        trend={{ value: stats.membersTrendPct, positive: (stats.membersTrendPct ?? 0) >= 0 }}
        value={stats.totalMembers}
      />
      <StatCard
        accent="from-violet-500 to-purple-500"
        subtitle="vs previous period"
        title="Bookings"
        trend={{ value: stats.bookingsTrendPct, positive: (stats.bookingsTrendPct ?? 0) >= 0 }}
        value={stats.totalBookings}
      />
      <StatCard
        accent="from-emerald-500 to-teal-500"
        subtitle="slots filled"
        title="Utilisation"
        value={stats.utilisationPct === null ? '—' : `${stats.utilisationPct}%`}
      />
      <StatCard
        accent="from-rose-500 to-red-500"
        subtitle="of bookings"
        title="No-show Rate"
        value={`${stats.noshowPct}%`}
      />
    </div>
  );
  const block1 = (
    <ChartCard subtitle="New vs cancelled, by month" title="Membership Growth">
      <BarChart
        showValueLabels
        bars={[
          { key: 'newMembers', name: 'New', color: '#6366f1' },
          { key: 'cancelled', name: 'Cancelled', color: '#ef4444' },
        ]}
        data={data.membershipGrowth}
        xKey="month"
      />
    </ChartCard>
  );
  const block2 = (
    <ChartCard subtitle="Total booking hours per centre" title="Bookings by Centre">
      <BarChart
        colorByPoint
        bars={[{ key: 'bookingHrs', name: 'Booking hrs', color: '#6366f1' }]}
        data={data.centreBookings}
        showLegend={false}
        xKey="centreId"
      />
    </ChartCard>
  );
  const block3 = (
    <ChartCard subtitle="Per-centre rollup — click a row to open that centre's Members" title="Centre Summary">
      <DataTable<CentreSummaryRow>
        sortable
        columns={columns}
        data={data.centreSummary}
        emptyState={{ title: 'No centres match these filters' }}
        getRowId={row => row.centreId}
        onRowClick={row => navigate(buildRoute.centreModule(row.centreId, 'members'))}
      />
    </ChartCard>
  );

  const parts: Partial<Record<BlockId, React.ReactNode>> = {
    'overview.kpis': block0,
    'overview.growth': block1,
    'overview.bookingsByCentre': block2,
    'overview.centreSummary': block3,
  };

  // Export builder's "PDF order" view renders one block on its own.
  if (only) return <>{parts[only] ?? null}</>;

  return (
    <div className="space-y-6">
      <ExportBlock id="overview.kpis">{parts['overview.kpis']}</ExportBlock>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ExportBlock id="overview.growth">{parts['overview.growth']}</ExportBlock>
        <ExportBlock id="overview.bookingsByCentre">{parts['overview.bookingsByCentre']}</ExportBlock>
      </div>

      <ExportBlock id="overview.centreSummary">{parts['overview.centreSummary']}</ExportBlock>
    </div>
  );
};

export default OverviewTab;
