const WebSocket = require('ws');
const ws = new WebSocket('ws://localhost:8080');
ws.on('open', () => {
  ws.send(JSON.stringify({ type: 'join', code: 'our-secret-code', name: 'Mae' }));
  console.log('Mae is online in your room for 15s — watch your pill turn green.');
});
setTimeout(() => { ws.close(); console.log('Mae went offline.'); process.exit(0); }, 15000);
