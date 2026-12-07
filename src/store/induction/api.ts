import { createAsyncThunk } from '@reduxjs/toolkit';

import endpoints from '../../constants/endpoints';
import api from '../../services';
import { handleApiError } from '../../utils/errorUtils';

import {
  AddTourNoteRequest,
  InductionListRequest,
  InductionStepsDetailsRequest,
  UpdateInductionStepsRequest,
  UpdateTourStatusRequest,
} from './types';

export const inductionList = createAsyncThunk(
  'induction/inductionList',
  async (
    {
      date,
      startDate,
      endDate,
      page,
      type,
      listLimit,
      search,
      status,
      excludeCompleted,
      sort,
      today,
      facilityCode,
    }: InductionListRequest,
    { rejectWithValue }
  ) => {
    try {
      const payload: Record<string, unknown> = {
        type,
        page,
        limit: listLimit,
      };

      // The backend rejects a request with neither `date` nor `startDate`+`endDate`
      // set — never send date: '' on its own. Prefer the exact single day when
      // given; fall back to the range.
      if (date) {
        payload.date = date;
      } else if (startDate && endDate) {
        payload.startDate = startDate;
        payload.endDate = endDate;
      }

      if (search?.trim()) {
        payload.search = search.trim();
      }

      if (status && status !== 'all') {
        payload.status = status;
      }

      if (excludeCompleted && !(status && status !== 'all')) {
        payload.excludeCompleted = true;
      }

      if (sort) {
        payload.sort = sort;
        if (today) payload.today = today;
      }

      if (facilityCode) {
        payload.facilityCode = facilityCode;
      }

      const response = await api.post(`${endpoints.induction.list}`, payload);
      return response?.data;
    } catch (error) {
      return rejectWithValue(handleApiError(error, 'Failed to fetch induction list'));
    }
  }
);

export const getInductionStepsDetails = createAsyncThunk(
  'induction/getInductionStepsDetails',
  async ({ userId }: InductionStepsDetailsRequest, { rejectWithValue }) => {
    try {
      const response = await api.post(`${endpoints.induction.search}`, {
        userId,
      });
      return response?.data;
    } catch (error) {
      return rejectWithValue(handleApiError(error, 'Failed to fetch induction steps details'));
    }
  }
);

export const updateInductionSteps = createAsyncThunk(
  'induction/updateInductionSteps',
  async ({ userId, subSteps }: UpdateInductionStepsRequest, { rejectWithValue }) => {
    try {
      const response = await api.post(`${endpoints.induction.update}`, {
        userId,
        subSteps,
      });
      return response?.data;
    } catch (error) {
      return rejectWithValue(handleApiError(error, 'Failed to update induction steps'));
    }
  }
);

export const updateTourStatus = createAsyncThunk(
  'induction/updateTourStatus',
  async ({ userId, bookingCode, status, reason }: UpdateTourStatusRequest, { rejectWithValue }) => {
    try {
      const response = await api.post(`${endpoints.tour.updateTourStatus}`, {
        userId,
        bookingCode,
        status,
        reason,
      });
      return response?.data;
    } catch (error) {
      return rejectWithValue(handleApiError(error, 'Failed to update tour status'));
    }
  }
);

/** NS-6: add a follow-up note to a tour booking, from the Tours page's View detail panel. */
export const addTourNote = createAsyncThunk(
  'induction/addTourNote',
  async ({ userId, bookingCode, text }: AddTourNoteRequest, { rejectWithValue }) => {
    try {
      const response = await api.post(`${endpoints.tour.addNote}`, {
        userId,
        bookingCode,
        text,
      });
      return response?.data;
    } catch (error) {
      return rejectWithValue(handleApiError(error, 'Failed to add note'));
    }
  }
);

export const updateInductionBookingStatus = createAsyncThunk(
  'induction/updateInductionBookingStatus',
  async ({ userId, bookingCode, status, reason }: UpdateTourStatusRequest, { rejectWithValue }) => {
    try {
      const response = await api.post(`${endpoints.induction.updateBookingStatus}`, {
        userId,
        bookingCode,
        status,
        reason,
      });
      return response?.data;
    } catch (error) {
      return rejectWithValue(handleApiError(error, 'Failed to update induction booking status'));
    }
  }
);

export const userInductionDetails = createAsyncThunk(
  'induction/userInductionDetails',
  async ({ userId }: { userId: string }, { rejectWithValue }) => {
    try {
      const response = await api.post(`${endpoints.induction.userInductionDetails}`, { userId });
      return response?.data;
    } catch (error) {
      return rejectWithValue(handleApiError(error, 'Failed to fetch user induction details'));
    }
  }
);

/** Records which admin activated this member's subscription after induction, so
 * the Calendar can show "Completed By <name>" — attribution only, doesn't touch
 * the booking's status (see endpoints.induction.markActivated). Callers should
 * treat a failure here as non-fatal (the actual activation already succeeded);
 * it only means the name won't show on the Calendar for this one action. */
export const markInductionActivated = createAsyncThunk(
  'induction/markInductionActivated',
  async ({ userId }: { userId: string }, { rejectWithValue }) => {
    try {
      const response = await api.post(`${endpoints.induction.markActivated}`, { userId });
      return response?.data;
    } catch (error) {
      return rejectWithValue(handleApiError(error, 'Failed to record activation attribution'));
    }
  }
);
