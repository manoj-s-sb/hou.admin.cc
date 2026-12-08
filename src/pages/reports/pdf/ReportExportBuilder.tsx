import React, { useCallback, useEffect, useMemo, useState } from 'react';

import { PERIODS } from '../components/FilterBar';
import CapacityTab from '../tabs/CapacityTab';
import MembershipTab from '../tabs/MembershipTab';
import OverviewTab from '../tabs/OverviewTab';
import SessionsTab from '../tabs/SessionsTab';
import UtilisationTab from '../tabs/UtilisationTab';

import {
  ALL_BLOCK_IDS,
  BLOCK_BY_ID,
  SECTION_LABEL,
  SECTION_ORDER,
  blocksOfSection,
  type BlockId,
  type SectionKey,
} from './blocks';
import CentreMembershipPreview from './CentreMembershipPreview';
import { ExportBlock, ExportSelectionContext, type ExportSelection } from './exportSelection';
import { fetchAllTabs } from './fetchReportTabs';
import { buildMembership, buildPdfBundle, describeFilters, type PdfBundle, type RawTabs } from './reportPdfData';

import type { ReportPeriod, ReportsRequest } from '../../../store/reports/types';

interface Props {
  /** Filters applied on the Reports page — the export starts from these (the period can be changed inside the builder). */
  req: ReportsRequest;
  scopeLabel: string;
  exportedBy: string;
  /** The tab the admin was on: its blocks start ticked. */
  initialSection: SectionKey;
  onGenerate: (bundle: PdfBundle) => void;
  onClose: () => void;
}

/** Tri-state "select this whole section" checkbox. */
const SectionCheckbox: React.FC<{ label: string; checked: boolean; partial: boolean; onChange: () => void }> = ({
  label,
  checked,
  partial,
  onChange,
}) => (
  <label className="flex cursor-pointer items-center gap-2 text-[12px] font-semibold text-[#21295A]">
    <input
      ref={el => {
        if (el) el.indeterminate = partial;
      }}
      checked={checked}
      className="h-4 w-4 accent-[#21295A]"
      type="checkbox"
      onChange={onChange}
    />
    {label}
  </label>
);

/**
 * Export builder: the whole report on screen with every chart / table / stat row
 * selectable. Click blocks to tick them, drag the "PDF order" list on the right to
 * reorder, then Generate. The data is fetched here; Generate builds the PDF model
 * from it without another request. The period can be changed inside the builder (only
 * for this PDF — the Reports page behind it is untouched); every change reloads the data.
 */
const inputCls =
  'rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-[12px] text-gray-700 outline-none transition focus:border-[#21295A] focus:ring-2 focus:ring-[#21295A]/10';
const labelCls = 'text-[11px] font-semibold uppercase tracking-wider text-gray-400';

