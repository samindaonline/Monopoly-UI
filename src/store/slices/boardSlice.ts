import { createSlice, type PayloadAction } from '@reduxjs/toolkit';
import type {
  BoardCard,
  BoardGameState,
  BoardSpaceOverride,
} from '../../types/monopoly';
import { clearRoomState } from '../actions';

export interface BoardSliceState {
  gameState: BoardGameState | null;
  spaceOverrides: Record<number, BoardSpaceOverride>;
  customCards: BoardCard[];
  rolling: boolean;
  drawingCard: boolean;
}

const initialState: BoardSliceState = {
  gameState: null,
  spaceOverrides: {},
  customCards: [],
  rolling: false,
  drawingCard: false,
};

const boardSlice = createSlice({
  name: 'board',
  initialState,
  reducers: {
    setBoardGameState(state, action: PayloadAction<BoardGameState | null>) {
      state.gameState = action.payload;
    },
    setBoardSpaceOverrides(
      state,
      action: PayloadAction<Record<number, BoardSpaceOverride>>
    ) {
      state.spaceOverrides = action.payload;
    },
    setBoardCustomCards(state, action: PayloadAction<BoardCard[]>) {
      state.customCards = action.payload;
    },
    setBoardRolling(state, action: PayloadAction<boolean>) {
      state.rolling = action.payload;
    },
    setBoardDrawingCard(state, action: PayloadAction<boolean>) {
      state.drawingCard = action.payload;
    },
  },
  extraReducers: (builder) => {
    builder.addCase(clearRoomState, () => initialState);
  },
});

export const {
  setBoardGameState,
  setBoardSpaceOverrides,
  setBoardCustomCards,
  setBoardRolling,
  setBoardDrawingCard,
} = boardSlice.actions;

export default boardSlice.reducer;
