import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { Player, RoomSettings, SessionCredentials } from '../../types/monopoly';
import { applyRoomEvent, clearRoomState, hydrateRoomState } from '../actions';

export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error';

export interface RoomSliceState {
  code: string | null;
  settings: RoomSettings | null;
  bankBalance: number;
  bankerId: string | null;
  players: Player[];
  currentPlayerId: string | null;
  sessionToken: string | null;
  connectionStatus: ConnectionStatus;
  error: string | null;
}

const initialState: RoomSliceState = {
  code: null,
  settings: null,
  bankBalance: 0,
  bankerId: null,
  players: [],
  currentPlayerId: null,
  sessionToken: null,
  connectionStatus: 'idle',
  error: null,
};

const roomSlice = createSlice({
  name: 'room',
  initialState,
  reducers: {
    setSessionCredentials(state, action: PayloadAction<SessionCredentials>) {
      state.code = action.payload.code;
      state.currentPlayerId = action.payload.playerId;
      state.sessionToken = action.payload.sessionToken;
      state.error = null;
    },
    setConnectionStatus(state, action: PayloadAction<ConnectionStatus>) {
      state.connectionStatus = action.payload;
    },
    setRoomError(state, action: PayloadAction<string | null>) {
      state.error = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder
      .addCase(hydrateRoomState, (state, action) => {
        state.code = action.payload.code;
        state.settings = action.payload.settings;
        state.bankBalance = action.payload.bankBalance;
        state.bankerId = action.payload.bankerId;
        state.players = action.payload.players;
        state.error = null;
      })
      .addCase(applyRoomEvent, (state, action) => {
        const p = action.payload;
        if (p.players) state.players = p.players;
        if (p.settings) state.settings = p.settings;
        if (p.bankBalance !== undefined) state.bankBalance = p.bankBalance;
        if (p.bankerId) state.bankerId = p.bankerId;
      })
      .addCase(clearRoomState, () => initialState);
  },
});

export const { setSessionCredentials, setConnectionStatus, setRoomError } = roomSlice.actions;
export default roomSlice.reducer;
