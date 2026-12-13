import express from 'express';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';
import { WebSocketServer, WebSocket } from 'ws';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

interface RoomPeer {
  id: string;
  name: string;
  pledgedKingdomId: string;
  primaryColor: string;
  secondaryColor: string;
  x: number;
  y: number;
  z: number;
  rotation: number;
  mounted: boolean;
  rank: string;
}

interface SharedStructure {
  id: string;
  kind: string;
  x: number;
  z: number;
  rotation: number;
  ownerName: string;
  heraldryPrimary: string;
  heraldrySecondary: string;
}

interface ChatItem {
  id: string;
  sender: string;
  text: string;
  timestamp: number;
}

interface CoopRoom {
  id: string;
  weather: string;
  timeOfDay: number;
  peers: Map<string, RoomPeer>;
  sockets: Map<string, WebSocket>;
  sharedStructures: SharedStructure[];
  chat: ChatItem[];
}

const rooms = new Map<string, CoopRoom>();

function getOrCreateRoom(roomId: string): CoopRoom {
  const cleanId = roomId.trim().slice(0, 32) || 'Valmont-Commons';
  let room = rooms.get(cleanId);
  if (!room) {
    room = {
      id: cleanId,
      weather: 'clear',
      timeOfDay: 9.2,
      peers: new Map(),
      sockets: new Map(),
      sharedStructures: [],
      chat: [
        {
          id: `sys_${Date.now()}`,
          sender: 'Realm Herald',
          text: `Welcome to co-op realm "${cleanId}". Shared estate buildings and weather synchronize live.`,
          timestamp: Date.now(),
        },
      ],
    };
    rooms.set(cleanId, room);
  }
  return room;
}

function broadcast(room: CoopRoom, payload: unknown, excludeId?: string) {
  const raw = JSON.stringify(payload);
  for (const [peerId, sock] of room.sockets.entries()) {
    if (peerId === excludeId) continue;
    if (sock.readyState === WebSocket.OPEN) {
      sock.send(raw);
    }
  }
}

