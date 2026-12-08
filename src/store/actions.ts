import { createAction } from '@reduxjs/toolkit';
import type { RoomEventPayload, RoomState } from '../types/monopoly';

export const hydrateRoomState = createAction<RoomState>('app/hydrateRoomState');
export const applyRoomEvent = createAction<RoomEventPayload>('app/applyRoomEvent');
export const clearRoomState = createAction('app/clearRoomState');
