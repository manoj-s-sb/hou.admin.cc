import React, { useState } from 'react';

import { SECTION_DESCRIPTION, SECTION_LABEL, SECTION_ORDER, type SectionKey } from './reportPdfData';

interface Props {
  /** Section pre-ticked when the dialog opens (the tab the admin is on). */
  defaultSection: SectionKey;
  /** True while the chosen sections' data is being fetched. */
  busy: boolean;
  onConfirm: (sections: SectionKey[]) => void;
  onClose: () => void;
}

/** Step 1 of Export PDF: pick which report sections go into the file. */
const ExportSectionsModal: React.FC<Props> = ({ defaultSection, busy, onConfirm, onClose }) => {
  const [selected, setSelected] = useState<SectionKey[]>([defaultSection]);

  const allSelected = selected.length === SECTION_ORDER.length;

  const toggle = (key: SectionKey) =>
    setSelected(prev => (prev.includes(key) ? prev.filter(k => k !== key) : [...prev, key]));

  return (
    <div
      aria-labelledby="export-sections-title"
      aria-modal="true"
      className="fixed inset-0 z-[700] flex items-center justify-center bg-black/50 p-4"
      role="dialog"
    >
      <div className="w-full max-w-[460px] overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="border-b border-gray-100 px-5 py-4">
          <h2 className="text-[15px] font-bold text-[#21295A]" id="export-sections-title">
            Export PDF
          </h2>
          <p className="mt-0.5 text-[12px] text-gray-500">
            Choose what to include. The export uses the filters and date range currently applied.
          </p>
        </div>

        <div className="space-y-2 px-5 py-4">
          <label className="flex cursor-pointer items-center gap-2 pb-1 text-[12px] font-semibold text-[#21295A]">
            <input
              checked={allSelected}
              className="h-4 w-4 accent-[#21295A]"
              disabled={busy}
              type="checkbox"
              onChange={() => setSelected(allSelected ? [] : [...SECTION_ORDER])}
            />
            Select all
          </label>

          {SECTION_ORDER.map(key => (
            <label
              key={key}
              className={`grid cursor-pointer grid-cols-[auto_1fr] gap-x-3 rounded-lg border px-3 py-2.5 transition ${
                selected.includes(key) ? 'border-[#21295A] bg-[#21295A]/[0.03]' : 'border-gray-200 hover:bg-gray-50'
              }`}
            >
              {/* Label text is a direct child (and the checkbox spans both rows) so the
                  label has accessible text at the depth the a11y lint rule checks. */}
              <input
                checked={selected.includes(key)}
                className="row-span-2 mt-0.5 h-4 w-4 accent-[#21295A]"
                disabled={busy}
                type="checkbox"
                onChange={() => toggle(key)}
              />
              <span className="text-[13px] font-semibold text-gray-800">{SECTION_LABEL[key]}</span>
              <span className="text-[11.5px] text-gray-500">{SECTION_DESCRIPTION[key]}</span>
            </label>
          ))}
        </div>

        <div className="flex items-center justify-end gap-2 border-t border-gray-100 px-5 py-3">
          <button
            className="rounded-lg border border-gray-200 px-4 py-2 text-[12px] font-semibold text-gray-600 hover:bg-gray-50 disabled:opacity-50"
            disabled={busy}
            type="button"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            className="rounded-lg bg-[#21295A] px-4 py-2 text-[12px] font-semibold text-white transition hover:bg-[#2d3570] disabled:opacity-50"
            disabled={busy || selected.length === 0}
            type="button"
            onClick={() => onConfirm(selected)}
          >
            {busy
              ? 'Preparing…'
              : `Generate${selected.length ? ` (${selected.length} section${selected.length > 1 ? 's' : ''})` : ''}`}
          </button>
        </div>
      </div>
    </div>
  );
};

export default ExportSectionsModal;
