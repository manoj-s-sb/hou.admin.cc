/**
 * Wallet — TypeScript models mirroring the backend contract (POST
 * admin/wallets/transactions/list, POST admin/wallets/credit).
 */

export interface WalletTransactionListRequest {
  page?: number;
  limit?: number;
  userId?: string;
  email?: string;
  /** Centre-scopes the list to this facility's members. */
  facilityCode?: string;
  transactionType?: 'credit' | 'debit';
  sourceType?: string;
  startDate?: string;
  endDate?: string;
}

export interface WalletTransactionItem {
  transactionId: string;
  userId: string;
  userName: string;
  email: string;
  /** "" for a walk-in/no-subscription member (or a deleted account). */
  subscriptionCode: string;
  amount: number;
  currency: string;
  transactionType: string;
  sourceType: string;
  description: string;
  balanceAfter: number;
  status: string;
  date: string | null;
  metadata: Record<string, unknown>;
}

export interface WalletTransactionListResponse {
  transactions: WalletTransactionItem[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

/** Max 100 per call — a page of members already resolved elsewhere (the Members list). */
export interface WalletBalancesRequest {
  userIds: string[];
}

export interface WalletBalanceItem {
  userId: string;
  balance: number;
  currency: string;
}

export interface WalletBalancesResponse {
  balances: WalletBalanceItem[];
}

/** Either `userId` or `email` identifies the member — `userId` wins when both are sent. */
export interface WalletCreditRequest {
  userId?: string;
  email?: string;
  amount: number;
  reason: string;
  /** Set when a multi-member credit's TOTAL exceeds the caller's remaining limit. */
  requestApproval?: boolean;
}

/** The caller's own credit allowance (POST admin/wallets/credit-limit/get). */
export interface WalletCreditLimitStatus {
  unlimited: boolean;
  limit: number | null;
  used: number;
  remaining: number | null;
}

/** Returned (HTTP 202) instead of WalletCreditResponse when a credit went to approval. */
export interface WalletCreditPendingResponse {
  status: 'pending_approval';
  requestId: string;
  userId: string;
  userName: string;
  amount: number;
  currency: string;
  remainingLimit: number;
}

export type WalletCreditRequestStatus = 'pending' | 'approved' | 'rejected';

/** One over-limit credit request awaiting (or past) a superadmin's decision. */
export interface WalletCreditRequestRow {
  id: string;
  status: WalletCreditRequestStatus;
  userId: string;
  userName: string;
  amount: number;
  currency: string;
  reason: string;
  requestedBy: string;
  requestedByName: string;
  requestedByEmail: string;
  remainingAtRequest?: number;
  createdAt: string;
  decidedBy?: string;
  decidedByName?: string;
  decidedAt?: string;
  decisionNote?: string | null;
  transactionId?: string;
}

export interface WalletCreditRequestsResponse {
  requests: WalletCreditRequestRow[];
  pendingCount: number;
}

export interface WalletCreditResponse {
  userId: string;
  userName: string;
  email: string;
  amount: number;
  currency: string;
  balance: number;
  transactionId: string;
  walletCreated: boolean;
  notified: boolean;
}

/** Export of admin credits (POST admin/wallets/transactions/export). Dates are UTC days, `endDate` inclusive. */
export interface WalletExportRequest {
  facilityCode?: string;
  startDate?: string;
  endDate?: string;
}

export interface WalletExportRow {
  transactionId: string;
  userId: string;
  userName: string;
  email: string;
  subscriptionCode: string;
  amount: number;
  currency: string;
  balanceAfter: number;
  /** The reason the admin typed. */
  description: string;
  /** The admin who gave the credit ("" on an old row that did not record it). */
  creditedBy: string;
  status: string;
  /** ISO-8601 UTC timestamp. */
  date: string | null;
}

export interface WalletExportSummary {
  count: number;
  /** Per currency — never added across currencies. */
  byCurrency: { currency: string; count: number; total: number }[];
  byMember: { userId: string; userName: string; email: string; currency: string; count: number; total: number }[];
  /** More rows matched than `maxRows`: only the newest `maxRows` are included. */
  truncated: boolean;
  maxRows: number;
}

export interface WalletExportResponse {
  transactions: WalletExportRow[];
  summary: WalletExportSummary;
}

export interface WalletInitialState {
  isLoading: boolean;
  error: string | null;
  transactions: WalletTransactionListResponse;
  isCrediting: boolean;
  creditError: string | null;
}

export const initialWalletState: WalletInitialState = {
  isLoading: false,
  error: null,
  transactions: {
    transactions: [],
    total: 0,
    page: 1,
    limit: 20,
    totalPages: 0,
  },
  isCrediting: false,
  creditError: null,
};
