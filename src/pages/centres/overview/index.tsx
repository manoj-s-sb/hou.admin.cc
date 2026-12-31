import React, { useCallback, useEffect, useMemo, useState } from 'react';

import { useDispatch, useSelector } from 'react-redux';
import { useNavigate } from 'react-router-dom';

import { buildRoute } from '../../../constants/routes';
import { useCentreNav } from '../../../contexts/CentreNavContext';
import { useScopedFacilityCode } from '../../../hooks/useScopedFacilityCode';
import { canRead } from '../../../rbac';
import { getOverview } from '../../../store/overview/api';
import { resetOverview } from '../../../store/overview/reducers';
import { AppDispatch, RootState } from '../../../store/store';

import { OVERVIEW_CARDS } from './cardRegistry';
import { CardShell, SectionBody } from './CardShell';
import { OverviewCtx, ViewMode } from './types';
import { addDays, formatCentreNow, formatDay, formatUpdated, todayIn } from './utils';

import type { OverviewSectionName, SectionResult } from '../../../store/overview/types';

const DAYS_BACK = 365;
const DAYS_AHEAD = 90;
const MAX_RANGE_DAYS = 92;

type View = 'day' | 'week' | 'month' | 'custom';
const VIEWS: { key: View; label: string }[] = [
  { key: 'day', label: 'Day' },
  { key: 'week', label: 'Week' },
  { key: 'month', label: '30 days' },
  { key: 'custom', label: 'Custom' },
];
const SPAN: Record<'week' | 'month', number> = { week: 7, month: 30 };

// Static class names so Tailwind keeps them (a 12-column grid on wide screens, 2 on tablet, 1 on phone).
const SIZE_CLASS = {
  stat: 'xl:col-span-3',
  wide: 'md:col-span-2 xl:col-span-8',
  side: 'xl:col-span-4',
  // Two equal halves (Bookings + Alerts).
  half: 'xl:col-span-6',
  // Lane availability (7) + Maintenance (5) — about 58 / 42; a 12-column grid cannot do exactly 60 / 40.
  major: 'md:col-span-2 xl:col-span-7',
  minor: 'xl:col-span-5',
  full: 'md:col-span-2 xl:col-span-12',
} as const;

const daysBetween = (from: string, to: string): number =>
  Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86400000) + 1;

/**
 * The centre Overview — the centre's landing page. One chosen day (default today, in the centre's own
 * time zone) or a Week / 30 days / Custom range, summarised as cards. Every card comes from one backend
 * section and handles its own loading / error / empty state, so one failing card never blanks the page.
 */
