import { useEffect, useRef, useState } from 'react';

import { LoaderSpinner } from '../../../components/Loader';
import endpoints from '../../../constants/endpoints';
import { getLocalUser } from '../../../constants/user';
import { ACCESS_SCOPES, PermissionGate } from '../../../rbac';
import api from '../../../services';
import { Slot } from '../../../store/slots/types';
import { isValidEmail } from '../../../utils/validation';
import { formatSlotTime, parseSlotDateTime } from '../utils/timeFormat';

const BLOCK_REASONS = [
  { value: '', label: 'Select a reason' },
  { value: 'Scheduled Maintenance', label: 'Scheduled Maintenance' },
  { value: 'Out of service', label: 'Out of Service' },
  { value: 'For Demo', label: 'For Demo' },
  { value: 'Other', label: 'Other' },
];

// A booking can only be cancelled up until this many minutes before its session starts.
const CANCEL_CUTOFF_MINUTES = 6;

/** "1995-03-25" -> "25 Mar 1995" (date only, no time-zone shifting). */
const formatDob = (iso: string): string => {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  });
};

export interface BookForSomeonePayload {
  firstName: string;
  lastName: string;
  email: string;
  /** Omitted for an existing member — the backend uses their own profile. */
  dateOfBirth?: string;
  notes: string;
}

/** A same-type lane with an available slot at this booking's time — a valid
 * "Shift Lane" target. */
export interface ShiftLaneOption {
  laneNo: number;
  laneCode: string;
  slotCode: string;
}

interface SlotDetailsModalProps {
  slot: Slot | null;
  laneNo: number;
  isOpen: boolean;
  onClose: () => void;
  onBlockSlot: (reason: string, blockedByName: string) => void;
  onUnblockSlot: () => void;
  /** Only called for a slot blocked by a recurring series (slot.source==='series') —
   * these replace the plain Unblock button so a series-blocked slot is never
   * freed through the one-time path (which wouldn't update skippedDates and
   * would just get re-blocked next time the extension job runs). */
  onSkipOccurrence?: () => void;
  onEditSeries?: () => void;
  onCancelSeries?: () => void;
  onCancelBooking: (reason: string) => void;
  /** "Book for someone" — an available slot only. */
  onBookForSomeone: (payload: BookForSomeonePayload) => void;
  /** "Shift Lane" — a booked slot only. Moves the booking to `targetSlotCode`
   * (one of `availableLanesToShift`), and the caller is expected to also block
   * the vacated slot — this lane is being moved off of because it has an issue. */
  onShiftLane: (targetSlotCode: string, reason: string) => void;
  /** Same-type lanes with a genuinely available slot at this exact time — the
   * only valid "Shift Lane" targets. Empty when none exist. */
  availableLanesToShift: ShiftLaneOption[];
  isLoading?: boolean;
  /** The calendar's selected day (YYYY-MM-DD) — combined with the slot's start time
   * to gate the cancel-booking cutoff. */
  date: string;
  timeSlot: string;
  nextTimeSlot: string | null;
}

