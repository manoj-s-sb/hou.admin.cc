// Every request path in this app is served behind an `/api` prefix (see the
// backend's host.json routePrefix) — added once here so REACT_APP_API_BASE_URL
// (.env.development/.env.uat/.env.production) never needs to know about it.
const API_PREFIX = '/api';

const endpoints = {
  slots: {
    list: `${API_PREFIX}/admin/slots/calendar`,
    updateLaneStatus: `${API_PREFIX}/admin/slots/status/update`,
    coachSlots: `${API_PREFIX}/admin/coach/calendar`,
    // Bulk status (+ optional supportedSessionTypes) update over an arbitrary
    // admin-picked list of coach slot codes — see CoachScheduleGrid's
    // click/drag multi-select. No day-of-week/day-of-month pattern involved.
    updateCoachSlots: `${API_PREFIX}/admin/coach/status/update`,
    // Fills in missing coachslot inventory for a coach over a plain date
    // range when CenturyBackend hasn't pre-created that far out yet. Separate
    // from updateCoachSlots: this creates new disabled/unavailable slots,
    // it never sets availability itself.
    generateCoachSlots: `${API_PREFIX}/admin/coach/slots/generate`,
    // Staff Schedule's equivalents of the two above — same mechanism, same
    // coachslot-shaped documents, just over the facility's staff roster
    // instead of its coaches.
    staffSlots: `${API_PREFIX}/admin/staff/calendar`,
    generateStaffSlots: `${API_PREFIX}/admin/staff/slots/generate`,
    // Same request/response shape and service method as updateCoachSlots —
    // a separate route purely so edit access is gated by the 'staffschedule'
    // permission instead of 'coachschedule' (otherwise someone granted only
    // Staff Schedule access could view but never edit the staff calendar).
    updateStaffSlots: `${API_PREFIX}/admin/staff/slots/status/update`,
    // "Book for someone" — admin books a lane slot for a walk-in/phone caller.
    createBooking: `${API_PREFIX}/admin/bookings/create`,
    // "Shift Lane" — moves an existing booking to another lane's slot at the same time.
    editBooking: `${API_PREFIX}/admin/bookings/edit`,
    // Cancel one booking: refund + DB write + push/email, via CancelBookingService.
    // POST { bookingIds: [bookingId], reason }.
    cancelBooking: `${API_PREFIX}/admin/bookings/cancel`,
  },
  recurringBlocks: {
    // Conflict preview — read-only, nothing written.
    preview: `${API_PREFIX}/admin/recurringblocks/preview`,
    // Creates the series — idempotent on `idempotencyKey`; requires
    // conflictResolutions for EVERY conflicting booking the preview surfaced
    // (member or coach) — nothing is cancelled/refunded/notified without one.
    create: `${API_PREFIX}/admin/recurringblocks/create`,
    // Fetch one series + its current _etag — read before skip/cancel/edit.
    getSeries: `${API_PREFIX}/admin/recurringblocks/series/get`,
    // Skip one occurrence — frees the slot if blocked, series keeps running.
    skip: `${API_PREFIX}/admin/recurringblocks/skip`,
    // Stops future generation only; already-blocked dates stay blocked.
    cancel: `${API_PREFIX}/admin/recurringblocks/cancel`,
    // scope: 'this_one' | 'this_and_following' | 'all'.
    edit: `${API_PREFIX}/admin/recurringblocks/edit`,
    // Series list view — each entry's remainingBlockedDates come straight from
    // the slot docs, not re-derived from the pattern.
    list: `${API_PREFIX}/admin/recurringblocks/list`,
    // Frees every date still actually blocked by one series; does not change
    // the series' own status (Cancel is the separate action for that).
    unblockAll: `${API_PREFIX}/admin/recurringblocks/unblock-all`,
    // Every live, currently-unresolved member/coach conflict across every
    // ACTIVE series' upcoming occurrences — recomputed fresh on every call,
    // never read from an old background-job log. POST { facilityCode? }.
    conflictsList: `${API_PREFIX}/admin/recurringblocks/conflicts/list`,
    // Act on one flagged conflict: keep (skip that date) or cancel+reason
    // (cancel the booking, refund, notify, then block the freed slot).
    conflictsResolve: `${API_PREFIX}/admin/recurringblocks/conflicts/resolve`,
  },
  login: `${API_PREFIX}/admin/auth/login`,
  me: `${API_PREFIX}/admin/auth/me`,
  // Forgot-password (OTP-based reset) — three steps, each its own POST.
  forgotPassword: `${API_PREFIX}/admin/auth/forgot-password`, // { email } → always a generic success message
  verifyResetOtp: `${API_PREFIX}/admin/auth/verify-reset-otp`, // { email, otp } → { resetToken }
  resetPassword: `${API_PREFIX}/admin/auth/reset-password`, // { email, resetToken, newPassword, confirmPassword }
  members: {
    list: `${API_PREFIX}/admin/members/list`,
    membersDetails: `${API_PREFIX}/admin/member/details`,
    membersCount: `${API_PREFIX}/admin/members/stats`,
    notesList: `${API_PREFIX}/admin/member/notes/list`,
    notesAdd: `${API_PREFIX}/admin/member/notes/add`,
    notesUpdate: `${API_PREFIX}/admin/member/notes/update`,
    notesDelete: `${API_PREFIX}/admin/member/notes/delete`,
    emailsList: `${API_PREFIX}/admin/member/emails/list`,
    emailsSend: `${API_PREFIX}/admin/member/emails/send`,
    emailsBulkSend: `${API_PREFIX}/admin/members/email/bulk-send`,
    emailUploadUrl: `${API_PREFIX}/admin/members/email/upload-url`,
  },
  tour: {
    updateTourStatus: `${API_PREFIX}/admin/bookings/tour/status/update`,
    addNote: `${API_PREFIX}/admin/bookings/tour/notes/add`,
  },
  // Gym/Podcast room bookings for the Calendar page — colour pills + per-day
  // counts (data lives in the same txn-container bookings the rest of this
  // "bookings" family covers, so it rides the same endpoint group).
  gymPodcast: {
    calendar: `${API_PREFIX}/admin/bookings/gym-podcast/calendar`,
  },
  // Maintenance & Tasks — ONE action-dispatched endpoint. Body always carries an
  // `action` (list_templates | create_template | update_template | archive_template |
  // restore_template | get_template | list_schedules | schedule_task | complete_task |
  // flag_issue | unschedule_task | upload_url) plus that action's `payload`.
  maintenance: `${API_PREFIX}/admin/maintenance`,
  tailgate: {
    createEvent: `${API_PREFIX}/admin/tailgate/events`,
    review: `${API_PREFIX}/admin/tailgate/review`,
    stats: `${API_PREFIX}/admin/tailgate/stats`,
    memberViolationCounts: `${API_PREFIX}/admin/tailgate/member-violation-counts`,
    settings: `${API_PREFIX}/admin/tailgate/settings`,
    settingsUpdate: `${API_PREFIX}/admin/tailgate/settings/update`,
    memberLimit: `${API_PREFIX}/admin/tailgate/settings/member-limit`,
  },
  staff: {
    config: `${API_PREFIX}/admin/staff/config`,
    list: `${API_PREFIX}/admin/staff/list`,
    create: `${API_PREFIX}/admin/staff/create`,
    details: `${API_PREFIX}/admin/staff/details`,
    update: `${API_PREFIX}/admin/staff/update`,
    // Status-only toggle (active <-> suspended) for the Suspend/Activate button —
    // deliberately NOT the full-record `update` above, which re-validates/re-saves
    // the whole profile just to flip one field.
    updateStatus: `${API_PREFIX}/admin/staff/status/update`,
    // Generates a new temp password and emails it — body-based { staffId }, matching
    // the rest of these mutation routes.
    resendWelcomeEmail: `${API_PREFIX}/admin/staff/resend-welcome-email`,
    // BACKEND TODO: persist a new staff role to the DB and return the created RoleConfig.
    roleCreate: `${API_PREFIX}/admin/staff/roles/create`,
    // BACKEND TODO: persist a new access level and return the created AccessLevelConfig.
    accessLevelCreate: `${API_PREFIX}/admin/staff/access-levels/create`,
    // GET ?roles=<comma-separated role ids> → { moduleId: verbs }, unioned across roles.
    roleDefaults: `${API_PREFIX}/admin/staff/role-defaults`,
  },
  induction: {
    list: `${API_PREFIX}/admin/bookings/list`,
    search: `${API_PREFIX}/admin/induction/search`,
    update: `${API_PREFIX}/admin/induction/status/update`,
    updateBookingStatus: `${API_PREFIX}/admin/induction/bookingstatus/update`,
    activateSubscription: `${API_PREFIX}/subscription/admin/activate`,
    userInductionDetails: `${API_PREFIX}/admin/induction/details`,
    // POST { userId } — records which admin activated this member's subscription
    // after induction (attribution only; doesn't change booking status, which
    // already auto-completes when the member finishes onboarding). Shown on the
    // Calendar's induction event as "Completed By".
    markActivated: `${API_PREFIX}/admin/induction/activated`,
  },
  centres: {
    // New doc-bundle model (live backend) — all POST.
    centresList: `${API_PREFIX}/admin/centres/list`, // POST { status?, search?, skip, limit, sort, order }
    centreDetails: `${API_PREFIX}/admin/centres/details`, // POST { code }
    centreCreate: `${API_PREFIX}/admin/centres/create`, // POST { facility, lanes[], memberships[], membershipSalesFlow }
    centreUpdate: `${API_PREFIX}/admin/centres/update`, // POST { centreId, facility } — edit facility / activate draft
    centreDelete: `${API_PREFIX}/admin/centres/delete`, // POST { centreId } — soft-delete a Draft centre (status="deleted", recoverable; superadmin only)
    uploadImageUrl: `${API_PREFIX}/admin/centres/upload_url`, // POST { facilityCode, fileName, contentType? } — mints a blob write-SAS for a product image
    // Legacy model (ops dashboard + update/suspend/delete — not re-wired yet).
    list: `${API_PREFIX}/admin/centres`,
    wizardStart: `${API_PREFIX}/admin/centres/wizard/start`,
    wizardStep: (id: string, step: number) => `${API_PREFIX}/admin/centres/wizard/${id}/step${step}`,
    wizardReview: (id: string) => `${API_PREFIX}/admin/centres/wizard/${id}/review`,
    saveDraft: (id: string) => `${API_PREFIX}/admin/centres/wizard/${id}/save-draft`,
    saveActivate: (id: string) => `${API_PREFIX}/admin/centres/wizard/${id}/save-activate`,
    members: (id: string) => `${API_PREFIX}/admin/centres/${id}/members`,
    bookings: (id: string) => `${API_PREFIX}/admin/centres/${id}/bookings`,
    waitlist: `${API_PREFIX}/admin/centres/waitlist`, // POST { facilityCode, subscriptionSrc?, registerdVia?, page, limit }
    leads: `${API_PREFIX}/admin/centres/leads`, // POST { facilityCode, action?, subscription_code?, page, limit }
    waitlistNotesAdd: `${API_PREFIX}/admin/centres/waitlist/notes/add`, // POST { facilityCode, waitlistId, text, createdByName }
    waitlistNotesDelete: `${API_PREFIX}/admin/centres/waitlist/notes/delete`, // POST { facilityCode, waitlistId, noteId }
    // POST { facilityCode, waitlistId, deletedByName } — SOFT delete: the entry stops
    // appearing in /admin/centres/waitlist, but the document stays in Cosmos.
    waitlistDelete: `${API_PREFIX}/admin/centres/waitlist/delete`,
    // POST { facilityCode, waitlistId, status, changedByName } — status is one of
    // not_contacted/contacted/no_response/converted/not_interested
    waitlistStatusUpdate: `${API_PREFIX}/admin/centres/waitlist/status/update`,
    // POST { facilityCode, subscriptionSrc, eventName?, entries: [{name,email,phone?,countryCode?,registerdVia?,timestamp?}] }
    // — "Import from Excel". eventName is required when subscriptionSrc is 'event' — stored as
    // registrationSource on every row so the Waitlist tab can badge it "Event - {eventName}".
    // Rows with an email that already exists (on this centre, or earlier in the same upload) are
    // skipped, not rejected — response reports createdCount/skippedCount/skipped.
    waitlistImport: `${API_PREFIX}/admin/centres/waitlist/import`,
    // POST { names: string[] } — resolves NAMED permissions (see backend
    // shared/access_permissions.py) for the calling user. Returns booleans only,
    // e.g. { "canDeleteWaitlist": true } — never the underlying allow-list.
    permissionsResolve: `${API_PREFIX}/admin/permissions/resolve`,
    leadsNotesAdd: `${API_PREFIX}/admin/centres/leads/notes/add`, // POST { facilityCode, leadId, text, createdByName }
    leadsNotesDelete: `${API_PREFIX}/admin/centres/leads/notes/delete`, // POST { facilityCode, leadId, noteId }
    // POST { facilityCode, leadId } — only manually-added leads are deletable; 404 for funnel-derived ones.
    leadsDelete: `${API_PREFIX}/admin/centres/leads/delete`,
    // POST { facilityCode, leadId, status, changedByName } — status is one of
    // not_contacted/contacted/no_response/converted/not_interested
    leadsStatusUpdate: `${API_PREFIX}/admin/centres/leads/status/update`,
    // POST { facilityCode, name, email, phone?, planInterest? } — extra="forbid" on
    // the backend, so no other fields (e.g. createdByName) may be sent.
    leadsCreate: `${API_PREFIX}/admin/centres/leads/create`,
  },
  memberships: {
    // Live backend — returns the facility's memberships (rich nested shape).
    // Pass the facility code via the `facilityCode` query param.
    list: `${API_PREFIX}/admin/memberships`,
    // Create a new GLOBAL plan template (flat body). POST.
    create: `${API_PREFIX}/admin/memberships/create`,
    // Create/update a membership (full nested body).
    update: `${API_PREFIX}/admin/memberships/update`,
    // Daily FX rates for the network reference-price currency conversion.
    // GET → { base: 'USD', rates: { AUD: n, INR: n, … }, asOf?: 'YYYY-MM-DD' }.
    fxRates: `${API_PREFIX}/admin/fxrates`,
  },
  membershipPlans: {
    list: `${API_PREFIX}/admin/membership-plans`,
    update: (id: string) => `${API_PREFIX}/admin/membership-plans/${id}`,
    archive: (id: string) => `${API_PREFIX}/admin/membership-plans/${id}/archive`,
  },
  // Tickets / Incidents — ONE action-dispatched endpoint. Body always carries an
  // `action` (create | list | get | updateStatus | acknowledge | comment |
  // addAttachment | reassign | counts) plus that action's payload.
  tickets: `${API_PREFIX}/admin/tickets`,
  // Reports / Analytics — ONE GET endpoint. Filters (tab, view, centreId, country,
  // period, startDate, endDate) are passed as query params; the `tab` selects the
  // response shape (overview | membership | utilisation | sessions | capacity).
  reports: `${API_PREFIX}/admin/reports`,
  // Centre Overview — ONE read-only POST { facilityCode, date?, sections? } returning one
  // independent section per Overview card ({status: ok | error | forbidden}).
  centreOverview: `${API_PREFIX}/admin/centre-overview`,
  wallets: {
    // POST — every filter optional; {} returns the newest page across all members.
    transactionsList: `${API_PREFIX}/admin/wallets/transactions/list`,
    // POST { facilityCode?, startDate?, endDate? } — every ADMIN CREDIT in the period + a summary,
    // for the Export button. A read: anyone who can view Wallet Transactions can call it.
    transactionsExport: `${API_PREFIX}/admin/wallets/transactions/export`,
    // POST { userIds: string[] } (max 100) — real balances for a page of members
    // already resolved elsewhere (the Members list), not a search of its own.
    balances: `${API_PREFIX}/admin/wallets/balances`,
    // POST — superadmin only (403 for every other role). { userId | email, amount, reason }.
    credit: `${API_PREFIX}/admin/wallets/credit`,
    // POST — the caller's own credit allowance { unlimited, limit, used, remaining }.
    creditLimit: `${API_PREFIX}/admin/wallets/credit-limit/get`,
    // POST { status?, limit? } — over-limit credit requests. Superadmin sees all, others their own.
    creditRequestsList: `${API_PREFIX}/admin/wallets/credit-requests/list`,
    // POST — { pending } count for the bell badge. Superadmin only.
    creditRequestsCount: `${API_PREFIX}/admin/wallets/credit-requests/counts`,
    // POST { requestId, note? } — superadmin only. Approve credits the wallet now.
    creditRequestsApprove: `${API_PREFIX}/admin/wallets/credit-requests/approve`,
    creditRequestsReject: `${API_PREFIX}/admin/wallets/credit-requests/reject`,
  },
  // NE-1: central notifications log. GET, every filter optional (recipient_email,
  // email_type, facility_code, start_date, end_date, skip, limit) — called with
  // none of them, lists every outbound email across the whole portal, newest first.
  // The bell icon's in-app notifications (the caller's own).
  inbox: {
    list: `${API_PREFIX}/admin/inbox/list`,
    unreadCount: `${API_PREFIX}/admin/inbox/unread-count`,
    markRead: `${API_PREFIX}/admin/inbox/mark-read`,
  },
  emailLogs: `${API_PREFIX}/admin/email-logs`,
  // Manual retry for a failed, retryable email — POST { retryDocId, facilityCode? }.
  // Surfaced as "Resend" on a failed row that still has an actionable emailretry
  // entry (see the backend's EmailLogService._project).
  emailLogsResend: `${API_PREFIX}/admin/email-logs/resend`,
};

export default endpoints;
