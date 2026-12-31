import React, { useState } from 'react';

import { toast } from 'react-hot-toast';
import { useDispatch } from 'react-redux';

import { flagIssue } from '../../../store/maintenance/api';
import { AppDispatch } from '../../../store/store';
import { reassignTicket, uploadTicketFile } from '../../../store/tickets/api';
import StaffAssigneeSelect, { SelectedStaff } from '../../tickets/components/StaffAssigneeSelect';
import { ALL_LANES, PRIORITIES, categoryOf, inputCls, isLightCategory, labelCls } from '../constants';

import type { TaskSchedule, TemplatePriority } from '../../../store/maintenance/types';

interface Props {
  schedule: TaskSchedule;
  facilityCode: string;
  onClose: () => void;
  onFlagged: () => void;
}

/** A field label, with the required-field "*" always styled red, separate from
 * the rest of the (bold/bright navy) label text. */
const FieldLabel: React.FC<{ children: React.ReactNode; required?: boolean }> = ({ children, required }) => (
  <span className={labelCls}>
    {children}
    {required && <span className="text-[15px] font-bold text-red-500"> *</span>}
  </span>
);

const LaneChip: React.FC<{ active: boolean; onClick: () => void; children: React.ReactNode }> = ({
  active,
  onClick,
  children,
}) => (
  <button
    className={`cursor-pointer rounded-full border px-2.5 py-1 text-xs font-medium transition-all ${
      active
        ? 'border-[#9096be] bg-[#ecedf4] text-[#21295a]'
        : 'border-gray-200 bg-white text-gray-500 hover:bg-gray-50'
    }`}
    type="button"
    onClick={onClick}
  >
    {children}
  </button>
);

