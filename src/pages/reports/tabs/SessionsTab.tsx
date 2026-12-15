import React, { useContext, useState } from 'react';

import { DataTable, TableColumn } from '../../../components/Table';
import { CoachUtilisationRow, SessionCentreRow, SessionsData } from '../../../store/reports/types';
import { centreColour, countryFlag } from '../../centres/constants';
import BarChart from '../components/BarChart';
import ChartCard from '../components/ChartCard';
import DonutChart from '../components/DonutChart';
import StatCard from '../components/StatCard';
import { ExportBlock, ExportSelectionContext } from '../pdf/exportSelection';

import type { BlockId } from '../pdf/blocks';

const SESSION_COLORS: Record<string, string> = {
  batting: '#6366f1',
  bowling: '#3b82f6',
  coaching: '#10b981',
};

// No-show: lower is better — good (green) → watch (amber) → high (red).
const noshowPill = (v: number) => {
  const cls =
    v === 0
      ? 'bg-slate-100 text-slate-400'
      : v <= 5
        ? 'bg-emerald-50 text-emerald-600'
        : v <= 6.5
          ? 'bg-amber-50 text-amber-600'
          : 'bg-red-50 text-red-600';
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${cls}`}>{v}%</span>;
};

const columns: TableColumn<SessionCentreRow>[] = [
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
  {
    id: 'total',
    label: 'Total',
    align: 'right',
    sortable: true,
    renderCell: v => <b className="font-bold text-gray-900">{Number(v).toLocaleString()}</b>,
  },
  { id: 'batting', label: 'Batting', align: 'right', sortable: true },
  { id: 'bowling', label: 'Bowling', align: 'right', sortable: true },
  { id: 'coaching', label: 'Coaching', align: 'right', sortable: true },
  { id: 'avgDuration', label: 'Avg Duration (hrs)', align: 'right', sortable: true },
  { id: 'noshowPct', label: 'No-show', align: 'right', sortable: true, renderCell: v => noshowPill(Number(v)) },
];

// Utilisation: higher is better — low (red) → mid (amber) → healthy (green).
const utilPill = (v: number) => {
  const cls =
    v >= 60 ? 'bg-emerald-50 text-emerald-600' : v >= 30 ? 'bg-amber-50 text-amber-600' : 'bg-red-50 text-red-600';
  return <span className={`inline-block rounded-full px-2 py-0.5 text-xs font-semibold ${cls}`}>{v}%</span>;
};

const coachColumns: TableColumn<CoachUtilisationRow>[] = [
  {
    id: 'coachName',
    label: 'Coach',
    sortable: true,
    renderCell: v => <span className="font-semibold text-gray-900">{String(v)}</span>,
  },
  {
    id: 'centreName',
    label: 'Centre',
    sortable: true,
    renderCell: (v, row) => (
      <span className="flex items-center gap-2">
        <span className="h-2 w-2 flex-shrink-0 rounded-full" style={{ background: centreColour(row.centreId) }} />
        <span>{String(v)}</span>
      </span>
    ),
  },
  { id: 'totalSlots', label: 'Total Slots', align: 'center', sortable: true },
  { id: 'booked', label: 'Booked', align: 'center', sortable: true },
  {
    id: 'utilisationPct',
    label: 'Utilisation',
    align: 'center',
    sortable: true,
    renderCell: v => utilPill(Number(v)),
  },
];

const SessionsTab: React.FC<{ data: SessionsData; only?: BlockId }> = ({ data, only }) => {
  const { stats } = data;
  const [showCoachTable, setShowCoachTable] = useState(false);
  // Inside the PDF export builder the coach table is always shown, so it can be ticked.
  const inExportBuilder = useContext(ExportSelectionContext) !== null;
  const donut = data.donutData.map(d => ({
    name: d.type.charAt(0).toUpperCase() + d.type.slice(1),
    value: d.count,
    color: SESSION_COLORS[d.type] || '#6366f1',
    pct: d.pct,
  }));

  const block0 = (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
      <StatCard
        accent="from-indigo-500 to-blue-500"
        subtitle="in period"
        title="Total Sessions"
        value={stats.totalSessions}
      />
      <StatCard
        accent="from-indigo-500 to-violet-500"
        subtitle="of sessions"
        title="Batting Sessions"
        value={`${stats.battingPct}%`}
      />
      <StatCard
        accent="from-blue-500 to-cyan-500"
        subtitle="of sessions"
        title="Bowling Sessions"
        value={`${stats.bowlingPct}%`}
      />
      <StatCard
        accent="from-emerald-500 to-teal-500"
        actionLabel={showCoachTable ? 'Hide coach details' : 'View coach details'}
        active={showCoachTable}
        subtitle="of sessions"
        title="Coaching Sessions"
        value={`${stats.coachingPct}%`}
        onClick={only ? undefined : () => setShowCoachTable(v => !v)}
      />
    </div>
  );
  const block1 = (
    <ChartCard subtitle="Split by session type" title="Session Distribution">
      <DonutChart centerLabel="sessions" centerValue={stats.totalSessions} data={donut} />
    </ChartCard>
  );
  const block2 = (
    <ChartCard subtitle="Batting vs bowling hours per centre" title="Session Hours by Centre">
      <BarChart
        bars={[
          { key: 'battingHrs', name: 'Batting', color: '#6366f1' },
          { key: 'bowlingHrs', name: 'Bowling', color: '#3b82f6' },
        ]}
        data={data.centreBarData}
        xKey="centreId"
      />
    </ChartCard>
  );
  const block3 = (
    <ChartCard subtitle="Per-centre session detail" title="Centre Sessions">
      <DataTable<SessionCentreRow>
        sortable
        columns={columns}
        data={data.centreTable}
        emptyState={{ title: 'No session data for these filters' }}
        getRowId={row => row.centreId}
      />
    </ChartCard>
  );

  const block4 = (
    <ChartCard subtitle="Booked slots ÷ total slots per coach" title="Coach Utilisation">
      <DataTable<CoachUtilisationRow>
        sortable
        columns={coachColumns}
        data={data.coachBreakdown ?? []}
        emptyState={{ title: 'No coach data for this period' }}
        getRowId={row => `${row.coachCode}-${row.centreId}`}
      />
    </ChartCard>
  );

  const parts: Partial<Record<BlockId, React.ReactNode>> = {
    'sessions.kpis': block0,
    'sessions.distribution': block1,
    'sessions.hoursByCentre': block2,
    'sessions.centreTable': block3,
    'sessions.coachUtilisation': block4,
  };

  // Export builder's "PDF order" view renders one block on its own.
  if (only) return <>{parts[only] ?? null}</>;

  return (
    <div className="space-y-6">
      <ExportBlock id="sessions.kpis">{parts['sessions.kpis']}</ExportBlock>

      {(showCoachTable || inExportBuilder) && (
        <ExportBlock id="sessions.coachUtilisation">{parts['sessions.coachUtilisation']}</ExportBlock>
      )}

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ExportBlock id="sessions.distribution">{parts['sessions.distribution']}</ExportBlock>
        <ExportBlock id="sessions.hoursByCentre">{parts['sessions.hoursByCentre']}</ExportBlock>
      </div>

      <ExportBlock id="sessions.centreTable">{parts['sessions.centreTable']}</ExportBlock>
    </div>
  );
};

export default SessionsTab;
