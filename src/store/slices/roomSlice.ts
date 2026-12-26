import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type { Player, RoomSettings, SessionCredentials } from '../../types/monopoly';
import { applyRoomEvent, clearRoomState, hydrateRoomState } from '../actions';

export type ConnectionStatus = 'idle' | 'connecting' | 'connected' | 'reconnecting' | 'error';

export interface RoomSliceState {
  code: string | null;
  ownerUid: string | null;
  settings: RoomSettings | null;
  bankBalance: number;
  bankerId: string | null;
  boardEnabled: boolean;
  loansEnabled: boolean;
  totalCashInFlow: number;
  players: Player[];
  currentPlayerId: string | null;
  connectionStatus: ConnectionStatus;
  error: string | null;
}

const initialState: RoomSliceState = {
  code: null,
  ownerUid: null,
  settings: null,
  bankBalance: 0,
  bankerId: null,
  boardEnabled: false,
  loansEnabled: false,
  totalCashInFlow: 0,
  players: [],
  currentPlayerId: null,
  connectionStatus: 'idle',
  error: null,
};

function syncCreatorBanker(players: Player[], ownerUid: string | null): Player[] {
  if (!ownerUid) return players;
  return players.map((p) => {
    const shouldBeBanker = p.id === ownerUid;
    return p.isBanker === shouldBeBanker ? p : { ...p, isBanker: shouldBeBanker };
  });
}

const roomSlice = createSlice({
  name: 'room',
  initialState,
  reducers: {
    setSessionCredentials(state, action: PayloadAction<SessionCredentials>) {
      state.code = action.payload.code;
      state.currentPlayerId = action.payload.playerId;
      state.error = null;
    },
    setRoomMeta(
      state,
      action: PayloadAction<{
        code: string;
        ownerUid: string;
        settings: RoomSettings;
        bankBalance: number;
        bankerId: string;
        boardEnabled?: boolean;
        loansEnabled?: boolean;
      }>
    ) {
      state.code = action.payload.code;
      state.ownerUid = action.payload.ownerUid;
      state.settings = action.payload.settings;
      state.bankBalance = action.payload.bankBalance;
      state.bankerId = action.payload.ownerUid || action.payload.bankerId;
      state.boardEnabled = Boolean(action.payload.boardEnabled);
      state.loansEnabled = Boolean(action.payload.loansEnabled);
      state.players = syncCreatorBanker(state.players, state.ownerUid);
      state.connectionStatus = 'connected';
      state.error = null;
    },
    setPlayersSnapshot(
      state,
      action: PayloadAction<{ players: Player[]; totalCashInFlow: number }>
    ) {
      state.players = syncCreatorBanker(action.payload.players, state.ownerUid);
      state.totalCashInFlow = action.payload.totalCashInFlow;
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
        state.ownerUid = action.payload.ownerUid;
        state.settings = action.payload.settings;
        state.bankBalance = action.payload.bankBalance;
        state.bankerId = action.payload.ownerUid || action.payload.bankerId;
        state.boardEnabled = Boolean(action.payload.boardEnabled);
        state.loansEnabled = Boolean(action.payload.loansEnabled);
        state.players = syncCreatorBanker(action.payload.players, state.ownerUid);
        state.connectionStatus = 'connected';
        state.error = null;
      })
      .addCase(applyRoomEvent, (state, action) => {
        const p = action.payload;
        if (p.players) state.players = syncCreatorBanker(p.players, state.ownerUid);
        if (p.settings) state.settings = p.settings;
        if (p.bankBalance !== undefined) state.bankBalance = p.bankBalance;
        if (p.bankerId) state.bankerId = state.ownerUid || p.bankerId;
        if (p.boardEnabled !== undefined) state.boardEnabled = p.boardEnabled;
        if (p.loansEnabled !== undefined) state.loansEnabled = p.loansEnabled;
      })
      .addCase(clearRoomState, () => initialState);
  },
});

export const {
  setSessionCredentials,
  setRoomMeta,
  setPlayersSnapshot,
  setConnectionStatus,
  setRoomError,
} = roomSlice.actions;
export default roomSlice.reducer;
