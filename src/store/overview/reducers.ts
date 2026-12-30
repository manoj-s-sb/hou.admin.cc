import { createSlice } from '@reduxjs/toolkit';

import { getOverview } from './api';
import { initialState, OverviewResponse } from './types';

const overviewSlice = createSlice({
  name: 'overview',
  initialState,
  reducers: {
    // Leaving a centre must not flash its numbers on the next centre's page.
    resetOverview: () => initialState,
  },
  extraReducers: builder => {
    builder.addCase(getOverview.pending, (state, action) => {
      const requested = action.meta.arg.sections;
      state.error = '';
      if (requested && requested.length > 0) {
        state.retrying = Array.from(new Set([...state.retrying, ...requested]));
      } else {
        state.isLoading = true;
      }
    });
    builder.addCase(getOverview.fulfilled, (state, action) => {
      const incoming = action.payload?.data as OverviewResponse | undefined;
      const requested = action.meta.arg.sections;
      if (requested && requested.length > 0) {
        state.retrying = state.retrying.filter(s => !requested.includes(s));
        // Merge only if it still belongs to the same centre + day as what is on screen.
        if (
          incoming &&
          state.data &&
          state.data.facilityCode === incoming.facilityCode &&
          state.data.date === incoming.date &&
          state.data.endDate === incoming.endDate
        ) {
          state.data.sections = { ...state.data.sections, ...incoming.sections };
        }
        return;
      }
      state.isLoading = false;
      state.data = incoming || null;
    });
    builder.addCase(getOverview.rejected, (state, action) => {
      const requested = action.meta.arg.sections;
      const message = (action.payload as string) || 'Failed to load the overview';
      if (requested && requested.length > 0) {
        state.retrying = state.retrying.filter(s => !requested.includes(s));
        return;
      }
      // An aborted/superseded request (the user moved to another date) must not blank the page.
      if (action.meta.aborted) return;
      state.isLoading = false;
      state.error = message;
    });
  },
});

export const { resetOverview } = overviewSlice.actions;
export default overviewSlice.reducer;
