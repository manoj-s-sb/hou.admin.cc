import { useState } from 'react';

import { toast } from 'react-hot-toast';

import { AdminNote, ContactStatus, StatusHistoryEntry } from '../../../store/centres/types';
import { avatarColor, initials } from '../../../utils/avatar';
import { formatDate } from '../../../utils/dateUtils';

const noteTimestamp = (value: string): string =>
  formatDate(value, { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit' }, 'en-GB');

export interface DetailField {
  label: string;
  value: string;
}

export type StatusMeta = Record<ContactStatus, { label: string; className: string }>;

// Waitlist statuses (the defaults for this drawer). The record covers every key; the
// enquiry-only "tour_scheduled" is never offered on the waitlist (see STATUS_ORDER), and
// the waitlist-only "interested" is never offered on enquiries (see LEAD_STATUS_ORDER).
export const STATUS_META: StatusMeta = {
  not_contacted: { label: 'On Waitlist', className: 'border-gray-300 bg-gray-100 text-gray-600' },
  contacted: { label: 'Contacted', className: 'border-blue-200 bg-blue-50 text-blue-700' },
  interested: { label: 'Interested', className: 'border-indigo-200 bg-indigo-50 text-indigo-700' },
  call_back_later: { label: 'Contact Later', className: 'border-purple-200 bg-purple-50 text-purple-700' },
  no_response: { label: 'No Response', className: 'border-amber-200 bg-amber-50 text-amber-700' },
  tour_scheduled: { label: 'Tour Scheduled', className: 'border-teal-200 bg-teal-50 text-teal-700' },
  converted: { label: 'Converted', className: 'border-green-200 bg-green-50 text-green-700' },
  not_interested: { label: 'Not Interested', className: 'border-red-200 bg-red-50 text-red-700' },
};

export const STATUS_ORDER: ContactStatus[] = [
  'not_contacted',
  'contacted',
  'interested',
  'call_back_later',
  'no_response',
  'converted',
  'not_interested',
];

// Enquiries use a slightly different pipeline (staff work through them in this order).
export const LEAD_STATUS_META: StatusMeta = {
  ...STATUS_META,
  not_contacted: { label: 'New', className: 'border-gray-300 bg-gray-100 text-gray-600' },
};

export const LEAD_STATUS_ORDER: ContactStatus[] = [
  'not_contacted',
  'contacted',
  'call_back_later',
  'no_response',
  'tour_scheduled',
  'converted',
  'not_interested',
];

/** Parses a YYYY-MM-DD follow-up date as a local date (new Date('YYYY-MM-DD') would be UTC). */
const parseFollowUp = (value: string): Date => new Date(`${value}T00:00:00`);

export const formatFollowUpDate = (value: string): string =>
  parseFollowUp(value).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' });

/** True when the follow-up date is before today (today itself is still "due", not overdue). */
export const isFollowUpOverdue = (value: string): boolean => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return parseFollowUp(value).getTime() < today.getTime();
};

/** True when the follow-up is due today or earlier — what staff should chase now. */
export const isFollowUpDue = (value: string): boolean => {
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  return parseFollowUp(value).getTime() <= today.getTime();
};

const todayInputValue = (): string => {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
};

interface MemberDetailDrawerProps {
  title: string;
  name: string;
  email?: string;
  fields: DetailField[];
  notes: AdminNote[];
  status?: ContactStatus;
  statusHistory?: StatusHistoryEntry[];
  /** Labels/colours and chip order. Defaults to the waitlist's statuses. */
  statusMeta?: StatusMeta;
  statusOrder?: ContactStatus[];
  /** YYYY-MM-DD, shown while status is 'call_back_later'. */
  followUpDate?: string | null;
  /** `followUpDate` is only passed for 'call_back_later'. */
  onStatusChange?: (status: ContactStatus, followUpDate?: string) => Promise<void>;
  onAddNote: (text: string) => Promise<void>;
  onDeleteNote?: (noteId: string) => Promise<void>;
  /** When set, shows a delete icon for the whole entry (only offered where that's
   * actually supported, e.g. a manually-added lead — not a funnel-derived one). */
  onDeleteEntry?: () => Promise<void>;
  onClose: () => void;
}

const MemberDetailDrawer: React.FC<MemberDetailDrawerProps> = ({
  title,
  name,
  email,
  fields,
  notes,
  status,
  statusHistory,
  statusMeta = STATUS_META,
  statusOrder = STATUS_ORDER,
  followUpDate,
  onStatusChange,
  onAddNote,
  onDeleteNote,
  onDeleteEntry,
  onClose,
}) => {
  // The follow-up date picker only exists where "Contact Later" is offered (waitlist and enquiries).
  const supportsFollowUp = statusOrder.includes('call_back_later');
  const [pickingFollowUp, setPickingFollowUp] = useState(false);
  const [followUpInput, setFollowUpInput] = useState('');
  const [note, setNote] = useState('');
  const [saving, setSaving] = useState(false);
  const [statusSaving, setStatusSaving] = useState(false);
  const [showHistory, setShowHistory] = useState(false);
  const [deletingNoteId, setDeletingNoteId] = useState<string | null>(null);
  const [deletingEntry, setDeletingEntry] = useState(false);

  const handleAddNote = async () => {
    const text = note.trim();
    if (!text) return;
    setSaving(true);
    try {
      await onAddNote(text);
      setNote('');
    } catch (error) {
      const message = error instanceof Error ? error.message : typeof error === 'string' ? error : undefined;
      toast.error(message || 'Failed to add note');
    } finally {
      setSaving(false);
    }
  };

  const handleDeleteNote = async (noteId: string) => {
    if (!onDeleteNote || deletingNoteId) return;
    if (!window.confirm('Delete this note?')) return;
    setDeletingNoteId(noteId);
    try {
      await onDeleteNote(noteId);
    } catch (error) {
      const message = error instanceof Error ? error.message : typeof error === 'string' ? error : undefined;
      toast.error(message || 'Failed to delete note');
    } finally {
      setDeletingNoteId(null);
    }
  };

  const handleDeleteEntry = async () => {
    if (!onDeleteEntry || deletingEntry) return;
    if (!window.confirm(`Delete ${name}? This can't be undone.`)) return;
    setDeletingEntry(true);
    try {
      await onDeleteEntry();
    } catch (error) {
      const message = error instanceof Error ? error.message : typeof error === 'string' ? error : undefined;
      toast.error(message || 'Failed to delete');
      setDeletingEntry(false);
    }
  };

  const handleStatusClick = async (next: ContactStatus) => {
    if (!onStatusChange || statusSaving) return;
    // "Contact Later" needs a date first — open the picker instead of saving right away.
    // (Clicking it again while already set lets staff reschedule.)
    if (supportsFollowUp && next === 'call_back_later') {
      setFollowUpInput(followUpDate || '');
      setPickingFollowUp(true);
      return;
    }
    if (next === status) return;
    setPickingFollowUp(false);
    await saveStatus(next);
  };

  const saveStatus = async (next: ContactStatus, date?: string) => {
    if (!onStatusChange) return;
    setStatusSaving(true);
    try {
      await onStatusChange(next, date);
      setPickingFollowUp(false);
    } catch (error) {
      const message = error instanceof Error ? error.message : typeof error === 'string' ? error : undefined;
      toast.error(message || 'Failed to update status');
    } finally {
      setStatusSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[600] flex items-center justify-center bg-black/40 p-4"
      role="presentation"
      onClick={onClose}
      onKeyDown={onClose}
    >
      <div
        className="w-full max-w-[480px] overflow-hidden rounded-2xl bg-white shadow-2xl"
        role="presentation"
        onClick={e => e.stopPropagation()}
        onKeyDown={e => e.stopPropagation()}
      >
        <div className="flex items-center justify-between border-b border-gray-100 px-6 py-4">
          <h2 className="text-[17px] font-bold text-[#21295A]">{title}</h2>
          <div className="flex items-center gap-2">
            {onDeleteEntry && (
              <button
                aria-label="Delete"
                className="flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 text-red-500 transition hover:bg-red-50 disabled:opacity-50"
                disabled={deletingEntry}
                title="Delete this entry"
                type="button"
                onClick={handleDeleteEntry}
              >
                <svg fill="none" height={15} stroke="currentColor" strokeWidth={2} viewBox="0 0 24 24" width={15}>
                  <polyline points="3 6 5 6 21 6" />
                  <path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" />
                </svg>
              </button>
            )}
            <button
              aria-label="Close"
              className="flex h-8 w-8 items-center justify-center rounded-lg border border-gray-200 text-gray-500 hover:bg-gray-50"
              type="button"
              onClick={onClose}
            >
              ×
            </button>
          </div>
        </div>

        <div className="max-h-[80vh] overflow-y-auto px-6 py-5">
          <div className="mb-5 flex items-center gap-3">
            <span
              className="flex h-14 w-14 flex-shrink-0 items-center justify-center rounded-full text-[16px] font-bold text-white"
              style={{ background: avatarColor(name) }}
            >
              {initials(name)}
            </span>
            <div className="min-w-0">
              <p className="break-words text-[16px] font-bold text-[#21295A]">{name}</p>
              {email && <p className="break-words text-[13px] text-gray-400">{email}</p>}
            </div>
          </div>

          <div className="mb-5 grid grid-cols-2 gap-3">
            {fields.map(f => (
              <div key={f.label} className="rounded-xl border border-gray-100 bg-gray-50 px-4 py-3">
                <p className="text-[12px] text-gray-400">{f.label}</p>
                <p className="mt-0.5 break-words text-[14px] font-bold text-[#21295A]">{f.value || '—'}</p>
              </div>
            ))}
          </div>

          {status && onStatusChange && (
            <div className="mb-5">
              <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-gray-400">Contact Status</p>
              <div className="flex flex-wrap gap-2">
                {statusOrder.map(s => {
                  const meta = statusMeta[s];
                  const active = s === status;
                  return (
                    <button
                      key={s}
                      className={`rounded-full border px-3 py-1 text-[12px] font-semibold transition disabled:opacity-50 ${
                        active ? meta.className : 'border-gray-200 bg-white text-gray-400 hover:bg-gray-50'
                      }`}
                      disabled={statusSaving}
                      type="button"
                      onClick={() => handleStatusClick(s)}
                    >
                      {meta.label}
                    </button>
                  );
                })}
              </div>

              {supportsFollowUp && status === 'call_back_later' && followUpDate && !pickingFollowUp && (
                <p
                  className={`mt-2 text-[12px] font-semibold ${
                    isFollowUpOverdue(followUpDate) ? 'text-red-600' : 'text-purple-700'
                  }`}
                >
                  Follow up on {formatFollowUpDate(followUpDate)}
                  {isFollowUpOverdue(followUpDate) ? ' · Overdue' : ''}
                </p>
              )}

              {supportsFollowUp && pickingFollowUp && (
                <div className="mt-3 flex flex-wrap items-center gap-2 rounded-xl border border-purple-100 bg-purple-50/50 px-3 py-2.5">
                  <label className="text-[12px] font-semibold text-gray-600" htmlFor="follow-up-date">
                    Contact on
                  </label>
                  <input
                    className="rounded-lg border border-gray-200 bg-white px-2.5 py-1.5 text-[13px] text-gray-700"
                    id="follow-up-date"
                    min={todayInputValue()}
                    type="date"
                    value={followUpInput}
                    onChange={e => setFollowUpInput(e.target.value)}
                  />
                  <button
                    className="rounded-lg bg-[#21295A] px-3 py-1.5 text-[12px] font-semibold text-white disabled:opacity-50"
                    disabled={!followUpInput || statusSaving}
                    type="button"
                    onClick={() => saveStatus('call_back_later', followUpInput)}
                  >
                    {statusSaving ? 'Saving…' : 'Save'}
                  </button>
                  <button
                    className="rounded-lg px-2 py-1.5 text-[12px] font-semibold text-gray-500 hover:bg-gray-100"
                    disabled={statusSaving}
                    type="button"
                    onClick={() => setPickingFollowUp(false)}
                  >
                    Cancel
                  </button>
                </div>
              )}

              {statusHistory && statusHistory.length > 0 && (
                <div className="mt-3">
                  <button
                    className="flex w-full items-center justify-between rounded-lg py-1 text-left"
                    type="button"
                    onClick={() => setShowHistory(v => !v)}
                  >
                    <span className="text-[12px] font-semibold text-gray-500">History ({statusHistory.length})</span>
                    <svg
                      className={`h-3.5 w-3.5 text-gray-400 transition-transform ${showHistory ? 'rotate-180' : ''}`}
                      fill="none"
                      stroke="currentColor"
                      strokeWidth={2}
                      viewBox="0 0 24 24"
                    >
                      <polyline points="6 9 12 15 18 9" />
                    </svg>
                  </button>
                  {showHistory && (
                    <div className="mt-2 flex max-h-40 flex-col gap-2 overflow-y-auto pr-1">
                      {[...statusHistory].reverse().map(h => (
                        <div key={h.id} className="rounded-xl border border-gray-100 bg-gray-50 px-3.5 py-2.5">
                          <p className="text-[13px] text-gray-700">
                            Marked <span className="font-semibold">{statusMeta[h.status]?.label ?? h.status}</span>
                            {h.followUpDate ? ` · follow up ${formatFollowUpDate(h.followUpDate)}` : ''}
                          </p>
                          <p className="mt-1 text-[11px] text-gray-400">
                            {h.changedByName || 'Admin'} · {noteTimestamp(h.changedAt)}
                          </p>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <div className="mb-4 border-t border-gray-100 pt-4">
            <p className="mb-2 text-[11px] font-bold uppercase tracking-wider text-gray-400">Admin Notes</p>
            {notes.length === 0 ? (
              <div className="rounded-xl border border-dashed border-gray-200 bg-gray-50/50 px-4 py-6 text-center">
                <p className="text-[13px] text-gray-400">No notes yet</p>
              </div>
            ) : (
              <div className="flex max-h-48 flex-col gap-2 overflow-y-auto pr-1">
                {notes.map(n => (
                  <div
                    key={n.id}
                    className="flex items-start justify-between gap-2 rounded-xl border border-gray-100 bg-gray-50 px-3.5 py-2.5"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="whitespace-pre-wrap text-[13px] text-gray-700">{n.text}</p>
                      <p className="mt-1 text-[11px] text-gray-400">
                        {n.createdByName || 'Admin'} · {noteTimestamp(n.createdAt)}
                      </p>
                    </div>
                    {onDeleteNote && (
                      <button
                        aria-label="Delete note"
                        className="flex h-6 w-6 flex-shrink-0 items-center justify-center rounded-md text-gray-400 transition hover:bg-red-50 hover:text-red-500 disabled:opacity-50"
                        disabled={deletingNoteId === n.id}
                        title="Delete note"
                        type="button"
                        onClick={() => handleDeleteNote(n.id)}
                      >
                        <svg
                          fill="none"
                          height={13}
                          stroke="currentColor"
                          strokeWidth={2}
                          viewBox="0 0 24 24"
                          width={13}
                        >
                          <polyline points="3 6 5 6 21 6" />
                          <path d="M19 6l-1 14a2 2 0 01-2 2H8a2 2 0 01-2-2L5 6m3 0V4a2 2 0 012-2h4a2 2 0 012 2v2" />
                        </svg>
                      </button>
                    )}
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="overflow-hidden rounded-xl border border-gray-200">
            <textarea
              className="w-full resize-none px-4 py-3 text-[13px] outline-none placeholder:text-gray-400"
              placeholder="Add a note about this member..."
              rows={3}
              value={note}
              onChange={e => setNote(e.target.value)}
            />
            <div className="flex justify-end border-t border-gray-100 bg-gray-50 px-4 py-2.5">
              <button
                className="rounded-lg bg-[#21295A] px-4 py-1.5 text-[12px] font-semibold text-white transition hover:bg-[#2d3570] disabled:opacity-50"
                disabled={saving || !note.trim()}
                type="button"
                onClick={handleAddNote}
              >
                {saving ? 'Adding…' : 'Add Note'}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default MemberDetailDrawer;
