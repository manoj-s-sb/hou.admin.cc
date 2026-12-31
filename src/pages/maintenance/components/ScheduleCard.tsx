import React, { useState } from 'react';

import { Calendar } from 'lucide-react';
import { toast } from 'react-hot-toast';
import { useDispatch } from 'react-redux';

import { addComment, completeTask, uploadMaintenanceFile } from '../../../store/maintenance/api';
import { AppDispatch } from '../../../store/store';
import {
  WORK_CATEGORIES,
  categoryOf,
  fmtShortDate,
  freqBadgeCls,
  freqLabel,
  initialsOf,
  isLightCategory,
  priorityMeta,
  taskTypeMeta,
  toISODate,
} from '../constants';

import type { TaskSchedule } from '../../../store/maintenance/types';

interface Props {
  schedule: TaskSchedule;
  canManage: boolean;
  facilityCode: string;
  onChanged: () => void;
  onFlag: (s: TaskSchedule) => void;
  onViewSteps: (s: TaskSchedule) => void;
  onReschedule?: (s: TaskSchedule) => void;
  onUnschedule?: (s: TaskSchedule) => void;
  /** MT-2: bulk-stop every future occurrence of a recurring series. Only
   * meaningful (and only ever shown) when the schedule actually has a
   * seriesId — a legacy one-at-a-time schedule keeps using Remove. */
  onEndSeries?: (s: TaskSchedule) => void;
  /** MT-7: reverse an accidental Mark Done. Available to anyone who can
   * complete a task, not just canManage. */
  onUndo?: (s: TaskSchedule) => void;
  /** Earlier missed dates of this task (General / Sales grouped card). Completing this card clears them all. */
  missedDates?: string[];
}

const fmtShort = (d: string | null): string =>
  d ? new Date(`${d}T00:00:00`).toLocaleDateString('en-US', { month: 'short', day: 'numeric' }) : '—';

const isImage = (url: string) => /\.(png|jpe?g|webp|gif)$/i.test(url.split('?')[0]);

