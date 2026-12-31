import React, { useEffect, useRef, useState } from 'react';

import { toast } from 'react-hot-toast';
import { useDispatch } from 'react-redux';

import { isGlobalScope } from '../../../rbac/permissions';
import { getCentres } from '../../../store/centres/api';
import { createTemplate, updateTemplate, uploadMaintenanceFile } from '../../../store/maintenance/api';
import { AppDispatch } from '../../../store/store';
import {
  ALL_LANES,
  CATEGORY_ORDER,
  CATEGORY_OPTIONS,
  EQUIPMENT_CUSTOM_SENTINEL,
  EQUIPMENT_OPTIONS,
  FREQ_UNITS,
  PRIORITIES,
  TASK_TYPES,
  WORK_CATEGORIES,
  canAnyDay,
  categoryOf,
  freqLabel,
  inputCls,
  isLightCategory,
  labelCls,
} from '../constants';

import type {
  CreateTemplatePayload,
  DueStyle,
  FreqUnit,
  TaskTemplate,
  TaskType,
  TemplatePriority,
  UpdateTemplatePayload,
  WorkCategory,
} from '../../../store/maintenance/types';

interface Props {
  template?: TaskTemplate | null; // present → edit
  /** Set when the modal is opened inside a centre: the task is saved for that centre only. */
  facilityCode?: string;
  centreName?: string;
  onClose: () => void;
  onSaved: () => void;
}

/** Simple frequency choices for General / Memberships & Sales tasks. */
const LIGHT_FREQS: { key: string; label: string; freqN: number; freqUnit: FreqUnit }[] = [
  { key: 'once', label: 'One-time', freqN: 1, freqUnit: 'once' },
  { key: 'daily', label: 'Daily', freqN: 1, freqUnit: 'day' },
  { key: 'weekly', label: 'Weekly', freqN: 1, freqUnit: 'week' },
  { key: 'biweekly', label: 'Every 2 Weeks', freqN: 2, freqUnit: 'week' },
  { key: 'monthly', label: 'Monthly', freqN: 1, freqUnit: 'month' },
  { key: 'quarterly', label: 'Quarterly', freqN: 3, freqUnit: 'month' },
  { key: 'halfyearly', label: 'Half-Yearly', freqN: 6, freqUnit: 'month' },
  { key: 'yearly', label: 'Yearly', freqN: 1, freqUnit: 'year' },
];

const WEEKDAY_LABELS = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const WEEKDAY_FULL = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

const lightFreqKeyOf = (t?: TaskTemplate | null): string =>
  LIGHT_FREQS.find(f => t && f.freqN === t.freqN && f.freqUnit === t.freqUnit)?.key ?? 'weekly';

/** A field label, with the required-field "*" always styled red, separate from
 * the rest of the (bold/bright navy) label text. */
const FieldLabel: React.FC<{ children: React.ReactNode; required?: boolean }> = ({ children, required }) => (
  <span className={labelCls}>
    {children}
    {required && <span className="text-[15px] font-bold text-red-500"> *</span>}
  </span>
);

interface StepRow {
  title: string;
  keepImageUrl: string | null; // ORIGINAL image from the template, never mutated — only for the "was one set?" check and display
  newBlobName: string | null; // freshly uploaded image blobName to send
  imageRemoved: boolean; // admin clicked Remove on the image this session — sends an explicit clear
  previewUrl: string | null; // local preview for a fresh image upload
  uploading: boolean; // image upload in flight
  keepVideoUrl: string | null; // ORIGINAL video from the template, never mutated — only for the "was one set?" check and display
  newVideoBlobName: string | null; // freshly uploaded video blobName to send
  videoRemoved: boolean; // admin clicked Remove on the video this session — sends an explicit clear
  videoName: string; // uploaded video's original filename, for display only
  uploadingVideo: boolean; // video upload in flight
}

