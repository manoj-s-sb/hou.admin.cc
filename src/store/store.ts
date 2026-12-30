import { combineReducers, configureStore } from '@reduxjs/toolkit';
import { persistReducer, persistStore, FLUSH, REHYDRATE, PAUSE, PERSIST, PURGE, REGISTER } from 'redux-persist';

import authReducer from './auth/reducers';
import calendarReducer from './calendar/reducers';
import centresReducer from './centres/reducers';
import inductionReducer from './induction/reducers';
import maintenanceReducer from './maintenance/reducers';
import membersReducer from './members/reducers';
import membershipsReducer from './memberships/reducers';
import overviewReducer from './overview/reducers';
import { authPersistConfig } from './persistConfig';
import reportsReducer from './reports/reducers';
import slotsReducer from './slots/reducers';
import staffReducer from './staff/reducers';
import tailgateReducer from './tailgate/reducers';
import ticketsReducer from './tickets/reducers';
import walletReducer from './wallet/reducers';

const rootReducer = combineReducers({
  auth: persistReducer(authPersistConfig, authReducer),
  calendar: calendarReducer,
  centres: centresReducer,
  induction: inductionReducer,
  maintenance: maintenanceReducer,
  members: membersReducer,
  memberships: membershipsReducer,
  overview: overviewReducer,
  reports: reportsReducer,
  slots: slotsReducer,
  staff: staffReducer,
  tailgate: tailgateReducer,
  tickets: ticketsReducer,
  wallet: walletReducer,
});

const store = configureStore({
  reducer: rootReducer,
  middleware: getDefaultMiddleware =>
    getDefaultMiddleware({
      serializableCheck: {
        ignoredActions: [FLUSH, REHYDRATE, PAUSE, PERSIST, PURGE, REGISTER],
      },
    }),
});

export const persistor = persistStore(store);

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

export default store;
