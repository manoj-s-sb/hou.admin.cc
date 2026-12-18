export interface TailgateActor {
  id: string;
  name: string;
  type: string;
  /** The member's user id — this is the real "Member ID" shown in the UI (NOT `id`,
   *  which is the detection/actor id). Present on newer events; absent on older ones. */
  userId?: string;
  bookingId?: string;
  email?: string;
  doorType?: string;
  /** Prefill sources for the review form — the detection already knows the member's
   *  type ("Member"/"Non-Member") and subscription tier when it matched a valid PIN. */
  memberType?: string;
  subscription?: string;
}

export interface TailgateDoor {
  id: string;
  name: string;
}

export interface TailgateDetection {
  personCount: number;
  verdict: string;
  reason: string;
  isTailgate: boolean;
  trackIds: number[];
  processingTimems: number;
  direction: {
    entries: number;
    exits: number;
  };
}

export interface TailgateReview {
  reviewed: boolean;
  reviewedById: string;
  reviewedByName: string;
  reviewedAt: string;
  comment: string;
  memberName: string | null;
  memberType: string | null;
  memberId: string | null;
  email: string | null;
  isViolation: boolean | null;
  subscription: string | null;
  actualEventType: string | null;
}

export interface TailgateLog {
  id: string;
  eventId: string;
  timeStamp: string;
  timeStampms: number;
  eventType: string;
  actor: TailgateActor | null;
  door: TailgateDoor | null;
  detection: TailgateDetection | null;
  videoUrl: string | null;
  snapshotUrl: string | null;
  review: TailgateReview | null;
}

export interface CreateTailgateEventRequest {
  fromDate?: string;
  toDate?: string;
  eventType?: string;
  memberName?: string;
  laneDoor?: string;
  reviewStatus?: 'pending' | 'reviewed' | 'violation' | null;
  /** Exact match on the reviewed member's id — the Violations tab's per-member view. */
  memberId?: string;
  skip?: number;
  limit?: number;
  type?: 'all' | 'unidentified' | 'violation';
  // Narrows the GLOBAL Tailgate Logs page to one centre; omitted entirely = every
  // centre the viewer's scope covers (network-wide for a superadmin).
  facilityCode?: string;
}

export interface TailgateStats {
  facilityCode: string;
  todayDate: string;
  todayTotal: number;
  todayEntries: number;
  todayTailgates: number;
  totalUnidentified: number;
  totalViolations: number;
}

/** Which violations count toward the limit (the reset rule — configurable). */
export type ViolationWindowType = 'all_time' | 'calendar_month' | 'calendar_year' | 'rolling_days';

export interface TailgateSettings {
  /** null = no limit set yet. */
  maxViolations: number | null;
  window: { type: ViolationWindowType; days: number | null };
  updatedBy?: string | null;
  updatedAt?: string | null;
}

export interface MemberViolationCountsResult {
  /** memberId -> all-time total (absent = 0). */
  counts: Record<string, number>;
  /** memberId -> violations inside the configured window (what the limit is checked against). */
  currentCounts: Record<string, number>;
  settings: TailgateSettings;
  /** memberId -> the limit that applies to that member (custom if set, else the default). Absent = no limit. */
  limits: Record<string, number>;
  /** Which of the requested members have a CUSTOM limit rather than the default. */
  customLimitIds: string[];
}

export interface MemberLimitResult {
  memberId: string;
  /** The member's custom limit, or null when they use the default. */
  maxViolations: number | null;
  /** What actually applies: custom, else the default, else null. */
  effectiveLimit: number | null;
}

export interface TailgateState {
  isLoading: boolean;
  error: string | null;
  logs: TailgateLog[];
  totalEvents: number;
  totalPages: number;
  firstDateOffset: number;
  /** Violations tab: each member's true all-time total, keyed by memberId. */
  memberViolationCounts: Record<string, number>;
  stats: TailgateStats | null;
  statsLoading: boolean;
  statsError: string | null;
}

export const initialState: TailgateState = {
  isLoading: false,
  error: null,
  logs: [],
  totalEvents: 0,
  totalPages: 0,
  firstDateOffset: 0,
  memberViolationCounts: {},
  stats: null,
  statsLoading: false,
  statsError: null,
};