const Overview: React.FC = () => {
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const facilityCode = useScopedFacilityCode();
  const { activeCentre } = useCentreNav();
  const { data, isLoading, retrying, error } = useSelector((state: RootState) => state.overview);

  const [view, setView] = useState<View>('day');
  // Day: the chosen day. Week / 30 days: the last day of the window. null = "today" (the backend resolves
  // it in the centre's zone for the day view, so it can never disagree with the cards).
  const [picked, setPicked] = useState<string | null>(null);
  const [customFrom, setCustomFrom] = useState('');
  const [customTo, setCustomTo] = useState('');
  const [refreshTick, setRefreshTick] = useState(0);
  const [now, setNow] = useState(() => new Date());

  const mode: ViewMode = view === 'day' ? 'day' : 'range';

  // Only ever show data that belongs to THIS centre (leaving one centre must not flash its numbers).
  const current = data && data.facilityCode.toUpperCase() === facilityCode.toUpperCase() ? data : null;
  const timezone = current?.timezone || activeCentre?.timezone || '';

  useEffect(() => {
    const id = window.setInterval(() => setNow(new Date()), 30000);
    return () => window.clearInterval(id);
  }, []);

  // New centre -> back to today's day view, and drop the previous centre's numbers.
  useEffect(() => {
    setView('day');
    setPicked(null);
    setCustomFrom('');
    setCustomTo('');
    dispatch(resetOverview());
  }, [dispatch, facilityCode]);

  const today = current?.today ?? todayIn(timezone);
  const minDate = addDays(today, -DAYS_BACK);
  const maxDate = addDays(today, DAYS_AHEAD);
  const anchor = picked ?? today;

  // The window the range view asks for.
  let rangeFrom = anchor;
  let rangeTo = anchor;
  if (view === 'week' || view === 'month') {
    rangeTo = anchor;
    rangeFrom = addDays(anchor, 1 - SPAN[view]);
  } else if (view === 'custom') {
    rangeFrom = customFrom;
    rangeTo = customTo;
  }
  const customError =
    view !== 'custom'
      ? ''
      : !rangeFrom || !rangeTo
        ? 'Choose a start and an end date.'
        : rangeFrom > rangeTo
          ? 'The start date must not be after the end date.'
          : daysBetween(rangeFrom, rangeTo) > MAX_RANGE_DAYS
            ? `Pick at most ${MAX_RANGE_DAYS} days.`
            : rangeFrom < minDate || rangeTo > maxDate
              ? 'Dates must be within a year back and 90 days ahead.'
              : '';

  // (Re)load the page on centre / view / date change and on Refresh. A superseded request is aborted.
  useEffect(() => {
    if (!facilityCode || customError) return undefined;
    const request = dispatch(
      view === 'day'
        ? getOverview({ facilityCode, date: picked ?? undefined })
        : getOverview({ facilityCode, date: rangeFrom, endDate: rangeTo })
    );
    return () => request.abort();
    // rangeFrom / rangeTo fully describe the range views; `picked` the day view.
  }, [dispatch, facilityCode, view, picked, rangeFrom, rangeTo, customError, refreshTick]);

  // Data of the other view (day vs range) has different sections — never render it under this view.
  const shown = current && (current.endDate !== null) === (mode === 'range') ? current : null;
  const date = view === 'day' ? (shown?.date ?? picked ?? today) : rangeTo;

  const ctx: OverviewCtx = useMemo(
    () => ({
      facilityCode,
      date,
      isToday: date === today,
      isPast: date < today,
      isRange: view !== 'day',
      rangeFrom: view === 'day' ? date : rangeFrom,
      rangeTo: view === 'day' ? date : rangeTo,
      base: `/centres/${facilityCode}`,
      openMember: (userId: string) =>
        navigate(buildRoute.viewMembers(userId), { state: { listSearch: '', facilityCode } }),
    }),
    [facilityCode, date, today, view, rangeFrom, rangeTo, navigate]
  );

  const retry = useCallback(
    (section: OverviewSectionName) => {
      dispatch(
        view === 'day'
          ? getOverview({ facilityCode, date, sections: [section] })
          : getOverview({ facilityCode, date: rangeFrom, endDate: rangeTo, sections: [section] })
      );
    },
    [dispatch, facilityCode, date, view, rangeFrom, rangeTo]
  );

  const stepDays = view === 'day' ? 1 : SPAN[view === 'custom' ? 'week' : view];
  const lowest = view === 'day' || view === 'custom' ? minDate : addDays(minDate, SPAN[view] - 1);
  const goTo = (next: string): void => {
    if (next < lowest || next > maxDate) return;
    setPicked(next);
  };
  const chooseView = (next: View): void => {
    if (next === 'custom' && !customFrom) {
      setCustomFrom(addDays(anchor, -6));
      setCustomTo(anchor);
    }
    if (next === 'week' || next === 'month') setPicked(p => (p && p < addDays(minDate, SPAN[next] - 1) ? null : p));
    setView(next);
  };

  const sections = shown?.sections ?? {};
  const visible = OVERVIEW_CARDS.filter(
    card => card.modes.includes(mode) && canRead(card.scope) && sections[card.section]?.status !== 'forbidden'
  );
  const centreNow = formatCentreNow(now, timezone);
  const updated = shown ? formatUpdated(shown.generatedAt, timezone) : '';
  const waiting = isLoading || (!shown && !error && !customError);

  return (
    <div className="font-sans text-sm text-cmx-text">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="m-0 font-mona-condensed text-xl font-semibold uppercase text-[#202020] sm:text-[22px]">
            Overview
          </h1>
          {centreNow && <p className="m-0 mt-0.5 text-[12px] text-sub">{centreNow}</p>}
          {view !== 'day' && !customError && rangeFrom && rangeTo && (
            <p className="m-0 mt-0.5 text-[12px] font-semibold text-navy">
              Showing {formatDay(rangeFrom)} – {formatDay(rangeTo)} · {daysBetween(rangeFrom, rangeTo)} days
            </p>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div aria-label="View" className="flex overflow-hidden rounded-[7px] border border-cmx-border" role="tablist">
            {VIEWS.map(v => (
              <button
                key={v.key}
                aria-selected={view === v.key}
                className={`px-3 py-1.5 text-[12.5px] font-semibold ${
                  view === v.key ? 'bg-cmx-blue text-white' : 'bg-white text-sub hover:bg-gray-50'
                }`}
                role="tab"
                type="button"
                onClick={() => chooseView(v.key)}
              >
                {v.label}
              </button>
            ))}
          </div>

          {view === 'custom' ? (
            <div className="flex items-center gap-1.5 text-[12px] text-sub">
              <input
                aria-label="From date"
                className="cmx-field"
                max={maxDate}
                min={minDate}
                type="date"
                value={customFrom}
                onChange={e => setCustomFrom(e.target.value)}
              />
              to
              <input
                aria-label="To date"
                className="cmx-field"
                max={maxDate}
                min={minDate}
                type="date"
                value={customTo}
                onChange={e => setCustomTo(e.target.value)}
              />
            </div>
          ) : (
            <div className="flex items-center gap-1">
              <button
                aria-label={view === 'day' ? 'Previous day' : 'Previous period'}
                className="cmx-btn cmx-btn-outline px-2"
                disabled={addDays(anchor, -stepDays) < lowest}
                type="button"
                onClick={() => goTo(addDays(anchor, -stepDays))}
              >
                ‹
              </button>
              <input
                aria-label={view === 'day' ? 'Choose a date' : 'Last day of the period'}
                className="cmx-field"
                max={maxDate}
                min={lowest}
                title={view === 'day' ? undefined : 'Last day of the period'}
                type="date"
                value={anchor}
                onChange={e => {
                  if (e.target.value) goTo(e.target.value);
                }}
              />
              <button
                aria-label={view === 'day' ? 'Next day' : 'Next period'}
                className="cmx-btn cmx-btn-outline px-2"
                disabled={addDays(anchor, stepDays) > maxDate}
                type="button"
                onClick={() => goTo(addDays(anchor, stepDays))}
              >
                ›
              </button>
            </div>
          )}
          {view !== 'custom' && (
            <button
              className="cmx-btn cmx-btn-outline"
              disabled={picked === null}
              type="button"
              onClick={() => setPicked(null)}
            >
              Today
            </button>
          )}
          <button
            className="cmx-btn cmx-btn-blue"
            disabled={isLoading}
            type="button"
            onClick={() => setRefreshTick(t => t + 1)}
          >
            {isLoading ? 'Refreshing…' : 'Refresh'}
          </button>
          {updated && <span className="text-[11.5px] text-muted">Updated {updated}</span>}
        </div>
      </div>

      {customError ? (
        <p className="rounded-xl border border-cmx-border bg-white p-6 text-center text-[13px] text-sub" role="alert">
          {customError}
        </p>
      ) : error && !shown ? (
        <div className="rounded-xl border border-cmx-border bg-white p-6" role="alert">
          <p className="m-0 mb-3 text-[13px] text-sub">{error}</p>
          <button className="cmx-btn cmx-btn-outline" type="button" onClick={() => setRefreshTick(t => t + 1)}>
            Retry
          </button>
        </div>
      ) : (
        <>
          {visible.length === 0 && !waiting && (
            <p className="rounded-xl border border-cmx-border bg-white p-6 text-center text-[13px] text-sub">
              Nothing to show — your role doesn&apos;t include any of the modules the overview summarises.
            </p>
          )}
          <div
            aria-busy={isLoading}
            className={`grid grid-cols-1 gap-4 transition-opacity md:grid-cols-2 xl:grid-cols-12 ${
              isLoading && shown ? 'opacity-60' : ''
            }`}
          >
            {visible.map(card => {
              // The registry erases each card's payload type (render() gets it as unknown), so widen it here.
              const result = sections[card.section] as SectionResult<unknown> | undefined;
              const link = card.link?.(ctx);
              const badge = result?.status === 'ok' && card.badge ? card.badge(result.data) : null;
              return (
                <CardShell
                  key={card.key}
                  badge={badge}
                  className={SIZE_CLASS[card.size]}
                  link={link}
                  title={card.title(ctx)}
                >
                  <SectionBody
                    loading={waiting}
                    result={result}
                    retrying={retrying.includes(card.section)}
                    skeletonLines={card.skeletonLines}
                    onRetry={() => retry(card.section)}
                  >
                    {sectionData => card.render(sectionData, ctx, sections)}
                  </SectionBody>
                </CardShell>
              );
            })}
          </div>
        </>
      )}
    </div>
  );
};

export default Overview;
