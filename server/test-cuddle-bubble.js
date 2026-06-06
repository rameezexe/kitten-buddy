// Simulates "Angiee" to demo thought bubbles + cuddle mode on your running app.
const WebSocket = require('ws');
const ws = new WebSocket(process.env.URL || 'ws://13.233.57.69:8080');

ws.on('open', () => {
  ws.send(JSON.stringify({ type: 'join', code: 'kb-7d3f9a2c8e1b4506', name: 'Angiee' }));
  console.log('Angiee is ONLINE.');
  setTimeout(() => { console.log('Angiee -> thought bubble "miss you 💕"');
    ws.send(JSON.stringify({ type: 'event', event: 'bubble', data: { text: 'miss you 💕' } })); }, 3000);
  setTimeout(() => { console.log('Angiee -> starts CUDDLE');
    ws.send(JSON.stringify({ type: 'event', event: 'cuddle', data: {} })); }, 8000);
});

ws.on('message', (raw) => {
  const m = JSON.parse(raw);
  if (m.type === 'event') console.log(`>>> YOU sent a "${m.event}"`, JSON.stringify(m.data || {}));
});

setTimeout(() => { console.log('Angiee offline. Done.'); ws.close(); process.exit(0); }, 24000);
