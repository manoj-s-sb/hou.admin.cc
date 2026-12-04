import React, { useEffect, useMemo, useState } from 'react';

import { toast } from 'react-hot-toast';
import { useDispatch } from 'react-redux';

import { AppDispatch } from '../../../store/store';
import { createTicket, uploadTicketFile } from '../../../store/tickets/api';
import { EMAIL_RE } from '../../../utils/validation';
import { isTicketFullAccess } from '../access';
import {
  ALL_LANES,
  CATEGORY_META,
  EQUIPMENT_LIST,
  PRIORITY_META,
  TICKET_CATEGORIES,
  TICKET_PRIORITIES,
} from '../constants';

import EmailTagInput from './EmailTagInput';
import StaffAssigneeSelect, { SelectedStaff } from './StaffAssigneeSelect';

import type { CreateTicketRequest, Ticket, TicketCategory, TicketPriority } from '../../../store/tickets/types';

interface CentreOption {
  code: string;
  name: string;
}

interface Props {
  /** Locked centre when opened from a centre context; empty for the global view. */
  facilityCode?: string;
  centres: CentreOption[];
  onClose: () => void;
  onCreated: () => void;
}

const fieldClass =
  'w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-[13px] text-gray-700 outline-none transition focus:border-[#21295A] focus:bg-white focus:ring-2 focus:ring-[#21295A]/10';
const labelClass = 'mb-1 block text-[11px] font-semibold uppercase tracking-wider text-gray-500';

/** A field label, with the required-field "*" always styled red, separate from
 * the rest of the (now bold/bright navy) label text — instead of baking "*"
 * into the plain label string, which coloured it the same as everything else. */
const FieldLabel: React.FC<{ children: React.ReactNode; required?: boolean }> = ({ children, required }) => (
  <span className={labelClass}>
    {children}
    {required && <span className="text-[15px] font-bold text-red-500"> *</span>}
  </span>
);

