import { configureStore } from '@reduxjs/toolkit';
import { useDispatch, useSelector } from 'react-redux';
import agreementsReducer from './slices/agreementsSlice';
import boardReducer from './slices/boardSlice';
import loansReducer from './slices/loansSlice';
import notificationsReducer from './slices/notificationsSlice';
import roomReducer from './slices/roomSlice';
import transactionsReducer from './slices/transactionsSlice';
import uiReducer from './slices/uiSlice';

export const store = configureStore({
  reducer: {
    room: roomReducer,
    board: boardReducer,
    transactions: transactionsReducer,
    loans: loansReducer,
    agreements: agreementsReducer,
    notifications: notificationsReducer,
    ui: uiReducer,
  },
});

export type RootState = ReturnType<typeof store.getState>;
export type AppDispatch = typeof store.dispatch;

export const useAppDispatch = useDispatch.withTypes<AppDispatch>();
export const useAppSelector = useSelector.withTypes<RootState>();
