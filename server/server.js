// ---------------------------------------------------------------------------
// Kitten relay server
//   Two apps that send the SAME pairing code land in the same private "room".
//   The server tracks presence (who's online) and relays events (hearts,
//   visits) between the paired apps. That's all — no accounts, no database.
// ---------------------------------------------------------------------------

const { WebSocketServer } = require('ws');

const PORT = process.env.PORT || 8080;
const wss = new WebSocketServer({ port: PORT });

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

wss.on('connection', (ws) => {
  ws.isAlive = true;
  ws.on('pong', () => { ws.isAlive = true; });

  ws.on('message', (raw) => {
    let msg;
    try { msg = JSON.parse(raw); } catch { return; }

    if (msg.type === 'join') {
      const code = String(msg.code || '').trim();
      const name = String(msg.name || 'someone').trim().slice(0, 40) || 'someone';
      if (!code) { send(ws, { type: 'error', message: 'missing pairing code' }); return; }

      ws.meta = { code, name };
      if (!rooms.has(code)) rooms.set(code, new Set());
      rooms.get(code).add(ws);

      // Tell the newcomer who is already here...
      const others = [...membersOf(code)]
        .filter((c) => c !== ws && c.meta)
        .map((c) => c.meta.name);
      send(ws, { type: 'roster', members: others });

      // ...and tell everyone else that this person just came online.
      broadcast(code, { type: 'presence', name, online: true }, ws);
      console.log(`[join] "${name}" -> room "${code}" (${membersOf(code).size} present)`);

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

console.log(`kitten relay listening on ws://localhost:${PORT}`);
