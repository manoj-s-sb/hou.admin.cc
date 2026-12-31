/**
 * Maintenance & Tasks — TypeScript models mirroring the backend contract
 * (POST /admin/maintenance, action-dispatched). Global `task_template` documents
 * live under facilityCode "GLOBAL"; per-centre `task_schedule` documents carry the
 * facility code and embed a `template` snapshot on read. Attachments/videoUrl are
 * returned as temporary SAS URLs on read.
 */

export type TaskType = 'mech' | 'elec' | 'other';
export type FreqUnit = 'once' | 'day' | 'week' | 'month' | 'year';
/** The three task categories. A missing value on old data means machines_lanes. */
export type WorkCategory = 'machines_lanes' | 'general' | 'membership_sales';
/** 'fixed' = a set day; 'anyday' = a window (7 / 14 days) — weekly types only. */
export type DueStyle = 'fixed' | 'anyday';
export type TemplatePriority = 'low' | 'medium' | 'high';
export type TemplateStatus = 'active' | 'archived';
export type ScheduleStatus = 'pending' | 'done' | 'overdue' | 'cleared';
export type CompletionTiming = 'early' | 'ontime' | 'late';
export type ScheduleView = 'today' | 'week' | 'overdue';

export interface TemplateStep {
  stepId: string;
  order: number;
  title: string;
  imageUrl: string | null;
  videoUrl: string | null;
}

export interface TaskTemplate {
  id: string;
  facilityCode: string; // "GLOBAL"
  type: 'task_template';
  title: string;
  description: string;
  category: string;
  equipment: string | null;
  equipmentCustom: string | null;
  taskType: TaskType;
  taskTypeCustom: string | null;
  freqN: number;
  freqUnit: FreqUnit;
  steps: TemplateStep[];
  priority: TemplatePriority;
  status: TemplateStatus;
  videoUrl: string | null;
  // Optional per-task convenience: pre-fills ScheduleModal's Lane dropdown
  // when this task is scheduled -- a suggestion only, never enforced. The
  // task stays schedulable on any lane (or facility-wide) regardless.
  defaultLane: number | null;
  // Category / reach / due rule. All optional: old tasks have none of them
  // (= Machines & Lanes, all centres, fixed day).
  workCategory?: WorkCategory;
  centres?: 'all' | string[];
  createdFacility?: string | null;
  dueStyle?: DueStyle;
  /** General / Sales only: 0 = Monday … 6 = Sunday (weekly / every 2 weeks). */
  weekday?: number | null;
  /** General / Sales only: default day of the month (monthly and longer). */
  dayOfMonth?: number | null;
  /** General / Sales only: the date of a one-time task. */
  onceDate?: string | null;
  createdAt: string;
  createdBy: string;
  createdByName: string;
  updatedAt: string;
  updatedBy: string;
  updatedByName: string;
}

/** Template snapshot embedded in a schedule read response. */
export interface TemplateEnrich {
  id: string;
  title: string;
  description: string;
  category: string;
  equipment: string | null;
  equipmentCustom: string | null;
  taskType: TaskType;
  taskTypeCustom: string | null;
  freqN: number;
  freqUnit: FreqUnit;
  steps: TemplateStep[];
  priority: TemplatePriority;
  status: TemplateStatus;
  videoUrl: string | null;
  defaultLane: number | null;
  workCategory?: WorkCategory;
  centres?: 'all' | string[];
  createdFacility?: string | null;
  dueStyle?: DueStyle;
  weekday?: number | null;
  dayOfMonth?: number | null;
  onceDate?: string | null;
}

export interface ScheduleAttachment {
  blobName: string; // SAS URL on read; raw blobName on write
  addedAt: string;
  addedBy: string;
  addedByName: string;
}

/** A standalone note added via "Save comment" — appended, never overwritten,
 * so a second comment doesn't erase the first. Separate from `actionTaken`,
 * the single completion note Mark Done/Undo write. */
export interface ScheduleComment {
  text: string;
  addedAt: string;
  addedBy: string;
  addedByName: string;
}