const TemplateModal: React.FC<Props> = ({ template, facilityCode, centreName, onClose, onSaved }) => {
  const dispatch = useDispatch<AppDispatch>();
  const editing = Boolean(template);
  // inputCls carries `w-full`, which in a flex row collapses siblings — use a
  // width-free control class for the inline frequency inputs.
  const freqCtrlCls =
    'rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-[13px] text-gray-700 outline-none transition focus:border-[#21295A] focus:bg-white';

  const initialEquip = template?.equipmentCustom ? EQUIPMENT_CUSTOM_SENTINEL : template?.equipment || 'General';

  const presetCats = ['machine', 'electrical', 'general'];
  const isPresetCat = !template || presetCats.includes(template.category);

  // Step 1 (new tasks only): pick the category. Editing skips straight to the form —
  // the category is fixed once a task exists.
  const [workCategory, setWorkCategory] = useState<WorkCategory | null>(template ? categoryOf(template) : null);
  const light = workCategory ? isLightCategory(workCategory) : false;
  const [lightFreq, setLightFreq] = useState<string>(lightFreqKeyOf(template));
  const [dueStyle, setDueStyle] = useState<DueStyle>(template?.dueStyle ?? 'fixed');
  // Weekly / every-2-weeks tasks may run on one weekday; none selected = each centre picks its own start date.
  const [weekday, setWeekday] = useState<number | null>(template?.weekday ?? null);
  const [onceDate, setOnceDate] = useState<string>(template?.onceDate ?? '');

  // Which centres get the task. Inside a centre it is fixed to that centre (server enforces too).
  const tplCentres: string[] | null = Array.isArray(template?.centres) ? (template?.centres ?? null) : null;
  const centreOnly = editing ? tplCentres?.length === 1 && !isGlobalScope() : Boolean(facilityCode);
  const lockedCentre = centreOnly ? (facilityCode ?? tplCentres?.[0] ?? '') : '';
  const [centresMode, setCentresMode] = useState<'all' | 'choose'>(tplCentres ? 'choose' : 'all');
  const [pickedCentres, setPickedCentres] = useState<string[]>(tplCentres ?? []);
  const [centreOptions, setCentreOptions] = useState<{ code: string; name: string }[]>([]);
  useEffect(() => {
    if (centreOnly) return;
    dispatch(getCentres({ skip: 0, limit: 200 }))
      .unwrap()
      .then(res => setCentreOptions((res.facilities ?? []).map(f => ({ code: f.code, name: f.name }))))
      .catch(() => setCentreOptions([]));
  }, [dispatch, centreOnly]);

  const [title, setTitle] = useState(template?.title ?? '');
  const [description, setDescription] = useState(template?.description ?? '');
  const [category, setCategory] = useState(isPresetCat ? (template?.category ?? 'machine') : 'other');
  const [categoryCustom, setCategoryCustom] = useState(isPresetCat ? '' : (template?.category ?? ''));
  const [equipment, setEquipment] = useState(initialEquip);
  const [equipmentCustom, setEquipmentCustom] = useState(template?.equipmentCustom ?? '');
  const [taskType, setTaskType] = useState<TaskType>(template?.taskType ?? 'mech');
  const [taskTypeCustom, setTaskTypeCustom] = useState(template?.taskTypeCustom ?? '');
  // Kept as a string, not a number, so the field can be transiently empty
  // while typing (e.g. backspacing a single digit) -- `setFreqN(parseInt(v,
  // 10) || 1)` on every keystroke used to snap straight back to "1" the
  // moment the field was cleared, making backspace look broken. Coerced to a
  // real number (min 1) only where actually needed: freqNValue below, and
  // again at save time.
  const [freqN, setFreqN] = useState<string>(String(template?.freqN ?? 1));
  const freqNValue = Math.max(1, parseInt(freqN, 10) || 1);
  const [freqUnit, setFreqUnit] = useState<FreqUnit>(template?.freqUnit ?? 'week');
  const [stepRows, setStepRows] = useState<StepRow[]>(
    (template?.steps ?? []).map(s => ({
      title: s.title,
      keepImageUrl: s.imageUrl,
      newBlobName: null,
      imageRemoved: false,
      previewUrl: null,
      uploading: false,
      keepVideoUrl: s.videoUrl,
      newVideoBlobName: null,
      videoRemoved: false,
      videoName: '',
      uploadingVideo: false,
    }))
  );
  const [priority, setPriority] = useState<TemplatePriority>(template?.priority ?? 'medium');
  // Optional convenience only, never enforced at scheduling time (see
  // ScheduleModal's own `defaultLane` prop). Three distinct states: '' = no
  // default (inherit whatever lane tab is open when scheduling), '0' =
  // explicitly Facility-wide, '1'..'7' = a specific lane. Checked against
  // both null and undefined explicitly (not a truthy check) so an existing
  // Facility-wide default (0) isn't mistaken for "no default" when editing.
  const [defaultLane, setDefaultLane] = useState<string>(
    template?.defaultLane !== null && template?.defaultLane !== undefined ? String(template.defaultLane) : ''
  );
  const [status, setStatus] = useState(template?.status ?? 'active');
  // `videoUrl` is only ever used to show the "✓ Video attached" indicator —
  // when editing, `template.videoUrl` is already a resolved, time-limited SAS
  // URL (not the bare blob name stored in the DB), so it must NEVER be sent
  // back to the server as-is. `newVideoBlobName` tracks a fresh upload made
  // in THIS session — only that gets sent on save (see handleSave below),
  // mirroring the per-step video's own newVideoBlobName/keepVideoUrl split,
  // which already avoided this exact trap.
  const [videoUrl, setVideoUrl] = useState<string | null>(template?.videoUrl ?? null);
  const [newVideoBlobName, setNewVideoBlobName] = useState<string | null>(null);
  // True once the admin clicks Remove on an existing video — distinct from
  // "never had one", so handleSave can send an explicit clear instead of
  // just omitting the field (which the backend reads as "untouched").
  const [videoRemoved, setVideoRemoved] = useState(false);
  const [videoName, setVideoName] = useState('');
  const [uploadingVideo, setUploadingVideo] = useState(false);
  const [saving, setSaving] = useState(false);
  const [tried, setTried] = useState(false);
  const videoInputRef = useRef<HTMLInputElement | null>(null);

  const isCustomEquip = equipment === EQUIPMENT_CUSTOM_SENTINEL;
  const isCustomCat = category === 'other';
  const isCustomType = taskType === 'other';
  const errors = {
    title: !title.trim() ? 'Title is required' : '',
    categoryCustom: !light && isCustomCat && !categoryCustom.trim() ? 'Enter the category' : '',
    equipmentCustom: !light && isCustomEquip && !equipmentCustom.trim() ? 'Enter the equipment name' : '',
    taskTypeCustom: !light && isCustomType && !taskTypeCustom.trim() ? 'Enter the type name' : '',
    description: light && !description.trim() ? 'Description is required' : '',
    centres: !centreOnly && centresMode === 'choose' && pickedCentres.length === 0 ? 'Pick at least one centre' : '',
  };
  const hasErrors = Object.values(errors).some(Boolean);

  const handleVideo = async (file: File | null) => {
    if (!file) return;
    setUploadingVideo(true);
    try {
      const blobName = await uploadMaintenanceFile('GLOBAL', file);
      setVideoUrl(blobName);
      setNewVideoBlobName(blobName);
      setVideoRemoved(false);
      setVideoName(file.name);
    } catch {
      toast.error('Could not upload the video');
    } finally {
      setUploadingVideo(false);
    }
  };

  const patchStep = (i: number, patch: Partial<StepRow>) =>
    setStepRows(rows => rows.map((r, j) => (j === i ? { ...r, ...patch } : r)));
  const addStep = () =>
    setStepRows(rows => [
      ...rows,
      {
        title: '',
        keepImageUrl: null,
        newBlobName: null,
        imageRemoved: false,
        previewUrl: null,
        uploading: false,
        keepVideoUrl: null,
        newVideoBlobName: null,
        videoRemoved: false,
        videoName: '',
        uploadingVideo: false,
      },
    ]);
  const removeStep = (i: number) => setStepRows(rows => rows.filter((_, j) => j !== i));
  // Clears the whole image/video state (any fresh upload AND the original
  // kept one) and marks it removed, so handleSave sends an explicit clear
  // rather than silently omitting the field (which the backend reads as
  // "untouched" and would just restore the old value).
  const removeStepImage = (i: number) => patchStep(i, { newBlobName: null, previewUrl: null, imageRemoved: true });
  const removeStepVideo = (i: number) => patchStep(i, { newVideoBlobName: null, videoName: '', videoRemoved: true });
  const uploadStepImage = async (i: number, file: File | null) => {
    if (!file) return;
    patchStep(i, { uploading: true, previewUrl: URL.createObjectURL(file), imageRemoved: false });
    try {
      const blobName = await uploadMaintenanceFile('GLOBAL', file);
      patchStep(i, { newBlobName: blobName, uploading: false });
    } catch {
      toast.error('Could not upload the image');
      patchStep(i, { uploading: false, previewUrl: null });
    }
  };
  const uploadStepVideo = async (i: number, file: File | null) => {
    if (!file) return;
    patchStep(i, { uploadingVideo: true, videoRemoved: false });
    try {
      const blobName = await uploadMaintenanceFile('GLOBAL', file);
      patchStep(i, { newVideoBlobName: blobName, videoName: file.name, uploadingVideo: false });
    } catch {
      toast.error('Could not upload the video');
      patchStep(i, { uploadingVideo: false });
    }
  };
  const anyUploading = uploadingVideo || stepRows.some(s => s.uploading || s.uploadingVideo);

  const handleSave = async () => {
    setTried(true);
    if (!workCategory || hasErrors || anyUploading) return;
    // Moving a weekly task to another weekday shifts its future occurrences at EVERY centre: confirm first.
    if (
      editing &&
      light &&
      (lightFreq === 'weekly' || lightFreq === 'biweekly') &&
      template?.weekday !== null &&
      template?.weekday !== undefined &&
      weekday !== null &&
      weekday !== template.weekday &&
      !window.confirm(
        `Change the day from ${WEEKDAY_FULL[template.weekday]} to ${WEEKDAY_FULL[weekday]}?\n\nThis moves all future occurrences at every centre to ${WEEKDAY_FULL[weekday]}. Done, overdue and hand-rescheduled ones stay as they are.`
      )
    )
      return;
    setSaving(true);
    // Send imageUrl/videoUrl on a fresh upload (new value), OR as an explicit
    // null when the admin clicked Remove (the backend only treats a key it
    // never saw at all as "untouched, keep the old one" — see
    // work_item_service.py's _imageProvided/_videoProvided). Omitted
    // entirely only when truly untouched, so the backend keeps whatever it
    // already has. Keep a row with a kept (non-removed) image/video even
    // with no title typed — a step can be "just a photo".
    const lightPreset = LIGHT_FREQS.find(f => f.key === lightFreq) ?? LIGHT_FREQS[2];
    const effFreqN = light ? lightPreset.freqN : freqNValue;
    const effFreqUnit: FreqUnit = light ? lightPreset.freqUnit : freqUnit;
    const stepPayload = stepRows
      .filter(
        s =>
          s.title.trim() ||
          s.newBlobName ||
          s.imageRemoved ||
          (s.keepImageUrl && !s.imageRemoved) ||
          (!light && (s.newVideoBlobName || s.videoRemoved || (s.keepVideoUrl && !s.videoRemoved)))
      )
      .map(s => ({
        title: s.title.trim(),
        ...(s.newBlobName ? { imageUrl: s.newBlobName } : s.imageRemoved ? { imageUrl: null } : {}),
        // Checklist items of General / Sales tasks never carry a video.
        ...(light
          ? {}
          : s.newVideoBlobName
            ? { videoUrl: s.newVideoBlobName }
            : s.videoRemoved
              ? { videoUrl: null }
              : {}),
      }));
    const base: CreateTemplatePayload = {
      title: title.trim(),
      description: description.trim(),
      category: light ? 'general' : isCustomCat ? categoryCustom.trim() : category,
      equipment: light ? null : isCustomEquip ? EQUIPMENT_CUSTOM_SENTINEL : equipment,
      equipmentCustom: !light && isCustomEquip ? equipmentCustom.trim() : null,
      taskType: light ? 'other' : taskType,
      taskTypeCustom: !light && isCustomType ? taskTypeCustom.trim() : null,
      freqN: effFreqN,
      freqUnit: effFreqUnit,
      steps: stepPayload,
      priority,
      // Never resend `videoUrl` state as-is — when editing it starts out as
      // an already-resolved, time-limited SAS URL (not the bare blob name
      // the DB stores), and saving that back would overwrite the correct
      // value with a link that later expires. Send the new blob name on a
      // fresh upload, an explicit null when the admin clicked Remove, or
      // omit entirely when truly untouched so the backend keeps what it has
      // (model_fields_set — see work_item_service.py's update_template).
      ...(!light && newVideoBlobName
        ? { videoUrl: newVideoBlobName }
        : !light && videoRemoved
          ? { videoUrl: null }
          : {}),
      defaultLane: !light && defaultLane !== '' ? parseInt(defaultLane, 10) : null,
      ...(workCategory ? { workCategory } : {}),
      // The due rule only exists for General / Memberships & Sales; Machines & Lanes is always a fixed day.
      dueStyle: light && canAnyDay(effFreqN, effFreqUnit) ? dueStyle : 'fixed',
      // Weekday / day of month / one-time date only exist for General / Memberships & Sales and only
      // for the frequencies they fit (null clears a value that no longer fits).
      weekday: light && canAnyDay(effFreqN, effFreqUnit) ? weekday : null,
      // Monthly and longer tasks start the day a centre schedules them, so no day is stored (null clears old ones).
      dayOfMonth: null,
      onceDate: light && effFreqUnit === 'once' && onceDate ? onceDate : null,
      // Inside a centre the server forces centres=[this centre]; sending the code is what puts it in that mode.
      ...(centreOnly
        ? { facilityCode: lockedCentre }
        : { centres: centresMode === 'all' ? ('all' as const) : pickedCentres }),
    };
    try {
      if (editing && template) {
        const payload: UpdateTemplatePayload = { ...base, id: template.id, status };
        await dispatch(updateTemplate(payload)).unwrap();
        toast.success('Task updated');
      } else {
        await dispatch(createTemplate(base)).unwrap();
        toast.success('Task created');
      }
      onSaved();
    } catch (e) {
      toast.error(typeof e === 'string' ? e : 'Could not save the task');
    } finally {
      setSaving(false);
    }
  };

  const errRing = (msg: string) => (tried && msg ? ' border-red-400 ring-1 ring-red-300' : '');

  return (
    <div
      aria-modal="true"
      className="fixed inset-0 z-[640] flex items-center justify-center bg-black/40 p-4"
      role="dialog"
    >
      <div className="flex max-h-[90vh] w-full max-w-[600px] flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-gray-100 px-6 py-4">
          <div>
            <h2 className="text-[16px] font-bold text-[#21295A]">{editing ? 'Edit Task' : 'Add Task'}</h2>
            <p className="mt-0.5 text-[12px] text-gray-400">{editing ? 'Update this task' : 'Define a new task'}</p>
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
            <FieldLabel required>Category</FieldLabel>
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
              {CATEGORY_ORDER.map(c => {
                const active = workCategory === c;
                return (
                  <button
                    key={c}
                    className={`rounded-xl border-2 p-4 text-left transition ${
                      active ? 'border-[#21295A] bg-[#f6f7fb]' : 'border-gray-200 bg-white hover:border-gray-300'
                    } ${editing && !active ? 'cursor-not-allowed opacity-40' : ''}`}
                    disabled={editing}
                    type="button"
                    onClick={() => setWorkCategory(c)}
                  >
                    <span className="flex items-center gap-2">
                      <span className={`h-3 w-3 rounded-full ${WORK_CATEGORIES[c].dot}`} />
                      <span className="text-[14px] font-bold text-[#21295A]">{WORK_CATEGORIES[c].pickerTitle}</span>
                    </span>
                    <span className="mt-1.5 block text-[12px] text-gray-500">{WORK_CATEGORIES[c].desc}</span>
                  </button>
                );
              })}
            </div>
            {editing && (
              <p className="mt-1 text-[11px] text-gray-400">
                The category can&apos;t be changed after a task is created.
              </p>
            )}
          </div>
          {!workCategory && (
            <div className="rounded-xl border-2 border-dashed border-gray-200 px-4 py-8 text-center text-[13px] text-gray-500">
              Pick a category to see the rest of the form.
            </div>
          )}
          {workCategory && (
            <>
              <div>
                <FieldLabel required>Task Title</FieldLabel>
                <input
                  className={`${inputCls}${errRing(errors.title)}`}
                  placeholder="e.g. Solenoid Spring Inspection"
                  value={title}
                  onChange={e => setTitle(e.target.value)}
                />
                {tried && errors.title && <p className="mt-1 text-[11px] text-red-500">{errors.title}</p>}
              </div>

              <div>
                {light ? <FieldLabel required>Description</FieldLabel> : <span className={labelCls}>Description</span>}
                <textarea
                  className={`${inputCls}${light ? errRing(errors.description) : ''}`}
                  placeholder="What needs to be checked or done…"
                  rows={3}
                  value={description}
                  onChange={e => setDescription(e.target.value)}
                />
                {light && tried && errors.description && (
                  <p className="mt-1 text-[11px] text-red-500">{errors.description}</p>
                )}
              </div>

              {!light && (
                <>
                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <span className={labelCls}>Category</span>
                      <select className={inputCls} value={category} onChange={e => setCategory(e.target.value)}>
                        {CATEGORY_OPTIONS.map(c => (
                          <option key={c.value} value={c.value}>
                            {c.label}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <span className={labelCls}>Type</span>
                      <select
                        className={inputCls}
                        value={taskType}
                        onChange={e => setTaskType(e.target.value as TaskType)}
                      >
                        {TASK_TYPES.map(t => (
                          <option key={t.value} value={t.value}>
                            {t.icon} {t.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  {isCustomCat && (
                    <div>
                      <FieldLabel required>Custom Category</FieldLabel>
                      <input
                        className={`${inputCls}${errRing(errors.categoryCustom)}`}
                        placeholder="Enter category name"
                        value={categoryCustom}
                        onChange={e => setCategoryCustom(e.target.value)}
                      />
                      {tried && errors.categoryCustom && (
                        <p className="mt-1 text-[11px] text-red-500">{errors.categoryCustom}</p>
                      )}
                    </div>
                  )}

                  {isCustomType && (
                    <div>
                      <FieldLabel required>Custom Type</FieldLabel>
                      <input
                        className={`${inputCls}${errRing(errors.taskTypeCustom)}`}
                        placeholder="Enter type name"
                        value={taskTypeCustom}
                        onChange={e => setTaskTypeCustom(e.target.value)}
                      />
                      {tried && errors.taskTypeCustom && (
                        <p className="mt-1 text-[11px] text-red-500">{errors.taskTypeCustom}</p>
                      )}
                    </div>
                  )}

                  <div className="grid grid-cols-2 gap-4">
                    <div>
                      <span className={labelCls}>Machine / Equipment</span>
                      <select className={inputCls} value={equipment} onChange={e => setEquipment(e.target.value)}>
                        {EQUIPMENT_OPTIONS.map(opt => (
                          <option key={opt} value={opt}>
                            {opt}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <span className={labelCls}>Priority</span>
                      <select
                        className={inputCls}
                        value={priority}
                        onChange={e => setPriority(e.target.value as TemplatePriority)}
                      >
                        {PRIORITIES.map(p => (
                          <option key={p.value} value={p.value}>
                            {p.label}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>

                  <div>
                    <span className={labelCls}>
                      Default Lane <span className="font-normal normal-case text-gray-400">(optional)</span>
                    </span>
                    <select className={inputCls} value={defaultLane} onChange={e => setDefaultLane(e.target.value)}>
                      <option value="">No default (choose the lane when scheduling)</option>
                      <option value="0">All Lanes (Facility-wide)</option>
                      {ALL_LANES.map(n => (
                        <option key={n} value={n}>
                          Lane {n}
                        </option>
                      ))}
                    </select>
                    <p className="mt-1 text-[11px] text-gray-400">
                      Just a suggestion — pre-fills the Lane field when this task is scheduled. It can always be changed
                      there, and the task stays schedulable on any lane.
                    </p>
                  </div>

                  {isCustomEquip && (
                    <div>
                      <FieldLabel required>Custom Equipment</FieldLabel>
                      <input
                        className={`${inputCls}${errRing(errors.equipmentCustom)}`}
                        placeholder="Enter equipment name"
                        value={equipmentCustom}
                        onChange={e => setEquipmentCustom(e.target.value)}
                      />
                      {tried && errors.equipmentCustom && (
                        <p className="mt-1 text-[11px] text-red-500">{errors.equipmentCustom}</p>
                      )}
                    </div>
                  )}
                </>
              )}

              {light ? (
                <div className="grid grid-cols-2 gap-4">
                  <div>
                    <span className={labelCls}>Priority</span>
                    <select
                      className={inputCls}
                      value={priority}
                      onChange={e => setPriority(e.target.value as TemplatePriority)}
                    >
                      {PRIORITIES.map(p => (
                        <option key={p.value} value={p.value}>
                          {p.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <span className={labelCls}>Frequency</span>
                    <select className={inputCls} value={lightFreq} onChange={e => setLightFreq(e.target.value)}>
                      {LIGHT_FREQS.map(f => (
                        <option key={f.key} value={f.key}>
                          {f.label}
                        </option>
                      ))}
                    </select>
                  </div>
                  {lightFreq === 'once' && (
                    <p className="col-span-2 -mt-2 text-[11px] text-gray-400">
                      Happens once. It stays open until someone completes it.
                    </p>
                  )}
                </div>
              ) : (
                <div>
                  <span className={labelCls}>Frequency</span>
                  <div className="flex items-center gap-2">
                    <span className="text-[13px] text-gray-500">Every</span>
                    <input
                      className={`${freqCtrlCls} w-20`}
                      max={99}
                      min={1}
                      type="number"
                      value={freqN}
                      onBlur={() => setFreqN(String(freqNValue))}
                      onChange={e => setFreqN(e.target.value.replace(/[^0-9]/g, ''))}
                    />
                    <select
                      className={`${freqCtrlCls} min-w-0 flex-1`}
                      value={freqUnit}
                      onChange={e => setFreqUnit(e.target.value as FreqUnit)}
                    >
                      {FREQ_UNITS.map(u => (
                        <option key={u.value} value={u.value}>
                          {u.label}
                        </option>
                      ))}
                    </select>
                    <span className="whitespace-nowrap rounded-full bg-[#ecedf4] px-3 py-1 text-[11px] font-semibold text-[#21295A]">
                      {freqLabel(freqNValue, freqUnit)}
                    </span>
                  </div>
                  <p className="mt-1 text-[11px] text-gray-400">
                    Every 1 Week = Weekly · 2 Weeks = Every 2 Weeks · 3 Months = Quarterly · 6 Months = Half-Yearly
                  </p>
                </div>
              )}

              {light && (lightFreq === 'weekly' || lightFreq === 'biweekly') && (
                <div>
                  <span className={labelCls}>Day of the week (optional)</span>
                  <div className="flex flex-wrap gap-1.5">
                    {WEEKDAY_LABELS.map((w, i) => (
                      <button
                        key={w}
                        className={`rounded-lg border px-3 py-1.5 text-[12px] font-semibold transition ${
                          weekday === i
                            ? 'border-[#21295A] bg-[#21295A] text-white'
                            : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
                        }`}
                        type="button"
                        onClick={() => setWeekday(weekday === i ? null : i)}
                      >
                        {w}
                      </button>
                    ))}
                  </div>
                  <p className="mt-1 text-[11px] text-gray-400">
                    {weekday !== null
                      ? `Centres start on the next ${WEEKDAY_LABELS[weekday]} (today, if it is ${WEEKDAY_LABELS[weekday]}) when they schedule it${
                          lightFreq === 'biweekly' ? ', then every 2 weeks from their own start.' : '.'
                        }`
                      : 'No fixed day — each centre picks its own start date. Click a day again to unselect it.'}
                  </p>
                </div>
              )}

              {light && lightFreq === 'once' && (
                <div>
                  <span className={labelCls}>Date (optional)</span>
                  <input
                    className={inputCls}
                    type="date"
                    value={onceDate}
                    onChange={e => setOnceDate(e.target.value)}
                  />
                  <p className="mt-1 text-[11px] text-gray-400">
                    Leave empty to let each centre pick. If the date has passed when a centre schedules it, it shows as
                    overdue.
                  </p>
                </div>
              )}

              {light &&
                canAnyDay(
                  light ? (LIGHT_FREQS.find(f => f.key === lightFreq)?.freqN ?? 1) : freqNValue,
                  light ? (LIGHT_FREQS.find(f => f.key === lightFreq)?.freqUnit ?? 'week') : freqUnit
                ) && (
                  <div>
                    <span className={labelCls}>Due rule</span>
                    <div className="space-y-1.5">
                      {(
                        [
                          { v: 'fixed', t: 'Fixed day', d: 'Due on the day it is scheduled for.' },
                          {
                            v: 'anyday',
                            t: 'Any day in the window',
                            d: 'Can be done on any day from the start day for 7 days (14 for every 2 weeks), then it is overdue.',
                          },
                        ] as { v: DueStyle; t: string; d: string }[]
                      ).map(o => (
                        <label
                          key={o.v}
                          className={`flex cursor-pointer items-start gap-2 rounded-lg border px-3 py-2 ${
                            dueStyle === o.v ? 'border-[#21295A] bg-[#ecedf4]' : 'border-gray-200 bg-white'
                          }`}
                        >
                          <input
                            aria-label={o.t}
                            checked={dueStyle === o.v}
                            className="mt-1"
                            name="dueStyle"
                            type="radio"
                            onChange={() => setDueStyle(o.v)}
                          />
                          <span>
                            <span className="block text-[12.5px] font-semibold text-[#21295A]">{o.t}</span>
                            <span className="block text-[11px] text-gray-500">{o.d}</span>
                          </span>
                        </label>
                      ))}
                    </div>
                  </div>
                )}

              {light && (
                <div>
                  <div className="mb-1.5">
                    <span className="text-[13px] font-bold text-[#21295A]">Checklist</span>{' '}
                    <span className="text-[11px] text-gray-400">(optional — a guide only, nothing gets ticked)</span>
                  </div>
                  {stepRows.length === 0 ? (
                    <p className="rounded-lg border border-dashed border-gray-200 px-3 py-4 text-center text-[12px] text-gray-400">
                      No checklist items yet — add a short guide for staff.
                    </p>
                  ) : (
                    <div className="space-y-3">
                      {stepRows.map((c, i) => {
                        const preview = c.previewUrl || (!c.imageRemoved ? c.keepImageUrl : null);
                        return (
                          <div key={i} className="rounded-xl border border-gray-100 bg-gray-50 p-3">
                            <div className="mb-2 flex items-center justify-between">
                              <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#21295A] text-[11px] font-bold text-white">
                                {i + 1}
                              </span>
                              <button
                                className="text-[11px] font-semibold text-red-400 hover:text-red-600"
                                type="button"
                                onClick={() => removeStep(i)}
                              >
                                Remove
                              </button>
                            </div>
                            <span className={labelCls}>Item Title</span>
                            <input
                              className={inputCls}
                              placeholder="Checklist item"
                              value={c.title}
                              onChange={e => patchStep(i, { title: e.target.value })}
                            />
                            <span className={`${labelCls} mt-2`}>
                              Image <span className="font-normal normal-case text-gray-400">(optional)</span>
                            </span>
                            {preview ? (
                              <div className="flex items-center gap-3">
                                <img
                                  alt={`Checklist item ${i + 1}`}
                                  className="h-16 w-16 rounded-lg border border-gray-200 object-cover"
                                  src={preview}
                                />
                                <label className="cursor-pointer text-[11.5px] font-semibold text-indigo-600 hover:text-indigo-700">
                                  {c.uploading ? 'Uploading…' : 'Replace'}
                                  <input
                                    accept="image/*"
                                    className="hidden"
                                    disabled={c.uploading}
                                    type="file"
                                    onChange={e => uploadStepImage(i, e.target.files?.[0] ?? null)}
                                  />
                                </label>
                                <button
                                  className="text-[11.5px] font-semibold text-red-400 hover:text-red-600"
                                  disabled={c.uploading}
                                  type="button"
                                  onClick={() => removeStepImage(i)}
                                >
                                  Remove
                                </button>
                              </div>
                            ) : (
                              <label className="flex cursor-pointer items-center justify-center rounded-lg border border-dashed border-gray-300 bg-white px-3 py-2.5 text-[12px] font-semibold text-gray-500 hover:border-indigo-300 hover:text-indigo-600">
                                {c.uploading ? 'Uploading…' : 'Upload Image'}
                                <input
                                  accept="image/*"
                                  className="hidden"
                                  disabled={c.uploading}
                                  type="file"
                                  onChange={e => uploadStepImage(i, e.target.files?.[0] ?? null)}
                                />
                              </label>
                            )}
                          </div>
                        );
                      })}
                    </div>
                  )}
                  <button
                    className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-indigo-200 bg-indigo-50 px-2.5 py-2 text-[12px] font-semibold text-indigo-600 transition hover:bg-indigo-100"
                    type="button"
                    onClick={addStep}
                  >
                    Add Item
                  </button>
                </div>
              )}

              {!light && (
                <>
                  <div>
                    <div className="mb-1.5">
                      <span className="text-[13px] font-bold text-[#21295A]">Steps</span>
                    </div>
                    {stepRows.length === 0 ? (
                      <p className="rounded-lg border border-dashed border-gray-200 px-3 py-4 text-center text-[12px] text-gray-400">
                        No steps yet — add a step-by-step guide for staff.
                      </p>
                    ) : (
                      <div className="space-y-3">
                        {stepRows.map((s, i) => {
                          const preview = s.previewUrl || (!s.imageRemoved ? s.keepImageUrl : null);
                          const hasVideo = Boolean(s.newVideoBlobName || (s.keepVideoUrl && !s.videoRemoved));
                          return (
                            <div key={i} className="rounded-xl border border-gray-100 bg-gray-50 p-3">
                              <div className="mb-2 flex items-center justify-between">
                                <span className="flex h-6 w-6 items-center justify-center rounded-full bg-[#21295A] text-[11px] font-bold text-white">
                                  {i + 1}
                                </span>
                                <button
                                  className="text-[11px] font-semibold text-red-400 hover:text-red-600"
                                  type="button"
                                  onClick={() => removeStep(i)}
                                >
                                  Remove
                                </button>
                              </div>
                              <span className={labelCls}>Step Title</span>
                              <input
                                className={inputCls}
                                placeholder="Step description"
                                value={s.title}
                                onChange={e => patchStep(i, { title: e.target.value })}
                              />
                              <span className={`${labelCls} mt-2`}>
                                Image <span className="font-normal normal-case text-gray-400">(optional)</span>
                              </span>
                              {preview ? (
                                <div className="flex items-center gap-3">
                                  <img
                                    alt={`Step ${i + 1}`}
                                    className="h-16 w-16 rounded-lg border border-gray-200 object-cover"
                                    src={preview}
                                  />
                                  <label className="cursor-pointer text-[11.5px] font-semibold text-indigo-600 hover:text-indigo-700">
                                    {s.uploading ? 'Uploading…' : 'Replace'}
                                    <input
                                      accept="image/*"
                                      className="hidden"
                                      disabled={s.uploading}
                                      type="file"
                                      onChange={e => uploadStepImage(i, e.target.files?.[0] ?? null)}
                                    />
                                  </label>
                                  <button
                                    className="text-[11.5px] font-semibold text-red-400 hover:text-red-600"
                                    disabled={s.uploading}
                                    type="button"
                                    onClick={() => removeStepImage(i)}
                                  >
                                    Remove
                                  </button>
                                </div>
                              ) : (
                                <label className="flex cursor-pointer items-center justify-center rounded-lg border border-dashed border-gray-300 bg-white px-3 py-2.5 text-[12px] font-semibold text-gray-500 hover:border-indigo-300 hover:text-indigo-600">
                                  {s.uploading ? 'Uploading…' : 'Upload Image'}
                                  <input
                                    accept="image/*"
                                    className="hidden"
                                    disabled={s.uploading}
                                    type="file"
                                    onChange={e => uploadStepImage(i, e.target.files?.[0] ?? null)}
                                  />
                                </label>
                              )}
                              <span className={`${labelCls} mt-2`}>
                                Video <span className="font-normal normal-case text-gray-400">(optional)</span>
                              </span>
                              {hasVideo ? (
                                <div className="flex items-center gap-3">
                                  <span className="flex items-center gap-1.5 text-[11.5px] text-gray-500">
                                    🎬 {s.videoName || 'Video attached'}
                                  </span>
                                  <label className="cursor-pointer text-[11.5px] font-semibold text-indigo-600 hover:text-indigo-700">
                                    {s.uploadingVideo ? 'Uploading…' : 'Replace'}
                                    <input
                                      accept="video/*"
                                      className="hidden"
                                      disabled={s.uploadingVideo}
                                      type="file"
                                      onChange={e => uploadStepVideo(i, e.target.files?.[0] ?? null)}
                                    />
                                  </label>
                                  <button
                                    className="text-[11.5px] font-semibold text-red-400 hover:text-red-600"
                                    disabled={s.uploadingVideo}
                                    type="button"
                                    onClick={() => removeStepVideo(i)}
                                  >
                                    Remove
                                  </button>
                                </div>
                              ) : (
                                <label className="flex cursor-pointer items-center justify-center rounded-lg border border-dashed border-gray-300 bg-white px-3 py-2.5 text-[12px] font-semibold text-gray-500 hover:border-indigo-300 hover:text-indigo-600">
                                  🎬 {s.uploadingVideo ? 'Uploading…' : 'Upload Video'}
                                  <input
                                    accept="video/*"
                                    className="hidden"
                                    disabled={s.uploadingVideo}
                                    type="file"
                                    onChange={e => uploadStepVideo(i, e.target.files?.[0] ?? null)}
                                  />
                                </label>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                    {/* Add-step button lives below the list so new steps append downward. */}
                    <button
                      className="mt-3 flex w-full items-center justify-center gap-1.5 rounded-lg border border-dashed border-indigo-200 bg-indigo-50 px-2.5 py-2 text-[12px] font-semibold text-indigo-600 transition hover:bg-indigo-100"
                      type="button"
                      onClick={addStep}
                    >
                      Add Step
                    </button>
                  </div>

                  <div>
                    <span className={labelCls}>Task Video</span>
                    <div className="flex items-center gap-3">
                      <label className="flex cursor-pointer items-center gap-1.5 rounded-lg border border-dashed border-gray-300 bg-gray-50 px-3 py-1.5 text-[11.5px] font-semibold text-gray-500 hover:bg-gray-100">
                        🎬 {uploadingVideo ? 'Uploading…' : 'Upload video'}
                        <input
                          ref={videoInputRef}
                          accept="video/*"
                          className="hidden"
                          disabled={uploadingVideo}
                          type="file"
                          onChange={e => {
                            const file = e.target.files?.[0] ?? null;
                            // Reset immediately so re-picking the same file (e.g. after Remove) still fires onChange.
                            e.target.value = '';
                            handleVideo(file);
                          }}
                        />
                      </label>
                      {videoUrl && (
                        <span className="flex items-center gap-2 text-[11.5px] text-gray-500">
                          ✓ {videoName || 'Video attached'}
                          <button
                            className="text-red-400 hover:text-red-600"
                            type="button"
                            onClick={() => {
                              setVideoUrl(null);
                              setNewVideoBlobName(null);
                              setVideoRemoved(true);
                              setVideoName('');
                              if (videoInputRef.current) videoInputRef.current.value = '';
                            }}
                          >
                            Remove
                          </button>
                        </span>
                      )}
                    </div>
                  </div>
                </>
              )}

              <div>
                <span className={labelCls}>Available at</span>
                {centreOnly ? (
                  <p className="rounded-lg bg-gray-50 px-3 py-2 text-[12.5px] text-gray-600">
                    For this centre only:{' '}
                    <span className="font-semibold text-[#21295A]">{centreName || lockedCentre}</span>
                  </p>
                ) : (
                  <>
                    <div className="flex gap-2">
                      {(
                        [
                          { v: 'all', t: 'All centres' },
                          { v: 'choose', t: 'Choose centres' },
                        ] as { v: 'all' | 'choose'; t: string }[]
                      ).map(o => (
                        <button
                          key={o.v}
                          className={`flex-1 rounded-lg border px-3 py-2 text-[12.5px] font-semibold transition ${
                            centresMode === o.v
                              ? 'border-[#21295A] bg-[#ecedf4] text-[#21295A]'
                              : 'border-gray-200 bg-white text-gray-500 hover:bg-gray-50'
                          }`}
                          type="button"
                          onClick={() => setCentresMode(o.v)}
                        >
                          {o.t}
                        </button>
                      ))}
                    </div>
                    {centresMode === 'all' ? (
                      <p className="mt-1 text-[11px] text-gray-400">Includes centres opened in the future.</p>
                    ) : (
                      <div className="mt-2 max-h-40 space-y-1 overflow-y-auto rounded-lg border border-gray-200 p-2">
                        {centreOptions.length === 0 && (
                          <p className="px-1 text-[11.5px] text-gray-400">Loading centres…</p>
                        )}
                        {centreOptions.map(c => (
                          <label
                            key={c.code}
                            className="flex cursor-pointer items-center gap-2 px-1 py-0.5 text-[12.5px] text-gray-700"
                          >
                            <input
                              checked={pickedCentres.includes(c.code)}
                              type="checkbox"
                              onChange={() =>
                                setPickedCentres(p =>
                                  p.includes(c.code) ? p.filter(x => x !== c.code) : [...p, c.code]
                                )
                              }
                            />
                            {c.name} <span className="text-gray-400">({c.code})</span>
                          </label>
                        ))}
                      </div>
                    )}
                    {tried && errors.centres && <p className="mt-1 text-[11px] text-red-500">{errors.centres}</p>}
                  </>
                )}
              </div>

              {editing && (
                <div>
                  <span className={labelCls}>Status</span>
                  <select
                    className={inputCls}
                    value={status}
                    onChange={e => setStatus(e.target.value as 'active' | 'archived')}
                  >
                    <option value="active">Active — available at its centres</option>
                    <option value="archived">Archived — hidden from centres</option>
                  </select>
                </div>
              )}
            </>
          )}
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
            className="rounded-lg bg-[#21295A] px-5 py-2 text-[12px] font-semibold text-white shadow-sm transition hover:bg-[#2d3570] disabled:opacity-50"
            disabled={saving || anyUploading || !workCategory}
            type="button"
            onClick={handleSave}
          >
            {saving ? 'Saving…' : editing ? 'Save Task' : 'Create Task'}
          </button>
        </div>
      </div>
    </div>
  );
};

export default TemplateModal;
