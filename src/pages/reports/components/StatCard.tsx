import React from 'react';

interface StatCardProps {
  title: string;
  value: string | number;
  subtitle?: string;
  // Optional trend indicator (e.g. growth %). positive → green up, else red down.
  // value is null when there's no previous-period baseline to compare against —
  // rendered as a neutral "New" badge instead of a misleading 0%/100%.
  trend?: { value: number | null; positive?: boolean };
  accent?: string; // tailwind gradient classes, e.g. "from-indigo-500 to-blue-500"
  icon?: React.ReactNode;
  // When set, the card is a button (keyboard + click) that opens a drill-down.
  onClick?: () => void;
  active?: boolean; // drill-down currently open
  actionLabel?: string; // hint shown on clickable cards, e.g. "View coach details"
}

const StatCard: React.FC<StatCardProps> = ({
  title,
  value,
  subtitle,
  trend,
  accent = 'from-indigo-500 to-blue-500',
  icon,
  onClick,
  active = false,
  actionLabel,
}) => {
  const displayValue = typeof value === 'number' ? value.toLocaleString() : value;
  return (
    <div
      className={`group relative overflow-hidden rounded-xl border bg-white px-5 py-[18px] shadow-sm transition-all duration-300 hover:shadow-lg ${
        active ? 'border-emerald-400 ring-2 ring-emerald-100' : 'border-gray-200'
      } ${onClick ? 'cursor-pointer' : ''}`}
      {...(onClick && {
        role: 'button',
        tabIndex: 0,
        'aria-pressed': active,
        onClick,
        onKeyDown: (e: React.KeyboardEvent) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onClick();
          }
        },
      })}
    >
      <div
        className={`absolute right-0 top-0 h-20 w-20 rounded-full bg-gradient-to-br ${accent} opacity-10 blur-2xl transition-all duration-300 group-hover:scale-150`}
      />
      <div className="relative">
        <div className="mb-1.5 flex items-start justify-between">
          <h3 className="text-[12.5px] font-semibold text-gray-600">{title}</h3>
          {icon && (
            <div
              className={`flex h-8 w-8 items-center justify-center rounded-lg bg-gradient-to-br ${accent} text-white shadow`}
            >
              {icon}
            </div>
          )}
        </div>
        <p className="text-[26px] font-bold leading-none text-gray-900">{displayValue}</p>
        <div className="mt-1.5 flex items-center gap-2">
          {trend &&
            (trend.value === null ? (
              <span className="inline-flex items-center gap-0.5 rounded-md bg-gray-100 px-1.5 py-0.5 text-xs font-bold text-gray-500">
                New
              </span>
            ) : (
              <span
                className={`inline-flex items-center gap-0.5 rounded-md px-1.5 py-0.5 text-xs font-bold ${
                  (trend.positive ?? trend.value >= 0) ? 'bg-emerald-50 text-emerald-600' : 'bg-red-50 text-red-600'
                }`}
              >
                {(trend.positive ?? trend.value >= 0) ? '▲' : '▼'} {Math.abs(trend.value)}%
              </span>
            ))}
          {subtitle && <span className="text-xs font-medium text-gray-400">{subtitle}</span>}
        </div>
        {onClick && actionLabel && (
          <div className="mt-2.5 inline-flex items-center gap-1 rounded-md bg-emerald-50 px-2 py-1 text-xs font-semibold text-emerald-700 transition-colors group-hover:bg-emerald-100">
            {actionLabel}
            <svg
              aria-hidden="true"
              className={`h-3.5 w-3.5 transition-transform duration-200 ${active ? 'rotate-180' : ''}`}
              fill="none"
              stroke="currentColor"
              strokeWidth={2.5}
              viewBox="0 0 24 24"
            >
              <path d="M19 9l-7 7-7-7" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </div>
        )}
      </div>
    </div>
  );
};

export default StatCard;
