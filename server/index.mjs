/**
 * Cross-Internet WebSocket multiplayer room & team relay server (Render / Railway / Fly.io ready).
 * Includes HTTP health endpoint (GET /) for zero-config PaaS deployment.
 * Local test: npm run server
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { WebSocketServer } from 'ws';

const PORT = Number(process.env.PORT || 8080);
const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../dist');
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.glb': 'model/gltf-binary',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};

const server = http.createServer((req, res) => {
  const reqPath = (req.url || '/').split('?')[0];
  if (reqPath === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
    res.end(JSON.stringify({ ok: true, service: 'myth-breaker-3d-relay', rooms: rooms.size }));
    return;
  }
  const safeRel = path.normalize(reqPath === '/' ? 'index.html' : reqPath.replace(/^\/+/, ''));
  const filePath = path.join(DIST_DIR, safeRel);
  if (filePath.startsWith(DIST_DIR) && fs.existsSync(filePath) && fs.statSync(filePath).isFile()) {
    const ext = path.extname(filePath).toLowerCase();
    res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
    fs.createReadStream(filePath).pipe(res);
    return;
  }
  if (reqPath === '/') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
    res.end(JSON.stringify({ ok: true, service: 'myth-breaker-3d-relay', rooms: rooms.size }));
    return;
  }
  res.writeHead(404);
  res.end('Not found');
});

const wss = new WebSocketServer({ server });

/**
 * Room state:
 * - slots: array of { slotId, team: 0|1, kind: 'human'|'bot', clientId?, name, diff? }
 */
const rooms = new Map();

function randomRoomCode() {
  const chars = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let out = '';
  for (let i = 0; i < 6; i++) out += chars[Math.floor(Math.random() * chars.length)];
  return out;
}

const VALID_FORMS = new Set([
  'mortal',
  'prometheus_1',
  'zeus_1',
  'poseidon_1',
  'hecate_1',
  'prometheus_2',
  'zeus_2',
  'poseidon_2',
  'hecate_2',
]);

function serializeRoom(room) {
  return {
    type: 'room_state',
    roomId: room.roomId,
    mode: room.mode,
    hostId: room.hostId,
    started: room.started,
    startAdvanced: Boolean(room.startAdvanced),
    slots: room.slots.map((s) => ({
      slotId: s.slotId,
      team: s.team,
      kind: s.kind,
      clientId: s.clientId || null,
      name: s.name,
      diff: s.diff || 'normal',
      startForm: VALID_FORMS.has(s.startForm) ? s.startForm : 'mortal',
    })),
  };
}

function broadcast(room, payload) {
  const raw = JSON.stringify(payload);
  for (const client of room.clients.values()) {
    if (client.readyState === 1) client.send(raw);
  }
}

function defaultSlots(mode) {
  if (mode === '2v2') {
    return [
      { slotId: 'p1', team: 0, kind: 'empty', name: '空位', startForm: 'mortal' },
      { slotId: 'a1', team: 0, kind: 'empty', name: '空位', startForm: 'mortal' },
      { slotId: 'e1', team: 1, kind: 'empty', name: '空位', startForm: 'mortal' },
      { slotId: 'e2', team: 1, kind: 'empty', name: '空位', startForm: 'mortal' },
    ];
  }
  return [
    { slotId: 'p1', team: 0, kind: 'empty', name: '空位', startForm: 'mortal' },
    { slotId: 'e1', team: 1, kind: 'empty', name: '空位', startForm: 'mortal' },
  ];
}

let nextClientNum = 1;

