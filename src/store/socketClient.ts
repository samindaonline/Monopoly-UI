import type { RoomEventPayload, RoomState, SessionCredentials } from '../types/monopoly';
import { applyRoomEvent, clearRoomState, hydrateRoomState } from './actions';
import { store } from './index';
import { hydrateReadIds } from './slices/notificationsSlice';
import { setConnectionStatus, setRoomError, setSessionCredentials } from './slices/roomSlice';
import { setActionBannerError } from './slices/uiSlice';

const SESSION_KEY = 'monovault_session_v1';
const READ_KEY_PREFIX = 'monovault_read_';

class SocketManager {
  private ws: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private reconnectAttempts = 0;
  private activeCredentials: SessionCredentials | null = null;
  private manualDisconnect = false;

  public saveSession(creds: SessionCredentials): void {
    try {
      localStorage.setItem(SESSION_KEY, JSON.stringify(creds));
    } catch {
      // Ignore storage quota issues
    }
  }

  public loadSavedSession(): SessionCredentials | null {
    try {
      const raw = localStorage.getItem(SESSION_KEY);
      if (!raw) return null;
      const parsed = JSON.parse(raw) as SessionCredentials;
      if (parsed?.code && parsed?.playerId && parsed?.sessionToken) {
        return parsed;
      }
      return null;
    } catch {
      return null;
    }
  }

  public clearSavedSession(): void {
    try {
      localStorage.removeItem(SESSION_KEY);
    } catch {
      // Ignore
    }
  }

  public loadReadIds(code: string): string[] {
    try {
      const raw = localStorage.getItem(`${READ_KEY_PREFIX}${code}`);
      if (!raw) return [];
      const parsed = JSON.parse(raw);
      return Array.isArray(parsed) ? parsed : [];
    } catch {
      return [];
    }
  }

  public saveReadIds(code: string, readIds: string[]): void {
    try {
      localStorage.setItem(`${READ_KEY_PREFIX}${code}`, JSON.stringify(readIds.slice(-150)));
    } catch {
      // Ignore
    }
  }

  public connect(creds: SessionCredentials, initialRoom?: RoomState): void {
    this.manualDisconnect = false;
    this.activeCredentials = creds;
    this.saveSession(creds);

    store.dispatch(setSessionCredentials(creds));
    store.dispatch(hydrateReadIds(this.loadReadIds(creds.code)));
    if (initialRoom) {
      store.dispatch(hydrateRoomState(initialRoom));
    }

    this.openSocket();
  }

  private openSocket(): void {
    if (!this.activeCredentials) return;
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }

    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const wsUrl = `${protocol}//${window.location.host}/ws`;
    store.dispatch(
      setConnectionStatus(this.reconnectAttempts > 0 ? 'reconnecting' : 'connecting')
    );

    const socket = new WebSocket(wsUrl);
    this.ws = socket;

    socket.onopen = () => {
      this.reconnectAttempts = 0;
      if (!this.activeCredentials) return;
      socket.send(
        JSON.stringify({
          type: 'room:auth',
          payload: this.activeCredentials,
        })
      );
    };

    socket.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as { type: string; payload: unknown };
        switch (msg.type) {
          case 'room:state': {
            store.dispatch(setConnectionStatus('connected'));
            store.dispatch(hydrateRoomState(msg.payload as RoomState));
            break;
          }
          case 'room:event': {
            store.dispatch(applyRoomEvent(msg.payload as RoomEventPayload));
            break;
          }
          case 'action:error': {
            const errPayload = msg.payload as { error?: string };
            store.dispatch(setActionBannerError(errPayload.error || 'Action could not be completed.'));
            break;
          }
          case 'room:kicked': {
            const kickPayload = msg.payload as { error?: string };
            this.disconnect(true);
            store.dispatch(setRoomError(kickPayload.error || 'You left the room.'));
            break;
          }
        }
      } catch {
        // Ignore malformed server frame
      }
    };

    socket.onclose = () => {
      this.ws = null;
      if (this.manualDisconnect || !this.activeCredentials) return;
      store.dispatch(setConnectionStatus('reconnecting'));
      const delay = Math.min(8000, 1000 * Math.pow(2, this.reconnectAttempts));
      this.reconnectAttempts += 1;
      this.reconnectTimer = setTimeout(() => {
        this.openSocket();
      }, delay);
    };

    socket.onerror = () => {
      // onclose handles retry cleanly
    };
  }

  public send(type: string, payload: Record<string, unknown> = {}): boolean {
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      store.dispatch(setActionBannerError('Connecting to room server. Please try again in a moment.'));
      return false;
    }
    this.ws.send(JSON.stringify({ type, payload }));
    return true;
  }

  public disconnect(clearStorage = true): void {
    this.manualDisconnect = true;
    this.activeCredentials = null;
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      try {
        this.ws.onclose = null;
        this.ws.close();
      } catch {
        // Ignore
      }
      this.ws = null;
    }
    if (clearStorage) {
      this.clearSavedSession();
    }
    store.dispatch(clearRoomState());
  }
}

export const socketClient = new SocketManager();
