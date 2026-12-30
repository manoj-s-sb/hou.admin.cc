// Centre Overview — contracts for POST /admin/centre-overview.
// The backend returns ONE independent section per card; each is ok | error | forbidden.

export type OverviewSectionName =
  | 'members'
  | 'payments'
  | 'laneSlots'
  | 'bookings'
  | 'bookingList'
  | 'laneGrid'
  | 'alerts'
  | 'maintenance'
  | 'rangeKpis'
  | 'bookingsTrend'
  | 'laneUtilisation';

export type SectionResult<T> =
  | { status: 'ok'; data: T }
  | { status: 'error'; message: string }
  | { status: 'forbidden' };

export type SlotDayState = 'ok' | 'closed' | 'no_slots';

export interface MembersSection {
  active: number;
  onHold: number;
  pending: number;
  paymentFailed: number;
  total: number;
  /** Active members per plan code (lower-case). */
  byPlan: Record<string, number>;
  joined: number;
  cancelled: number;
}

export interface PaymentsSection {
  paymentFailed: number;
  onHold: number;
  dueOnDate: number;
}

export interface LaneSlotsSection {
  state: SlotDayState;
  /** Bookable lane slots (blocked ones excluded). */
  total: number;
  booked: number;
  free: number;
  blocked: number;
  bookedPct: number | null;
  lanes: number;
  lanesWithBlocked: number;
}

export interface BookingsSection {
  laneSlotsBooked: number;
  guests: number;
  coach: number;
  /** null = the user cannot read that module. */
  tours: number | null;
  inductions: number | null;
  gym: number;
  podcast: number;
  meeting: number;
  lanes: number;
  lanesWithBlocked: number;
  noShow: number;
  noShowPct: number | null;
  utilisationPct: number | null;
}

export type BookingEventType =
  | 'booking'
  | 'coach_booking'
  | 'tour'
  | 'induction'
  | 'gym_booking'
  | 'podcast_booking'
  | 'meeting_booking';

export type BookingItemStatus = 'upcoming' | 'past' | 'noshow';

export interface BookingListItem {
  id: string;
  type: BookingEventType;
  code?: string | null;
  startTime: string | null;
  endTime: string | null;
  name: string;
  plan: string | null;
  userId: string | null;
  laneNo: number | null;
  guests: number;
  status: BookingItemStatus;
}

export interface BookingListSection {
  items: BookingListItem[];
  total: number;
}

export type LaneHealth = 'ok' | 'partial' | 'down';

export type GridCell =
  | { hour: number; state: 'none' }
  | { hour: number; state: 'free' }
  | { hour: number; state: 'blocked'; reason: string | null }
  | {
      hour: number;
      state: 'booked';
      bookingId: string | null;
      userId: string | null;
      member: string | null;
      plan: string | null;
    };

export interface GridLane {
  laneNo: number;
  laneType: string | null;
  health: LaneHealth;
  blocked: number;
  free: number;
  cells: GridCell[];
}

export interface LaneGridSection {
  state: SlotDayState;
  hours: number[];
  lanes: GridLane[];
  /** Current hour in the centre's zone — only on today. */
  nowHour: number | null;
}

export interface TicketAlert {
  kind: 'ticket';
  severity: 'high' | 'medium';
  id: string;
  ticketNo?: string | null;
  title: string;
  priority: string | null;
  status: string;
  laneNo: number | null;
  overdue: boolean;
  createdAt?: string | null;
}

export interface SummaryAlert {
  kind: 'tailgate' | 'payments' | 'tasks';
  severity: 'high' | 'medium';
  count: number;
}

export type AlertItem = TicketAlert | SummaryAlert;

export interface AlertsSection {
  items: AlertItem[];
  total: number;
  /** Alert sources that failed to load (the rest still show). */
  unavailable: string[];
}

export type TaskCategoryKey = 'general' | 'membership_sales' | 'machines_lanes';

export interface MaintenanceSection {
  categories: { key: TaskCategoryKey; total: number; done: number }[];
  overdueCount: number;
  overdue: {
    id: string;
    title: string;
    category: TaskCategoryKey;
    laneNo: number | null;
    dueDate: string | null;
    daysOverdue: number | null;
  }[];
  /** The day overdue is measured on (the chosen date, capped at today). */
  asOf: string;
  /** null = the user cannot read tickets. */
  ticketCount: number | null;
  tickets:
    | {
        id: string;
        ticketNo?: string | null;
        title: string;
        status: string;
        priority: string | null;
        laneNo: number | null;
      }[]
    | null;
}

/** One period's headline numbers (null = the user cannot read it, or nothing to measure). */
export interface PeriodStats {
  laneSlotsBooked: number | null;
  utilisationPct: number | null;
  noShowPct: number | null;
  avgFixHours: number | null;
  ticketsClosed: number | null;
}

export interface RangeKpisSection {
  from: string;
  to: string;
  days: number;
  previousFrom: string;
  previousTo: string;
  current: PeriodStats;
  previous: PeriodStats;
}

export interface TrendDay {
  date: string;
  lane: number;
  tour: number;
  induction: number;
}

export interface BookingsTrendSection {
  days: TrendDay[];
  hasTours: boolean;
  hasInductions: boolean;
  today: string;
}

export interface UtilisationCell {
  date: string;
  booked: number;
  bookable: number;
  pct: number | null;
}

export interface LaneUtilisationSection {
  days: string[];
  lanes: { laneNo: number; avgPct: number | null; cells: UtilisationCell[] }[];
  today: string;
}

export interface OverviewSections {
  members: SectionResult<MembersSection>;
  payments: SectionResult<PaymentsSection>;
  laneSlots: SectionResult<LaneSlotsSection>;
  bookings: SectionResult<BookingsSection>;
  bookingList: SectionResult<BookingListSection>;
  laneGrid: SectionResult<LaneGridSection>;
  alerts: SectionResult<AlertsSection>;
  maintenance: SectionResult<MaintenanceSection>;
  rangeKpis: SectionResult<RangeKpisSection>;
  bookingsTrend: SectionResult<BookingsTrendSection>;
  laneUtilisation: SectionResult<LaneUtilisationSection>;
}

export interface OverviewResponse {
  facilityCode: string;
  facilityName: string;
  date: string;
  /** Range view only: last day (inclusive). */
  endDate: string | null;
  today: string;
  isToday: boolean;
  timezone: string;
  nowLocal: string;
  generatedAt: string;
  sections: Partial<OverviewSections>;
}

export interface OverviewRequest {
  facilityCode: string;
  date?: string;
  /** Range view: last day (inclusive); `date` is then the first day. */
  endDate?: string;
  sections?: OverviewSectionName[];
}

export interface OverviewState {
  /** Latest response; sections are merged in, so retrying one card keeps the rest. */
  data: OverviewResponse | null;
  /** The whole page is loading (first load, date change or Refresh). */
  isLoading: boolean;
  /** Sections currently being retried on their own. */
  retrying: OverviewSectionName[];
  /** Whole-request failure (network / 4xx) — the page shows one error + Retry. */
  error: string;
}

export const initialState: OverviewState = { data: null, isLoading: false, retrying: [], error: '' };
