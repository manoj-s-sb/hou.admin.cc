import React from 'react';

import { Link } from 'react-router-dom';

import type { SectionResult } from '../../../store/overview/types';

interface CardShellProps {
  title: string;
  /** Header link, e.g. "Open Calendar →". */
  link?: { label: string; to: string };
  /** Small text next to the title (e.g. an alert count). */
  badge?: React.ReactNode;
  className?: string;
  children: React.ReactNode;
}

/** The common card frame — every Overview card (current and future) renders inside this. */
export const CardShell: React.FC<CardShellProps> = ({ title, link, badge, className = '', children }) => (
  <section className={`flex min-w-0 flex-col rounded-xl border border-cmx-border bg-white p-4 shadow-sm ${className}`}>
    <header className="mb-3 flex items-center justify-between gap-2">
      <h2 className="m-0 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.04em] text-sub">
        {title}
        {badge}
      </h2>
      {link && (
        <Link className="flex-shrink-0 text-[11.5px] font-semibold text-cmx-blue hover:underline" to={link.to}>
          {link.label}
        </Link>
      )}
    </header>
    {children}
  </section>
);

export const CardSkeleton: React.FC<{ lines?: number }> = ({ lines = 3 }) => (
  <div aria-busy="true" aria-label="Loading" className="animate-pulse space-y-2.5">
    <div className="h-7 w-24 rounded bg-gray-100" />
    {Array.from({ length: lines }).map((_, i) => (
      <div key={i} className="h-3 rounded bg-gray-100" style={{ width: `${90 - i * 18}%` }} />
    ))}
  </div>
);

export const CardError: React.FC<{ message?: string; busy?: boolean; onRetry: () => void }> = ({
  message,
  busy,
  onRetry,
}) => (
  <div className="flex flex-col items-start gap-2 text-[12.5px] text-sub" role="alert">
    <span>{message || "Couldn't load this card"}</span>
    <button className="cmx-btn cmx-btn-outline" disabled={busy} type="button" onClick={onRetry}>
      {busy ? 'Retrying…' : 'Retry'}
    </button>
  </div>
);

interface SectionBodyProps<T> {
  result: SectionResult<T> | undefined;
  /** The page is (re)loading and there is nothing to show yet. */
  loading: boolean;
  /** This card alone is being retried. */
  retrying: boolean;
  onRetry: () => void;
  skeletonLines?: number;
  children: (data: T) => React.ReactNode;
}

/** Loading / error+Retry / data for one section. (Forbidden is handled by the page: the card is hidden.) */
export function SectionBody<T>({ result, loading, retrying, onRetry, skeletonLines, children }: SectionBodyProps<T>) {
  if (!result) {
    return loading ? <CardSkeleton lines={skeletonLines} /> : <CardError busy={retrying} onRetry={onRetry} />;
  }
  if (result.status === 'ok') return <>{children(result.data)}</>;
  if (retrying) return <CardSkeleton lines={skeletonLines} />;
  if (result.status === 'error') return <CardError message={result.message} onRetry={onRetry} />;
  return null;
}