wss.on('connection', (ws) => {
  const clientId = `c_${nextClientNum++}`;
  let currentRoomId = null;

  ws.send(JSON.stringify({ type: 'welcome', clientId }));

  ws.on('message', (data) => {
    let msg;
    try {
      msg = JSON.parse(String(data));
    } catch {
      return;
    }

    if (msg.type === 'create' || msg.type === 'join') {
      const mode = msg.mode === '2v2' ? '2v2' : '1v1';
      let roomId = String(msg.roomId || '').trim().toUpperCase();
      if (msg.type === 'create' || !roomId) {
        roomId = roomId || randomRoomCode();
      }
      let room = rooms.get(roomId);
      if (!room) {
        if (msg.type === 'join' && msg.strict) {
          ws.send(JSON.stringify({ type: 'error', message: `房间 ${roomId} 不存在` }));
          return;
        }
        room = {
          roomId,
          mode,
          hostId: clientId,
          started: false,
          startAdvanced: false,
          clients: new Map(),
          slots: defaultSlots(mode),
        };
        rooms.set(roomId, room);
      }

      const emptySlot = room.slots.find((s) => s.kind === 'empty') || room.slots.find((s) => s.kind === 'bot');
      if (!emptySlot) {
        ws.send(JSON.stringify({ type: 'error', message: '房间已满' }));
        return;
      }

      currentRoomId = roomId;
      room.clients.set(clientId, ws);
      emptySlot.kind = 'human';
      emptySlot.clientId = clientId;
      emptySlot.name = String(msg.name || `玩家${nextClientNum - 1}`).slice(0, 12);

      broadcast(room, serializeRoom(room));
      return;
    }

    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room) return;

    if (msg.type === 'set_team') {
      const targetSlot = room.slots.find((s) => s.slotId === msg.slotId);
      const mySlot = room.slots.find((s) => s.clientId === clientId);
      if (targetSlot && mySlot && targetSlot.kind !== 'human') {
        const prevKind = targetSlot.kind;
        const prevName = targetSlot.name;
        const prevDiff = targetSlot.diff;
        targetSlot.kind = 'human';
        targetSlot.clientId = clientId;
        targetSlot.name = mySlot.name;
        mySlot.kind = prevKind === 'bot' ? 'bot' : 'empty';
        mySlot.clientId = null;
        mySlot.name = prevKind === 'bot' ? prevName : '空位';
        mySlot.diff = prevKind === 'bot' ? prevDiff : undefined;
        broadcast(room, serializeRoom(room));
      }
      return;
    }

    if (msg.type === 'set_bot' && room.hostId === clientId) {
      const slot = room.slots.find((s) => s.slotId === msg.slotId);
      if (slot && slot.kind !== 'human') {
        if (msg.enabled) {
          slot.kind = 'bot';
          slot.diff = msg.diff === 'hard' ? 'hard' : msg.diff === 'rookie' ? 'rookie' : 'normal';
          slot.name = slot.diff === 'hard' ? '人机·困难' : slot.diff === 'rookie' ? '人机·新手' : '人机·中等';
        } else {
          slot.kind = 'empty';
          slot.name = '空位';
        }
        broadcast(room, serializeRoom(room));
      }
      return;
    }

    if (msg.type === 'set_start_config') {
      let changed = false;
      if (typeof msg.startAdvanced === 'boolean' && room.hostId === clientId) {
        room.startAdvanced = msg.startAdvanced;
        changed = true;
      }
      if (msg.slotId && typeof msg.startForm === 'string' && VALID_FORMS.has(msg.startForm)) {
        const slot = room.slots.find((s) => s.slotId === msg.slotId);
        const mySlot = room.slots.find((s) => s.clientId === clientId);
        const teamHasHuman = slot
          ? room.slots.some((x) => x.team === slot.team && x.kind === 'human')
          : false;
        const canPick =
          slot &&
          ((slot.kind === 'human' && slot.clientId === clientId) ||
            (slot.kind === 'bot' &&
              (Boolean(mySlot && mySlot.team === slot.team) || (!teamHasHuman && room.hostId === clientId))));
        if (canPick) {
          slot.startForm = msg.startForm;
          changed = true;
        }
      }
      if (changed) broadcast(room, serializeRoom(room));
      return;
    }

    if ((msg.type === 'start_match' || msg.type === 'restart_match') && room.hostId === clientId) {
      room.started = true;
      const seed = Math.floor(Math.random() * 1e9);
      broadcast(room, {
        type: 'match_started',
        roomId: room.roomId,
        mode: room.mode,
        seed,
        startAdvanced: Boolean(room.startAdvanced),
        slots: serializeRoom(room).slots,
      });
      return;
    }

    if (msg.type === 'return_lobby' && room.hostId === clientId) {
      room.started = false;
      broadcast(room, { type: 'return_lobby', room: serializeRoom(room) });
      return;
    }

    if (msg.type === 'input') {
      broadcast(room, {
        type: 'input_frame',
        slotId: msg.slotId,
        tick: msg.tick,
        input: msg.input,
      });
    }
  });

  ws.on('close', () => {
    if (!currentRoomId) return;
    const room = rooms.get(currentRoomId);
    if (!room) return;
    room.clients.delete(clientId);
    for (const s of room.slots) {
      if (s.clientId === clientId) {
        s.kind = 'empty';
        s.clientId = null;
        s.name = '空位';
      }
    }
    if (room.clients.size === 0) {
      rooms.delete(currentRoomId);
    } else {
      if (room.hostId === clientId) {
        room.hostId = room.clients.keys().next().value;
      }
      broadcast(room, serializeRoom(room));
    }
  });
});

server.listen(PORT, () => {
  console.log(`[Myth Breaker 3D] Online relay listening on port ${PORT} (ws/wss ready)`);
});
