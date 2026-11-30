import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import express from 'express';
import { WebSocketServer, WebSocket } from 'ws';
import { ArenaEngine } from './src/game/engine.ts';
import {
  PUBLIC_ROOM_ID,
  sanitizePlayerName,
  sanitizeRoomCode,
} from './src/game/constants.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const PORT = Number(process.env.PORT) || 3000;
const TICK_MS = 33; // ~30Hz authoritative simulation

interface ClientSession {
  id: string;
  ws: WebSocket;
  roomId: string;
  mode: 'spectate' | 'play';
  name: string;
  skinIndex: number;
  lastInputAt: number;
}

interface ManagedRoom {
  id: string;
  engine: ArenaEngine;
  clients: Map<string, ClientSession>;
  lastActiveAt: number;
}

const rooms = new Map<string, ManagedRoom>();
let nextClientSeq = 1;

function sendJson(ws: WebSocket, payload: unknown): void {
  if (ws.readyState === WebSocket.OPEN) {
    ws.send(JSON.stringify(payload));
  }
}

function getOrCreateRoom(rawRoomId: string): ManagedRoom {
  const cleanId = rawRoomId === PUBLIC_ROOM_ID ? PUBLIC_ROOM_ID : sanitizeRoomCode(rawRoomId) || PUBLIC_ROOM_ID;
  const existing = rooms.get(cleanId);
  if (existing) {
    existing.lastActiveAt = Date.now();
    return existing;
  }

  const clients = new Map<string, ClientSession>();
  const engine = new ArenaEngine(cleanId, {
    onPlayerDied: (playerId, stats, deathPos, color) => {
      const client = clients.get(playerId);
      if (client) {
        client.mode = 'spectate';
        sendJson(client.ws, {
          type: 'game_over',
          stats,
          deathPos,
          color,
        });
      }
    },
    onPlayerVictory: (playerId, stats) => {
      const client = clients.get(playerId);
      if (client) {
        client.mode = 'spectate';
        sendJson(client.ws, {
          type: 'match_victory',
          stats,
        });
      }
    },
    onSnakeDied: (snakeId, pos, color, killerId) => {
      for (const client of clients.values()) {
        sendJson(client.ws, {
          type: 'fx_death',
          snakeId,
          x: Math.round(pos.x),
          y: Math.round(pos.y),
          color,
          isYourKill: killerId === client.id,
        });
      }
    },
    onPlayerAte: (playerId, x, y, color, isLoot) => {
      const client = clients.get(playerId);
      if (client) {
        sendJson(client.ws, {
          type: 'fx_eat',
          x: Math.round(x),
          y: Math.round(y),
          color,
          isLoot,
        });
      }
    },
    onPlayerKill: (killerId, victimName) => {
      const client = clients.get(killerId);
      if (client) {
        sendJson(client.ws, {
          type: 'fx_kill',
          victimName,
        });
      }
    },
    onPowerPickup: (snakeId, powerType, pos) => {
      for (const client of clients.values()) {
        sendJson(client.ws, {
          type: 'fx_power',
          powerType,
          x: Math.round(pos.x),
          y: Math.round(pos.y),
          isSelf: snakeId === client.id,
        });
      }
    },
    onShieldBreak: (snakeId, pos) => {
      for (const client of clients.values()) {
        sendJson(client.ws, {
          type: 'fx_shield_break',
          x: Math.round(pos.x),
          y: Math.round(pos.y),
          isSelf: snakeId === client.id,
        });
      }
    },
    onSnakeEvolved: (snakeId, stage, pos, color) => {
      for (const client of clients.values()) {
        sendJson(client.ws, {
          type: 'fx_evolve',
          stage,
          x: Math.round(pos.x),
          y: Math.round(pos.y),
          color,
          isSelf: snakeId === client.id,
        });
      }
    },
    onBossSpawned: (pos) => {
      for (const client of clients.values()) {
        sendJson(client.ws, {
          type: 'fx_boss_spawn',
          x: Math.round(pos.x),
          y: Math.round(pos.y),
        });
      }
    },
    onBossDamaged: (pos, hp, maxHp) => {
      for (const client of clients.values()) {
        sendJson(client.ws, {
          type: 'fx_boss_hit',
          x: Math.round(pos.x),
          y: Math.round(pos.y),
          hp,
          maxHp,
        });
      }
    },
    onBossDefeated: (pos, slayerId, slayerName) => {
      for (const client of clients.values()) {
        sendJson(client.ws, {
          type: 'fx_boss_defeat',
          x: Math.round(pos.x),
          y: Math.round(pos.y),
          slayerName,
          isSelfSlayer: slayerId === client.id,
        });
      }
    },
  });

  const room: ManagedRoom = {
    id: cleanId,
    engine,
    clients,
    lastActiveAt: Date.now(),
  };
  rooms.set(cleanId, room);
  return room;
}

// Always keep the Public Arena alive
getOrCreateRoom(PUBLIC_ROOM_ID);

function detachClientFromRoom(session: ClientSession): void {
  const room = rooms.get(session.roomId);
  if (!room) return;
  room.clients.delete(session.id);
  if (session.mode === 'play') {
    room.engine.removePlayer(session.id);
    session.mode = 'spectate';
  }
}

// Authoritative simulation tick loop
let lastTickMs = Date.now();
setInterval(() => {
  const now = Date.now();
  const dt = Math.min(0.06, (now - lastTickMs) / 1000);
  lastTickMs = now;

  for (const [roomId, room] of rooms.entries()) {
    if (room.clients.size === 0) {
      // Idle cleanup for private rooms after 3 minutes
      if (roomId !== PUBLIC_ROOM_ID && now - room.lastActiveAt > 180_000) {
        rooms.delete(roomId);
      }
      continue;
    }

    room.lastActiveAt = now;
    room.engine.step(dt);

    for (const client of room.clients.values()) {
      const viewerId = client.mode === 'play' ? client.id : null;
      const state = room.engine.getStateForViewer(viewerId);
      sendJson(client.ws, {
        type: 'state',
        payload: state,
      });
    }
  }
}, TICK_MS);