const SlotDetailsModal = ({
  slot,
  laneNo,
  isOpen,
  onClose,
  onBlockSlot,
  onUnblockSlot,
  onSkipOccurrence,
  onEditSeries,
  onCancelSeries,
  onCancelBooking,
  onBookForSomeone,
  onShiftLane,
  availableLanesToShift,
  isLoading = false,
  date,
  timeSlot,
  nextTimeSlot,
}: SlotDetailsModalProps) => {
  const [selectedReason, setSelectedReason] = useState('');
  const [customReason, setCustomReason] = useState('');
  const [showFullDisableReason, setShowFullDisableReason] = useState(false);
  const [membershipPlan, setMembershipPlan] = useState<string | null>(null);
  const [isPlanLoading, setIsPlanLoading] = useState(false);
  // Pre-filled from the logged-in user, but editable — e.g. for a shared/generic
  // login used by different physical staff, whoever's actually blocking it can
  // retype their own name here. Resets to the current user's name each time the
  // modal opens (not just on first mount).
  const [blockedByName, setBlockedByName] = useState('');
  const [showCancelReason, setShowCancelReason] = useState(false);
  const [cancelReason, setCancelReason] = useState('');
  const [showShiftPicker, setShowShiftPicker] = useState(false);
  const [selectedShiftSlotCode, setSelectedShiftSlotCode] = useState('');
  const [shiftReason, setShiftReason] = useState('');

  // "Block Slot" vs "Book for Someone" — only relevant while the slot is available.
  const [availableAction, setAvailableAction] = useState<'block' | 'book'>('block');
  const [bookFirstName, setBookFirstName] = useState('');
  const [bookLastName, setBookLastName] = useState('');
  const [bookEmail, setBookEmail] = useState('');
  const [bookDob, setBookDob] = useState('');
  const [bookNotes, setBookNotes] = useState('');
  // Live "is this email already a member?" check as the admin types it in —
  // purely informational (never blocks submission either way).
  const [memberCheck, setMemberCheck] = useState<'idle' | 'checking' | 'yes' | 'no'>('idle');
  // The existing member this email belongs to (this centre only) — their name fills the form and the
  // fields lock; the date of birth stays on the server ("On file") and is never sent to the browser.
  const [matchedMember, setMatchedMember] = useState<{ plan: string; userId: string } | null>(null);
  // Their date of birth (YYYY-MM-DD) read from the profile for display only; null = not available (shows "On file").
  const [matchedDob, setMatchedDob] = useState<string | null>(null);
  // Mirrors matchedMember for the email effect, which must not re-run when the match changes.
  const matchedRef = useRef(false);
  const emailInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    if (isOpen) {
      setBlockedByName(getLocalUser().name);
      setShowCancelReason(false);
      setCancelReason('');
      setShowShiftPicker(false);
      setSelectedShiftSlotCode('');
      setShiftReason('');
      setAvailableAction('block');
      setBookFirstName('');
      setBookLastName('');
      setBookEmail('');
      setBookDob('');
      setBookNotes('');
      setMemberCheck('idle');
      setMatchedMember(null);
      setMatchedDob(null);
      matchedRef.current = false;
    }
  }, [isOpen]);

  useEffect(() => {
    const email = bookEmail.trim();
    // A different email: drop what the previous member filled in, so nobody is booked under another's name.
    const releaseMatch = () => {
      if (!matchedRef.current) return;
      matchedRef.current = false;
      setMatchedMember(null);
      setMatchedDob(null);
      setBookFirstName('');
      setBookLastName('');
    };
    if (!isValidEmail(email)) {
      releaseMatch();
      setMemberCheck('idle');
      return;
    }
    let cancelled = false;
    setMemberCheck('checking');
    const t = setTimeout(() => {
      api
        .post(endpoints.members.list, { skip: 0, limit: 5, search: email })
        .then(res => {
          if (cancelled) return;
          // The members list is scoped to this centre, so a match here means "member of this centre".
          const members: {
            email?: string;
            userId?: string;
            firstName?: string;
            lastName?: string;
            subscriptionCode?: string;
            subscription?: { subscriptionCode?: string };
          }[] = res.data?.data?.members || [];
          const found = members.find(m => (m.email || '').toLowerCase() === email.toLowerCase());
          if (found) {
            setBookFirstName(found.firstName || '');
            setBookLastName(found.lastName || '');
            setBookDob('');
            matchedRef.current = true;
            setMatchedMember({
              plan: found.subscriptionCode || found.subscription?.subscriptionCode || '',
              userId: found.userId || '',
            });
            setMemberCheck('yes');
          } else {
            releaseMatch();
            setMemberCheck('no');
          }
        })
        .catch(() => {
          if (!cancelled) {
            releaseMatch();
            setMemberCheck('idle');
          }
        });
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(t);
    };
  }, [bookEmail]);

  // An existing member's date of birth is already on file; a new person needs one typed in.
  const emailReady = isValidEmail(bookEmail.trim());
  const canSubmitBooking =
    bookFirstName.trim().length > 0 && isValidEmail(bookEmail) && (matchedMember !== null || !!bookDob);

  const handleSubmitBooking = () => {
    if (!canSubmitBooking) return;
    onBookForSomeone({
      firstName: bookFirstName.trim(),
      lastName: bookLastName.trim(),
      email: bookEmail.trim(),
      dateOfBirth: matchedMember ? undefined : bookDob,
      notes: bookNotes.trim(),
    });
  };

  const isBooked = !!slot?.isBooked && slot?.status?.toLowerCase() === 'confirmed';
  const userId = slot?.booking?.user?.userId;
  // An admin-made booking is owned by the admin, not the player -- the player
  // is stored as guests[0]. `bookedByName` only gets set on that path, so it
  // doubles as the signal to swap which identity is shown as "the booking".
  const isAdminBooking = !!slot?.booking?.bookedByName;
  const primaryGuest = isAdminBooking ? slot?.booking?.guests?.[0] : undefined;
  const additionalGuests = isAdminBooking ? (slot?.booking?.guests ?? []).slice(1) : [];

  // Show the matched member's date of birth (read-only — it is never sent back: their profile is used).
  // Start typing in the right place: the email is what identifies the person.
  useEffect(() => {
    if (isOpen && availableAction === 'book') emailInputRef.current?.focus();
  }, [isOpen, availableAction]);

  const matchedUserId = matchedMember?.userId;
  useEffect(() => {
    setMatchedDob(null);
    if (!matchedUserId) return undefined;
    let cancelled = false;
    api
      .post(endpoints.members.membersDetails, { userId: matchedUserId })
      .then(res => {
        const raw: string | undefined = res.data?.data?.userProfile?.dateOfBirth;
        if (!cancelled) setMatchedDob(raw && /^\d{4}-\d{2}-\d{2}/.test(raw) ? raw.slice(0, 10) : null);
      })
      .catch(() => {
        if (!cancelled) setMatchedDob(null);
      });
    return () => {
      cancelled = true;
    };
  }, [matchedUserId]);

  // The slots list doesn't carry the member's plan — fetch it separately via
  // the same member-details lookup the Members page uses, keyed off the
  // booking's userId. Kept out of the members Redux slice so it can't stomp
  // on state.members.memberDetails if that page is also mounted elsewhere.
  useEffect(() => {
    if (!isOpen || !isBooked || !userId) {
      setMembershipPlan(null);
      return;
    }
    let cancelled = false;
    setIsPlanLoading(true);
    api
      .post(endpoints.members.membersDetails, { userId })
      .then(res => {
        if (!cancelled) setMembershipPlan(res.data?.data?.subscription?.subscriptionCode || null);
      })
      .catch(() => {
        if (!cancelled) setMembershipPlan(null);
      })
      .finally(() => {
        if (!cancelled) setIsPlanLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, isBooked, userId]);

  if (!isOpen || !slot) return null;

  const isAvailable = slot.status?.toLowerCase() === 'available';
  const isBlocked = !slot.isBooked && slot.status?.toLowerCase() === 'disabled';

  const sessionStart = parseSlotDateTime(date, slot.startTime || timeSlot);
  const canCancelBooking =
    isBooked && slot.booking?.bookingStatus?.toLowerCase() !== 'completed' && !!sessionStart
      ? Date.now() < sessionStart.getTime() - CANCEL_CUTOFF_MINUTES * 60_000
      : false;
  // Same eligibility as cancelling — a booking already in progress or
  // completed, or one within the cutoff, shouldn't be moved either.
  const canShiftLane = canCancelBooking;

  const handleConfirmCancel = () => {
    onCancelBooking(cancelReason.trim());
    setShowCancelReason(false);
    setCancelReason('');
  };

  const getStatusBadge = () => {
    // Check if booking status is completed
    if (slot.booking?.bookingStatus?.toLowerCase() === 'completed') {
      return { text: 'Completed', class: 'bg-green-50 text-green-600' };
    }
    if (isBooked) return { text: 'Booked', class: 'bg-green-50 text-green-600' };
    if (isBlocked) return { text: 'Blocked', class: 'bg-red-50 text-red-600' };
    return { text: 'Available', class: 'bg-blue-50 text-blue-600' };
  };

  const statusBadge = getStatusBadge();

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-50 p-4"
      role="button"
      tabIndex={0}
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
      onKeyDown={e => {
        if (e.key === 'Escape') onClose();
      }}
    >
      <div
        className="w-full max-w-[95%] overflow-hidden rounded-2xl bg-white shadow-2xl sm:max-w-lg md:max-w-xl"
        role="dialog"
      >
        {/* Modal Header */}
        <div className="flex items-center justify-between border-b border-[#B3DADA] bg-gradient-to-r from-[#F8FAFA] to-[#EDF5F5] px-6 py-5">
          <h2 className="text-[18px] font-semibold text-[#21295A]">Slot Details - Lane {laneNo}</h2>
          <button
            className="rounded-full p-1 text-[#21295A] transition-all hover:bg-white hover:shadow-md"
            onClick={onClose}
          >
            <svg className="h-6 w-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path d="M6 18L18 6M6 6l12 12" strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} />
            </svg>
          </button>
        </div>

        {/* Modal Body */}
        <div className="px-6 py-6">
          {/* Slot Details */}
          <div className="mb-5">
            <h3 className="mb-4 text-[15px] font-semibold text-[#21295A]">Slot Details</h3>
            <div className="space-y-3 rounded-xl border border-[#E5F0F0] bg-gradient-to-br from-[#F8FAFA] to-[#FFFFFF] p-5 shadow-sm">
              <div className="flex justify-between">
                <span className="text-[14px] text-gray-600">Time:</span>
                <span className="text-[14px] font-medium text-[#21295A]">
                  {formatSlotTime(timeSlot)}
                  {nextTimeSlot ? ` - ${formatSlotTime(nextTimeSlot)}` : ''}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-[14px] text-gray-600">Status:</span>
                <span className={`rounded-full px-3 py-1 text-[13px] font-semibold ${statusBadge.class}`}>
                  {statusBadge.text}
                </span>
              </div>

              {/* Disabled Details - Show if slot is blocked/disabled */}
              {isBlocked && (slot.disableReason || slot.disabledAt) && (
                <div className="mt-2 border-t border-red-100 pt-3">
                  <div className="mb-2">
                    <span className="text-[14px] font-semibold text-red-600">Disabled Info</span>
                  </div>
                  <div className="space-y-2 rounded-lg bg-red-50 p-3">
                    {slot.disableReason && (
                      <div className="flex flex-col gap-1 sm:flex-row sm:items-start sm:justify-between">
                        <span className="text-[13px] text-gray-600">Reason:</span>
                        <div className="flex flex-col items-start sm:items-end">
                          <span className="max-w-[300px] break-words text-right text-[13px] font-medium text-red-600">
                            {slot.disableReason.length > 120 && !showFullDisableReason
                              ? `${slot.disableReason.slice(0, 120)}...`
                              : slot.disableReason}
                          </span>
                          {slot.disableReason.length > 120 && (
                            <button
                              className="mt-1 text-[12px] font-medium text-blue-600 underline underline-offset-2"
                              type="button"
                              onClick={() => setShowFullDisableReason(prev => !prev)}
                            >
                              {showFullDisableReason ? 'Show less' : 'Show more'}
                            </button>
                          )}
                        </div>
                      </div>
                    )}
                    {slot.disabledAt && (
                      <div className="flex justify-between">
                        <span className="text-[13px] text-gray-600">Disabled At:</span>
                        <span className="text-[13px] font-medium text-red-600">
                          {new Date(slot.disabledAt).toLocaleString('en-US', {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </span>
                      </div>
                    )}
                    {slot.disabledByName && (
                      <div className="flex justify-between">
                        <span className="text-[13px] text-gray-600">Blocked By:</span>
                        <span className="text-[13px] font-medium text-red-600">{slot.disabledByName}</span>
                      </div>
                    )}
                    {slot.source === 'series' && (
                      <div className="flex items-center justify-between">
                        <span className="text-[13px] text-gray-600">Type:</span>
                        <span className="inline-flex items-center gap-1 rounded-full bg-[#21295A] px-2 py-0.5 text-[11px] font-semibold text-white">
                          <svg className="h-2.5 w-2.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path
                              d="M4 4v5h5M20 20v-5h-5M4.5 9a8 8 0 0114-3.5M19.5 15a8 8 0 01-14 3.5"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={2.5}
                            />
                          </svg>
                          Recurring block{slot.isException ? ' (edited)' : ''}
                        </span>
                      </div>
                    )}
                  </div>
                </div>
              )}

              {/* Booking Details - Show if slot is booked */}
              {isBooked && slot.booking?.user && (
                <>
                  {isAdminBooking ? (
                    <>
                      {/* This booking is owned by the admin who created it (so the
                          existing guest-invite flow works unmodified) — the actual
                          player is `guests[0]`, not `booking.user`. Surfacing
                          `booking.user`'s own name/email/phone here would show the
                          admin's own login details as if they were the player, so
                          they're deliberately left out of this branch. */}
                      <div className="flex justify-between">
                        <span className="text-[14px] text-gray-600">Booked By:</span>
                        <span className="text-[14px] font-medium text-[#21295A]">
                          {slot.booking.bookedByName} <span className="font-normal text-gray-400">(Admin)</span>
                        </span>
                      </div>
                      {slot?.booking?.facilityPin && (
                        <div className="flex justify-between">
                          <span className="text-[14px] text-gray-600">Facility Pin:</span>
                          <span className="text-[14px] font-medium text-[#21295A]">{slot.booking.facilityPin}</span>
                        </div>
                      )}
                      {slot?.booking?.lanePin && (
                        <div className="flex justify-between">
                          <span className="text-[14px] text-gray-600">Lane Pin:</span>
                          <span className="text-[14px] font-medium text-[#21295A]">{slot.booking.lanePin}</span>
                        </div>
                      )}
                      {slot?.booking?.coach?.name && (
                        <div className="flex justify-between">
                          <span className="text-[14px] text-gray-600">Coach:</span>
                          <span className="text-[14px] font-medium text-[#21295A]">{slot.booking.coach.name}</span>
                        </div>
                      )}

                      {/* The actual person who'll show up — this is the primary
                          content of the card for an admin-made booking, not a
                          secondary "guest" tagging along. */}
                      {primaryGuest && (
                        <div className="mt-3 border-t border-[#E5F0F0] pt-3">
                          <div className="mb-2">
                            <span className="text-[14px] font-semibold text-[#21295A]">Booked For</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-[14px] text-gray-600">Name:</span>
                            <span className="text-[14px] font-medium text-[#21295A]">{primaryGuest.name}</span>
                          </div>
                          {primaryGuest.email && (
                            <div className="flex justify-between">
                              <span className="text-[14px] text-gray-600">Email:</span>
                              <span className="text-[14px] font-medium text-[#21295A]">{primaryGuest.email}</span>
                            </div>
                          )}
                          <div className="flex justify-between">
                            <span className="text-[14px] text-gray-600">Existing Member:</span>
                            <span
                              className={`text-[14px] font-medium ${primaryGuest.isMember ? 'text-green-600' : 'text-gray-500'}`}
                            >
                              {primaryGuest.isMember ? 'Yes' : 'No'}
                            </span>
                          </div>
                        </div>
                      )}

                      {/* Anyone beyond the primary booked-for person is a genuine
                          extra guest — same styling the self-booking path below uses. */}
                      {additionalGuests.length > 0 && (
                        <div className="mt-3 border-t border-[#E5F0F0] pt-3">
                          <div className="mb-2">
                            <span className="text-[14px] font-semibold text-[#F97316]">
                              Guest{additionalGuests.length > 1 ? 's' : ''} ({additionalGuests.length})
                            </span>
                          </div>
                          <div className="space-y-2">
                            {additionalGuests.map((guest, index) => (
                              <div key={index} className="rounded-lg bg-orange-50 p-3">
                                <div className="flex justify-between">
                                  <span className="text-[13px] text-gray-600">Name:</span>
                                  <span className="text-[13px] font-medium text-[#21295A]">{guest.name}</span>
                                </div>
                                {guest.email && (
                                  <div className="flex justify-between">
                                    <span className="text-[13px] text-gray-600">Email:</span>
                                    <span className="text-[13px] font-medium text-[#21295A]">{guest.email}</span>
                                  </div>
                                )}
                                <div className="flex justify-between">
                                  <span className="text-[13px] text-gray-600">Member:</span>
                                  <span
                                    className={`text-[13px] font-medium ${guest.isMember ? 'text-green-600' : 'text-gray-500'}`}
                                  >
                                    {guest.isMember ? 'Yes' : 'No'}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  ) : (
                    <>
                      {slot.booking.user.firstName && (
                        <div className="flex justify-between">
                          <span className="text-[14px] text-gray-600">Name:</span>
                          <span className="text-[14px] font-medium text-[#21295A]">
                            {slot.booking.user.firstName} {slot.booking.user.lastName || ''}
                          </span>
                        </div>
                      )}
                      {slot.booking.user.email && (
                        <div className="flex justify-between">
                          <span className="text-[14px] text-gray-600">Email:</span>
                          <span className="text-[14px] font-medium text-[#21295A]">{slot.booking.user.email}</span>
                        </div>
                      )}
                      {slot.booking.user.phone && (
                        <div className="flex justify-between">
                          <span className="text-[14px] text-gray-600">Phone:</span>
                          <span className="text-[14px] font-medium text-[#21295A]">{slot.booking.user.phone}</span>
                        </div>
                      )}
                      {(isPlanLoading || membershipPlan) && (
                        <div className="flex justify-between">
                          <span className="text-[14px] text-gray-600">Membership Plan:</span>
                          <span className="text-[14px] font-medium capitalize text-[#21295A]">
                            {isPlanLoading ? 'Loading…' : membershipPlan}
                          </span>
                        </div>
                      )}
                      {slot?.booking?.facilityPin && (
                        <div className="flex justify-between">
                          <span className="text-[14px] text-gray-600">Facility Pin:</span>
                          <span className="text-[14px] font-medium text-[#21295A]">{slot.booking.facilityPin}</span>
                        </div>
                      )}
                      {slot?.booking?.lanePin && (
                        <div className="flex justify-between">
                          <span className="text-[14px] text-gray-600">Lane Pin:</span>
                          <span className="text-[14px] font-medium text-[#21295A]">{slot.booking.lanePin}</span>
                        </div>
                      )}
                      {slot?.booking?.coach?.name && (
                        <div className="flex justify-between">
                          <span className="text-[14px] text-gray-600">Coach:</span>
                          <span className="text-[14px] font-medium text-[#21295A]">{slot.booking.coach.name}</span>
                        </div>
                      )}
                      {slot?.booking?.guests && slot.booking.guests.length > 0 && (
                        <div className="mt-3 border-t border-[#E5F0F0] pt-3">
                          <div className="mb-2">
                            <span className="text-[14px] font-semibold text-[#F97316]">
                              Guest{slot.booking.guests.length > 1 ? 's' : ''} ({slot.booking.guests.length})
                            </span>
                          </div>
                          <div className="space-y-2">
                            {slot.booking.guests.map((guest, index) => (
                              <div key={index} className="rounded-lg bg-orange-50 p-3">
                                <div className="flex justify-between">
                                  <span className="text-[13px] text-gray-600">Name:</span>
                                  <span className="text-[13px] font-medium text-[#21295A]">{guest.name}</span>
                                </div>
                                {guest.email && (
                                  <div className="flex justify-between">
                                    <span className="text-[13px] text-gray-600">Email:</span>
                                    <span className="text-[13px] font-medium text-[#21295A]">{guest.email}</span>
                                  </div>
                                )}
                                <div className="flex justify-between">
                                  <span className="text-[13px] text-gray-600">Member:</span>
                                  <span
                                    className={`text-[13px] font-medium ${guest.isMember ? 'text-green-600' : 'text-gray-500'}`}
                                  >
                                    {guest.isMember ? 'Yes' : 'No'}
                                  </span>
                                </div>
                              </div>
                            ))}
                          </div>
                        </div>
                      )}
                    </>
                  )}
                </>
              )}
            </div>
          </div>

          {/* Available slot: choose between blocking it or booking it for someone */}
          {isAvailable && (
            <div className="mb-5 flex overflow-hidden rounded-xl border border-[#B3DADA]">
              <button
                className={`flex-1 px-4 py-2.5 text-[13px] font-semibold transition-all ${
                  availableAction === 'block' ? 'bg-[#21295A] text-white' : 'bg-white text-[#21295A] hover:bg-gray-50'
                }`}
                type="button"
                onClick={() => setAvailableAction('block')}
              >
                Block Slot
              </button>
              <button
                className={`flex-1 px-4 py-2.5 text-[13px] font-semibold transition-all ${
                  availableAction === 'book' ? 'bg-[#21295A] text-white' : 'bg-white text-[#21295A] hover:bg-gray-50'
                }`}
                type="button"
                onClick={() => setAvailableAction('book')}
              >
                Book for Someone
              </button>
            </div>
          )}

          {/* Book for Someone — first name, email, DOB are mandatory; last name/notes optional. */}
          {isAvailable && availableAction === 'book' && (
            <div className="mb-5">
              <h3 className="mb-3 text-[15px] font-semibold text-[#21295A]">Book for Someone</h3>
              <div className="space-y-3">
                <div>
                  <label
                    className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-gray-500"
                    htmlFor="book-email"
                  >
                    Email <span className="text-red-500">*</span>
                  </label>
                  <input
                    ref={emailInputRef}
                    className="w-full rounded-xl border border-[#B3DADA] bg-white px-4 py-3 text-[14px] text-[#21295A] outline-none transition-all focus:border-[#21295A] focus:ring-2 focus:ring-[#21295A]/10"
                    id="book-email"
                    placeholder="Enter the email first"
                    type="email"
                    value={bookEmail}
                    onChange={e => setBookEmail(e.target.value)}
                  />
                  {memberCheck === 'idle' && (
                    <p className="mt-1 text-[12px] text-gray-400">
                      An existing member&apos;s details fill in automatically.
                    </p>
                  )}
                  {memberCheck === 'checking' && <p className="mt-1 text-[12px] text-gray-400">Checking…</p>}
                  {memberCheck === 'yes' && (
                    <p className="mt-1 text-[12px] font-medium text-emerald-600">
                      Existing Member: Yes
                      {matchedMember?.plan
                        ? ` · ${matchedMember.plan.charAt(0).toUpperCase()}${matchedMember.plan.slice(1)}`
                        : ''}
                      <span className="font-normal text-gray-500"> — details are taken from their profile.</span>{' '}
                      <button
                        className="font-semibold text-[#21295A] underline"
                        type="button"
                        onClick={() => setBookEmail('')}
                      >
                        Not this person?
                      </button>
                    </p>
                  )}
                  {memberCheck === 'no' && (
                    <p className="mt-1 text-[12px] font-medium text-gray-500">
                      Existing Member: No
                      <span className="font-normal"> — a new account will be created from the details below.</span>
                    </p>
                  )}
                </div>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label
                      className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-gray-500"
                      htmlFor="book-first-name"
                    >
                      First Name <span className="text-red-500">*</span>
                    </label>
                    <input
                      className="w-full rounded-xl border border-[#B3DADA] bg-white px-4 py-3 text-[14px] text-[#21295A] outline-none transition-all focus:border-[#21295A] focus:ring-2 focus:ring-[#21295A]/10 disabled:bg-gray-50 disabled:text-gray-500"
                      disabled={matchedMember !== null || !emailReady}
                      id="book-first-name"
                      type="text"
                      value={bookFirstName}
                      onChange={e => setBookFirstName(e.target.value)}
                    />
                  </div>
                  <div>
                    <label
                      className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-gray-500"
                      htmlFor="book-last-name"
                    >
                      Last Name
                    </label>
                    <input
                      className="w-full rounded-xl border border-[#B3DADA] bg-white px-4 py-3 text-[14px] text-[#21295A] outline-none transition-all focus:border-[#21295A] focus:ring-2 focus:ring-[#21295A]/10 disabled:bg-gray-50 disabled:text-gray-500"
                      disabled={matchedMember !== null || !emailReady}
                      id="book-last-name"
                      type="text"
                      value={bookLastName}
                      onChange={e => setBookLastName(e.target.value)}
                    />
                  </div>
                </div>
                <div>
                  <label
                    className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-gray-500"
                    htmlFor="book-dob"
                  >
                    Date of Birth {matchedMember === null && <span className="text-red-500">*</span>}
                  </label>
                  {matchedMember ? (
                    <div
                      className="w-full rounded-xl border border-[#B3DADA] bg-gray-50 px-4 py-3 text-[14px] text-gray-500"
                      id="book-dob"
                    >
                      {matchedDob ? formatDob(matchedDob) : 'On file'}
                    </div>
                  ) : (
                    <input
                      className="w-full rounded-xl border border-[#B3DADA] bg-white px-4 py-3 text-[14px] text-[#21295A] outline-none transition-all focus:border-[#21295A] focus:ring-2 focus:ring-[#21295A]/10 disabled:bg-gray-50 disabled:text-gray-400"
                      disabled={!emailReady}
                      id="book-dob"
                      max={new Date().toISOString().slice(0, 10)}
                      type="date"
                      value={bookDob}
                      onChange={e => setBookDob(e.target.value)}
                    />
                  )}
                </div>
                <div>
                  <label
                    className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-gray-500"
                    htmlFor="book-notes"
                  >
                    Notes <span className="font-normal normal-case text-gray-400">(optional)</span>
                  </label>
                  <textarea
                    className="w-full rounded-xl border border-[#B3DADA] bg-white px-4 py-3 text-[14px] text-[#21295A] outline-none transition-all focus:border-[#21295A] focus:ring-2 focus:ring-[#21295A]/10"
                    id="book-notes"
                    maxLength={500}
                    rows={3}
                    value={bookNotes}
                    onChange={e => setBookNotes(e.target.value)}
                  />
                </div>
              </div>
            </div>
          )}

          {/* Block Reason Selection */}
          {isAvailable && availableAction === 'block' && (
            <div className="mb-5">
              <h3 className="mb-3 text-[15px] font-semibold text-[#21295A]">Block Reason</h3>
              <div className="space-y-3">
                <select
                  className="w-full rounded-xl border border-[#B3DADA] bg-white px-4 py-3 text-[14px] text-[#21295A] outline-none transition-all focus:border-[#21295A] focus:ring-2 focus:ring-[#21295A]/10"
                  value={selectedReason}
                  onChange={e => {
                    setSelectedReason(e.target.value);
                    setCustomReason('');
                  }}
                >
                  {BLOCK_REASONS.map(reason => (
                    <option key={reason.value} value={reason.value}>
                      {reason.label}
                    </option>
                  ))}
                </select>
                {selectedReason && (
                  <>
                    <textarea
                      className="w-full rounded-xl border border-[#B3DADA] bg-white px-4 py-3 text-[14px] text-[#21295A] outline-none transition-all focus:border-[#21295A] focus:ring-2 focus:ring-[#21295A]/10"
                      maxLength={500}
                      placeholder={`Enter details for ${selectedReason} (max 500 characters)...`}
                      rows={4}
                      value={customReason}
                      onChange={e => setCustomReason(e.target.value)}
                    />
                    <div className="flex justify-between text-[12px]">
                      <span className={customReason.length >= 500 ? 'text-red-500' : 'text-gray-500'}>
                        {customReason.length}/500 characters
                      </span>
                      {customReason.length >= 500 && (
                        <span className="text-red-500">Maximum 500 characters allowed</span>
                      )}
                    </div>
                    <div>
                      <label
                        className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-gray-500"
                        htmlFor="blocked-by-name"
                      >
                        Blocked By
                      </label>
                      <input
                        className="w-full rounded-xl border border-[#B3DADA] bg-white px-4 py-3 text-[14px] text-[#21295A] outline-none transition-all focus:border-[#21295A] focus:ring-2 focus:ring-[#21295A]/10"
                        id="blocked-by-name"
                        placeholder="Your name"
                        // Pre-filled from your login — edit this if you're blocking on
                        // behalf of someone else using a shared login.
                        type="text"
                        value={blockedByName}
                        onChange={e => setBlockedByName(e.target.value)}
                      />
                    </div>
                  </>
                )}
              </div>
            </div>
          )}

          {/* Cancellation Reason - shown after "Cancel Booking" is clicked, in place of the action buttons */}
          {showCancelReason && (
            <div className="mb-5">
              <h3 className="mb-3 text-[15px] font-semibold text-[#21295A]">
                Cancellation Reason <span className="text-[13px] font-normal text-gray-400">(optional)</span>
              </h3>
              <textarea
                className="w-full rounded-xl border border-[#B3DADA] bg-white px-4 py-3 text-[14px] text-[#21295A] outline-none transition-all focus:border-[#21295A] focus:ring-2 focus:ring-[#21295A]/10"
                maxLength={500}
                placeholder="Why is this booking being cancelled?"
                rows={3}
                value={cancelReason}
                onChange={e => setCancelReason(e.target.value)}
              />
            </div>
          )}

          {/* Shift Lane picker - shown after "Shift Lane" is clicked, in place of the action buttons */}
          {showShiftPicker && (
            <div className="mb-5">
              <h3 className="mb-3 text-[15px] font-semibold text-[#21295A]">Shift to Another Lane</h3>
              {availableLanesToShift.length === 0 ? (
                <p className="rounded-xl border border-[#B3DADA] bg-gray-50 px-4 py-3 text-[13px] text-gray-500">
                  No other lane of the same type is available at this time.
                </p>
              ) : (
                <div className="mb-3 grid grid-cols-3 gap-2">
                  {availableLanesToShift.map(option => (
                    <button
                      key={option.slotCode}
                      className={`rounded-xl border px-3 py-2.5 text-[13px] font-semibold transition-all ${
                        selectedShiftSlotCode === option.slotCode
                          ? 'border-[#21295A] bg-[#21295A] text-white'
                          : 'border-[#B3DADA] bg-white text-[#21295A] hover:bg-gray-50'
                      }`}
                      type="button"
                      onClick={() => setSelectedShiftSlotCode(option.slotCode)}
                    >
                      Lane {option.laneNo}
                    </button>
                  ))}
                </div>
              )}
              <label
                className="mb-1 block text-[11px] font-semibold uppercase tracking-wider text-gray-500"
                htmlFor="shift-reason"
              >
                Reason <span className="text-red-500">*</span>
              </label>
              <textarea
                className="w-full rounded-xl border border-[#B3DADA] bg-white px-4 py-3 text-[14px] text-[#21295A] outline-none transition-all focus:border-[#21295A] focus:ring-2 focus:ring-[#21295A]/10"
                id="shift-reason"
                maxLength={500}
                placeholder="Why is this booking being shifted? (e.g. Lane 3 has an issue)"
                rows={3}
                value={shiftReason}
                onChange={e => setShiftReason(e.target.value)}
              />
            </div>
          )}

          {/* Action Buttons - Only show for StanceBeam admins */}
          <div className="flex justify-center gap-3">
            {showCancelReason ? (
              <>
                <button
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-red-600 px-4 py-3 text-[14px] font-medium text-white shadow-lg shadow-red-600/20 transition-all hover:scale-[1.02] hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:scale-100"
                  disabled={isLoading}
                  onClick={handleConfirmCancel}
                >
                  {isLoading ? (
                    <>
                      <LoaderSpinner className="text-white" size="sm" />
                      Processing...
                    </>
                  ) : (
                    'Confirm Cancellation'
                  )}
                </button>
                <button
                  className="rounded-xl border-2 border-[#B3DADA] px-4 py-3 text-[14px] font-medium text-[#21295A] transition-all hover:scale-[1.02] hover:border-[#21295A] hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:scale-100"
                  disabled={isLoading}
                  onClick={() => {
                    setShowCancelReason(false);
                    setCancelReason('');
                  }}
                >
                  Keep Booking
                </button>
              </>
            ) : showShiftPicker ? (
              <>
                <button
                  className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#21295A] px-4 py-3 text-[14px] font-medium text-white shadow-lg shadow-[#21295A]/20 transition-all hover:scale-[1.02] hover:bg-[#2d3570] hover:shadow-xl hover:shadow-[#21295A]/30 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:scale-100"
                  disabled={isLoading || !selectedShiftSlotCode || !shiftReason.trim()}
                  onClick={() => onShiftLane(selectedShiftSlotCode, shiftReason.trim())}
                >
                  {isLoading ? (
                    <>
                      <LoaderSpinner className="text-white" size="sm" />
                      Shifting...
                    </>
                  ) : (
                    'Confirm Shift'
                  )}
                </button>
                <button
                  className="rounded-xl border-2 border-[#B3DADA] px-4 py-3 text-[14px] font-medium text-[#21295A] transition-all hover:scale-[1.02] hover:border-[#21295A] hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:scale-100"
                  disabled={isLoading}
                  onClick={() => {
                    setShowShiftPicker(false);
                    setSelectedShiftSlotCode('');
                    setShiftReason('');
                  }}
                >
                  Back
                </button>
              </>
            ) : (
              <PermissionGate module={ACCESS_SCOPES.slots}>
                {isAvailable && availableAction === 'block' && (
                  <button
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#21295A] px-4 py-3 text-[14px] font-medium text-white shadow-lg shadow-[#21295A]/20 transition-all hover:scale-[1.02] hover:bg-[#2d3570] hover:shadow-xl hover:shadow-[#21295A]/30 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:scale-100"
                    disabled={isLoading || !selectedReason || !customReason.trim() || customReason.length > 500}
                    onClick={() => {
                      const reason = `${selectedReason}: ${customReason.trim()}`;
                      onBlockSlot(reason, blockedByName.trim());
                    }}
                  >
                    {isLoading ? (
                      <>
                        <LoaderSpinner className="text-white" size="sm" />
                        Processing...
                      </>
                    ) : (
                      <>
                        <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path
                            d="M12 15v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2zm10-10V7a4 4 0 00-8 0v4h8z"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                          />
                        </svg>
                        Block Slot
                      </>
                    )}
                  </button>
                )}

                {isAvailable && availableAction === 'book' && (
                  <button
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#21295A] px-4 py-3 text-[14px] font-medium text-white shadow-lg shadow-[#21295A]/20 transition-all hover:scale-[1.02] hover:bg-[#2d3570] hover:shadow-xl hover:shadow-[#21295A]/30 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:scale-100"
                    disabled={isLoading || !canSubmitBooking}
                    onClick={handleSubmitBooking}
                  >
                    {isLoading ? (
                      <>
                        <LoaderSpinner className="text-white" size="sm" />
                        Booking...
                      </>
                    ) : (
                      <>
                        <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path
                            d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                            strokeWidth={2}
                          />
                        </svg>
                        Book Slot
                      </>
                    )}
                  </button>
                )}

                {isBlocked && slot.source === 'series' ? (
                  <div className="flex w-full flex-col gap-2 sm:flex-row">
                    <button
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border-2 border-[#21295A]/20 px-3 py-3 text-[13px] font-medium text-[#21295A] transition-all hover:bg-[#21295A]/5 disabled:cursor-not-allowed disabled:opacity-60"
                      disabled={isLoading}
                      type="button"
                      onClick={onSkipOccurrence}
                    >
                      Skip this date
                    </button>
                    <button
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl border-2 border-[#21295A]/20 px-3 py-3 text-[13px] font-medium text-[#21295A] transition-all hover:bg-[#21295A]/5 disabled:cursor-not-allowed disabled:opacity-60"
                      disabled={isLoading}
                      type="button"
                      onClick={onEditSeries}
                    >
                      Edit series…
                    </button>
                    <button
                      className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-red-600 px-3 py-3 text-[13px] font-medium text-white transition-all hover:bg-red-700 disabled:cursor-not-allowed disabled:opacity-60"
                      disabled={isLoading}
                      type="button"
                      onClick={onCancelSeries}
                    >
                      Cancel series
                    </button>
                  </div>
                ) : (
                  isBlocked && (
                    <button
                      className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-[#21295A] px-4 py-3 text-[14px] font-medium text-white shadow-lg shadow-[#21295A]/20 transition-all hover:scale-[1.02] hover:bg-[#2d3570] hover:shadow-xl hover:shadow-[#21295A]/30 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:scale-100"
                      disabled={isLoading}
                      onClick={onUnblockSlot}
                    >
                      {isLoading ? (
                        <>
                          <LoaderSpinner className="text-white" size="sm" />
                          Processing...
                        </>
                      ) : (
                        <>
                          <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path
                              d="M8 11V7a4 4 0 118 0m-4 8v2m-6 4h12a2 2 0 002-2v-6a2 2 0 00-2-2H6a2 2 0 00-2 2v6a2 2 0 002 2z"
                              strokeLinecap="round"
                              strokeLinejoin="round"
                              strokeWidth={2}
                            />
                          </svg>
                          Unblock Slot
                        </>
                      )}
                    </button>
                  )
                )}

                {canShiftLane && (
                  <button
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl border-2 border-[#21295A]/20 px-4 py-3 text-[14px] font-medium text-[#21295A] transition-all hover:scale-[1.02] hover:bg-[#21295A]/5 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:scale-100"
                    disabled={isLoading}
                    title="Shift is available until 6 minutes before the session starts"
                    onClick={() => setShowShiftPicker(true)}
                  >
                    <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path
                        d="M8 7h12m0 0l-4-4m4 4l-4 4M16 17H4m0 0l4 4m-4-4l4-4"
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        strokeWidth={2}
                      />
                    </svg>
                    Shift Lane
                  </button>
                )}

                {canCancelBooking && (
                  <button
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl border-2 border-red-200 px-4 py-3 text-[14px] font-medium text-red-600 transition-all hover:scale-[1.02] hover:bg-red-50 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:scale-100"
                    disabled={isLoading}
                    title="Cancel is available until 6 minutes before the session starts"
                    onClick={() => setShowCancelReason(true)}
                  >
                    <svg className="h-5 w-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path d="M6 18L18 6M6 6l12 12" strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} />
                    </svg>
                    Cancel Booking
                  </button>
                )}
              </PermissionGate>
            )}

            <button
              className="rounded-xl border-2 border-[#B3DADA] px-4 py-3 text-[14px] font-medium text-[#21295A] transition-all hover:scale-[1.02] hover:border-[#21295A] hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-60 disabled:hover:scale-100"
              disabled={isLoading}
              onClick={onClose}
            >
              Close
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};

export default SlotDetailsModal;
