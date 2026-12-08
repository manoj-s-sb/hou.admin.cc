import { useEffect, useState } from 'react';

import {
  CreditCard,
  User,
  CheckCircle,
  // XCircle,
  ChevronDown,
  ChevronUp,
  // BookOpen,
  Shield,
  // Ban,
  Calendar,
  Mail,
  X,
  Activity,
  TrendingUp,
  Phone,
} from 'lucide-react';
import { useDispatch, useSelector } from 'react-redux';
import { useParams, useNavigate, useLocation } from 'react-router-dom';

import LoaderComponent from '../../components/Loader';
import SectionTitle from '../../components/SectionTitle';
import CreditWalletModal from '../../components/wallet/CreditWalletModal';
import countries from '../../constants/countries.json';
import endpoints from '../../constants/endpoints';
import { getRelationshipLabel } from '../../constants/relationship';
import { buildRoute, ROUTES } from '../../constants/routes';
import { getFacilityCode } from '../../constants/user';
import { ACCESS_SCOPES, canWrite } from '../../rbac';
import api from '../../services';
import { getSingleMemberDetails } from '../../store/members/api';
import { MemberDetailsResponse } from '../../store/members/types';
import { AppDispatch, RootState } from '../../store/store';
import { WalletTransactionListResponse } from '../../store/wallet/types';
import { billingCycleLabel } from '../../utils/billingCycle';

import AdminNotesSection from './components/AdminNotesSection';
import SendEmailSection from './components/SendEmailSection';

interface HealthDeclarationItem {
  id: string;
  selectedOption?: string;
  selectedOptions?: string;
}

const SUBSCRIPTION_STATUS_META: Record<string, { label: string; cls: string }> = {
  active: { label: 'Active', cls: 'bg-[rgba(59,143,62,0.15)] text-[#3b8f3e]' },
  resumed: { label: 'Resumed', cls: 'bg-[rgba(59,143,62,0.15)] text-[#3b8f3e]' },
  pendingactivation: { label: 'Pending Activation', cls: 'bg-amber-100 text-amber-700' },
  paused: { label: 'Paused', cls: 'bg-orange-100 text-orange-700' },
  past_due: { label: 'Past Due', cls: 'bg-red-100 text-red-700' },
  canceled: { label: 'Canceled', cls: 'bg-red-100 text-red-700' },
  cancelled: { label: 'Cancelled', cls: 'bg-red-100 text-red-700' },
};

const subscriptionStatusMeta = (status?: string): { label: string; cls: string } =>
  SUBSCRIPTION_STATUS_META[(status || '').toLowerCase()] || { label: 'Inactive', cls: 'bg-gray-100 text-gray-600' };

/** Collapsed-by-default section card — click the header to expand, same
 * accordion pattern (chevron + max-height transition) already used by the
 * Slot Usage & Cycle Details / Additional Members lists further down this
 * page, just for a single section instead of a list of rows. */
const CollapsibleCard: React.FC<{
  icon: React.ReactNode;
  title: string;
  children: React.ReactNode;
}> = ({ icon, title, children }) => {
  const [isOpen, setIsOpen] = useState(false);
  return (
    <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
      <button
        className="flex w-full items-center justify-between bg-white px-4 py-2 text-left transition-colors hover:bg-gray-50 sm:px-6 sm:py-3"
        type="button"
        onClick={() => setIsOpen(v => !v)}
      >
        <div className="flex items-center">
          {icon}
          <h2 className="text-lg font-semibold text-gray-900">{title}</h2>
        </div>
        {isOpen ? <ChevronUp className="h-5 w-5 text-gray-400" /> : <ChevronDown className="h-5 w-5 text-gray-400" />}
      </button>
      <div
        className={`overflow-hidden transition-all duration-300 ease-in-out ${
          isOpen ? 'max-h-[3000px] opacity-100' : 'max-h-0 opacity-0'
        }`}
      >
        <div className="border-t border-gray-200 px-4 py-3 sm:px-6 sm:py-4">{children}</div>
      </div>
    </div>
  );
};

