import React from 'react';

interface CompletedToggleButtonProps {
  count?: number | null;
  active: boolean;
  onClick: () => void;
}

/** Navy "Completed (N)" button for the Induction / Tour List headers — same look as
 * the Leads page's Export / Converted buttons; a ring marks it as "on". */
const CompletedToggleButton: React.FC<CompletedToggleButtonProps> = ({ count, active, onClick }) => (
  <button
    aria-pressed={active}
    className={`rounded-lg bg-[#21295A] px-4 py-2 text-[12px] font-semibold text-white shadow-sm transition hover:bg-[#2d3570] ${
      active ? 'ring-2 ring-[#21295A]/40 ring-offset-2' : ''
    }`}
    title={active ? 'Back to the working list' : 'Show completed bookings'}
    type="button"
    onClick={onClick}
  >
    Completed ({count ?? '…'})
  </button>
);

export default CompletedToggleButton;