const ScheduleCard: React.FC<Props> = ({
  schedule,
  canManage,
  facilityCode,
  onChanged,
  onFlag,
  onViewSteps,
  onReschedule,
  onUnschedule,
  onEndSeries,
  onUndo,
  missedDates,
}) => {
  const dispatch = useDispatch<AppDispatch>();
  const t = schedule.template;
  const type = taskTypeMeta(t.taskType, t.taskTypeCustom);
  const prio = priorityMeta(t.priority);
  const isDone = schedule.status === 'done';
  const isOverdue = schedule.status === 'overdue';
  const isCleared = schedule.status === 'cleared';
  const category = categoryOf(t);
  const light = isLightCategory(category);
  const hasWindow = Boolean(schedule.dueEnd && schedule.dueEnd !== schedule.scheduledDate);
  const isUpcoming = schedule.status === 'pending' && schedule.scheduledDate > toISODate(new Date());
  const doneBy = schedule.completedByName || schedule.completedBy?.name || '';
  const [showMissed, setShowMissed] = useState(false);

  const [comment, setComment] = useState('');
  const [files, setFiles] = useState<File[]>([]);
  const [saving, setSaving] = useState(false);
  const [savingComment, setSavingComment] = useState(false);
  const [preview, setPreview] = useState<string | null>(null); // in-page image lightbox
  const [showComments, setShowComments] = useState(false);
  const comments = schedule.comments ?? [];

  const handleSaveComment = async () => {
    const trimmed = comment.trim();
    if (!trimmed) return;
    setSavingComment(true);
    try {
      await dispatch(addComment({ id: schedule.id, facilityCode, comment: trimmed })).unwrap();
      toast.success('Comment saved');
      setComment('');
      onChanged();
    } catch (e) {
      toast.error(typeof e === 'string' ? e : 'Could not save the comment');
    } finally {
      setSavingComment(false);
    }
  };

  const handleMarkDone = async () => {
    setSaving(true);
    try {
      let attachments: string[] = [];
      if (files.length) attachments = await Promise.all(files.map(f => uploadMaintenanceFile(facilityCode, f)));
      await dispatch(
        completeTask({
          id: schedule.id,
          facilityCode,
          actionTaken: comment.trim() || undefined,
          attachments: attachments.length ? attachments : undefined,
        })
      ).unwrap();
      toast.success('Task completed');
      setComment('');
      setFiles([]);
      onChanged();
    } catch (e) {
      toast.error(typeof e === 'string' ? e : 'Could not complete the task');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className={`flex gap-4 rounded-xl border p-4 ${
        isDone
          ? 'border-teal-200 bg-teal-50/50'
          : isCleared
            ? 'border-gray-200 bg-gray-50 opacity-80'
            : isOverdue
              ? 'border-red-200 bg-red-50/40'
              : 'border-gray-200 bg-white'
      }`}
    >
      {/* Left — details */}
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-[14px] font-bold text-[#21295A]">{t.title}</span>
          {light ? (
            <span className={`rounded px-1.5 py-0.5 text-[10px] font-semibold ${WORK_CATEGORIES[category].chip}`}>
              {WORK_CATEGORIES[category].label}
            </span>
          ) : schedule.laneNo ? (
            <span className="rounded bg-[#f0f4ff] px-1.5 py-0.5 text-[10px] font-semibold text-[#4338ca]">
              Lane {schedule.laneNo}
            </span>
          ) : (
            <span className="rounded bg-gray-100 px-1.5 py-0.5 text-[10px] font-semibold text-gray-500">
              Facility-wide
            </span>
          )}
          {isUpcoming && (
            <span className="rounded-full bg-gray-100 px-2 py-0.5 text-[10px] font-semibold text-gray-500">
              Upcoming
            </span>
          )}
          {isCleared && (
            <span className="rounded-full bg-gray-200 px-2 py-0.5 text-[10px] font-semibold text-gray-600">
              Missed · cleared
            </span>
          )}
          {isDone && (
            <span className="inline-flex items-center gap-1 rounded-full bg-teal-600 px-2.5 py-1 text-[11px] font-bold text-white shadow-sm">
              <svg className="h-3 w-3" fill="none" stroke="currentColor" strokeWidth={3} viewBox="0 0 24 24">
                <path d="M5 13l4 4L19 7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
              Completed{schedule.lastCompletedAt ? ` · ${fmtShort(schedule.lastCompletedAt.split('T')[0])}` : ''}
            </span>
          )}
          {isDone && light && schedule.completionTiming === 'early' && (
            <span className="rounded-full bg-sky-100 px-2 py-0.5 text-[10px] font-bold text-sky-700">Early</span>
          )}
          {isDone && light && schedule.completionTiming === 'late' && (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-bold text-amber-700">
              Done late
            </span>
          )}
          {isDone && doneBy && (
            <span
              className="flex h-6 w-6 items-center justify-center rounded-full bg-[#21295A] text-[10px] font-bold text-white"
              title={`Done by ${doneBy}`}
            >
              {initialsOf(doneBy)}
            </span>
          )}
        </div>

        {t.description && <p className="mt-1 text-[12px] text-gray-600">{t.description}</p>}

        <div className="mt-2 flex flex-wrap items-center gap-1.5 text-[11px]">
          {!light && (
            <span className={`rounded px-1.5 py-0.5 font-semibold ${type.badge}`}>
              {type.icon} {type.label}
            </span>
          )}
          <span className={`rounded px-1.5 py-0.5 font-semibold ${freqBadgeCls(t.freqN, t.freqUnit)}`}>
            {freqLabel(t.freqN, t.freqUnit)}
          </span>
          <span className={`rounded px-1.5 py-0.5 font-semibold ${prio.pill}`}>{prio.label}</span>
          {hasWindow && (
            <span className="rounded bg-violet-50 px-1.5 py-0.5 font-semibold text-violet-700">
              Any day · {fmtShortDate(schedule.scheduledDate)} – {fmtShortDate(schedule.dueEnd)}
            </span>
          )}
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-2">
          <button
            className="text-[11.5px] font-semibold text-indigo-600 hover:text-indigo-700"
            type="button"
            onClick={() => onViewSteps(schedule)}
          >
            {light ? '📋 View checklist' : `📋 View steps${t.videoUrl ? ' & video' : ''}`}
          </button>
          {isOverdue && missedDates && missedDates.length > 1 && (
            <button
              className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[10.5px] font-semibold text-red-600"
              type="button"
              onClick={() => setShowMissed(v => !v)}
            >
              Missed {missedDates.length} times {showMissed ? '▲' : '▼'}
            </button>
          )}
          {isOverdue && (
            <span className="rounded-full border border-red-200 bg-red-50 px-2 py-0.5 text-[10.5px] font-semibold text-red-600">
              🔴 Overdue
            </span>
          )}
        </div>

        {showMissed && missedDates && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {missedDates.map(d => (
              <span key={d} className="rounded-md bg-red-50 px-2 py-0.5 text-[11px] font-semibold text-red-600">
                {fmtShortDate(d)}
              </span>
            ))}
            <p className="w-full text-[10.5px] text-gray-400">Completing this task clears all of these.</p>
          </div>
        )}

        {isDone && schedule.actionTaken && (
          <p className="mt-2 rounded-lg bg-white/70 px-3 py-2 text-[12px] text-gray-600">✓ {schedule.actionTaken}</p>
        )}

        {/* Standalone comments (via Save comment, below) — a growing history,
            distinct from the single ✓-prefixed completion note above. */}
        {comments.length > 0 && (
          <div className="mt-2">
            <button
              className="flex items-center gap-1 text-[11.5px] font-semibold text-indigo-600 hover:text-indigo-700"
              type="button"
              onClick={() => setShowComments(v => !v)}
            >
              💬 {showComments ? 'Hide' : 'View'} comments ({comments.length})
              <svg
                className={`h-3 w-3 transition-transform ${showComments ? 'rotate-180' : ''}`}
                fill="none"
                stroke="currentColor"
                strokeWidth={2.5}
                viewBox="0 0 24 24"
              >
                <path d="M19 9l-7 7-7-7" strokeLinecap="round" strokeLinejoin="round" />
              </svg>
            </button>
            {showComments && (
              <div className="mt-1.5 flex max-h-44 flex-col gap-1.5 overflow-y-auto pr-1">
                {[...comments].reverse().map((c, i) => (
                  <div key={i} className="rounded-lg bg-gray-50 px-3 py-2 text-[12px] text-gray-600">
                    <p>📝 {c.text}</p>
                    <p className="mt-0.5 text-[10.5px] text-gray-400">
                      {c.addedByName || c.addedBy} ·{' '}
                      {new Date(c.addedAt).toLocaleString('en-US', {
                        month: 'short',
                        day: 'numeric',
                        hour: 'numeric',
                        minute: '2-digit',
                      })}
                    </p>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Inline comment (before completing) */}
        {!isDone && !isCleared && (
          <>
            <textarea
              className="mt-2 w-full rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-[12.5px] text-gray-700 outline-none focus:border-[#21295A] focus:bg-white"
              placeholder="Add a comment (optional)…"
              rows={2}
              value={comment}
              onChange={e => setComment(e.target.value)}
            />
            <div className="mt-1 flex items-center justify-between gap-2">
              {files.length > 0 ? (
                <p className="text-[11px] text-gray-400">
                  Attachment{files.length > 1 ? 's' : ''} saved when you tap{' '}
                  <span className="font-semibold text-teal-700">Mark Done</span>.
                </p>
              ) : (
                <span />
              )}
              {comment.trim() && (
                <button
                  className="shrink-0 text-[11px] font-semibold text-indigo-600 hover:text-indigo-700 disabled:opacity-50"
                  disabled={savingComment}
                  type="button"
                  onClick={handleSaveComment}
                >
                  {savingComment ? 'Saving…' : 'Save comment'}
                </button>
              )}
            </div>
          </>
        )}

        {/* Attachments — existing + newly picked */}
        {(schedule.attachments.length > 0 || files.length > 0) && (
          <div className="mt-2 flex flex-wrap gap-2">
            {schedule.attachments.map((a, i) =>
              isImage(a.blobName) ? (
                <button
                  key={`e${i}`}
                  aria-label="Open attachment"
                  className="block h-12 w-12 overflow-hidden rounded-lg border border-gray-100"
                  type="button"
                  onClick={() => setPreview(a.blobName)}
                >
                  <img alt="attachment" className="h-full w-full object-cover" src={a.blobName} />
                </button>
              ) : (
                <a
                  key={`e${i}`}
                  className="flex h-12 items-center rounded-lg border border-gray-200 bg-gray-50 px-2 text-[10px] font-semibold text-gray-500 hover:bg-gray-100"
                  href={a.blobName}
                  rel="noreferrer"
                  target="_blank"
                >
                  🎬 File
                </a>
              )
            )}
            {files.map((f, i) => (
              <span
                key={`n${i}`}
                className="flex h-12 items-center gap-1 rounded-lg border border-dashed border-gray-300 bg-gray-50 px-2 text-[10px] font-semibold text-gray-500"
              >
                📎 {f.name.length > 12 ? `${f.name.slice(0, 12)}…` : f.name}
                <button
                  aria-label="Remove file"
                  className="text-red-400 hover:text-red-600"
                  type="button"
                  onClick={() => setFiles(files.filter((_, j) => j !== i))}
                >
                  ×
                </button>
              </span>
            ))}
          </div>
        )}
      </div>

      {/* Right — actions (outline style, matching the reference) */}
      <div className="flex w-32 flex-shrink-0 flex-col gap-2">
        {!isDone && !isCleared && (
          <button
            className="flex items-center justify-center gap-1.5 rounded-lg border border-teal-300 bg-teal-50 px-3 py-2 text-[12px] font-semibold text-teal-700 transition hover:bg-teal-600 hover:text-white disabled:opacity-50"
            disabled={saving}
            type="button"
            onClick={handleMarkDone}
          >
            {saving ? 'Saving…' : '✓ Mark Done'}
          </button>
        )}
        {isDone && onUndo && (
          <button
            className="flex items-center justify-center gap-1.5 rounded-lg border border-gray-200 bg-white px-3 py-2 text-[12px] font-semibold text-gray-600 transition hover:border-gray-300 hover:bg-gray-50"
            title="Reverse an accidental Mark Done"
            type="button"
            onClick={() => onUndo(schedule)}
          >
            ↺ Undo
          </button>
        )}
        {!isCleared && (
          <button
            className="flex items-center justify-center gap-1.5 rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-[12px] font-semibold text-red-600 transition hover:bg-red-600 hover:text-white"
            type="button"
            onClick={() => onFlag(schedule)}
          >
            ⚑ Flag Issue
          </button>
        )}
        {!isDone && !isCleared && (
          <label className="relative flex cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-gray-200 px-3 py-2 text-[12px] font-semibold text-gray-500 transition hover:bg-gray-50">
            📎 Attach
            <input
              multiple
              accept="image/*,video/*"
              className="absolute h-px w-px overflow-hidden opacity-0"
              type="file"
              onChange={e => {
                // Capture into a plain array BEFORE resetting the input below — setFiles's
                // updater runs slightly later than this handler, so reading e.target.files
                // lazily inside it would see the empty FileList left by the reset instead.
                const picked = Array.from(e.target.files ?? []);
                setFiles(prev => [...prev, ...picked]);
                e.target.value = '';
              }}
            />
          </label>
        )}
        {isCleared ? null : canManage && onReschedule ? (
          // Clickable on every card — pending tasks reschedule their own date;
          // done/recurred tasks reschedule their next occurrence date.
          <button
            className="flex items-center justify-center gap-1.5 rounded-lg border border-emerald-300 bg-emerald-50 px-3 py-2 text-[12px] font-semibold text-emerald-700 transition hover:bg-emerald-600 hover:text-white"
            title={isDone ? 'Change the next scheduled date' : 'Reschedule — change the date'}
            type="button"
            onClick={() => onReschedule(schedule)}
          >
            <Calendar aria-hidden="true" className="mr-1 inline h-3.5 w-3.5 align-[-2px]" />{' '}
            {fmtShort(isDone ? schedule.nextDueDate || schedule.scheduledDate : schedule.scheduledDate)}
          </button>
        ) : (
          <span className="flex items-center justify-center gap-1.5 rounded-lg border border-emerald-200 px-3 py-2 text-[12px] font-semibold text-emerald-600">
            <Calendar aria-hidden="true" className="mr-1 inline h-3.5 w-3.5 align-[-2px]" />{' '}
            {fmtShort(schedule.nextDueDate || schedule.scheduledDate)}
          </span>
        )}
        {isCleared ? null : canManage && schedule.seriesId && onEndSeries ? (
          <button
            className="flex items-center justify-center rounded-lg border border-gray-200 px-3 py-1.5 text-[11px] font-semibold text-gray-400 transition hover:border-red-200 hover:bg-red-50 hover:text-red-600"
            title="Stop every future occurrence of this recurring task; completed ones are kept"
            type="button"
            onClick={() => onEndSeries(schedule)}
          >
            End Series
          </button>
        ) : (
          canManage &&
          onUnschedule && (
            <button
              className="flex items-center justify-center rounded-lg border border-gray-200 px-3 py-1.5 text-[11px] font-semibold text-gray-400 transition hover:border-gray-300 hover:bg-gray-50 hover:text-gray-600"
              type="button"
              onClick={() => onUnschedule(schedule)}
            >
              Remove
            </button>
          )
        )}
      </div>

      {/* In-page image preview — click anywhere to close (stays on this page). */}
      {preview && (
        // eslint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions
        <div
          className="fixed inset-0 z-[700] flex items-center justify-center bg-black/80 p-6"
          onClick={() => setPreview(null)}
        >
          <img alt="attachment preview" className="max-h-full max-w-full rounded-lg object-contain" src={preview} />
        </div>
      )}
    </div>
  );
};

export default ScheduleCard;
