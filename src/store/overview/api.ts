import { createAsyncThunk } from '@reduxjs/toolkit';

import endpoints from '../../constants/endpoints';
import api from '../../services';
import { handleApiError } from '../../utils/errorUtils';

import { OverviewRequest } from './types';

// One read-only POST. Omit `sections` for the whole page; pass one name to retry a single card.
export const getOverview = createAsyncThunk(
  'overview/getOverview',
  async (params: OverviewRequest, { rejectWithValue }) => {
    try {
      const response = await api.post(endpoints.centreOverview, {
        facilityCode: params.facilityCode,
        date: params.date || undefined,
        endDate: params.endDate || undefined,
        sections: params.sections,
      });
      return response.data;
    } catch (error) {
      return rejectWithValue(handleApiError(error, 'Failed to load the overview'));
    }
  }
);