export interface TaskSchedule {
  id: string;
  facilityCode: string;
  type: 'task_schedule';
  templateId: string;
  laneNo: number | null;
  status: ScheduleStatus; // backend-derived (pending | done | overdue)
  scheduledDate: string;
  // End of the "any day" window (weekly / every-2-weeks only); absent = due on scheduledDate.
  dueEnd?: string | null;
  nextDueDate: string | null;
  lastCompletedAt: string | null;
  completedBy?: { id: string; name: string } | null;
  completedByName?: string | null;
  completionTiming?: CompletionTiming | null;
  clearedBy?: string | null;
  clearedAt?: string | null;
  clearedByScheduleId?: string | null;
  undoneByName?: string | null;
  undoneAt?: string | null;
  seriesEnded?: boolean;
  actionTaken: string | null;
  attachments: ScheduleAttachment[];
  // Absent on a schedule created before this field existed — always treat
  // as `schedule.comments ?? []`, never assume it's present.
  comments?: ScheduleComment[];
  // Present only on a schedule created by the up-front 1-year generation
  // (MT-2) — absent on a legacy one-at-a-time schedule.
  seriesId?: string | null;
  createdAt: string;
  createdBy: string;
  createdByName: string;
  updatedAt: string;
  updatedBy: string;
  updatedByName: string;
  template: TemplateEnrich;
}

/* ── Request payloads ── */

/** A step on write: title, plus an optional image/video blobName (from
 * upload_url). Omit `imageUrl`/`videoUrl` to keep an existing step's
 * image/video on update (merged by order). */
export interface StepInput {
  title: string;
  imageUrl?: string | null;
  videoUrl?: string | null;
}

export interface CreateTemplatePayload {
  title: string;
  description?: string;
  category: string;
  equipment?: string | null;
  equipmentCustom?: string | null;
  taskType: TaskType;
  taskTypeCustom?: string | null;
  freqN: number;
  freqUnit: FreqUnit;
  steps?: StepInput[];
  priority: TemplatePriority;
  videoUrl?: string | null;
  defaultLane?: number | null;
  workCategory?: WorkCategory;
  centres?: 'all' | string[];
  dueStyle?: DueStyle;
  weekday?: number | null;
  dayOfMonth?: number | null;
  onceDate?: string | null;
  /** Centre context — makes the task centre-only (the server forces centres=[code]). */
  facilityCode?: string;
}

export interface UpdateTemplatePayload extends Partial<CreateTemplatePayload> {
  id: string;
  status?: TemplateStatus;
}

export interface ListTemplatesPayload {
  status?: TemplateStatus;
  freqUnit?: FreqUnit;
  workCategory?: WorkCategory;
  /** Centre context — only tasks visible to this centre are returned. */
  facilityCode?: string;
}

export interface ScheduleTaskPayload {
  templateId: string;
  facilityCode: string;
  laneNo?: number | null;
  /** Omitted for General / Sales tasks that start on their own (daily, weekly with a weekday, one-time with a date). */
  scheduledDate?: string; // YYYY-MM-DD
}

export interface ListSchedulesPayload {
  facilityCode: string;
  status?: ScheduleStatus;
  view?: ScheduleView;
}

export interface CompleteTaskPayload {
  id: string;
  facilityCode: string;
  actionTaken?: string;
  attachments?: string[];
}

export interface FlagIssuePayload {
  scheduleId: string;
  facilityCode: string;
  title: string;
  notes?: string;
  priority: TemplatePriority;
  laneNo?: number[] | null;
  attachments?: string[];
}

export interface UnscheduleTaskPayload {
  id: string;
  facilityCode: string;
}

/** Non-destructive reschedule — moves an existing schedule's next date only
 * (no lane change support; see action `reschedule_next`). Use the
 * unschedule+scheduleTask combo instead when the lane itself is changing. */
export interface RescheduleNextTaskPayload {
  id: string;
  facilityCode: string;
  nextDueDate: string; // YYYY-MM-DD
}

export interface EndSeriesPayload {
  id: string;
  facilityCode: string;
}

export interface UndoCompleteTaskPayload {
  id: string;
  facilityCode: string;
}

export interface AddCommentPayload {
  id: string;
  facilityCode: string;
  comment: string;
}

/* ── Response shapes ── */

export interface ListTemplatesResponse {
  items: TaskTemplate[];
  total: number;
}

export interface ListSchedulesResponse {
  items: TaskSchedule[];
  total: number;
  facilityCode: string;
}

export interface FlagIssueResponse {
  ticket: { id: string; ticketNo?: string } & Record<string, unknown>;
  scheduleId: string;
}

/* ── Redux slice state ── */

export interface MaintenanceState {
  templates: TaskTemplate[];
  templatesLoading: boolean;
  schedules: TaskSchedule[];
  schedulesLoading: boolean;
  saving: boolean;
  error: string | null;
}

export const initialMaintenanceState: MaintenanceState = {
  templates: [],
  templatesLoading: false,
  schedules: [],
  schedulesLoading: false,
  saving: false,
  error: null,
};
