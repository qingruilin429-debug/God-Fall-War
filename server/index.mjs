/**
 * Single Persistent Lobby Room ("MAIN") WebSocket relay + dist/ static server.
 * - Everyone entering connects into ONE shared room automatically (NO room codes!).
 * - Excess players automatically sit in the Spectator Bench (观众席) and can swap in anytime.
 * - Persistent playerToken remembers every player's seat, team, nickname, form, and host status across refreshes!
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

function defaultSlots(mode) {
  if (mode === '2v2') {
    return [
      { slotId: 'p1', team: 0, kind: 'empty', name: '空位', startForm: 'mortal', token: null, clientId: null, online: false, diff: 'normal' },
      { slotId: 'a1', team: 0, kind: 'empty', name: '空位', startForm: 'mortal', token: null, clientId: null, online: false, diff: 'normal' },
      { slotId: 'e1', team: 1, kind: 'empty', name: '空位', startForm: 'mortal', token: null, clientId: null, online: false, diff: 'normal' },
      { slotId: 'e2', team: 1, kind: 'empty', name: '空位', startForm: 'mortal', token: null, clientId: null, online: false, diff: 'normal' },
    ];
  }
  return [
    { slotId: 'p1', team: 0, kind: 'empty', name: '空位', startForm: 'mortal', token: null, clientId: null, online: false, diff: 'normal' },
    { slotId: 'e1', team: 1, kind: 'empty', name: '空位', startForm: 'mortal', token: null, clientId: null, online: false, diff: 'normal' },
  ];
}

// Single persistent global hall room — survives refreshes & empty periods cleanly!
const mainRoom = {
  roomId: 'MAIN',
  mode: '2v2',
  hostId: null,
  hostToken: null,
  started: false,
  startAdvanced: false,
  clients: new Map(), // clientId -> ws
  slots: defaultSlots('2v2'),
  spectators: [], // { token, clientId, name, online }
};

const server = http.createServer((req, res) => {
  const reqPath = (req.url || '/').split('?')[0];
  if (reqPath === '/health') {
    res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
    res.end(
      JSON.stringify({
        ok: true,
        service: 'myth-breaker-3d-relay',
        mode: mainRoom.mode,
        online: mainRoom.clients.size,
      }),
    );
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
    res.end(JSON.stringify({ ok: true, service: 'myth-breaker-3d-relay', online: mainRoom.clients.size }));
    return;
  }
  res.writeHead(404);
  res.end('Not found');
});

const wss = new WebSocketServer({ server });

function serializeRoom(room) {
  return {
    type: 'room_state',
    roomId: room.roomId,
    mode: room.mode,
    hostId: room.hostId,
    hostToken: room.hostToken,
    started: room.started,
    startAdvanced: Boolean(room.startAdvanced),
    slots: room.slots.map((s) => ({
      slotId: s.slotId,
      team: s.team,
      kind: s.kind,
      clientId: s.clientId || null,
      token: s.token || null,
      online: Boolean(s.online),
      name: s.name,
      diff: s.diff || 'normal',
      startForm: VALID_FORMS.has(s.startForm) ? s.startForm : 'mortal',
    })),
    spectators: room.spectators.map((sp) => ({
      token: sp.token,
      clientId: sp.clientId || null,
      name: sp.name,
      online: Boolean(sp.online),
    })),
  };
}

function broadcast(room, payload) {
  const raw = JSON.stringify(payload);
  for (const client of room.clients.values()) {
    if (client.readyState === 1) client.send(raw);
  }
}

let hostGraceTimer = null;

function ensureHost(room, forceTransfer = false) {
  // Keep sticky hostToken if still present in slots or spectators & online
  const hostOnlineSlot = room.slots.find((s) => s.kind === 'human' && s.token === room.hostToken && s.online);
  const hostOnlineSpec = room.spectators.find((sp) => sp.token === room.hostToken && sp.online);
  if (hostOnlineSlot) {
    room.hostId = hostOnlineSlot.clientId;
    if (hostGraceTimer) {
      clearTimeout(hostGraceTimer);
      hostGraceTimer = null;
    }
    return;
  }
  if (hostOnlineSpec) {
    room.hostId = hostOnlineSpec.clientId;
    if (hostGraceTimer) {
      clearTimeout(hostGraceTimer);
      hostGraceTimer = null;
    }
    return;
  }
  // Host is offline right now: preserve hostToken for 30s so F5 refresh NEVER loses host!
  room.hostId = null;
  if (!forceTransfer && room.hostToken) {
    if (!hostGraceTimer) {
      hostGraceTimer = setTimeout(() => {
        hostGraceTimer = null;
        ensureHost(room, true);
        broadcast(room, serializeRoom(room));
      }, 30000);
    }
    return;
  }
  // Grace expired (or no host existed): promote first online human!
  const nextSlot = room.slots.find((s) => s.kind === 'human' && s.online);
  if (nextSlot) {
    room.hostId = nextSlot.clientId;
    room.hostToken = nextSlot.token;
    return;
  }
  const nextSpec = room.spectators.find((sp) => sp.online);
  if (nextSpec) {
    room.hostId = nextSpec.clientId;
    room.hostToken = nextSpec.token;
    return;
  }
  room.hostToken = null;
}

function isHostClient(room, clientId, token) {
  return (room.hostId && room.hostId === clientId) || (room.hostToken && token && room.hostToken === token);
}

let nextClientNum = 1;

wss.on('connection', (ws) => {
  const clientId = `c_${nextClientNum++}`;
  let myToken = null;

  ws.send(JSON.stringify({ type: 'welcome', clientId }));

  ws.on('message', (data) => {
    let msg;
    try {
      msg = JSON.parse(String(data));
    } catch {
      return;
    }

    const room = mainRoom;

    if (msg.type === 'enter_main' || msg.type === 'create' || msg.type === 'join') {
      myToken = String(msg.token || clientId).slice(0, 48);
      const name = String(msg.name || `玩家${nextClientNum - 1}`).trim().slice(0, 12) || '觉醒者';
      room.clients.set(clientId, ws);

      // 1. Check if returning player (e.g. refreshed page!) already owns a combat slot
      const prevSlot = room.slots.find((s) => s.kind === 'human' && s.token === myToken);
      if (prevSlot) {
        prevSlot.clientId = clientId;
        prevSlot.online = true;
        prevSlot.name = name;
      } else {
        // 2. Check if returning player is already on the spectator bench
        const prevSpec = room.spectators.find((sp) => sp.token === myToken);
        if (prevSpec) {
          prevSpec.clientId = clientId;
          prevSpec.online = true;
          prevSpec.name = name;
        } else {
          // 3. New visitor: take first empty combat slot, or sit cleanly on spectator bench!
          const emptySlot = room.slots.find((s) => s.kind === 'empty');
          if (emptySlot) {
            emptySlot.kind = 'human';
            emptySlot.token = myToken;
            emptySlot.clientId = clientId;
            emptySlot.online = true;
            emptySlot.name = name;
          } else {
            room.spectators.push({ token: myToken, clientId, name, online: true });
          }
        }
      }

      if (!room.hostToken) {
        room.hostToken = myToken;
        room.hostId = clientId;
      }
      ensureHost(room);
      broadcast(room, serializeRoom(room));
      return;
    }

    if (!myToken) return;

    if (msg.type === 'claim_host') {
      // Allow claiming host immediately when current host is offline (or no host exists)!
      const hostIsOnline = Boolean(
        room.hostId &&
          (room.slots.some((s) => s.kind === 'human' && s.token === room.hostToken && s.online) ||
            room.spectators.some((sp) => sp.token === room.hostToken && sp.online)),
      );
      if (!hostIsOnline || isHostClient(room, clientId, myToken)) {
        room.hostToken = myToken;
        room.hostId = clientId;
        if (hostGraceTimer) {
          clearTimeout(hostGraceTimer);
          hostGraceTimer = null;
        }
        broadcast(room, serializeRoom(room));
      }
      return;
    }

    if (msg.type === 'transfer_host' && isHostClient(room, clientId, myToken)) {
      const targetToken = String(msg.token || '');
      const tSlot = room.slots.find((s) => s.kind === 'human' && s.token === targetToken && s.online);
      const tSpec = room.spectators.find((sp) => sp.token === targetToken && sp.online);
      const tgt = tSlot || tSpec;
      if (tgt) {
        room.hostToken = tgt.token;
        room.hostId = tgt.clientId;
        broadcast(room, serializeRoom(room));
      }
      return;
    }

    if (msg.type === 'set_mode' && isHostClient(room, clientId, myToken)) {
      const nextMode = msg.mode === '1v1' ? '1v1' : '2v2';
      if (nextMode !== room.mode) {
        const oldHumans = room.slots.filter((s) => s.kind === 'human');
        const nextSlots = defaultSlots(nextMode);
        const overflow = [];
        for (const h of oldHumans) {
          const target = nextSlots.find((s) => s.slotId === h.slotId) || nextSlots.find((s) => s.kind === 'empty');
          if (target) {
            target.kind = 'human';
            target.token = h.token;
            target.clientId = h.clientId;
            target.online = h.online;
            target.name = h.name;
            target.startForm = h.startForm || 'mortal';
          } else {
            overflow.push({ token: h.token, clientId: h.clientId, name: h.name, online: h.online });
          }
        }
        room.mode = nextMode;
        room.slots = nextSlots;
        for (const o of overflow) {
          if (!room.spectators.some((sp) => sp.token === o.token)) {
            room.spectators.push(o);
          }
        }
        ensureHost(room);
        broadcast(room, serializeRoom(room));
      }
      return;
    }

    if (msg.type === 'set_team') {
      const targetSlot = room.slots.find((s) => s.slotId === msg.slotId);
      if (!targetSlot || targetSlot.kind === 'human') return;
      const mySlot = room.slots.find((s) => s.token === myToken);
      const specIdx = room.spectators.findIndex((sp) => sp.token === myToken);
      if (mySlot) {
        // Move from current slot to target slot (swap with bot/empty)
        const prevKind = targetSlot.kind;
        const prevName = targetSlot.name;
        const prevDiff = targetSlot.diff;
        const prevForm = targetSlot.startForm || 'mortal';
        targetSlot.kind = 'human';
        targetSlot.token = myToken;
        targetSlot.clientId = clientId;
        targetSlot.online = true;
        targetSlot.name = mySlot.name;
        targetSlot.startForm = mySlot.startForm || 'mortal';

        mySlot.kind = prevKind === 'bot' ? 'bot' : 'empty';
        mySlot.token = null;
        mySlot.clientId = null;
        mySlot.online = false;
        mySlot.name = prevKind === 'bot' ? prevName : '空位';
        mySlot.diff = prevKind === 'bot' ? prevDiff : 'normal';
        mySlot.startForm = prevForm;
        broadcast(room, serializeRoom(room));
      } else if (specIdx !== -1) {
        // Spectator stepping onto an open combat slot!
        const sp = room.spectators.splice(specIdx, 1)[0];
        targetSlot.kind = 'human';
        targetSlot.token = sp.token;
        targetSlot.clientId = clientId;
        targetSlot.online = true;
        targetSlot.name = sp.name;
        targetSlot.startForm = targetSlot.startForm || 'mortal';
        broadcast(room, serializeRoom(room));
      }
      return;
    }

    if (msg.type === 'leave_slot') {
      const mySlot = room.slots.find((s) => s.token === myToken);
      if (mySlot) {
        const name = mySlot.name;
        mySlot.kind = 'empty';
        mySlot.token = null;
        mySlot.clientId = null;
        mySlot.online = false;
        mySlot.name = '空位';
        if (!room.spectators.some((sp) => sp.token === myToken)) {
          room.spectators.push({ token: myToken, clientId, name, online: true });
        }
        broadcast(room, serializeRoom(room));
      }
      return;
    }

    if (msg.type === 'kick_slot' && isHostClient(room, clientId, myToken)) {
      const slot = room.slots.find((s) => s.slotId === msg.slotId);
      if (slot && slot.kind === 'human' && slot.token !== myToken) {
        slot.kind = 'empty';
        slot.token = null;
        slot.clientId = null;
        slot.online = false;
        slot.name = '空位';
        broadcast(room, serializeRoom(room));
      }
      return;
    }

    if (msg.type === 'set_bot' && isHostClient(room, clientId, myToken)) {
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
      if (typeof msg.startAdvanced === 'boolean' && isHostClient(room, clientId, myToken)) {
        room.startAdvanced = msg.startAdvanced;
        changed = true;
      }
      if (msg.slotId && typeof msg.startForm === 'string' && VALID_FORMS.has(msg.startForm)) {
        const slot = room.slots.find((s) => s.slotId === msg.slotId);
        const mySlot = room.slots.find((s) => s.token === myToken);
        const teamHasHuman = slot ? room.slots.some((x) => x.team === slot.team && x.kind === 'human') : false;
        const canPick =
          slot &&
          ((slot.kind === 'human' && slot.token === myToken) ||
            (slot.kind === 'bot' &&
              (Boolean(mySlot && mySlot.team === slot.team) || (!teamHasHuman && isHostClient(room, clientId, myToken)))));
        if (canPick) {
          slot.startForm = msg.startForm;
          changed = true;
        }
      }
      if (changed) broadcast(room, serializeRoom(room));
      return;
    }

    if ((msg.type === 'start_match' || msg.type === 'restart_match') && isHostClient(room, clientId, myToken)) {
      room.started = true;
      const seed = Math.floor(Math.random() * 1e9);
      broadcast(room, {
        type: 'match_started',
        roomId: room.roomId,
        mode: room.mode,
        seed,
        startAdvanced: Boolean(room.startAdvanced),
        slots: serializeRoom(room).slots,
        spectators: serializeRoom(room).spectators,
      });
      return;
    }

    if (msg.type === 'return_lobby' && isHostClient(room, clientId, myToken)) {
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
    const room = mainRoom;
    room.clients.delete(clientId);
    // Keep seat & identity reserved so refreshing (F5) seamlessly restores the player!
    for (const s of room.slots) {
      if (s.clientId === clientId) {
        s.online = false;
        s.clientId = null;
      }
    }
    for (const sp of room.spectators) {
      if (sp.clientId === clientId) {
        sp.online = false;
        sp.clientId = null;
      }
    }
    ensureHost(room);
    broadcast(room, serializeRoom(room));
  });
});

server.listen(PORT, () => {
  console.log(`[Myth Breaker 3D] Single-hall relay + game server listening on port ${PORT} (ws/wss ready)`);
});
