import React, { createContext, useContext } from 'react';

import { BLOCK_BY_ID, type BlockId } from './blocks';

/** Selection state shared with every <ExportBlock> while the export builder is open. */
export interface ExportSelection {
  isSelected: (id: BlockId) => boolean;
  /** 1-based position in the PDF, or 0 when not selected. */
  orderOf: (id: BlockId) => number;
  toggle: (id: BlockId) => void;
}

export const ExportSelectionContext = createContext<ExportSelection | null>(null);

/**
 * Marks one piece of a report tab (stat row, chart, table) as selectable for the PDF.
 *
 * Outside the export builder there is no provider, so this renders its children
 * untouched — the normal Reports page is unchanged. Inside the builder it adds a
 * ring, a corner tick (with the block's order in the PDF) and a click-catching
 * overlay, so row clicks, sorting and filters inside the preview can't fire while
 * the admin is selecting.
 */
export const ExportBlock: React.FC<{ id: BlockId; children: React.ReactNode }> = ({ id, children }) => {
  const sel = useContext(ExportSelectionContext);
  if (!sel) return <>{children}</>;

  const selected = sel.isSelected(id);
  const order = sel.orderOf(id);
  const { label } = BLOCK_BY_ID[id];

  return (
    // The grid cell keeps its equal-height stretch: the wrapper fills it and so does the content.
    <div className="relative h-full min-w-0 [&>:first-child]:h-full">
      {children}
      <button
        aria-checked={selected}
        aria-label={`Include ${label} in the PDF`}
        className={`absolute inset-0 z-10 cursor-pointer rounded-2xl transition ${
          selected
            ? 'bg-[#21295A]/[0.05] ring-2 ring-[#21295A]'
            : 'bg-white/0 hover:bg-[#21295A]/[0.03] hover:ring-2 hover:ring-[#21295A]/30'
        }`}
        role="checkbox"
        type="button"
        onClick={() => sel.toggle(id)}
      />
      <span
        aria-hidden="true"
        className={`pointer-events-none absolute right-3 top-3 z-20 flex h-6 w-6 items-center justify-center rounded-full border-2 text-[11px] font-bold ${
          selected ? 'border-[#21295A] bg-[#21295A] text-white' : 'border-gray-300 bg-white text-transparent'
        }`}
      >
        {selected ? order : '·'}
      </span>
    </div>
  );
};