async function startServer() {
  const app = express();
  app.use(express.json());

  app.get('/api/health', (_req, res) => {
    res.json({
      ok: true,
      activeRooms: rooms.size,
      totalPeers: Array.from(rooms.values()).reduce((sum, r) => sum + r.peers.size, 0),
    });
  });

  app.get('/api/rooms', (_req, res) => {
    const list = Array.from(rooms.values()).map((r) => ({
      id: r.id,
      players: r.peers.size,
      weather: r.weather,
      structures: r.sharedStructures.length,
    }));
    res.json({ rooms: list });
  });

  const server = http.createServer(app);
  const wss = new WebSocketServer({ server, path: '/ws/coop' });

  wss.on('connection', (ws) => {
    let currentRoom: CoopRoom | null = null;
    let peerId = '';

    ws.on('message', (rawBuf) => {
      let msg: Record<string, unknown>;
      try {
        msg = JSON.parse(rawBuf.toString());
      } catch {
        return;
      }

      if (msg.type === 'join') {
        const roomId = typeof msg.roomId === 'string' ? msg.roomId : 'Valmont-Commons';
        // Leave prior room if switching
        if (currentRoom && peerId) {
          currentRoom.peers.delete(peerId);
          currentRoom.sockets.delete(peerId);
          broadcast(currentRoom, { type: 'peer:left', id: peerId });
        }

        currentRoom = getOrCreateRoom(roomId);
        peerId =
          typeof msg.id === 'string' && msg.id.length > 0
            ? msg.id.slice(0, 48)
            : `knight_${Date.now()}_${Math.floor(Math.random() * 9999)}`;

        const peer: RoomPeer = {
          id: peerId,
          name: typeof msg.name === 'string' ? msg.name.slice(0, 36) : 'Wandering Knight',
          pledgedKingdomId: typeof msg.pledgedKingdomId === 'string' ? msg.pledgedKingdomId : 'valmont',
          primaryColor: typeof msg.primaryColor === 'string' ? msg.primaryColor : '#244b7a',
          secondaryColor: typeof msg.secondaryColor === 'string' ? msg.secondaryColor : '#d4af57',
          x: Number(msg.x) || 0,
          y: Number(msg.y) || 0,
          z: Number(msg.z) || 0,
          rotation: Number(msg.rotation) || 0,
          mounted: Boolean(msg.mounted),
          rank: typeof msg.rank === 'string' ? msg.rank : 'squire',
        };

        currentRoom.peers.set(peerId, peer);
        currentRoom.sockets.set(peerId, ws);

        // Send initial room snapshot
        ws.send(
          JSON.stringify({
            type: 'init',
            roomId: currentRoom.id,
            selfId: peerId,
            weather: currentRoom.weather,
            timeOfDay: currentRoom.timeOfDay,
            peers: Array.from(currentRoom.peers.values()).filter((p) => p.id !== peerId),
            sharedStructures: currentRoom.sharedStructures,
            chat: currentRoom.chat.slice(-24),
          })
        );

        broadcast(currentRoom, { type: 'peer:joined', peer }, peerId);
        return;
      }

      if (!currentRoom || !peerId) return;

      if (msg.type === 'move') {
        const existing = currentRoom.peers.get(peerId);
        if (!existing) return;
        existing.x = Number(msg.x) || 0;
        existing.y = Number(msg.y) || 0;
        existing.z = Number(msg.z) || 0;
        existing.rotation = Number(msg.rotation) || 0;
        existing.mounted = Boolean(msg.mounted);
        if (typeof msg.primaryColor === 'string') existing.primaryColor = msg.primaryColor;
        if (typeof msg.secondaryColor === 'string') existing.secondaryColor = msg.secondaryColor;
        if (typeof msg.name === 'string') existing.name = msg.name.slice(0, 36);
        broadcast(currentRoom, { type: 'peer:moved', peer: existing }, peerId);
        return;
      }

      if (msg.type === 'structure:placed' && msg.structure && typeof msg.structure === 'object') {
        const s = msg.structure as SharedStructure;
        if (!s.id || currentRoom.sharedStructures.some((item) => item.id === s.id)) return;
        if (currentRoom.sharedStructures.length > 80) return;
        currentRoom.sharedStructures.push(s);
        broadcast(currentRoom, { type: 'structure:placed', structure: s }, peerId);
        return;
      }

      if (msg.type === 'weather:sync' && typeof msg.weather === 'string') {
        currentRoom.weather = msg.weather;
        if (typeof msg.timeOfDay === 'number') currentRoom.timeOfDay = msg.timeOfDay;
        broadcast(
          currentRoom,
          { type: 'weather:sync', weather: currentRoom.weather, timeOfDay: currentRoom.timeOfDay },
          peerId
        );
        return;
      }

      if (msg.type === 'chat' && typeof msg.text === 'string') {
        const clean = msg.text.trim().slice(0, 220);
        if (!clean) return;
        const sender = currentRoom.peers.get(peerId)?.name || 'Knight';
        const chatItem: ChatItem = {
          id: `msg_${Date.now()}_${Math.floor(Math.random() * 999)}`,
          sender,
          text: clean,
          timestamp: Date.now(),
        };
        currentRoom.chat.push(chatItem);
        if (currentRoom.chat.length > 40) currentRoom.chat.shift();
        broadcast(currentRoom, { type: 'chat', message: chatItem });
      }
    });

    ws.on('close', () => {
      if (currentRoom && peerId) {
        currentRoom.peers.delete(peerId);
        currentRoom.sockets.delete(peerId);
        broadcast(currentRoom, { type: 'peer:left', id: peerId });
        if (currentRoom.peers.size === 0 && currentRoom.sharedStructures.length === 0) {
          rooms.delete(currentRoom.id);
        }
      }
    });
  });

  if (process.env.NODE_ENV !== 'production') {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(express.static(distDir));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  const PORT = Number(process.env.PORT) || 3000;
  server.listen(PORT, '0.0.0.0', () => {
    console.log(`Crown & Hearth server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
