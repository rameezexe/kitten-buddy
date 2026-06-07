// ---------------------------------------------------------------------------
// Kitten relay server
//   Two apps that send the SAME pairing code land in the same private "room".
//   The server tracks presence (who's online) and relays events (hearts,
//   visits) between the paired apps. That's all — no accounts, no database,
//   nothing is ever written to disk: messages are relayed in memory and gone.
//
//   Hardened for public use:
//     - a room holds at most ROOM_CAP people (a leaked code can't be swarmed)
//     - reconnecting with the same name replaces your old socket (flaky wifi)
//     - each socket is rate-limited (anti-spam) and messages are size-capped
// ---------------------------------------------------------------------------

const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 8080;
const ROOM_CAP = Number(process.env.ROOM_CAP || 2);   // a couple = 2
const MAX_PAYLOAD = 16 * 1024;                          // 16 KB per message

// Token bucket per socket: burst of BUCKET_MAX, refilling REFILL/sec.
const BUCKET_MAX = 15;
const REFILL = 8;

const wss = new WebSocketServer({ port: PORT, maxPayload: MAX_PAYLOAD });

// code -> Set of connected sockets in that room
const rooms = new Map();

function membersOf(code) {
  return rooms.get(code) || new Set();
}
function send(ws, obj) {
  try { ws.send(JSON.stringify(obj)); } catch { /* socket already gone */ }
}
function broadcast(code, obj, except) {
  for (const c of membersOf(code)) {
    if (c !== except && c.readyState === 1) send(c, obj);
  }
}

// Returns true if this socket is allowed to send another message right now.
function allow(ws) {
  const now = Date.now();
  const elapsed = (now - (ws.lastRefill || now)) / 1000;
  ws.tokens = Math.min(BUCKET_MAX, (ws.tokens ?? BUCKET_MAX) + elapsed * REFILL);
  ws.lastRefill = now;
  if (ws.tokens < 1) return false;
  ws.tokens -= 1;
  return true;
}

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.tokens = BUCKET_MAX;
  ws.lastRefill = Date.now();
  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', (raw) => {
    if (!allow(ws)) return;                 // silently drop floods
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    if (msg.type === 'join') {
      const code = String(msg.code || '').trim().slice(0, 128);
      const name = String(msg.name || 'someone').trim().slice(0, 40) || 'someone';
      if (!code) { send(ws, { type: 'error', message: 'missing pairing code' }); return; }

      if (!rooms.has(code)) rooms.set(code, new Set());
      const room = rooms.get(code);

      // A reconnect (same name) replaces the old, possibly-dead socket so a
      // dropped connection never locks your partner out of the room.
      for (const c of [...room]) {
        if (c !== ws && c.meta && c.meta.name === name) {
          room.delete(c);
          try { c.terminate(); } catch { /* already gone */ }
        }
      }

      // Enforce the room cap: a private pair is just the two of you.
      if (room.size >= ROOM_CAP) {
        send(ws, { type: 'error', code: 'room_full',
          message: 'This pair is already full. Double-check your code.' });
        console.log(`[full] "${name}" rejected from room "${code}"`);
        return;
      }

      ws.meta = { code, name };
      room.add(ws);

      // Tell the newcomer who is already here...
      const others = [...room]
        .filter((c) => c !== ws && c.meta)
        .map((c) => c.meta.name);
      send(ws, { type: 'roster', members: others });

      // ...and tell everyone else that this person just came online.
      broadcast(code, { type: 'presence', name, online: true }, ws);
      console.log(`[join] "${name}" -> room "${code}" (${room.size} present)`);

    } else if (msg.type === 'event') {
      // Relay an interaction (heart, poke, visit...) to the partner(s).
      if (!ws.meta) return;
      broadcast(ws.meta.code,
        { type: 'event', name: ws.meta.name, event: msg.event, data: msg.data },
        ws);
    }
  });

  ws.on('close', () => {
    if (!ws.meta) return;
    const { code, name } = ws.meta;
    const set = rooms.get(code);
    if (set) {
      set.delete(ws);
      if (set.size === 0) rooms.delete(code);
    }
    broadcast(code, { type: 'presence', name, online: false });
    console.log(`[left] "${name}" <- room "${code}"`);
  });
});

// Drop dead connections so presence stays accurate.
setInterval(() => {
  for (const ws of wss.clients) {
    if (!ws.isAlive) { ws.terminate(); continue; }
    ws.isAlive = false;
    try { ws.ping(); } catch { /* ignore */ }
  }
}, 30000);

console.log(`kitten relay listening on :${PORT} (room cap ${ROOM_CAP})`);