const Chip: React.FC<{ active: boolean; onClick: () => void; children: React.ReactNode }> = ({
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

// Surfaces the backend's assignment-notification outcome as brief, non-intrusive
// toasts. `assigneeNotified: false` is a warning (no email on file), not a failure.
const notifyEmailOutcome = (ticket: Ticket) => {
  const { emailNotifications } = ticket;
  if (!emailNotifications) return;
  if (emailNotifications.assigneeNotified) {
    toast.success('Email notification sent to assignee');
  } else {
    toast('Assignee could not be notified (no email on file)', { icon: '⚠️' });
  }
  if (emailNotifications.ccNotified && emailNotifications.ccNotified.length > 0) {
    toast.success(`CC notification sent to: ${emailNotifications.ccNotified.join(', ')}`);
  }
};

const CreateTicketModal: React.FC<Props> = ({ facilityCode, centres, onClose, onCreated }) => {
  const dispatch = useDispatch<AppDispatch>();
  const lockedCentre = Boolean(facilityCode);

  const [centre, setCentre] = useState(facilityCode ?? '');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [category, setCategory] = useState<TicketCategory>('maintenance');
  const [customerEmail, setCustomerEmail] = useState('');
  const [task, setTask] = useState('');
  const [priority, setPriority] = useState<TicketPriority>('medium');
  const [assignees, setAssignees] = useState<SelectedStaff[]>([]);
  // Every ticket goes to the NOC first. People without the full ticket tools can only pick a
  // NOC member here; NOC / admins get the full list and a named person skips the queue.
  const nocOnly = !isTicketFullAccess();
  const [additionalRecipients, setAdditionalRecipients] = useState<string[]>([]);
  const [lanes, setLanes] = useState<number[]>([]);
  const [equipment, setEquipment] = useState<string[]>([]);
  const [customEquipmentInput, setCustomEquipmentInput] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [triedSubmit, setTriedSubmit] = useState(false);
  // In-page preview for picked-but-not-yet-uploaded files (these have no server URL
  // yet, so we preview straight from the local File via an object URL).
  const [localPreview, setLocalPreview] = useState<number | null>(null);

  // One object URL per picked file, recreated whenever the file list changes and
  // revoked on cleanup so we don't leak blob URLs as files are added/removed.
  const fileUrls = useMemo(() => files.map(f => URL.createObjectURL(f)), [files]);
  useEffect(() => {
    return () => {
      fileUrls.forEach(u => URL.revokeObjectURL(u));
    };
  }, [fileUrls]);

  // Field-level validation surfaced inline — required inputs like Centre (dropdown)
  // and Lanes (chips) are easy to miss, so we show the reason on the field itself
  // rather than relying only on a transient toast.
  const isCustomerSupport = category === 'customer_support';
  const emailInvalid = Boolean(customerEmail.trim()) && !EMAIL_RE.test(customerEmail.trim());
  const errors = {
    centre: !centre ? 'Select a centre' : '',
    title: !title.trim() ? 'Title is required' : '',
    description: !description.trim() ? 'Description is required' : '',
    // Assign To is optional — a ticket can be filed under the centre with
    // nobody assigned yet, to be picked up later.
    customerEmail: isCustomerSupport
      ? !customerEmail.trim()
        ? 'Customer email is required'
        : emailInvalid
          ? 'Enter a valid email'
          : ''
      : '',
  };
  const hasErrors = Object.values(errors).some(Boolean);
  const errClass = (msg: string) => (triedSubmit && msg ? ' border-red-400 ring-1 ring-red-300' : '');

  const toggle = <T,>(list: T[], value: T, set: (v: T[]) => void) =>
    set(list.includes(value) ? list.filter(v => v !== value) : [...list, value]);

  // Equipment not in the fixed EQUIPMENT_LIST (e.g. something new on site) —
  // typed in free text, added as its own selected chip, same pattern as the
  // New Centre wizard's "Add a facility not listed above".
  const addCustomEquipment = () => {
    const trimmed = customEquipmentInput.trim();
    if (!trimmed) return;
    const allKnown = [...EQUIPMENT_LIST, ...equipment];
    if (allKnown.some(e => e.toLowerCase() === trimmed.toLowerCase())) {
      toast.error('That equipment is already in the list.');
      return;
    }
    setEquipment(prev => [...prev, trimmed]);
    setCustomEquipmentInput('');
  };

  const handleSubmit = async () => {
    setTriedSubmit(true);
    if (hasErrors) {
      toast.error('Please complete the required fields highlighted below', { id: 'ticket-create-validation' });
      return;
    }

    setSubmitting(true);

    // Upload attachments first (browser → blob via SAS). Surface this failure
    // distinctly: a blocked/failed upload (e.g. storage CORS not configured) must
    // not masquerade as a ticket-creation error.
    let blobNames: string[] = [];
    if (files.length) {
      try {
        blobNames = await Promise.all(files.map(f => uploadTicketFile(centre, f)));
      } catch {
        setSubmitting(false);
        // Could be storage CORS not configured for this origin, or the upload itself
        // failing/timing out (expired SAS, transient error) — either way surface it
        // rather than silently creating the ticket without its attachment.
        toast.error(
          'Attachment upload failed — check storage CORS is enabled for this site, or retry. Remove the file to create the ticket without it.'
        );
        return;
      }
    }

    try {
      // The backend only has one official assignee (assignedToId/assignedToName) — the
      // first person picked becomes that; anyone picked after that has no formal
      // "assignee" slot yet, so they're CC'd via additionalRecipients so they're still
      // notified. See StaffAssigneeSelect's doc comment.
      // assignedTo is a backend role-bucket enum ('noc'/'centre_staff'/'admin'/'others'/
      // 'unassigned') used only to special-case the NOC queue's initial status —
      // picking a specific person here always goes through 'others', which also
      // keeps new tickets 'open' until the assignee acts on them, same as any
      // other named assignment. Leaving Assign To empty sends 'unassigned'
      // instead — the ticket is still created and filed under the centre, just
      // with nobody assigned yet.
      const [primaryAssignee, ...extraAssignees] = assignees;
      const recipients = [...additionalRecipients, ...extraAssignees.map(a => a.email)];
      const payload: CreateTicketRequest = {
        facilityCode: centre,
        title: title.trim(),
        description: description.trim(),
        category,
        customerEmail: isCustomerSupport && customerEmail.trim() ? customerEmail.trim() : undefined,
        task: task.trim() || null,
        priority,
        assignedTo: primaryAssignee ? 'others' : 'unassigned',
        assignedToId: primaryAssignee?.staffId,
        assignedToName: primaryAssignee?.name,
        laneNo: lanes.length ? lanes : null,
        equipment: equipment.length ? equipment : null,
        attachments: blobNames.length ? blobNames : undefined,
        additionalRecipients: recipients.length ? recipients : undefined,
      };
      const created = await dispatch(createTicket(payload)).unwrap();
      toast.success('Ticket created');
      notifyEmailOutcome(created);
      onCreated();
    } catch (e) {
      toast.error(typeof e === 'string' ? e : 'Could not create the ticket');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      aria-modal="true"
      className="fixed inset-0 z-[600] flex items-center justify-center bg-black/40 p-4"
      role="dialog"
    >
      <div className="flex max-h-[90vh] w-full max-w-[640px] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-gray-100 px-6 py-4">
          <div>
            <h2 className="text-[16px] font-bold text-[#21295A]">Create Ticket</h2>
            <p className="mt-0.5 text-[12px] text-gray-400">Raise a ticket or incident — assigned to NOC or Staff</p>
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
          {triedSubmit && hasErrors && (
            <div className="rounded-lg border border-red-100 bg-red-50 px-3 py-2 text-[12px] font-semibold text-red-600">
              Please complete the required fields highlighted below.
            </div>
          )}
          <div className="grid grid-cols-2 gap-4">
            <div>
              <FieldLabel required>Centre</FieldLabel>
              <select
                className={`${fieldClass}${errClass(errors.centre)}`}
                disabled={lockedCentre}
                value={centre}
                onChange={e => setCentre(e.target.value)}
              >
                <option value="">Select centre…</option>
                {lockedCentre && !centres.some(c => c.code === centre) && <option value={centre}>{centre}</option>}
                {centres.map(c => (
                  <option key={c.code} value={c.code}>
                    {c.name} ({c.code})
                  </option>
                ))}
              </select>
              {triedSubmit && errors.centre && <p className="mt-1 text-[11px] text-red-500">{errors.centre}</p>}
            </div>
            <div>
              <FieldLabel required>Category</FieldLabel>
              <select
                className={fieldClass}
                value={category}
                onChange={e => setCategory(e.target.value as TicketCategory)}
              >
                {TICKET_CATEGORIES.map(c => (
                  <option key={c} value={c}>
                    {CATEGORY_META[c].label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Customer email — only relevant for Customer Support tickets */}
          {isCustomerSupport && (
            <div>
              <FieldLabel required>Customer Email</FieldLabel>
              <input
                className={`${fieldClass}${errClass(errors.customerEmail)}`}
                placeholder="customer@example.com"
                type="email"
                value={customerEmail}
                onChange={e => setCustomerEmail(e.target.value)}
              />
              {triedSubmit && errors.customerEmail && (
                <p className="mt-1 text-[11px] text-red-500">{errors.customerEmail}</p>
              )}
            </div>
          )}

          <div>
            <FieldLabel required>Title</FieldLabel>
            <input
              className={`${fieldClass}${errClass(errors.title)}`}
              placeholder="e.g. Bowling machine overheating — Lane 3"
              type="text"
              value={title}
              onChange={e => setTitle(e.target.value)}
            />
            {triedSubmit && errors.title && <p className="mt-1 text-[11px] text-red-500">{errors.title}</p>}
          </div>

          <div>
            <FieldLabel required>Description</FieldLabel>
            <textarea
              className={`${fieldClass}${errClass(errors.description)}`}
              placeholder="Describe the issue…"
              rows={3}
              value={description}
              onChange={e => setDescription(e.target.value)}
            />
            {triedSubmit && errors.description && <p className="mt-1 text-[11px] text-red-500">{errors.description}</p>}
          </div>

          <div>
            <FieldLabel required>Priority</FieldLabel>
            <div className="grid grid-cols-3 gap-2">
              {TICKET_PRIORITIES.map(p => {
                const active = priority === p;
                const meta = PRIORITY_META[p];
                return (
                  <button
                    key={p}
                    className={`flex items-center justify-center gap-2 rounded-lg border px-3 py-2 text-[13px] font-semibold transition ${
                      active
                        ? 'border-[#9096be] bg-[#ecedf4] text-[#21295A]'
                        : 'border-gray-200 bg-white text-gray-500 hover:bg-gray-50'
                    }`}
                    type="button"
                    onClick={() => setPriority(p)}
                  >
                    <span className={`h-2 w-2 rounded-full ${meta.dot}`} />
                    {meta.label}
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <span className={labelClass}>Task</span>
            <input
              className={fieldClass}
              placeholder="e.g. Cooling Fans"
              type="text"
              value={task}
              onChange={e => setTask(e.target.value)}
            />
          </div>

          <div>
            <span className={labelClass}>
              {nocOnly ? 'Assign To NOC' : 'Assign To'}{' '}
              <span className="font-normal normal-case text-gray-400">(optional)</span>
            </span>
            <StaffAssigneeSelect
              className={fieldClass}
              facilityCode={centre || undefined}
              nocOnly={nocOnly}
              value={assignees}
              onChange={setAssignees}
            />
            {assignees.length === 0 && (
              <p className="mt-1 text-[11px] text-gray-400">
                {nocOnly
                  ? 'This ticket goes to the NOC team first. Pick a NOC member to notify them directly, or leave empty to notify the whole NOC team.'
                  : 'Leave empty to send this ticket to the NOC team. Pick a person to assign it to them directly.'}
              </p>
            )}
            {assignees.length > 1 && (
              <p className="mt-1 text-[11px] text-gray-400">
                Only the first (★) is the formal assignee — the rest are CC&apos;d on notifications.
              </p>
            )}
          </div>

          <EmailTagInput emails={additionalRecipients} onChange={setAdditionalRecipients} />

          <div>
            <span className={labelClass}>Lanes</span>
            <div className="flex flex-wrap gap-1.5">
              {ALL_LANES.map(n => (
                <Chip key={n} active={lanes.includes(n)} onClick={() => toggle(lanes, n, setLanes)}>
                  {n}
                </Chip>
              ))}
              <Chip
                active={lanes.length === ALL_LANES.length}
                onClick={() => setLanes(lanes.length === ALL_LANES.length ? [] : [...ALL_LANES])}
              >
                All
              </Chip>
            </div>
          </div>
          <div>
            <span className={labelClass}>Equipment</span>
            <div className="flex flex-wrap gap-1.5">
              {EQUIPMENT_LIST.map(item => (
                <Chip
                  key={item}
                  active={equipment.includes(item)}
                  onClick={() => toggle(equipment, item, setEquipment)}
                >
                  {item}
                </Chip>
              ))}
              {/* Custom equipment the admin has typed in below — not part of the fixed
                  EQUIPMENT_LIST, so shown as its own removable chip (always selected,
                  since adding it IS selecting it — nothing to toggle back to). */}
              {equipment
                .filter(item => !EQUIPMENT_LIST.includes(item))
                .map(item => (
                  <span
                    key={item}
                    className="inline-flex items-center gap-1.5 rounded-full border border-[#9096be] bg-[#ecedf4] py-1 pl-2.5 pr-1.5 text-xs font-medium text-[#21295a]"
                  >
                    {item}
                    <button
                      aria-label={`Remove ${item}`}
                      className="flex h-3.5 w-3.5 items-center justify-center rounded-full text-[#21295a]/70 hover:text-[#21295a]"
                      type="button"
                      onClick={() => setEquipment(prev => prev.filter(e => e !== item))}
                    >
                      ×
                    </button>
                  </span>
                ))}
            </div>
            <div className="mt-2 flex gap-2">
              <input
                className={`${fieldClass} max-w-[260px]`}
                placeholder="Add equipment not listed above…"
                type="text"
                value={customEquipmentInput}
                onChange={e => setCustomEquipmentInput(e.target.value)}
                onKeyDown={e => {
                  if (e.key === 'Enter') {
                    e.preventDefault();
                    addCustomEquipment();
                  }
                }}
              />
              <button
                className="cursor-pointer rounded-lg border border-gray-200 bg-white px-3 py-1.5 text-xs font-bold text-[#21295A] hover:bg-gray-50"
                type="button"
                onClick={addCustomEquipment}
              >
                Add
              </button>
            </div>
          </div>

          <div>
            <span className={labelClass}>Attachments</span>
            <div className="flex items-center gap-2">
              {/* Visually hidden but NOT display:none (`hidden`/display:none on a file
                  input is unreliable in some browsers — the click still opens the OS
                  picker, but the resulting change event can silently get dropped while
                  the surrounding form re-renders from typing elsewhere). Keeping it
                  genuinely present in the layout, just invisible, avoids that. */}
              <label className="relative inline-flex cursor-pointer items-center rounded-lg bg-gray-100 px-3 py-1.5 text-[12px] font-semibold text-gray-700 hover:bg-gray-200">
                Choose Files
                <input
                  multiple
                  accept="image/*,video/*"
                  className="absolute h-px w-px overflow-hidden opacity-0"
                  type="file"
                  onChange={e => {
                    // Capture the picked files into a plain array BEFORE resetting the input below.
                    // setFiles's updater callback runs slightly later than this synchronous handler,
                    // so if it read e.target.files itself, it would see the empty FileList left by
                    // the reset instead of the files that were actually just picked.
                    const picked = Array.from(e.target.files ?? []);
                    setFiles(prev => [...prev, ...picked]);
                    // Reset so the input fires again next time, instead of just extending this selection.
                    e.target.value = '';
                  }}
                />
              </label>
              <span className="text-[12px] text-gray-500">
                {files.length === 0 ? 'No file chosen' : `${files.length} file${files.length > 1 ? 's' : ''} chosen`}
              </span>
            </div>
            {files.length > 0 && (
              <div className="mt-2 flex flex-wrap gap-2">
                {files.map((f, i) => {
                  const isVideo = f.type.startsWith('video/');
                  const isImage = f.type.startsWith('image/');
                  return (
                    <span
                      key={`${f.name}-${i}`}
                      className="flex items-center gap-1.5 rounded-lg border border-dashed border-gray-300 bg-gray-50 py-1 pl-1 pr-2 text-[11px] font-medium text-gray-600"
                    >
                      {isImage || isVideo ? (
                        <button
                          aria-label={`Preview ${f.name}`}
                          className="relative h-7 w-7 flex-shrink-0 overflow-hidden rounded"
                          type="button"
                          onClick={() => setLocalPreview(i)}
                        >
                          {isVideo ? (
                            // eslint-disable-next-line jsx-a11y/media-has-caption
                            <video muted className="h-full w-full object-cover" preload="metadata" src={fileUrls[i]} />
                          ) : (
                            <img alt="" className="h-full w-full object-cover" src={fileUrls[i]} />
                          )}
                        </button>
                      ) : (
                        '📎'
                      )}
                      {f.name.length > 20 ? `${f.name.slice(0, 20)}…` : f.name}
                      <button
                        aria-label="Remove file"
                        className="text-red-400 hover:text-red-600"
                        type="button"
                        onClick={() => {
                          setFiles(prev => prev.filter((_, j) => j !== i));
                          setLocalPreview(p => (p === null ? null : p === i ? null : p > i ? p - 1 : p));
                        }}
                      >
                        ×
                      </button>
                    </span>
                  );
                })}
              </div>
            )}
          </div>
        </div>

        <div className="flex justify-end gap-2 border-t border-gray-100 px-6 py-4">
          <button
            className="rounded-lg border border-gray-200 px-4 py-2 text-[12px] font-semibold text-gray-600 transition hover:bg-gray-50 disabled:opacity-50"
            disabled={submitting}
            type="button"
            onClick={onClose}
          >
            Cancel
          </button>
          <button
            className="rounded-lg bg-[#21295A] px-5 py-2 text-[12px] font-semibold text-white shadow-sm transition hover:bg-[#2d3570] disabled:opacity-50"
            disabled={submitting}
            type="button"
            onClick={handleSubmit}
          >
            {submitting ? 'Creating…' : 'Create Ticket'}
          </button>
        </div>
      </div>

      {/* In-page preview for a picked-but-not-yet-uploaded file — click the
          backdrop or the × button (top right) to close. Mirrors the ticket
          detail drawer's attachment lightbox. */}
      {localPreview !== null && files[localPreview] && (
        // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
        <div
          className="fixed inset-0 z-[700] flex items-center justify-center bg-black/80 p-6"
          onClick={() => setLocalPreview(null)}
        >
          <button
            aria-label="Close preview"
            className="fixed right-5 top-5 z-[701] flex h-9 w-9 items-center justify-center rounded-full bg-white/10 text-white hover:bg-white/20"
            type="button"
            onClick={() => setLocalPreview(null)}
          >
            <svg fill="none" height={18} stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" width={18}>
              <path d="M6 18L18 6M6 6l12 12" strokeLinecap="round" strokeLinejoin="round" />
            </svg>
          </button>
          {files[localPreview].type.startsWith('video/') ? (
            // eslint-disable-next-line jsx-a11y/media-has-caption
            <video
              autoPlay
              controls
              className="max-h-full max-w-full rounded-lg"
              src={fileUrls[localPreview]}
              onClick={e => e.stopPropagation()}
            />
          ) : (
            <img
              alt="attachment preview"
              className="max-h-full max-w-full rounded-lg object-contain"
              src={fileUrls[localPreview]}
            />
          )}
        </div>
      )}
    </div>
  );
};

export default CreateTicketModal;
