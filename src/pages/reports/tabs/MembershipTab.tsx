import React from 'react';

import { MembershipData } from '../../../store/reports/types';
import BarChart from '../components/BarChart';
import ChartCard from '../components/ChartCard';
import DonutChart from '../components/DonutChart';
import StatCard from '../components/StatCard';
import { ExportBlock } from '../pdf/exportSelection';

import type { BlockId } from '../pdf/blocks';

const PLAN_COLORS = ['#6366f1', '#3b82f6', '#10b981', '#f59e0b', '#8b5cf6'];
const ACCENTS = [
  'from-indigo-500 to-blue-500',
  'from-blue-500 to-cyan-500',
  'from-emerald-500 to-teal-500',
  'from-amber-500 to-orange-500',
];

const MembershipTab: React.FC<{ data: MembershipData; only?: BlockId }> = ({ data, only }) => {
  const donut = data.donutData.plans.map((p, i) => ({
    name: p.planName,
    value: p.count,
    color: PLAN_COLORS[i % PLAN_COLORS.length],
    pct: p.pct,
  }));

  const block0 = (
    <div className="grid grid-cols-1 gap-6 md:grid-cols-2 lg:grid-cols-4">
      {data.planCards.map((card, i) => (
        <StatCard
          key={card.planName}
          accent={ACCENTS[i % ACCENTS.length]}
          subtitle={`${card.percentageOfTotal}% of total`}
          title={card.planName}
          trend={{ value: card.growthPct, positive: (card.growthPct ?? 0) >= 0 }}
          value={card.count}
        />
      ))}
    </div>
  );
  const block1 = (
    <ChartCard subtitle="Share of members by plan" title="Plan Distribution">
      <DonutChart centerLabel="members" centerValue={data.donutData.total} data={donut} />
    </ChartCard>
  );
  const block2 = (
    <ChartCard subtitle="Members per plan, per centre" title="Per-Centre Plan Breakdown">
      <BarChart
        hideZeroSeriesInTooltip
        bars={data.planSeries.map(p => ({ key: p.key, name: p.label, color: p.color }))}
        data={data.centreBreakdown}
        xKey="centreId"
      />
    </ChartCard>
  );

  const parts: Partial<Record<BlockId, React.ReactNode>> = {
    'membership.planCards': block0,
    'membership.planDistribution': block1,
    'membership.centrePlanBreakdown': block2,
  };

  // Export builder's "PDF order" view renders one block on its own.
  if (only) return <>{parts[only] ?? null}</>;

  return (
    <div className="space-y-6">
      <ExportBlock id="membership.planCards">{parts['membership.planCards']}</ExportBlock>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
        <ExportBlock id="membership.planDistribution">{parts['membership.planDistribution']}</ExportBlock>
        <ExportBlock id="membership.centrePlanBreakdown">{parts['membership.centrePlanBreakdown']}</ExportBlock>
      </div>
    </div>
  );
};

export default MembershipTab;
