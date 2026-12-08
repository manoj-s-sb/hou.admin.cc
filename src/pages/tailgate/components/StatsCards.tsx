export type TailgateStatCard = 'today' | 'entries' | 'tailgates' | 'unid' | 'viol';

interface StatsCardsProps {
  today_total: number;
  today_date: string;
  today_entries: number;
  today_tailgates: number;
  total_unidentified: number;
  total_violations: number;
  filterSubtitle: string | null;
  onCardClick: (card: TailgateStatCard) => void;
  onCardKeyDown: (card: TailgateStatCard) => (e: React.KeyboardEvent) => void;
}

// Same tinted "chip" look as the Members / Induction / Tour summary cards: pale tinted
// box + matching border, small uppercase label, bold number. Class names are written out
// in full (not built from a colour name) so Tailwind can see them.
const TONES = {
  indigo: {
    box: 'border-indigo-100 bg-indigo-50 hover:border-indigo-300',
    label: 'text-indigo-600',
    value: 'text-indigo-700',
    sub: 'text-indigo-500',
  },
  green: {
    box: 'border-green-100 bg-green-50 hover:border-green-300',
    label: 'text-green-600',
    value: 'text-green-700',
    sub: 'text-green-600',
  },
  red: {
    box: 'border-red-100 bg-red-50 hover:border-red-300',
    label: 'text-red-500',
    value: 'text-red-600',
    sub: 'text-red-500',
  },
  amber: {
    box: 'border-amber-100 bg-amber-50 hover:border-amber-300',
    label: 'text-amber-600',
    value: 'text-amber-700',
    sub: 'text-amber-600',
  },
  rose: {
    box: 'border-rose-200 bg-rose-50 hover:border-rose-400',
    label: 'text-rose-600',
    value: 'text-rose-700',
    sub: 'text-rose-600',
  },
} as const;

const StatsCards = ({
  today_total,
  today_date,
  today_entries,
  today_tailgates,
  total_unidentified,
  total_violations,
  filterSubtitle,
  onCardClick,
  onCardKeyDown,
}: StatsCardsProps) => {
  const cards: {
    key: TailgateStatCard;
    label: string;
    value: number;
    sub: string;
    tone: keyof typeof TONES;
  }[] = [
    { key: 'today', label: "Today's Events", value: today_total, sub: today_date, tone: 'indigo' },
    { key: 'entries', label: 'Entries', value: today_entries, sub: 'Lane door entries', tone: 'green' },
    { key: 'tailgates', label: 'Tailgates', value: today_tailgates, sub: 'Detected today', tone: 'red' },
    {
      key: 'unid',
      label: 'Unidentified',
      value: total_unidentified,
      sub: filterSubtitle ?? 'Across all dates',
      tone: 'amber',
    },
    {
      key: 'viol',
      label: 'Violations',
      value: total_violations,
      sub: filterSubtitle ?? 'All time',
      tone: 'rose',
    },
  ];

  return (
    <div className="mb-5 grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5">
      {cards.map(s => {
        const t = TONES[s.tone];
        return (
          <div
            key={s.key}
            className={`flex cursor-pointer flex-col gap-1 rounded-xl border px-4 py-3 transition ${t.box}`}
            role="button"
            tabIndex={0}
            onClick={() => onCardClick(s.key)}
            onKeyDown={onCardKeyDown(s.key)}
          >
            <p className={`text-[10px] font-semibold uppercase tracking-widest ${t.label}`}>{s.label}</p>
            <p className={`text-[22px] font-bold ${t.value}`}>{s.value ?? '—'}</p>
            <p className={`text-[11px] ${t.sub}`}>{s.sub}</p>
          </div>
        );
      })}
    </div>
  );
};

export default StatsCards;