async function startServer(): Promise<void> {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({ ok: true, rooms: rooms.size });
  });

  app.get('/api/rooms', (_req, res) => {
    const publicRoom = rooms.get(PUBLIC_ROOM_ID);
    const publicPlayers = publicRoom ? publicRoom.engine.getHumanCount() : 0;
    const publicTotal = publicRoom ? publicRoom.engine.getAliveCount() : 15;
    let totalHumans = 0;
    for (const r of rooms.values()) {
      totalHumans += r.engine.getHumanCount();
    }
    res.json({
      publicPlayers,
      publicTotal,
      activeRooms: rooms.size,
      totalHumans,
    });
  });

  const isProd = process.env.NODE_ENV === 'production';
  if (isProd) {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  } else {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  }

  const httpServer = http.createServer(app);
  const wss = new WebSocketServer({ noServer: true });

  httpServer.on('upgrade', (request, socket, head) => {
    const reqUrl = new URL(request.url || '/', `http://${request.headers.host || 'localhost'}`);
    if (reqUrl.pathname === '/ws') {
      wss.handleUpgrade(request, socket, head, (ws) => {
        wss.emit('connection', ws, request);
      });
    }
  });

  wss.on('connection', (ws) => {
    const clientId = `p_${Date.now().toString(36)}_${nextClientSeq++}`;
    const publicRoom = getOrCreateRoom(PUBLIC_ROOM_ID);
    const session: ClientSession = {
      id: clientId,
      ws,
      roomId: PUBLIC_ROOM_ID,
      mode: 'spectate',
      name: 'NeonPlayer',
      skinIndex: 0,
      lastInputAt: Date.now(),
    };
    publicRoom.clients.set(clientId, session);

    sendJson(ws, {
      type: 'welcome',
      clientId,
      roomId: PUBLIC_ROOM_ID,
    });

    ws.on('message', (rawData) => {
      try {
        const msg = JSON.parse(String(rawData)) as Record<string, unknown>;
        const type = msg.type;

        if (type === 'join') {
          const requestedRoom =
            typeof msg.roomId === 'string' && msg.roomId.trim().length > 0
              ? msg.roomId.trim()
              : PUBLIC_ROOM_ID;
          const cleanRoomId =
            requestedRoom === PUBLIC_ROOM_ID
              ? PUBLIC_ROOM_ID
              : sanitizeRoomCode(requestedRoom) || PUBLIC_ROOM_ID;
          const playerName = sanitizePlayerName(typeof msg.name === 'string' ? msg.name : 'NeonPlayer');
          const skinIndex =
            typeof msg.skinIndex === 'number' && Number.isFinite(msg.skinIndex)
              ? Math.max(0, Math.min(7, Math.floor(msg.skinIndex)))
              : 0;

          detachClientFromRoom(session);

          const freshMatch = Boolean(msg.freshMatch);
          const room = getOrCreateRoom(cleanRoomId);
          session.roomId = room.id;
          session.name = playerName;
          session.skinIndex = skinIndex;
          session.mode = 'play';
          room.clients.set(session.id, session);

          // Start a fresh Battle Royale match if requested (Play Again) or if room isn't in an active match
          const shouldStartFresh =
            freshMatch || !room.engine.isMatchActive() || room.engine.getHumanCount() === 0;

          if (shouldStartFresh) {
            const activeHumans: Array<{ id: string; name: string; skinIndex: number }> = [];
            for (const c of room.clients.values()) {
              if (c.mode === 'play') {
                activeHumans.push({ id: c.id, name: c.name, skinIndex: c.skinIndex });
              }
            }
            room.engine.startFreshMatch(activeHumans);
            for (const c of room.clients.values()) {
              if (c.mode === 'play') {
                sendJson(c.ws, {
                  type: 'joined',
                  clientId: c.id,
                  roomId: room.id,
                });
                sendJson(c.ws, {
                  type: 'state',
                  payload: room.engine.getStateForViewer(c.id),
                });
              }
            }
          } else {
            room.engine.addPlayer(session.id, playerName, skinIndex);
            sendJson(ws, {
              type: 'joined',
              clientId: session.id,
              roomId: room.id,
            });
            sendJson(ws, {
              type: 'state',
              payload: room.engine.getStateForViewer(session.id),
            });
          }
          return;
        }

        if (type === 'spectate') {
          detachClientFromRoom(session);
          const room = getOrCreateRoom(PUBLIC_ROOM_ID);
          session.roomId = PUBLIC_ROOM_ID;
          session.mode = 'spectate';
          room.clients.set(session.id, session);
          return;
        }

        if (type === 'input') {
          if (session.mode !== 'play') return;
          const room = rooms.get(session.roomId);
          if (!room) return;
          const angle = typeof msg.angle === 'number' ? msg.angle : 0;
          const boosting = Boolean(msg.boosting);
          session.lastInputAt = Date.now();
          room.engine.setPlayerInput(session.id, angle, boosting);
          return;
        }
      } catch {
        // Ignore malformed messages
      }
    });

    ws.on('close', () => {
      detachClientFromRoom(session);
    });

    ws.on('error', () => {
      detachClientFromRoom(session);
    });
  });

  httpServer.listen(PORT, '0.0.0.0', () => {
    console.log(`Serpent Storm server running on http://0.0.0.0:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start Serpent Storm server:', err);
  process.exit(1);
});