const ViewMembers = () => {
  const { memberDetails, isLoading } = useSelector((state: RootState) => state.members) as {
    memberDetails: MemberDetailsResponse | null;
    isLoading: boolean;
  };
  const dispatch = useDispatch<AppDispatch>();
  const navigate = useNavigate();
  const location = useLocation();
  const listSearch = (location.state as { listSearch?: string } | null)?.listSearch ?? '';
  // The centre this member was viewed from — passed via navigation state (the row-click
  // navigate() in members/index.tsx), falling back to the current facility scope so a
  // direct/refreshed visit still resolves. Without this, "Back" would fall through to
  // the global (non-centre-scoped) /members route, which is gated behind Coming Soon.
  const backFacilityCode = (location.state as { facilityCode?: string } | null)?.facilityCode || getFacilityCode();
  const backPath = backFacilityCode
    ? `${buildRoute.centreModule(backFacilityCode, 'members')}${listSearch}`
    : `${ROUTES.MEMBERS.path}${listSearch}`;
  const [isImageModalOpen, setIsImageModalOpen] = useState(false);
  const [expandedCycles, setExpandedCycles] = useState<number[]>([]);
  const [showAllCycles, setShowAllCycles] = useState(false);
  const [expandedMembers, setExpandedMembers] = useState<string[]>([]);
  // No dedicated "get balance" endpoint exists — derived from this member's
  // most recent wallet transaction (the list endpoint's newest-first row's
  // `balanceAfter`). null while unresolved, 0 once confirmed no wallet yet.
  const [walletBalance, setWalletBalance] = useState<number | null>(null);
  const [isWalletLoading, setIsWalletLoading] = useState(false);
  const [isCreditModalOpen, setIsCreditModalOpen] = useState(false);
  // Gated on the Wallet module's own edit permission, not Members-edit or
  // superadmin — crediting is a real financial action (adds money without
  // taking any in), so it's granted independently of who can edit a member's
  // profile. Must match the backend's own check (wallets/api/wallet_routes.py).
  const canCreditWallet = canWrite(ACCESS_SCOPES.walletTransactions);
  // A member who hasn't completed activation yet (no confirmed subscription)
  // shouldn't be credited — there's nothing active for the credit to apply to.
  const isPendingActivation = memberDetails?.subscription?.subscriptionStatus === 'pendingactivation';

  const { userId } = useParams();

  const refreshWalletBalance = () => {
    if (!userId) return;
    setIsWalletLoading(true);
    // Called directly (not via the `wallet` Redux slice's listWalletTransactions
    // thunk) — that slice is shared with the Wallet Transactions list page, and
    // this lookup's limit:1 would overwrite its pagination state if dispatched.
    // No facilityCode here on purpose: userId alone already scopes this to
    // exactly one member, and combining it with a facilityCode ANDs both
    // conditions server-side — if backFacilityCode ever mismatched this
    // member's actual centre, the balance would silently come back empty.
    api
      .post(endpoints.wallets.transactionsList, { userId, page: 1, limit: 1 })
      .then(res => {
        const response: WalletTransactionListResponse = res.data?.data;
        setWalletBalance(response.transactions[0]?.balanceAfter ?? 0);
      })
      .catch(() => setWalletBalance(null))
      .finally(() => setIsWalletLoading(false));
  };

  const getCountryDialCode = (countryCode: string | undefined) => {
    if (!countryCode) return '';

    const rawCountryCode = String(countryCode).toUpperCase();

    // Try matching by ISO code first
    const countryByCode = (countries as { code: string; dialCode: string; name: string }[]).find(
      c => c.code === rawCountryCode
    );
    if (countryByCode?.dialCode) {
      return countryByCode.dialCode as string;
    }

    // Fallback: try matching by country name (case-insensitive)
    const countryByName = (countries as { code: string; dialCode: string; name: string }[]).find(
      c => typeof c.name === 'string' && c.name.toLowerCase() === String(rawCountryCode).toLowerCase()
    );

    return (countryByName?.dialCode as string) || '';
  };

  const toggleCycle = (cycleNumber: number) => {
    setExpandedCycles(prev =>
      prev.includes(cycleNumber) ? prev.filter(num => num !== cycleNumber) : [...prev, cycleNumber]
    );
  };

  const toggleMember = (memberId: string) => {
    setExpandedMembers(prev => (prev.includes(memberId) ? prev.filter(id => id !== memberId) : [...prev, memberId]));
  };

  useEffect(() => {
    dispatch(getSingleMemberDetails({ userId: userId as string }));
  }, [dispatch, userId]);

  useEffect(() => {
    refreshWalletBalance();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId]);

  const formatDate = (dateString: string | null) => {
    if (!dateString) {
      return '-';
    }
    const date = new Date(dateString);
    return date.toLocaleDateString('en-US', {
      year: 'numeric',
      month: 'long',
      day: 'numeric',
    });
  };

  if (isLoading) {
    return <LoaderComponent size="lg" variant="page" />;
  }

  if (!memberDetails) {
    return (
      <div className="flex min-h-screen items-center justify-center">
        <div className="text-center">
          <p className="text-lg text-gray-500">No member details found</p>
          <button className="mt-4 font-medium text-blue-600 hover:text-blue-700" onClick={() => navigate(backPath)}>
            Go back to members list
          </button>
        </div>
      </div>
    );
  }

  // Helper function to get health declaration value (primary member)
  const getHealthDeclarationValue = (id: string) => {
    const list = memberDetails.userProfile?.healthDeclaration as HealthDeclarationItem[] | undefined;
    if (!list) return 'N/A';
    const item = list.find(h => h.id === id);
    return item?.selectedOption || item?.selectedOptions || 'N/A';
  };

  // Helper to get health declaration value for any userProfile (e.g. additional members)
  const getHealthDeclarationValueForProfile = (
    userProfile: { healthDeclaration?: HealthDeclarationItem[] } | null | undefined,
    id: string
  ) => {
    const item = userProfile?.healthDeclaration?.find(h => h.id === id);
    return item?.selectedOption ?? item?.selectedOptions ?? 'N/A';
  };

  return (
    <div className="min-h-screen bg-gray-50 px-3 py-4 sm:px-4 sm:py-6 lg:px-8 lg:py-8">
      <div className="mx-auto w-full">
        <SectionTitle
          description="View member subscription details and account information"
          inputPlaceholder=""
          search={false}
          title="Member Details"
          value=""
          onBackClick={() => navigate(backPath)}
          onSearch={() => undefined}
        />

        {/* Unified Content Layout */}
        <div className="space-y-3 sm:space-y-4">
          {/* Member Header Card — identity + wallet balance/action, one banner */}
          <div className="overflow-hidden rounded-xl border border-gray-200 shadow-sm">
            <div
              className="px-4 py-6 sm:px-6 sm:py-8"
              style={{ backgroundImage: 'linear-gradient(159.87deg, #212A5A 5.25%, #3B4FA0 97.01%)' }}
            >
              <div className="flex flex-col items-center sm:flex-row sm:items-center sm:justify-between">
                <div className="flex items-center space-x-4">
                  <div className="relative">
                    {memberDetails.profileImageUrl ? (
                      <button
                        className="h-20 w-20 cursor-pointer overflow-hidden rounded-[24px] border border-[#cbcbcb] bg-white object-cover p-0 shadow-xl transition-transform hover:scale-105 sm:h-24 sm:w-24"
                        type="button"
                        onClick={() => setIsImageModalOpen(true)}
                      >
                        <img
                          alt={`${memberDetails.firstName} ${memberDetails.lastName}`}
                          className="h-full w-full object-cover"
                          src={memberDetails.profileImageUrl}
                        />
                      </button>
                    ) : (
                      <div className="flex h-20 w-20 items-center justify-center rounded-[24px] border border-[#cbcbcb] bg-white shadow-xl sm:h-24 sm:w-24">
                        <User className="h-12 w-12 text-[#336DC2] sm:h-14 sm:w-14" />
                      </div>
                    )}
                    {memberDetails.isActivePlayer && (
                      <div className="absolute -bottom-px -right-1 flex h-7 w-7 items-center justify-center rounded-full border-[3px] border-white bg-[#3b8f3e] shadow-lg">
                        <CheckCircle className="h-4 w-4 text-white" />
                      </div>
                    )}
                  </div>
                  <div>
                    <h1 className="text-xl font-bold text-white sm:text-2xl">
                      {memberDetails.firstName} {memberDetails.lastName}
                    </h1>
                    <div className="mt-1 flex items-center text-blue-50">
                      <Mail className="mr-1.5 h-4 w-4" />
                      <p className="text-sm">{memberDetails.email}</p>
                    </div>
                    {memberDetails.userProfile?.phone && (
                      <div className="mt-1 flex items-center text-blue-50">
                        <Phone className="mr-1.5 h-4 w-4" />
                        <p className="text-sm">
                          {`${getCountryDialCode(memberDetails.countryCode) ? `${getCountryDialCode(memberDetails.countryCode)} ` : ''}${memberDetails.userProfile.phone}`.trim()}
                        </p>
                      </div>
                    )}
                    <div className="mt-2 flex items-center gap-4 text-sm text-blue-50">
                      <div className="flex items-center">
                        <Calendar className="mr-1.5 h-4 w-4" />
                        <span> {formatDate(memberDetails.subscription.paymentProcessedAt)}</span>
                      </div>
                    </div>
                  </div>
                </div>
                <div className="mt-4 flex flex-col items-center gap-3 sm:mt-0 sm:items-end">
                  <div className="text-center sm:text-right">
                    <p className="mb-1 text-xs font-semibold uppercase tracking-wide text-white">Wallet Balance</p>
                    <p className="text-2xl font-semibold text-[#FEC13F]">
                      {isWalletLoading || walletBalance === null ? '—' : `$${walletBalance.toFixed(2)}`}
                    </p>
                  </div>
                  <button
                    className="rounded-xl border border-[#21295A] bg-white px-4 py-2.5 text-[13px] font-semibold text-[#21295A] shadow-sm transition hover:bg-gray-50 disabled:cursor-not-allowed disabled:opacity-40"
                    disabled={!canCreditWallet || isPendingActivation}
                    title={
                      isPendingActivation
                        ? "This member's subscription is still Pending Activation — wallet credit is available once it's active."
                        : canCreditWallet
                          ? undefined
                          : "You don't have permission to credit a wallet."
                    }
                    type="button"
                    onClick={() => canCreditWallet && !isPendingActivation && setIsCreditModalOpen(true)}
                  >
                    Add Credit
                  </button>
                </div>
              </div>
            </div>
          </div>

          {/* Subscription Details Card */}
          <CollapsibleCard icon={<CreditCard className="mr-2 h-5 w-5 text-blue-600" />} title="Subscription Details">
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
              <div className="rounded-xl border border-[#cbcbcb] bg-[rgba(203,203,203,0.2)] p-3">
                <p className="mb-1.5 text-xs font-medium uppercase text-[#6e6e6e]">Status</p>
                <span
                  className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-semibold ${subscriptionStatusMeta(memberDetails.subscription.subscriptionStatus).cls}`}
                >
                  {subscriptionStatusMeta(memberDetails.subscription.subscriptionStatus).label}
                </span>
              </div>
              <div className="rounded-xl border border-[#cbcbcb] bg-[rgba(203,203,203,0.2)] p-3">
                <p className="mb-1.5 text-xs font-medium uppercase text-[#6e6e6e]">Subscription Code</p>
                <p className="text-base font-semibold capitalize text-[#202020]">
                  {memberDetails.subscription.subscriptionCode}
                </p>
              </div>
              <div className="rounded-xl border border-[#cbcbcb] bg-[rgba(203,203,203,0.2)] p-3">
                <p className="mb-1.5 text-xs font-medium uppercase text-[#6e6e6e]">Billing Cycle</p>
                <p className="text-base font-semibold capitalize text-[#202020]">
                  {billingCycleLabel(memberDetails.subscription.billingCycle)}
                </p>
              </div>
              <div className="rounded-xl border border-[#cbcbcb] bg-[rgba(203,203,203,0.2)] p-3">
                <p className="mb-1.5 text-xs font-medium uppercase text-[#6e6e6e]">Current Period Start</p>
                <p className="text-base font-semibold text-[#202020]">
                  {formatDate(memberDetails.subscription.currentPeriodStart)}
                </p>
              </div>
              <div className="rounded-xl border border-[#cbcbcb] bg-[rgba(203,203,203,0.2)] p-3">
                <p className="mb-1.5 text-xs font-medium uppercase text-[#6e6e6e]">Current Period End</p>
                <p className="text-base font-semibold text-[#202020]">
                  {formatDate(memberDetails.subscription.currentPeriodEnd)}
                </p>
              </div>
              <div className="rounded-xl border border-[#cbcbcb] bg-[rgba(203,203,203,0.2)] p-3">
                <p className="mb-1.5 text-xs font-medium uppercase text-[#6e6e6e]">Next Billing Date</p>
                <p className="text-base font-semibold text-[#202020]">
                  {formatDate(memberDetails.subscription.currentPeriodEnd)}
                </p>
              </div>
              <div className="rounded-xl border border-[#3b8f3e] bg-[#ebf4eb] p-3">
                <p className="mb-1.5 text-xs font-medium uppercase text-[#6e6e6e]">Pricing</p>
                <p className="text-base font-semibold text-[#3b8f3e]">$ {memberDetails.pricing.totalPrice} USD</p>
                <p className="mt-1 text-xs text-[#6e6e6e]">
                  {billingCycleLabel(memberDetails.subscription.billingCycle)}
                </p>
              </div>
            </div>
          </CollapsibleCard>

          {/* Slot Usage & Cycle Details - Accordion Style */}
          {memberDetails.slotUsageTable?.cycles &&
            (() => {
              const statusMeta: Record<string, { label: string; cls: string }> = {
                active: { label: 'Active', cls: 'bg-green-100 text-green-700' },
                completed: { label: 'Completed', cls: 'bg-gray-100 text-gray-600' },
                cancelled: { label: 'Cancelled', cls: 'bg-red-100 text-red-700' },
                // Every cycle a pause touches reads the same "On Hold" either way —
                // whether the pause started mid-cycle, ended mid-cycle, or ran the
                // whole cycle isn't something an admin needs the badge to spell out
                // (the Hold From → Hold Until dates below already show that).
                hold_started: { label: 'On Hold', cls: 'bg-orange-100 text-orange-700' },
                on_hold: { label: 'On Hold', cls: 'bg-orange-100 text-orange-700' },
                hold_ended: { label: 'On Hold', cls: 'bg-orange-100 text-orange-700' },
              };
              const fmt = (d: string | null) =>
                d ? new Date(d).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' }) : '—';
              const { summary } = memberDetails.slotUsageTable;
              const totalPurchasedFromCycles = memberDetails.slotUsageTable.cycles.reduce(
                (sum: number, c) => sum + (c.purchasedSlotCount ?? 0),
                0
              );
              // The backend returns cycles oldest-first; show newest (current/active) first instead,
              // so it's visible without needing "Show More" — older cycles trail off below it.
              const orderedCycles = [...memberDetails.slotUsageTable.cycles].reverse();

              return (
                <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
                  <div className="border-b border-gray-200 px-4 py-3 sm:px-6">
                    <div className="flex items-center justify-between">
                      <div className="flex items-center gap-2">
                        <Activity className="h-5 w-5 text-blue-600" />
                        <h2 className="text-[15px] font-semibold text-gray-900">Slot Usage & Cycle Details</h2>
                      </div>
                      <span className="text-[13px] text-gray-500">
                        Total Cycles:{' '}
                        <span className="font-semibold text-blue-600">
                          {memberDetails.slotUsageTable.cycles.length}
                        </span>
                      </span>
                    </div>
                  </div>

                  <div className="px-4 py-3 sm:px-6 sm:py-4">
                    <div className="space-y-2">
                      {(showAllCycles ? orderedCycles : orderedCycles.slice(0, 5)).map((cycle, index: number) => {
                        const isExpanded = expandedCycles.includes(cycle.cycleNumber);
                        const meta = statusMeta[cycle.status] ?? {
                          label: cycle.status,
                          cls: 'bg-gray-100 text-gray-600',
                        };
                        const hasHold = ['hold_started', 'on_hold', 'hold_ended'].includes(cycle.status);
                        const purchasedInCycle = cycle.purchasedSlotCount ?? 0;

                        return (
                          <div key={index} className="overflow-hidden rounded-lg border border-gray-200 bg-white">
                            {/* Collapsed row */}
                            <button
                              className="w-full text-left transition-colors hover:bg-gray-50"
                              type="button"
                              onClick={() => toggleCycle(cycle.cycleNumber)}
                            >
                              <div className="flex items-center justify-between px-4 py-3">
                                <div className="flex items-center gap-3">
                                  <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-blue-50">
                                    <TrendingUp className="h-4 w-4 text-blue-600" />
                                  </div>
                                  <span className="text-[13px] font-bold text-gray-900">Cycle {cycle.cycleNumber}</span>
                                  <span className="text-[11px] font-medium uppercase tracking-wide text-gray-400">
                                    {billingCycleLabel(cycle.billingCycle)}
                                  </span>
                                  <span className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${meta.cls}`}>
                                    {meta.label}
                                  </span>
                                  {cycle.planChange && (
                                    <span className="rounded-full bg-purple-100 px-2.5 py-0.5 text-[11px] font-semibold text-purple-700">
                                      {cycle.planChange.type === 'upgrade' ? '↑' : '↓'} {cycle.planChange.from} →{' '}
                                      {cycle.planChange.to}
                                    </span>
                                  )}
                                </div>
                                <div className="flex items-center gap-4">
                                  <div className="hidden items-center gap-4 sm:flex">
                                    {[
                                      { label: 'Available', value: cycle.totalAvailable, color: 'text-gray-700' },
                                      { label: 'Used', value: cycle.slotsUsed, color: 'text-gray-700' },
                                      { label: 'Remaining', value: cycle.unused, color: 'text-gray-700' },
                                      { label: 'Purchased', value: purchasedInCycle, color: 'text-violet-600' },
                                    ].map(s => (
                                      <div key={s.label} className="text-right">
                                        <p className="text-[10px] text-gray-400">{s.label}</p>
                                        <p className={`text-[13px] font-bold ${s.color}`}>{s.value}</p>
                                      </div>
                                    ))}
                                  </div>
                                  {isExpanded ? (
                                    <ChevronUp className="h-4 w-4 text-gray-400" />
                                  ) : (
                                    <ChevronDown className="h-4 w-4 text-gray-400" />
                                  )}
                                </div>
                              </div>
                            </button>

                            {/* Expanded content */}
                            <div
                              className={`overflow-hidden transition-all duration-300 ease-in-out ${isExpanded ? 'max-h-[600px] opacity-100' : 'max-h-0 opacity-0'}`}
                            >
                              <div className="border-t border-gray-100 bg-gray-50 px-4 py-4">
                                {/* Status-specific banners */}
                                {cycle.status === 'cancelled' && cycle.cancelledAt && (
                                  <div className="mb-3 flex items-center gap-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2">
                                    <span className="text-[11px] font-medium text-red-600">Cancelled on</span>
                                    <span className="text-[12px] font-semibold text-red-700">
                                      {fmt(cycle.cancelledAt)}
                                    </span>
                                  </div>
                                )}
                                {hasHold && (cycle.holdFrom || cycle.holdUntil) && (
                                  <div className="mb-3 flex items-center gap-2 rounded-lg border border-orange-200 bg-orange-50 px-3 py-2">
                                    <span className="text-[11px] font-medium text-orange-600">Hold period:</span>
                                    <span className="text-[12px] font-semibold text-orange-700">
                                      {fmt(cycle.holdFrom)} → {fmt(cycle.holdUntil)}
                                    </span>
                                  </div>
                                )}
                                {cycle.planChange && (
                                  <div className="mb-3 flex items-center gap-2 rounded-lg border border-purple-200 bg-purple-50 px-3 py-2">
                                    <span className="text-[11px] font-medium text-purple-600">Plan change:</span>
                                    <span className="text-[12px] font-semibold capitalize text-purple-700">
                                      {cycle.planChange.type} — {cycle.planChange.from} → {cycle.planChange.to}
                                    </span>
                                    {cycle.planChange.effectiveDate && (
                                      <span className="text-[11px] text-purple-500">
                                        ({fmt(cycle.planChange.effectiveDate)})
                                      </span>
                                    )}
                                  </div>
                                )}

                                {/* Slot breakdown */}
                                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
                                  {[
                                    { label: 'New Slots', value: cycle.newSlots, color: 'text-blue-600' },
                                    {
                                      label: 'Carried Over',
                                      value: cycle.carriedFromPrevious,
                                      color: 'text-purple-600',
                                    },
                                    { label: 'Total Available', value: cycle.totalAvailable, color: 'text-green-600' },
                                    { label: 'Slots Used', value: cycle.slotsUsed, color: 'text-orange-600' },
                                    { label: 'Remaining', value: cycle.unused, color: 'text-teal-600' },
                                    { label: 'Purchased Slots', value: purchasedInCycle, color: 'text-violet-600' },
                                  ].map(stat => (
                                    <div
                                      key={stat.label}
                                      className="flex flex-col items-center rounded-lg border border-gray-100 bg-white px-3 py-3 shadow-sm"
                                    >
                                      <p className="mb-1 text-[10px] font-medium uppercase tracking-wide text-gray-400">
                                        {stat.label}
                                      </p>
                                      <p className={`text-[22px] font-bold ${stat.color}`}>{stat.value}</p>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            </div>
                          </div>
                        );
                      })}
                    </div>

                    {/* Show more / less */}
                    {memberDetails.slotUsageTable.cycles.length > 5 && (
                      <button
                        className="mt-1 w-full rounded-lg border border-gray-200 py-2 text-[13px] font-medium text-gray-500 transition hover:bg-gray-50"
                        type="button"
                        onClick={() => setShowAllCycles(prev => !prev)}
                      >
                        {showAllCycles
                          ? 'Show Less'
                          : `Show ${memberDetails.slotUsageTable.cycles.length - 5} More Cycles`}
                      </button>
                    )}

                    {/* Summary totals */}
                    {summary && (
                      <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl border border-[#336dc2] bg-[rgba(51,109,194,0.15)] px-4 py-3 sm:grid-cols-4">
                        {[
                          { label: 'Total New Slots', value: summary.totalNewSlots },
                          { label: 'Total Used', value: summary.totalUsed },
                          { label: 'Current Unused', value: summary.currentUnused },
                          { label: 'Total Purchased', value: totalPurchasedFromCycles },
                        ].map(s => (
                          <div key={s.label} className="text-center">
                            <p className="text-[10px] font-medium uppercase tracking-wide text-[#6e6e6e]">{s.label}</p>
                            <p className="text-[18px] font-bold text-[#21295a]">{s.value}</p>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                </div>
              );
            })()}

          {/* Player Profile Section */}
          {memberDetails.playerProfile && (
            <CollapsibleCard icon={<User className="mr-2 h-5 w-5 text-blue-600" />} title="Player Profile">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Player Status</p>
                  <p className="text-base font-semibold capitalize text-gray-900">
                    {memberDetails.playerProfile.playerStatus || 'N/A'}
                  </p>
                </div>
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Experience Level</p>
                  <p className="text-base font-semibold capitalize text-gray-900">
                    {memberDetails.playerProfile.experienceLevel || 'N/A'}
                  </p>
                </div>
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Batting Hand</p>
                  <p className="text-base font-semibold capitalize text-gray-900">
                    {memberDetails.playerProfile.battingHand || 'N/A'}
                  </p>
                </div>
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Batsman Type</p>
                  <p className="text-base font-semibold capitalize text-gray-900">
                    {memberDetails.playerProfile.batsmanType || 'N/A'}
                  </p>
                </div>
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Bowling Hand</p>
                  <p className="text-base font-semibold capitalize text-gray-900">
                    {memberDetails.playerProfile.bowlingHand || 'N/A'}
                  </p>
                </div>
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Bowler Role</p>
                  <p className="text-base font-semibold capitalize text-gray-900">
                    {memberDetails.playerProfile.bowlerRole || 'N/A'}
                  </p>
                </div>
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Bowler Type</p>
                  <p className="text-base font-semibold capitalize text-gray-900">
                    {memberDetails.playerProfile.bowlerType || 'N/A'}
                  </p>
                </div>
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-4 sm:col-span-2">
                  <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Cricketing Goal</p>
                  <p className="text-base font-semibold capitalize text-gray-900">
                    {memberDetails.playerProfile.cricketingGoal || 'N/A'}
                  </p>
                </div>
              </div>
            </CollapsibleCard>
          )}

          {/* Personal & Health Profile Section */}
          {memberDetails.userProfile && (
            <CollapsibleCard icon={<Shield className="mr-2 h-5 w-5 text-blue-600" />} title="Personal & Health Profile">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Gender</p>
                  <p className="text-base font-semibold capitalize text-gray-900">
                    {memberDetails.userProfile.gender || 'N/A'}
                  </p>
                </div>
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Phone</p>
                  <p className="text-base font-semibold text-gray-900">
                    {(() => {
                      const { countryCode } = memberDetails;
                      const dialCode = getCountryDialCode(countryCode);
                      const { phone } = memberDetails.userProfile;

                      if (!dialCode && !phone) {
                        return 'N/A';
                      }

                      const formatted = `${dialCode && phone ? `${dialCode} ` : ''}${phone || ''}`.trim();
                      return formatted || 'N/A';
                    })()}
                  </p>
                </div>
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Date of Birth</p>
                  <p className="text-base font-semibold text-gray-900">
                    {memberDetails.userProfile.dateOfBirth ? formatDate(memberDetails.userProfile.dateOfBirth) : 'N/A'}
                  </p>
                </div>
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Height</p>
                  <p className="text-base font-semibold text-gray-900">
                    {memberDetails.userProfile.height?.value
                      ? `${memberDetails.userProfile.height.value} ${memberDetails.userProfile.height.unit || ''}`
                      : 'N/A'}
                  </p>
                </div>
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Weight</p>
                  <p className="text-base font-semibold text-gray-900">
                    {memberDetails.userProfile.weight?.value
                      ? `${memberDetails.userProfile.weight.value} ${memberDetails.userProfile.weight.unit || ''}`
                      : 'N/A'}
                  </p>
                </div>
                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                  <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Units of Measure</p>
                  <p className="text-base font-semibold capitalize text-gray-900">
                    {memberDetails.userProfile.unitsOfMeasure || 'N/A'}
                  </p>
                </div>
              </div>

              {/* Health Declaration */}
              {memberDetails.userProfile.healthDeclaration && (
                <div className="mt-4 border-t border-gray-200 pt-4">
                  <h3 className="mb-3 text-sm font-semibold uppercase text-gray-700">Health Declaration</h3>
                  <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                    <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                      <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Health Conditions</p>
                      <p className="text-base font-semibold capitalize text-gray-900">
                        {getHealthDeclarationValue('healthConditions')}
                      </p>
                    </div>
                    <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                      <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Health Condition Details</p>
                      <p className="text-base font-semibold text-gray-900">
                        {(() => {
                          const value = getHealthDeclarationValue('healthConditionDetails');
                          if (!value || value === 'N/A') return 'N/A';
                          if (Array.isArray(value)) return value.join(', ');
                          return value;
                        })()}
                      </p>
                    </div>
                    <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                      <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Doctor Advice</p>
                      <p className="text-base font-semibold capitalize text-gray-900">
                        {getHealthDeclarationValue('doctorAdvice')}
                      </p>
                    </div>
                    <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                      <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Current Injuries</p>
                      <p className="text-base font-semibold capitalize text-gray-900">
                        {getHealthDeclarationValue('currentInjuries')}
                      </p>
                    </div>
                    <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                      <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Injury Details</p>
                      <p className="text-base font-semibold text-gray-900">
                        {getHealthDeclarationValue('injuryDetails') || 'N/A'}
                      </p>
                    </div>
                    <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                      <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Allergies</p>
                      <p className="text-base font-semibold capitalize text-gray-900">
                        {getHealthDeclarationValue('allergies')}
                      </p>
                    </div>
                  </div>
                </div>
              )}
            </CollapsibleCard>
          )}

          {/* Emergency Details Section */}
          {memberDetails.emergencyContacts && memberDetails.emergencyContacts.length > 0 && (
            <CollapsibleCard icon={<Phone className="mr-2 h-5 w-5 text-blue-600" />} title="Emergency Details">
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {memberDetails.emergencyContacts.flatMap((contact, index: number) => [
                  <div key={`${index}-name`} className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                    <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">
                      {memberDetails.emergencyContacts.length > 1 ? `C${index + 1} Name` : 'Name'}
                    </p>
                    <p className="text-base font-semibold text-gray-900">
                      {contact.firstName && contact.lastName
                        ? `${contact.firstName} ${contact.lastName}`
                        : contact.firstName || contact.lastName || 'N/A'}
                    </p>
                  </div>,
                  <div key={`${index}-relationship`} className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                    <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">
                      {memberDetails.emergencyContacts.length > 1 ? `C${index + 1} Relationship` : 'Relationship'}
                    </p>
                    <p className="text-base font-semibold text-gray-900">
                      {getRelationshipLabel(contact.relationship)}
                    </p>
                  </div>,
                  <div key={`${index}-phone`} className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                    <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">
                      {memberDetails.emergencyContacts.length > 1 ? `C${index + 1} Phone` : 'Phone'}
                    </p>
                    <p className="text-base font-semibold text-gray-900">
                      {(() => {
                        const { countryCode, phone } = contact || {};
                        const dialCode = getCountryDialCode(countryCode);
                        return `${dialCode && phone ? `${dialCode} ` : ''}${phone || ''}`.trim() || 'N/A';
                      })()}
                    </p>
                  </div>,
                  <div key={`${index}-email`} className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                    <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">
                      {memberDetails.emergencyContacts.length > 1 ? `C${index + 1} Email` : 'Email'}
                    </p>
                    <p className="text-base font-semibold text-gray-900">{contact.email || 'N/A'}</p>
                  </div>,
                ])}
              </div>
            </CollapsibleCard>
          )}

          {/* Send Email Section */}
          <SendEmailSection memberEmail={memberDetails.email} userId={memberDetails.userId} />

          {/* Admin Notes Section */}
          <AdminNotesSection userId={memberDetails.userId} />

          {/* Additional Members Section */}
          {memberDetails.members && memberDetails.members.length > 0 && (
            <div className="overflow-hidden rounded-xl border border-gray-200 bg-white shadow-sm">
              <div className="border-b border-gray-200 bg-white px-3 py-2 sm:px-6 sm:py-3">
                <div className="flex flex-col items-start justify-between gap-2 sm:flex-row sm:items-center">
                  <div className="flex items-center">
                    <User className="mr-2 h-5 w-5 text-blue-600" />
                    <h2 className="text-base font-semibold text-gray-900 sm:text-lg">Additional Members</h2>
                  </div>
                  <div className="text-xs text-gray-500 sm:text-sm">
                    Total Members: <span className="font-semibold text-blue-600">{memberDetails.members.length}</span>
                  </div>
                </div>
              </div>

              <div className="px-3 py-3 sm:px-6 sm:py-4">
                <div className="space-y-2">
                  {memberDetails.members.map(member => {
                    const isExpanded = expandedMembers.includes(member.userId);

                    return (
                      <div
                        key={member.userId}
                        className="overflow-hidden rounded-lg border border-gray-200 bg-white shadow-sm transition-all duration-200 hover:shadow-md"
                      >
                        {/* Accordion Header - Clickable */}
                        <button
                          className="w-full text-left transition-colors hover:bg-gray-50"
                          type="button"
                          onClick={() => toggleMember(member.userId)}
                        >
                          <div className="flex items-center justify-between px-3 py-3 sm:px-4">
                            <div className="flex min-w-0 flex-1 items-center gap-2 sm:gap-3">
                              <div className="relative flex-shrink-0">
                                {member.profileImageUrl ? (
                                  <img
                                    alt={`${member.firstName} ${member.lastName}`}
                                    className="h-10 w-10 rounded-full border-2 border-gray-200 object-cover"
                                    src={member.profileImageUrl}
                                  />
                                ) : (
                                  <div className="flex h-10 w-10 items-center justify-center rounded-full border-2 border-gray-200 bg-gradient-to-br from-gray-100 to-gray-200">
                                    <User className="h-5 w-5 text-gray-400" />
                                  </div>
                                )}
                                {member.isActivePlayer && (
                                  <div className="absolute -bottom-0.5 -right-0.5 rounded-full border-2 border-white bg-green-500 p-0.5">
                                    <CheckCircle className="h-3 w-3 text-white" />
                                  </div>
                                )}
                              </div>
                              <div className="min-w-0 flex-1">
                                <h3 className="truncate text-sm font-bold text-gray-900 sm:text-base">
                                  {member.firstName} {member.lastName}
                                </h3>
                                <p className="truncate text-xs text-gray-500">{member.email}</p>
                              </div>
                            </div>

                            {/* Expand Icon */}
                            <div
                              className={`ml-2 flex-shrink-0 rounded-full p-1 transition-all duration-200 ${isExpanded ? 'bg-blue-100' : 'bg-gray-100'}`}
                            >
                              {isExpanded ? (
                                <ChevronUp className="h-5 w-5 text-blue-600" />
                              ) : (
                                <ChevronDown className="h-5 w-5 text-gray-600" />
                              )}
                            </div>
                          </div>
                        </button>

                        {/* Accordion Content - Expandable */}
                        <div
                          className={`overflow-hidden transition-all duration-300 ease-in-out ${
                            isExpanded ? 'max-h-[2000px] opacity-100' : 'max-h-0 opacity-0'
                          }`}
                        >
                          <div className="border-t border-gray-200 bg-gradient-to-r from-blue-50 to-indigo-50 px-3 py-3 sm:px-4">
                            {/* Basic Info */}
                            <div className="mb-3 rounded-lg bg-white p-3 shadow-sm">
                              <h4 className="mb-2 text-sm font-semibold text-gray-700">Basic Information</h4>
                              <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                                  <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Date of Birth</p>
                                  <p className="text-base font-semibold text-gray-900">
                                    {member.dateOfBirth ? formatDate(member.dateOfBirth) : 'N/A'}
                                  </p>
                                </div>
                                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                                  <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Email</p>
                                  <p className="text-base font-semibold text-gray-900">{member.email || 'N/A'}</p>
                                </div>
                                <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                                  <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Status</p>
                                  <p className="text-base font-semibold capitalize text-gray-900">
                                    {member.isActivePlayer ? 'Active Player' : 'Inactive'}
                                  </p>
                                </div>
                              </div>
                            </div>

                            {/* Player Profile */}
                            {member.playerProfile && (
                              <div className="rounded-lg bg-white p-3 shadow-sm">
                                <h4 className="mb-2 text-sm font-semibold text-gray-700">Player Profile</h4>
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                                  <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                                    <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Player Status</p>
                                    <p className="text-base font-semibold capitalize text-gray-900">
                                      {member.playerProfile.playerStatus || 'N/A'}
                                    </p>
                                  </div>
                                  <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                                    <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">
                                      Experience Level
                                    </p>
                                    <p className="text-base font-semibold capitalize text-gray-900">
                                      {member.playerProfile.experienceLevel || 'N/A'}
                                    </p>
                                  </div>
                                  <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                                    <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Batting Hand</p>
                                    <p className="text-base font-semibold capitalize text-gray-900">
                                      {member.playerProfile.battingHand || 'N/A'}
                                    </p>
                                  </div>
                                  <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                                    <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Batsman Type</p>
                                    <p className="text-base font-semibold capitalize text-gray-900">
                                      {member.playerProfile.batsmanType || 'N/A'}
                                    </p>
                                  </div>
                                  <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                                    <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Bowling Hand</p>
                                    <p className="text-base font-semibold capitalize text-gray-900">
                                      {member.playerProfile.bowlingHand || 'N/A'}
                                    </p>
                                  </div>
                                  <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                                    <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Bowler Role</p>
                                    <p className="text-base font-semibold capitalize text-gray-900">
                                      {member.playerProfile.bowlerRole || 'N/A'}
                                    </p>
                                  </div>
                                  <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                                    <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Bowler Type</p>
                                    <p className="text-base font-semibold capitalize text-gray-900">
                                      {member.playerProfile.bowlerType || 'N/A'}
                                    </p>
                                  </div>
                                  <div className="rounded-lg border border-gray-200 bg-gray-50 p-3 sm:col-span-2">
                                    <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">
                                      Cricketing Goal
                                    </p>
                                    <p className="text-base font-semibold capitalize text-gray-900">
                                      {member.playerProfile.cricketingGoal || 'N/A'}
                                    </p>
                                  </div>
                                </div>
                              </div>
                            )}

                            {/* User Profile (Personal & Health) for additional member */}
                            {member.userProfile && (
                              <div className="mt-3 rounded-lg bg-white p-3 shadow-sm">
                                <h4 className="mb-2 flex items-center gap-1.5 text-sm font-semibold text-gray-700">
                                  <Shield className="h-4 w-4 text-blue-600" />
                                  User Profile
                                </h4>
                                <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                                  <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                                    <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Gender</p>
                                    <p className="text-base font-semibold capitalize text-gray-900">
                                      {member.userProfile.gender || 'N/A'}
                                    </p>
                                  </div>
                                  <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                                    <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Phone</p>
                                    <p className="text-base font-semibold text-gray-900">
                                      {(() => {
                                        const { countryCode } = memberDetails;
                                        const dialCode = getCountryDialCode(countryCode);
                                        const { phone } = member.userProfile;

                                        if (!dialCode && !phone) {
                                          return 'N/A';
                                        }

                                        const formatted =
                                          `${dialCode && phone ? `${dialCode} ` : ''}${phone || ''}`.trim();
                                        return formatted || 'N/A';
                                      })()}
                                    </p>
                                  </div>
                                  <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                                    <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Date of Birth</p>
                                    <p className="text-base font-semibold text-gray-900">
                                      {member.userProfile.dateOfBirth
                                        ? formatDate(member.userProfile.dateOfBirth)
                                        : 'N/A'}
                                    </p>
                                  </div>
                                  <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                                    <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Height</p>
                                    <p className="text-base font-semibold text-gray-900">
                                      {member.userProfile.height?.value
                                        ? `${member.userProfile.height.value} ${member.userProfile.height.unit || ''}`
                                        : 'N/A'}
                                    </p>
                                  </div>
                                  <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                                    <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Weight</p>
                                    <p className="text-base font-semibold text-gray-900">
                                      {member.userProfile.weight?.value
                                        ? `${member.userProfile.weight.value} ${member.userProfile.weight.unit || ''}`
                                        : 'N/A'}
                                    </p>
                                  </div>
                                  <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                                    <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">
                                      Units of Measure
                                    </p>
                                    <p className="text-base font-semibold capitalize text-gray-900">
                                      {member.userProfile.unitsOfMeasure || 'N/A'}
                                    </p>
                                  </div>
                                </div>
                                {member.userProfile.healthDeclaration && (
                                  <div className="mt-4 border-t border-gray-200 pt-4">
                                    <h3 className="mb-3 text-sm font-semibold uppercase text-gray-700">
                                      Health Declaration
                                    </h3>
                                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 lg:grid-cols-3">
                                      <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                                        <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">
                                          Health Conditions
                                        </p>
                                        <p className="text-base font-semibold capitalize text-gray-900">
                                          {getHealthDeclarationValueForProfile(member.userProfile, 'healthConditions')}
                                        </p>
                                      </div>
                                      <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                                        <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">
                                          Health Condition Details
                                        </p>
                                        <p className="text-base font-semibold text-gray-900">
                                          {(() => {
                                            const value = getHealthDeclarationValueForProfile(
                                              member.userProfile,
                                              'healthConditionDetails'
                                            );
                                            if (!value || value === 'N/A') return 'N/A';
                                            if (Array.isArray(value)) return value.join(', ');
                                            return value;
                                          })()}
                                        </p>
                                      </div>
                                      <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                                        <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">
                                          Doctor Advice
                                        </p>
                                        <p className="text-base font-semibold capitalize text-gray-900">
                                          {getHealthDeclarationValueForProfile(member.userProfile, 'doctorAdvice')}
                                        </p>
                                      </div>
                                      <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                                        <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">
                                          Current Injuries
                                        </p>
                                        <p className="text-base font-semibold capitalize text-gray-900">
                                          {getHealthDeclarationValueForProfile(member.userProfile, 'currentInjuries')}
                                        </p>
                                      </div>
                                      <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                                        <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">
                                          Injury Details
                                        </p>
                                        <p className="text-base font-semibold text-gray-900">
                                          {getHealthDeclarationValueForProfile(member.userProfile, 'injuryDetails') ||
                                            'N/A'}
                                        </p>
                                      </div>
                                      <div className="rounded-lg border border-gray-200 bg-gray-50 p-3">
                                        <p className="mb-1.5 text-xs font-medium uppercase text-gray-500">Allergies</p>
                                        <p className="text-base font-semibold capitalize text-gray-900">
                                          {getHealthDeclarationValueForProfile(member.userProfile, 'allergies')}
                                        </p>
                                      </div>
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Image Modal */}
      {isImageModalOpen && memberDetails.profileImageUrl && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black bg-opacity-75 p-4"
          role="button"
          tabIndex={0}
          onClick={() => setIsImageModalOpen(false)}
          onKeyDown={e => {
            if (e.key === 'Escape') {
              setIsImageModalOpen(false);
            }
          }}
        >
          <div className="relative">
            <button
              className="absolute -right-2 -top-2 z-10 rounded-full bg-white p-2 shadow-lg transition-colors hover:bg-gray-100"
              type="button"
              onClick={() => setIsImageModalOpen(false)}
            >
              <X className="h-5 w-5 text-gray-600" />
            </button>
            <div role="presentation" onClick={e => e.stopPropagation()}>
              <img
                alt={`${memberDetails.firstName} ${memberDetails.lastName}`}
                className="h-64 w-64 rounded-full border-4 border-white object-cover shadow-2xl sm:h-80 sm:w-80"
                src={memberDetails.profileImageUrl}
              />
            </div>
          </div>
        </div>
      )}

      <CreditWalletModal
        isOpen={isCreditModalOpen}
        presetMember={{
          userId: memberDetails.userId,
          name: `${memberDetails.firstName} ${memberDetails.lastName}`.trim(),
          email: memberDetails.email,
        }}
        onClose={() => setIsCreditModalOpen(false)}
        onCredited={refreshWalletBalance}
      />
    </div>
  );
};

export default ViewMembers;
