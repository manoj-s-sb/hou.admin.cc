import { createAsyncThunk } from '@reduxjs/toolkit';

import endpoints from '../../constants/endpoints';
import { getLocalUser } from '../../constants/user';
import api from '../../services';
import { handleApiError } from '../../utils/errorUtils';

import {
  CreateTailgateEventRequest,
  MemberLimitResult,
  MemberViolationCountsResult,
  TailgateReview,
  TailgateSettings,
  TailgateStats,
} from './types';

export const submitTailgateReview = createAsyncThunk(
  'tailgate/submitReview',
  async (
    payload: {
      id: string;
      comment: string;
      memberName: string | null;
      memberType: string | null;
      memberId: string | null;
      email: string | null;
      subscription: string | null;
      isViolation: boolean;
      actualEventType: string | null;
    },
    { rejectWithValue }
  ) => {
    try {
      const { facilityCode } = getLocalUser();
      const response = await api.post(endpoints.tailgate.review, {
        id: payload.id,
        facilityCode,
        comment: payload.comment,
        memberName: payload.memberName,
        memberType: payload.memberType,
        memberId: payload.memberId,
        email: payload.email,
        subscription: payload.subscription,
        isViolation: payload.isViolation,
        actualEventType: payload.isViolation ? null : payload.actualEventType,
      });
      return response?.data?.data as { id: string; eventId: string; review: TailgateReview };
    } catch (error) {
      if ((error as { response?: { status?: number } })?.response?.status === 404) {
        return rejectWithValue('Event not found in the database.');
      }
      return rejectWithValue(handleApiError(error, 'Failed to submit review'));
    }
  }
);

export const fetchTailgateStats = createAsyncThunk(
  'tailgate/fetchStats',
  async (
    filters: {
      fromDate?: string;
      toDate?: string;
      memberName?: string;
      laneDoor?: string;
      eventType?: string;
      reviewStatus?: string;
      facilityCode?: string;
    } = {},
    { rejectWithValue }
  ) => {
    try {
      const now = new Date();
      const [y, m, d] = now.toLocaleDateString('en-CA', { timeZone: 'America/Chicago' }).split('-');
      const date = `${d}-${m}-${y}`;
      const payload: Record<string, string> = { date };
      if (filters.fromDate) payload.fromDate = filters.fromDate;
      if (filters.toDate) payload.toDate = filters.toDate;
      if (filters.memberName) payload.memberName = filters.memberName;
      if (filters.laneDoor) payload.laneDoor = filters.laneDoor;
      if (filters.eventType) payload.eventType = filters.eventType;
      if (filters.reviewStatus) payload.reviewStatus = filters.reviewStatus;
      // Narrows the global page's stat tiles to one centre; omitted = every centre in
      // the viewer's scope (network-wide for a superadmin).
      if (filters.facilityCode) payload.facilityCode = filters.facilityCode;
      const response = await api.post(endpoints.tailgate.stats, payload);
      return response?.data?.data as TailgateStats;
    } catch (error) {
      return rejectWithValue(handleApiError(error, 'Failed to fetch tailgate stats'));
    }
  }
);

export const fetchTailgateEvents = createAsyncThunk(
  'tailgate/fetchEvents',
  async (payload: CreateTailgateEventRequest, { rejectWithValue }) => {
    try {
      const response = await api.post(endpoints.tailgate.createEvent, payload);
      return response?.data?.data ?? response?.data;
    } catch (error) {
      return rejectWithValue(handleApiError(error, 'Failed to fetch tailgate events'));
    }
  }
);

/** Violation counts for a page of members — all-time and inside the configured window — plus
 *  the current limit settings (Violations tab → Members view, and the review modal). A member
 *  with none is absent from the maps; treat a missing id as 0. */
export const fetchMemberViolationCounts = createAsyncThunk(
  'tailgate/fetchMemberViolationCounts',
  async (memberIds: string[], { rejectWithValue }) => {
    try {
      const response = await api.post(endpoints.tailgate.memberViolationCounts, { memberIds });
      return response?.data?.data as MemberViolationCountsResult;
    } catch (error) {
      return rejectWithValue(handleApiError(error, 'Failed to fetch member violation counts'));
    }
  }
);

export const fetchTailgateSettings = createAsyncThunk(
  'tailgate/fetchSettings',
  async (_: void, { rejectWithValue }) => {
    try {
      const response = await api.post(endpoints.tailgate.settings, {});
      return response?.data?.data as TailgateSettings;
    } catch (error) {
      return rejectWithValue(handleApiError(error, 'Failed to fetch tailgate settings'));
    }
  }
);

export const updateTailgateSettings = createAsyncThunk(
  'tailgate/updateSettings',
  async (payload: Pick<TailgateSettings, 'maxViolations' | 'window'>, { rejectWithValue }) => {
    try {
      const response = await api.post(endpoints.tailgate.settingsUpdate, payload);
      return response?.data?.data as TailgateSettings;
    } catch (error) {
      return rejectWithValue(handleApiError(error, 'Failed to save tailgate settings'));
    }
  }
);

/** Give one member their own violation limit, or pass null to put them back on the default. */
export const setMemberViolationLimit = createAsyncThunk(
  'tailgate/setMemberLimit',
  async (payload: { memberId: string; maxViolations: number | null }, { rejectWithValue }) => {
    try {
      const response = await api.post(endpoints.tailgate.memberLimit, payload);
      return response?.data?.data as MemberLimitResult;
    } catch (error) {
      return rejectWithValue(handleApiError(error, 'Failed to save the member limit'));
    }
  }
);