const ReportExportBuilder: React.FC<Props> = ({ req, scopeLabel, exportedBy, initialSection, onGenerate, onClose }) => {
  // The filters this PDF is actually built from: the page's filters, except the period,
  // which the admin can change here. Everything below (fetch, header, generate) reads this.
  const [exportReq, setExportReq] = useState<ReportsRequest>(req);
  // The period controls' own draft values (a Custom range only takes effect on Apply).
  const [draftPeriod, setDraftPeriod] = useState<ReportPeriod>(req.period);
  const [draftStart, setDraftStart] = useState(req.startDate ?? '');
  const [draftEnd, setDraftEnd] = useState(req.endDate ?? '');
  const isCustom = draftPeriod === 'custom';
  const invalidRange = Boolean(isCustom && draftStart && draftEnd && draftStart > draftEnd);
  const incompleteRange = Boolean(isCustom && (!draftStart || !draftEnd));
  const customUnapplied =
    isCustom && (exportReq.period !== 'custom' || exportReq.startDate !== draftStart || exportReq.endDate !== draftEnd);

  const changePeriod = (period: ReportPeriod) => {
    setDraftPeriod(period);
    if (period === 'custom') return; // waits for the dates + Apply
    if (period === exportReq.period) return;
    setExportReq({ ...req, period, startDate: undefined, endDate: undefined });
  };
  const applyCustom = () => {
    if (invalidRange || incompleteRange || !customUnapplied) return;
    setExportReq({ ...req, period: 'custom', startDate: draftStart, endDate: draftEnd });
  };

  const [raw, setRaw] = useState<Required<RawTabs> | null>(null);
  const [error, setError] = useState('');
  const [attempt, setAttempt] = useState(0);

  // `order` is the full arrangement of every block (starts as on-screen order);
  // the PDF is `order` filtered to what's ticked, so reordering never loses a tick.
  const [order, setOrder] = useState<BlockId[]>(ALL_BLOCK_IDS);
  const [selected, setSelected] = useState<Set<BlockId>>(() => new Set(blocksOfSection(initialSection).map(b => b.id)));
  // 'sections' = pick blocks in the report's own layout; 'order' = the chosen blocks stacked in PDF order.
  const [view, setView] = useState<'sections' | 'order'>('sections');
  const [dragId, setDragId] = useState<BlockId | null>(null);
  const [overId, setOverId] = useState<BlockId | null>(null);

  useEffect(() => {
    let cancelled = false;
    setRaw(null);
    setError('');
    fetchAllTabs(exportReq)
      .then(res => {
        if (!cancelled) setRaw(res);
      })
      .catch(e => {
        if (!cancelled) setError(typeof e === 'string' ? e : 'Could not load the report data');
      });
    return () => {
      cancelled = true;
    };
    // Reloads when the period for this PDF changes (or on Retry).
  }, [attempt, exportReq]);

  const selectedOrdered = useMemo(() => order.filter(id => selected.has(id)), [order, selected]);

  const toggle = useCallback((id: BlockId) => {
    setSelected(prev => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const selection: ExportSelection = useMemo(
    () => ({
      isSelected: id => selected.has(id),
      orderOf: id => selectedOrdered.indexOf(id) + 1,
      toggle,
    }),
    [selected, selectedOrdered, toggle]
  );

  const toggleSection = (section: SectionKey) => {
    const ids = blocksOfSection(section).map(b => b.id);
    const allOn = ids.every(id => selected.has(id));
    setSelected(prev => {
      const next = new Set(prev);
      ids.forEach(id => (allOn ? next.delete(id) : next.add(id)));
      return next;
    });
  };

  /** Move `fromId` to where `toId` is (after it when moving down, before it when moving up). */
  const move = (fromId: BlockId, toId: BlockId) => {
    setOrder(prev => {
      const from = prev.indexOf(fromId);
      const to = prev.indexOf(toId);
      if (from < 0 || to < 0 || from === to) return prev;
      const next = [...prev];
      next.splice(to, 0, next.splice(from, 1)[0]);
      return next;
    });
  };

  const membershipData = useMemo(() => (raw ? buildMembership(raw.overview, raw.membership) : null), [raw]);
  const filters = useMemo(() => (raw ? describeFilters(raw, exportReq) : null), [raw, exportReq]);

  /** One block rendered on its own (used by the "PDF order" view). */
  const renderPreviewBlock = (id: BlockId): React.ReactNode => {
    if (!raw) return null;
    switch (BLOCK_BY_ID[id].section) {
      case 'overview':
        return <OverviewTab data={raw.overview} only={id} />;
      case 'membership':
        return id === 'membership.centreMembership' ? (
          membershipData && <CentreMembershipPreview data={membershipData} />
        ) : (
          <MembershipTab data={raw.membership} only={id} />
        );
      case 'utilisation':
        return <UtilisationTab data={raw.utilisation} only={id} />;
      case 'sessions':
        return <SessionsTab data={raw.sessions} only={id} />;
      default:
        return <CapacityTab data={raw.capacity} only={id} />;
    }
  };

  const generate = () => {
    if (!raw || selectedOrdered.length === 0) return;
    onGenerate(buildPdfBundle(raw, selectedOrdered, exportReq, exportedBy, scopeLabel));
  };

  const endDrag = () => {
    setDragId(null);
    setOverId(null);
  };

  return (
    <div
      aria-label="Choose what to export"
      aria-modal="true"
      className="fixed inset-0 z-[650] flex items-center justify-center bg-black/50 p-4 sm:p-6"
      role="dialog"
    >
      {/* The builder is a window (not full-screen): dark backdrop all round, rounded outline, capped width. */}
      <div className="flex h-full max-h-full w-full max-w-[1200px] flex-col overflow-hidden rounded-2xl bg-gray-100 shadow-2xl">
        {/* top bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gray-200 bg-white px-5 py-3">
          <div className="min-w-0">
            <h2 className="text-[15px] font-bold text-[#21295A]">Export PDF — choose what to include</h2>
            <p className="mt-0.5 truncate text-[11.5px] text-gray-500">
              Click any chart, table or stat row to include it · scope from the Reports page:{' '}
              <span className="font-semibold text-gray-700">{scopeLabel}</span>
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-[12px] font-semibold text-gray-500">
              {selectedOrdered.length} of {ALL_BLOCK_IDS.length} selected
            </span>
            <button
              className="rounded-lg border border-gray-200 px-3 py-2 text-[12px] font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-50"
              disabled={!raw}
              type="button"
              onClick={() => setSelected(new Set(ALL_BLOCK_IDS))}
            >
              Select all
            </button>
            <button
              className="rounded-lg border border-gray-200 px-3 py-2 text-[12px] font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-50"
              disabled={selected.size === 0}
              type="button"
              onClick={() => setSelected(new Set())}
            >
              Clear
            </button>
            <button
              className="rounded-lg border border-gray-200 px-4 py-2 text-[12px] font-semibold text-gray-600 hover:bg-gray-50"
              type="button"
              onClick={onClose}
            >
              Cancel
            </button>
            <button
              className="rounded-lg bg-[#21295A] px-4 py-2 text-[12px] font-semibold text-white transition hover:bg-[#2d3570] disabled:opacity-50"
              disabled={!raw || selectedOrdered.length === 0}
              type="button"
              onClick={generate}
            >
              Generate PDF
            </button>
          </div>
        </div>

        {/* period for THIS pdf only — the Reports page behind is not changed */}
        <div className="flex flex-wrap items-end gap-3 border-b border-gray-200 bg-white px-5 py-2.5">
          <div className="flex flex-col gap-1">
            <label className={labelCls} htmlFor="export-period">
              Period for this PDF
            </label>
            <select
              className={inputCls}
              id="export-period"
              value={draftPeriod}
              onChange={e => changePeriod(e.target.value as ReportPeriod)}
            >
              {PERIODS.map(p => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
          </div>
          {isCustom && (
            <>
              <div className="flex flex-col gap-1">
                <label className={labelCls} htmlFor="export-from">
                  From
                </label>
                <input
                  className={inputCls}
                  id="export-from"
                  max={draftEnd || undefined}
                  type="date"
                  value={draftStart}
                  onChange={e => setDraftStart(e.target.value)}
                />
              </div>
              <div className="flex flex-col gap-1">
                <label className={labelCls} htmlFor="export-to">
                  To
                </label>
                <input
                  className={inputCls}
                  id="export-to"
                  min={draftStart || undefined}
                  type="date"
                  value={draftEnd}
                  onChange={e => setDraftEnd(e.target.value)}
                />
              </div>
              <button
                className="rounded-lg bg-[#21295A] px-4 py-1.5 text-[12px] font-semibold text-white transition hover:bg-[#2d3570] disabled:opacity-50"
                disabled={invalidRange || incompleteRange || !customUnapplied}
                type="button"
                onClick={applyCustom}
              >
                Apply
              </button>
            </>
          )}
          <p className="pb-1.5 text-[11.5px] text-gray-500">
            {invalidRange ? (
              <span className="font-medium text-red-500">End date must be after start date</span>
            ) : customUnapplied && !incompleteRange ? (
              <span className="font-medium text-amber-600">Click Apply to load this range</span>
            ) : isCustom && incompleteRange ? (
              <span className="text-gray-400">Choose both dates, then Apply</span>
            ) : filters ? (
              <>
                Showing <span className="font-semibold text-gray-700">{filters.periodLabel}</span> · {filters.dateRange}
              </>
            ) : (
              'Loading…'
            )}
          </p>
        </div>

        <div className="flex min-h-0 flex-1">
          {/* the report, every block selectable */}
          <div className="min-w-0 flex-1 overflow-y-auto p-6">
            {error ? (
              <div className="py-16 text-center">
                <p className="text-[13px] text-red-500">{error}</p>
                <button
                  className="mt-3 rounded-lg bg-[#21295A] px-4 py-2 text-[12px] font-semibold text-white"
                  type="button"
                  onClick={() => setAttempt(a => a + 1)}
                >
                  Retry
                </button>
              </div>
            ) : !raw ? (
              <p className="py-16 text-center text-[13px] text-gray-400">Loading every report section…</p>
            ) : (
              <>
                {/* view switch: pick in the report's layout, or see the PDF sequence */}
                <div className="mb-5 inline-flex rounded-lg border border-gray-200 bg-white p-1 text-[12px] font-semibold">
                  {(
                    [
                      ['sections', 'By section'],
                      ['order', 'PDF order'],
                    ] as const
                  ).map(([key, label]) => (
                    <button
                      key={key}
                      className={`rounded-md px-3 py-1.5 transition ${
                        view === key ? 'bg-[#21295A] text-white' : 'text-gray-500 hover:bg-gray-50'
                      }`}
                      type="button"
                      onClick={() => setView(key)}
                    >
                      {label}
                    </button>
                  ))}
                </div>

                {view === 'sections' ? (
                  <ExportSelectionContext.Provider value={selection}>
                    <div className="space-y-10">
                      {SECTION_ORDER.map(section => {
                        const ids = blocksOfSection(section).map(b => b.id);
                        const count = ids.filter(id => selected.has(id)).length;
                        return (
                          <section key={section}>
                            <div className="mb-3 flex items-center justify-between border-b-2 border-[#21295A] pb-2">
                              <h3 className="text-[16px] font-bold text-[#21295A]">{SECTION_LABEL[section]}</h3>
                              <SectionCheckbox
                                checked={count === ids.length}
                                label={`Select whole ${SECTION_LABEL[section]} section`}
                                partial={count > 0 && count < ids.length}
                                onChange={() => toggleSection(section)}
                              />
                            </div>
                            {section === 'overview' && <OverviewTab data={raw.overview} />}
                            {section === 'membership' && (
                              <div className="space-y-6">
                                <MembershipTab data={raw.membership} />
                                {membershipData && (
                                  <ExportBlock id="membership.centreMembership">
                                    <CentreMembershipPreview data={membershipData} />
                                  </ExportBlock>
                                )}
                              </div>
                            )}
                            {section === 'utilisation' && <UtilisationTab data={raw.utilisation} />}
                            {section === 'sessions' && <SessionsTab data={raw.sessions} />}
                            {section === 'capacity' && <CapacityTab data={raw.capacity} />}
                          </section>
                        );
                      })}
                    </div>
                  </ExportSelectionContext.Provider>
                ) : selectedOrdered.length === 0 ? (
                  <p className="py-16 text-center text-[13px] text-gray-400">
                    Nothing selected yet. Switch to &ldquo;By section&rdquo; and click the blocks you want.
                  </p>
                ) : (
                  // The chosen blocks stacked one per row, in the exact order they will appear in the PDF.
                  // Reorder from the "PDF order" panel on the right; this view follows live.
                  <div className="space-y-6">
                    {selectedOrdered.map((id, i) => (
                      <div key={id}>
                        <div className="mb-2 flex items-center gap-2">
                          <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#21295A] text-[11px] font-bold text-white">
                            {i + 1}
                          </span>
                          <span className="text-[12px] font-semibold text-gray-700">{BLOCK_BY_ID[id].label}</span>
                          <span className="text-[11px] text-gray-400">· {SECTION_LABEL[BLOCK_BY_ID[id].section]}</span>
                        </div>
                        {/* read-only here: no row clicks / sorting / filters */}
                        <div className="pointer-events-none">{renderPreviewBlock(id)}</div>
                      </div>
                    ))}
                  </div>
                )}
              </>
            )}
          </div>

          {/* PDF order */}
          <aside className="hidden w-[300px] flex-shrink-0 flex-col border-l border-gray-200 bg-white lg:flex">
            <div className="border-b border-gray-100 px-4 py-3">
              <h3 className="text-[13px] font-bold text-[#21295A]">PDF order</h3>
              <p className="mt-0.5 text-[11.5px] text-gray-500">Drag to reorder, or use the arrows.</p>
            </div>
            <div className="flex-1 overflow-y-auto p-3">
              {selectedOrdered.length === 0 ? (
                <p className="px-1 py-6 text-center text-[12px] text-gray-400">Nothing selected yet.</p>
              ) : (
                <ul className="space-y-1.5">
                  {selectedOrdered.map((id, i) => (
                    <li
                      key={id}
                      draggable
                      className={`flex items-center gap-2 rounded-lg border bg-white px-2 py-2 text-[12px] ${
                        overId === id && dragId !== id ? 'border-[#21295A] bg-[#21295A]/[0.04]' : 'border-gray-200'
                      } ${dragId === id ? 'opacity-40' : ''}`}
                      onDragEnd={endDrag}
                      onDragOver={e => {
                        e.preventDefault();
                        setOverId(id);
                      }}
                      onDragStart={e => {
                        setDragId(id);
                        e.dataTransfer.effectAllowed = 'move';
                        e.dataTransfer.setData('text/plain', id);
                      }}
                      onDrop={e => {
                        e.preventDefault();
                        if (dragId && dragId !== id) move(dragId, id);
                        endDrag();
                      }}
                    >
                      <span aria-hidden="true" className="cursor-grab select-none text-gray-300">
                        ⋮⋮
                      </span>
                      <span className="flex h-5 w-5 flex-shrink-0 items-center justify-center rounded-full bg-[#21295A] text-[10px] font-bold text-white">
                        {i + 1}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-semibold text-gray-800">{BLOCK_BY_ID[id].label}</span>
                        <span className="block text-[10.5px] text-gray-400">
                          {SECTION_LABEL[BLOCK_BY_ID[id].section]}
                        </span>
                      </span>
                      <button
                        aria-label={`Move ${BLOCK_BY_ID[id].label} up`}
                        className="rounded px-1 text-gray-400 hover:bg-gray-100 disabled:opacity-30"
                        disabled={i === 0}
                        type="button"
                        onClick={() => move(id, selectedOrdered[i - 1])}
                      >
                        ↑
                      </button>
                      <button
                        aria-label={`Move ${BLOCK_BY_ID[id].label} down`}
                        className="rounded px-1 text-gray-400 hover:bg-gray-100 disabled:opacity-30"
                        disabled={i === selectedOrdered.length - 1}
                        type="button"
                        onClick={() => move(id, selectedOrdered[i + 1])}
                      >
                        ↓
                      </button>
                      <button
                        aria-label={`Remove ${BLOCK_BY_ID[id].label}`}
                        className="rounded px-1 text-gray-400 hover:bg-red-50 hover:text-red-500"
                        type="button"
                        onClick={() => toggle(id)}
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
};

export default ReportExportBuilder;