const FlagIssueModal: React.FC<Props> = ({ schedule, facilityCode, onClose, onFlagged }) => {
  const dispatch = useDispatch<AppDispatch>();
  // General / Memberships & Sales tasks have no lane or equipment — their issue is a plain "general" ticket.
  const light = isLightCategory(categoryOf(schedule.template));
  const laneSuffix = !light && schedule.laneNo ? ` — Lane ${schedule.laneNo}` : '';
  const [title, setTitle] = useState(`${schedule.template.title}${laneSuffix}`);
  const [notes, setNotes] = useState('');
  const [priority, setPriority] = useState<TemplatePriority>('medium');
  // Lane is OPTIONAL — a facility-wide/non-lane issue can be flagged with just a
  // description, no lane chosen. Prefilled from the schedule's own lane when it has one.
  const [lanes, setLanes] = useState<number[]>(!light && schedule.laneNo ? [schedule.laneNo] : []);
  const [assignees, setAssignees] = useState<SelectedStaff[]>([]);
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [tried, setTried] = useState(false);

  const toggleLane = (n: number) => setLanes(prev => (prev.includes(n) ? prev.filter(v => v !== n) : [...prev, n]));

  const handleSubmit = async () => {
    setTried(true);
    if (!title.trim() || !notes.trim()) {
      toast.error('Title and description are required', { id: 'flag-issue-validation' });
      return;
    }
    if (assignees.length === 0) {
      toast.error('Select at least one assignee', { id: 'flag-issue-validation' });
      return;
    }
    setSaving(true);
    try {
      let attachments: string[] = [];
      // Flagging an issue creates a ticket, so its attachments must go to the tickets blob
      // account (uploadTicketFile) — uploadMaintenanceFile would land them in the wrong
      // account and the ticket's read URL would 404, showing an unpreviable "File" tile.
      if (files.length) attachments = await Promise.all(files.map(f => uploadTicketFile(facilityCode, f)));
      const res = await dispatch(
        flagIssue({
          scheduleId: schedule.id,
          facilityCode,
          title: title.trim(),
          notes: notes.trim(),
          priority,
          laneNo: !light && lanes.length ? lanes : null,
          attachments: attachments.length ? attachments : undefined,
        })
      ).unwrap();
      // Flag Issue's own endpoint links the ticket to this schedule, but doesn't take an
      // assignee — set that separately via the same reassign call the ticket detail view uses.
      // Kept in its own try/catch: the ticket already exists at this point, so a failure here
      // shouldn't be reported as "could not flag the issue".
      if (res.ticket?.id) {
        // The backend only has one official assignee (assignedToId/assignedToName) — the
        // first person picked becomes that; anyone picked after that is CC'd via
        // additionalRecipients so they're still notified. See StaffAssigneeSelect.
        const [primaryAssignee, ...extraAssignees] = assignees;
        try {
          await dispatch(
            reassignTicket({
              ticketId: res.ticket.id,
              assignedTo: 'others',
              assignedToId: primaryAssignee?.staffId,
              assignedToName: primaryAssignee?.name,
              additionalRecipients: extraAssignees.length ? extraAssignees.map(a => a.email) : undefined,
            })
          ).unwrap();
        } catch {
          toast.error('Ticket raised, but assignment failed — assign it from the Tickets page.');
        }
      }
      toast.success(`Ticket raised${res.ticket?.ticketNo ? ` — ${res.ticket.ticketNo}` : ''}`);
      onFlagged();
    } catch (e) {
      toast.error(typeof e === 'string' ? e : 'Could not flag the issue');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      aria-modal="true"
      className="fixed inset-0 z-[640] flex items-center justify-center bg-black/40 p-4"
      role="dialog"
    >
      <div className="flex max-h-[90vh] w-full max-w-[500px] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-gray-100 px-6 py-4">
          <div className="min-w-0">
            <h2 className="text-[16px] font-bold text-[#21295A]">Flag Issue</h2>
            <p className="mt-0.5 truncate text-[12px] text-gray-400">
              {schedule.template.title}
              {laneSuffix}
            </p>
          </div>
          <button
            aria-label="Close"
            className="flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-50"
            type="button"
            onClick={onClose}
          >
            ×
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-6 py-5">
          <div>
            <FieldLabel required>Issue Title</FieldLabel>
            <input
              className={`${inputCls}${tried && !title.trim() ? 'border-red-400 ring-1 ring-red-300' : ''}`}
              value={title}
              onChange={e => setTitle(e.target.value)}
            />
          </div>
          <div>
            <FieldLabel required>Description</FieldLabel>
            <textarea
              className={`${inputCls}${tried && !notes.trim() ? 'border-red-400 ring-1 ring-red-300' : ''}`}
              placeholder="Describe the issue…"
              rows={3}
              value={notes}
              onChange={e => setNotes(e.target.value)}
            />
          </div>
          {!light && (
            <div>
              <span className={labelCls}>
                Lane{' '}
                <span className="font-normal normal-case text-gray-400">
                  (optional — leave blank if not lane-specific)
                </span>
              </span>
              <div className="flex flex-wrap gap-1.5">
                {ALL_LANES.map(n => (
                  <LaneChip key={n} active={lanes.includes(n)} onClick={() => toggleLane(n)}>
                    {n}
                  </LaneChip>
                ))}
                <LaneChip
                  active={lanes.length === ALL_LANES.length}
                  onClick={() => setLanes(lanes.length === ALL_LANES.length ? [] : [...ALL_LANES])}
                >
                  All
                </LaneChip>
              </div>
            </div>
          )}
          <div>
            <span className={labelCls}>Priority</span>
            <div className="grid grid-cols-3 gap-2">
              {PRIORITIES.map(p => {
                const active = priority === p.value;
                return (
                  <button
                    key={p.value}
                    className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-[13px] font-semibold transition ${
                      active ? p.pill : 'border-gray-200 bg-white text-gray-500 hover:bg-gray-50'
                    }`}
                    type="button"
                    onClick={() => setPriority(p.value)}
                  >
                    <span className={`h-2 w-2 rounded-full ${p.dot}`} />
                    {p.label}
                  </button>
                );
              })}
            </div>
          </div>
          <div>
            <FieldLabel required>Assign To</FieldLabel>
            <StaffAssigneeSelect
              className={`${inputCls}${tried && assignees.length === 0 ? 'border-red-400 ring-1 ring-red-300' : ''}`}
              facilityCode={facilityCode}
              value={assignees}
              onChange={setAssignees}
            />
            {assignees.length > 1 && (
              <p className="mt-1 text-[11px] text-gray-400">
                Only the first (★) is the formal assignee — the rest are CC&apos;d on notifications.
              </p>
            )}
          </div>
          <div>
            <span className={labelCls}>Attachments</span>
            <input
              multiple
              accept="image/*,video/*"
              className="block w-full text-[12px] text-gray-500 file:mr-3 file:rounded-lg file:border-0 file:bg-gray-100 file:px-3 file:py-1.5 file:text-[12px] file:font-semibold file:text-gray-700"
              type="file"
              onChange={e => {
                // Capture into a plain array BEFORE resetting the input below — setFiles's
                // updater runs slightly later than this handler, so reading e.target.files
                // lazily inside it would see the empty FileList left by the reset instead.
                const picked = Array.from(e.target.files ?? []);
                setFiles(prev => [...prev, ...picked]);
                // Reset so the input fires again next time, instead of just extending this selection.
                e.target.value = '';
              }}
            />
            {files.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {files.map((f, i) => (
                  <span
                    key={`${f.name}-${i}`}
                    className="flex items-center gap-1.5 rounded-lg border border-dashed border-gray-300 bg-gray-50 px-2 py-1 text-[11px] font-medium text-gray-600"
                  >
                    📎 {f.name.length > 20 ? `${f.name.slice(0, 20)}…` : f.name}
                    <button
                      aria-label="Remove file"
                      className="text-red-400 hover:text-red-600"
                      type="button"
                      onClick={() => setFiles(prev => prev.filter((_, j) => j !== i))}
                    >
                      ×
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-gray-100 px-6 py-4">
          <button
            className="rounded-lg border border-gray-200 px-4 py-2 text-[12px] font-semibold text-gray-600 transition hover:bg-gray-50 disabled:opacity-50"
            disabled={saving}
            type="button"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            className="rounded-lg bg-red-600 px-5 py-2 text-[12px] font-semibold text-white shadow-sm transition hover:bg-red-700 disabled:opacity-50"
            disabled={saving}
            type="button"
            onClick={handleSubmit}
          >
            {saving ? 'Submitting…' : '⚠ Submit Issue'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default FlagIssueModal;
