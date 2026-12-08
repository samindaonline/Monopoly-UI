import 'dotenv/config';
import express from 'express';
import http from 'node:http';
import path from 'node:path';
import { createServer as createViteServer } from 'vite';
import { WebSocket, WebSocketServer } from 'ws';
import { RoomStore } from './server/roomStore.ts';
import type { PlayerTokenId, RoomEventPayload, RoomSettings } from './src/types/monopoly.ts';

interface SocketMeta {
  code?: string;
  playerId?: string;
}

interface ClientMessage {
  type: string;
  payload?: Record<string, unknown>;
}

const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';

async function bootstrap() {
  const app = express();
  app.use(express.json());

  const server = http.createServer(app);
  const store = new RoomStore();

  const wss = new WebSocketServer({ server, path: '/ws' });
  const socketMeta = new WeakMap<WebSocket, SocketMeta>();
  const roomClients = new Map<string, Set<WebSocket>>();

  function attachSocketToRoom(ws: WebSocket, code: string, playerId: string): void {
    const prev = socketMeta.get(ws);
    if (prev?.code && prev.code !== code) {
      roomClients.get(prev.code)?.delete(ws);
    }
    socketMeta.set(ws, { code, playerId });
    if (!roomClients.has(code)) {
      roomClients.set(code, new Set());
    }
    roomClients.get(code)!.add(ws);
  }

  function hasActiveSocketForPlayer(code: string, playerId: string): boolean {
    const clients = roomClients.get(code);
    if (!clients) return false;
    for (const client of clients) {
      if (client.readyState !== WebSocket.OPEN) continue;
      const meta = socketMeta.get(client);
      if (meta?.playerId === playerId) return true;
    }
    return false;
  }

  function broadcastToRoom(code: string, message: { type: string; payload: unknown }): void {
    const clients = roomClients.get(code);
    if (!clients) return;
    const raw = JSON.stringify(message);
    for (const client of clients) {
      if (client.readyState === WebSocket.OPEN) {
        client.send(raw);
      }
    }
  }

  function sendJson(ws: WebSocket, type: string, payload: unknown): void {
    if (ws.readyState === WebSocket.OPEN) {
      ws.send(JSON.stringify({ type, payload }));
    }
  }

  // REST Endpoints
  app.get('/api/health', (_req, res) => {
    res.json({ ok: true });
  });

  app.get('/api/rooms/:code', (req, res) => {
    const room = store.getRoom(req.params.code);
    if (!room) {
      res.status(404).json({ error: 'Room not found.' });
      return;
    }
    res.json({
      code: room.code,
      name: room.settings.name,
      currencySymbol: room.settings.currencySymbol,
      startingCash: room.settings.startingCash,
      passGoAmount: room.settings.passGoAmount,
      playerCount: room.players.length,
    });
  });

  app.post('/api/rooms', (req, res) => {
    const { hostName, token, settings } = req.body as {
      hostName?: string;
      token?: PlayerTokenId;
      settings?: Partial<RoomSettings>;
    };
    if (!hostName || !hostName.trim()) {
      res.status(400).json({ error: 'Your display name is required.' });
      return;
    }
    const result = store.createRoom({
      hostName,
      token: token || 'top_hat',
      settings: settings || {},
    });
    res.status(201).json(result);
  });

  app.post('/api/rooms/:code/join', (req, res) => {
    const { playerName, token } = req.body as {
      playerName?: string;
      token?: PlayerTokenId;
    };
    const result = store.joinRoom({
      code: req.params.code,
      playerName: playerName || '',
      token: token || 'racecar',
    });
    if (!result.ok) {
      res.status(400).json({ error: result.error });
      return;
    }
    broadcastToRoom(result.room.code, {
      type: 'room:event',
      payload: result.event,
    });
    res.status(200).json({
      room: result.room,
      playerId: result.playerId,
      sessionToken: result.sessionToken,
    });
  });

  app.post('/api/rooms/:code/reconnect', (req, res) => {
    const { playerId, sessionToken } = req.body as {
      playerId?: string;
      sessionToken?: string;
    };
    if (!playerId || !sessionToken) {
      res.status(401).json({ error: 'Missing session credentials.' });
      return;
    }
    const room = store.verifySession(req.params.code, playerId, sessionToken);
    if (!room) {
      res.status(401).json({ error: 'Session expired or room no longer exists.' });
      return;
    }
    res.json({ room, playerId, sessionToken });
  });

  // WebSocket Handler
  wss.on('connection', (ws) => {
    ws.on('message', (data) => {
      let msg: ClientMessage;
      try {
        msg = JSON.parse(data.toString()) as ClientMessage;
      } catch {
        sendJson(ws, 'action:error', { error: 'Invalid message payload.' });
        return;
      }

      const payload = msg.payload || {};

      if (msg.type === 'room:auth') {
        const code = String(payload.code || '').trim().toUpperCase();
        const playerId = String(payload.playerId || '');
        const sessionToken = String(payload.sessionToken || '');
        const room = store.verifySession(code, playerId, sessionToken);
        if (!room) {
          sendJson(ws, 'room:kicked', { error: 'Invalid or expired room session.' });
          return;
        }
        attachSocketToRoom(ws, code, playerId);
        const onlineEvent = store.setPlayerOnline(code, playerId, true);
        sendJson(ws, 'room:state', room);
        if (onlineEvent) {
          broadcastToRoom(code, { type: 'room:event', payload: onlineEvent });
        }
        return;
      }

      const meta = socketMeta.get(ws);
      if (!meta?.code || !meta.playerId) {
        sendJson(ws, 'action:error', { error: 'Socket is not authenticated to a room.' });
        return;
      }

      const { code, playerId } = meta;

      const handleResult = (
        result: { ok: true; event: RoomEventPayload } | { ok: false; error: string }
      ) => {
        if (!result.ok) {
          sendJson(ws, 'action:error', { error: result.error });
          return;
        }
        broadcastToRoom(code, { type: 'room:event', payload: result.event });
        if (result.event.removedPlayerId) {
          const clients = roomClients.get(code);
          if (clients) {
            for (const client of clients) {
              const cMeta = socketMeta.get(client);
              if (cMeta?.playerId === result.event.removedPlayerId) {
                sendJson(client, 'room:kicked', { error: 'You were removed from the room by the Banker.' });
                clients.delete(client);
                socketMeta.delete(client);
              }
            }
          }
        }
      };

      switch (msg.type) {
        case 'room:sync': {
          const room = store.getRoom(code);
          if (room) sendJson(ws, 'room:state', room);
          break;
        }
        case 'bank:pay': {
          handleResult(
            store.bankPay(code, playerId, {
              toPlayerId: String(payload.toPlayerId || ''),
              amount: Number(payload.amount || 0),
              note: payload.note ? String(payload.note) : undefined,
              isPassGo: Boolean(payload.isPassGo),
            })
          );
          break;
        }
        case 'bank:pass_go': {
          const room = store.getRoom(code);
          if (!room) {
            sendJson(ws, 'action:error', { error: 'Room not found.' });
            break;
          }
          handleResult(
            store.bankPay(code, playerId, {
              toPlayerId: String(payload.toPlayerId || ''),
              amount: room.settings.passGoAmount,
              note: 'Passed GO',
              isPassGo: true,
            })
          );
          break;
        }
        case 'bank:collect': {
          handleResult(
            store.bankCollect(code, playerId, {
              fromPlayerId: String(payload.fromPlayerId || ''),
              amount: Number(payload.amount || 0),
              note: payload.note ? String(payload.note) : undefined,
            })
          );
          break;
        }
        case 'player:transfer': {
          handleResult(
            store.transferMoney(code, playerId, {
              toId: String(payload.toId || ''),
              amount: Number(payload.amount || 0),
              note: payload.note ? String(payload.note) : undefined,
            })
          );
          break;
        }
        case 'player:manage': {
          handleResult(
            store.managePlayer(code, playerId, {
              targetPlayerId: String(payload.targetPlayerId || ''),
              action: payload.action as
                | 'toggle_bankrupt'
                | 'transfer_banker'
                | 'remove_player'
                | 'set_balance',
              amount: payload.amount !== undefined ? Number(payload.amount) : undefined,
            })
          );
          break;
        }
        case 'room:update_settings': {
          handleResult(
            store.updateSettings(code, playerId, payload as Partial<RoomSettings> & { bankBalance?: number })
          );
          break;
        }
        case 'loan:create': {
          handleResult(
            store.createLoan(code, playerId, {
              lenderId: String(payload.lenderId || 'BANK'),
              borrowerId: String(payload.borrowerId || playerId),
              principal: Number(payload.principal || 0),
              interestPercent: Number(payload.interestPercent || 0),
              note: payload.note ? String(payload.note) : undefined,
            })
          );
          break;
        }
        case 'loan:respond': {
          handleResult(
            store.respondLoan(code, playerId, {
              loanId: String(payload.loanId || ''),
              decision: payload.decision === 'approve' ? 'approve' : 'decline',
            })
          );
          break;
        }
        case 'loan:repay': {
          handleResult(
            store.repayLoan(code, playerId, {
              loanId: String(payload.loanId || ''),
              amount: Number(payload.amount || 0),
            })
          );
          break;
        }
        case 'agreement:create': {
          handleResult(
            store.createAgreement(code, playerId, {
              counterpartyId: String(payload.counterpartyId || ''),
              title: String(payload.title || ''),
              terms: String(payload.terms || ''),
              cashTransferAmount: Number(payload.cashTransferAmount || 0),
              cashDirection:
                payload.cashDirection === 'proposer_pays' || payload.cashDirection === 'counterparty_pays'
                  ? payload.cashDirection
                  : 'none',
              settleOnAccept: Boolean(payload.settleOnAccept),
            })
          );
          break;
        }
        case 'agreement:respond': {
          handleResult(
            store.respondAgreement(code, playerId, {
              agreementId: String(payload.agreementId || ''),
              decision: payload.decision as 'accept' | 'decline' | 'settle' | 'void',
            })
          );
          break;
        }
        default: {
          sendJson(ws, 'action:error', { error: `Unknown event "${msg.type}".` });
        }
      }
    });

    ws.on('close', () => {
      const meta = socketMeta.get(ws);
      if (!meta?.code || !meta.playerId) return;
      roomClients.get(meta.code)?.delete(ws);
      if (!hasActiveSocketForPlayer(meta.code, meta.playerId)) {
        const offlineEvent = store.setPlayerOnline(meta.code, meta.playerId, false);
        if (offlineEvent) {
          broadcastToRoom(meta.code, { type: 'room:event', payload: offlineEvent });
        }
      }
    });
  });

  // Frontend serving (Vite dev middleware vs production dist)
  if (!IS_PROD) {
    const vite = await createViteServer({
      server: {
        middlewareMode: true,
        hmr: process.env.DISABLE_HMR !== 'true' ? { server } : false,
      },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  server.listen(PORT, '0.0.0.0', () => {
    console.log(`MonoVault server listening on http://0.0.0.0:${PORT}`);
  });
}

bootstrap().catch((err) => {
  console.error('Failed to start MonoVault server:', err);
  process.exit(1);
});
