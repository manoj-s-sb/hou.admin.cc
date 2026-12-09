import React from 'react';

import type { WizardPlanRow } from '../../../store/centres/types';
import type { PlanMeta } from '../constants';

interface Props {
  capacity: number;
  plans: WizardPlanRow[];
  catalogue: PlanMeta[];
}

/**
 * Live slot-allocation bar. Sums allocated slots across enabled plans and
 * renders a coloured segment per plan + a grey buffer. Turns red and surfaces
 * an over-allocation error when SUM(allocatedSlots) > capacity.
 */
const AllocationBar: React.FC<Props> = ({ capacity, plans, catalogue }) => {
  const enabled = plans.filter(p => p.enabled);
  const used = enabled.reduce((sum, p) => sum + (Number(p.allocatedSlots) || 0), 0);
  const buffer = capacity - used;
  const over = buffer < 0;

  const meta = (id: string) => catalogue.find(p => p.id === id) ?? { name: id, colour: '#9ca3af' };

  return (
    <div
      style={{
        background: over ? '#fef2f2' : '#f9fafb',
        border: `1px solid ${over ? '#fecaca' : 'var(--border)'}`,
        borderRadius: 10,
        padding: 14,
        transition: 'all .2s',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
        <div style={{ fontSize: 13, fontWeight: 700, color: 'var(--navy)' }}>Slot Allocation</div>
        <div style={{ fontSize: 12, color: 'var(--sub)' }}>
          Allocated: <strong>{used}</strong> / <strong>{capacity || '—'}</strong> · Buffer:{' '}
          <strong style={{ color: over ? '#dc2626' : 'var(--green)' }}>
            {over ? `⚠ Over by ${Math.abs(buffer)}` : buffer}
          </strong>
        </div>
      </div>

      <div
        style={{
          height: 10,
          background: 'var(--border)',
          borderRadius: 5,
          overflow: 'hidden',
          display: 'flex',
          gap: 2,
        }}
      >
        {enabled.map(p => {
          // When over capacity, scale by total used so the bar stays full but ratios remain truthful.
          const denominator = over ? used : capacity;
          const pct = denominator > 0 ? ((Number(p.allocatedSlots) || 0) / denominator) * 100 : 0;
          return (
            <div
              key={p.planId}
              style={{
                height: '100%',
                width: `${pct}%`,
                background: meta(p.planId).colour,
                opacity: over ? 0.85 : 1,
                boxShadow: over ? 'inset 0 0 0 99px rgba(220,38,38,.35)' : undefined,
                transition: 'width .3s',
              }}
              title={`${meta(p.planId).name}: ${Number(p.allocatedSlots) || 0} slots`}
            />
          );
        })}
      </div>

      <div style={{ display: 'flex', gap: 10, marginTop: 8, flexWrap: 'wrap', fontSize: 11 }}>
        {catalogue.map(p => (
          <div key={p.id} style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'var(--sub)' }}>
            <div style={{ width: 10, height: 10, borderRadius: 3, background: p.colour }} />
            {p.name}
          </div>
        ))}
        <div style={{ display: 'flex', alignItems: 'center', gap: 4, color: 'var(--sub)' }}>
          <div style={{ width: 10, height: 10, borderRadius: 3, background: '#e5e7eb' }} />
          Buffer
        </div>
      </div>

      {over && (
        <div style={{ marginTop: 10, fontSize: 12, fontWeight: 600, color: '#dc2626' }}>
          Allocated slots exceed the overall centre capacity ({capacity}). Reduce per-plan allocations before saving.
        </div>
      )}
    </div>
  );
};

export default AllocationBar;
