import React from 'react';

export type StatusChipTone = 'indigo' | 'amber' | 'green' | 'teal' | 'orange' | 'red';

export interface StatusChip {
  /** Filter value this chip applies — same value the Status dropdown uses. */
  value: string;
  label: string;
  /** undefined/omitted = still loading (placeholder), null = failed (dash). */
  count?: number | null;
  tone: StatusChipTone;
}

// Tailwind's class scanner needs every class spelled out literally, so the
// per-tone styles are a static lookup rather than template-built strings.
const TONES: Record<StatusChipTone, { box: string; active: string; label: string; count: string }> = {
  indigo: {
    box: 'border-indigo-100 bg-indigo-50 hover:border-indigo-300',
    active: 'border-indigo-400 ring-2 ring-indigo-200',
    label: 'text-indigo-600',
    count: 'text-indigo-700',
  },
  amber: {
    box: 'border-amber-100 bg-amber-50 hover:border-amber-300',
    active: 'border-amber-400 ring-2 ring-amber-200',
    label: 'text-amber-600',
    count: 'text-amber-700',
  },
  green: {
    box: 'border-green-100 bg-green-50 hover:border-green-300',
    active: 'border-green-400 ring-2 ring-green-200',
    label: 'text-green-600',
    count: 'text-green-700',
  },
  teal: {
    box: 'border-teal-100 bg-teal-50 hover:border-teal-300',
    active: 'border-teal-400 ring-2 ring-teal-200',
    label: 'text-teal-600',
    count: 'text-teal-700',
  },
  orange: {
    box: 'border-orange-100 bg-orange-50 hover:border-orange-300',
    active: 'border-orange-400 ring-2 ring-orange-200',
    label: 'text-orange-500',
    count: 'text-orange-600',
  },
  red: {
    box: 'border-red-100 bg-red-50 hover:border-red-300',
    active: 'border-red-400 ring-2 ring-red-200',
    label: 'text-red-500',
    count: 'text-red-600',
  },
};

// Static lookup for the same reason as TONES above.
const GRID_COLS: Record<number, string> = {
  2: 'grid-cols-2',
  3: 'grid-cols-2 sm:grid-cols-3',
  4: 'grid-cols-2 sm:grid-cols-4',
  5: 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-5',
  6: 'grid-cols-2 sm:grid-cols-3 lg:grid-cols-6',
};

interface StatusChipsProps {
  chips: StatusChip[];
  /** Currently applied status filter value. */
  active: string;
  onSelect: (value: string) => void;
  /** Section label shown above the chips. */
  title?: string;
}

/** Clickable status summary cards. Clicking one applies that status as the
 * filter — same behaviour as picking it in the Status dropdown. */
const StatusChips: React.FC<StatusChipsProps> = ({ chips, active, onSelect, title }) => (
  <div className="mb-5">
    {title && <p className="mb-2 text-[11px] font-semibold uppercase tracking-widest text-gray-400">{title}</p>}
    <div className={`grid gap-3 ${GRID_COLS[chips.length] ?? 'grid-cols-2 sm:grid-cols-3'}`}>
      {chips.map(chip => {
        const tone = TONES[chip.tone];
        const isActive = chip.value === active;
        return (
          <button
            key={chip.value}
            aria-pressed={isActive}
            className={`flex cursor-pointer flex-col gap-1 rounded-xl border px-4 py-3 text-left transition ${tone.box} ${
              isActive ? tone.active : ''
            }`}
            type="button"
            onClick={() => onSelect(chip.value)}
          >
            <span className={`text-[10px] font-semibold uppercase tracking-widest ${tone.label}`}>{chip.label}</span>
            <span className={`text-[22px] font-bold ${tone.count}`}>
              {typeof chip.count === 'number' ? (
                chip.count.toLocaleString()
              ) : chip.count === undefined ? (
                <span aria-label="Loading" className="mt-1 block h-6 w-10 animate-pulse rounded bg-black/10" />
              ) : (
                '—'
              )}
            </span>
          </button>
        );
      })}
    </div>
  </div>
);

export default StatusChips;
