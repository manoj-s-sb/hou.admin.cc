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
  | 'bookingsTrend'
  | 'laneUtilisation'
  | 'rangeAlerts';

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
  | { start: string; state: 'none' }
  | { start: string; state: 'free' }
  | { start: string; state: 'blocked'; reason: string | null }
  | {
      start: string;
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
  /** One column per real slot, as HH:MM start times (slots are 45 min, so they don't line up with hours). */
  slots: string[];
  lanes: GridLane[];
  /** Start of the slot running now in the centre's zone — only on today. */
  nowSlot: string | null;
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
  /** total / done = tasks due in the view; overdue = older tasks still open (not part of total / done). */
  categories: { key: TaskCategoryKey; total: number; done: number; overdue: number }[];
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
  /** Last day of the chosen range; null in the single-day view. */
  rangeEnd?: string | null;
  /** Range view only (needs ticket access): raised in the period / still open, and average hours to fix. */
  ticketsRaised?: number;
  ticketsOpen?: number;
  avgFixHours?: number | null;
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
  /** Every slot of the lane was blocked that day. */
  offline?: boolean;
}

export interface LaneUtilisationSection {
  days: string[];
  lanes: { laneNo: number; avgPct: number | null; cells: UtilisationCell[] }[];
  today: string;
}

export interface RangeAlertTile {
  kind: 'ticket' | 'tailgate' | 'payments';
  /** Raised in the period; null for payments (no payment history is kept — it is "failing right now"). */
  raised: number | null;
  open: number;
  /** Tickets only: still open but raised before the period. */
  olderOpen?: number;
}

export interface RangeAlertTicket {
  id: string;
  ticketNo?: string | null;
  title: string;
  priority: string | null;
  status: string;
  resolved: boolean;
  laneNo: number | null;
  overdue: boolean;
  severity: 'high' | 'medium';
  createdAt: string | null;
  closedAt: string | null;
}

export interface RangeAlertsSection {
  from: string;
  to: string;
  tiles: RangeAlertTile[];
  items: RangeAlertTicket[];
  /** Tickets raised in the period that are not in `items`. */
  more: number;
  unavailable: string[];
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
  bookingsTrend: SectionResult<BookingsTrendSection>;
  laneUtilisation: SectionResult<LaneUtilisationSection>;
  rangeAlerts: SectionResult<RangeAlertsSection>;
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
