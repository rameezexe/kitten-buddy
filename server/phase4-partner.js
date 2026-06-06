// Simulated partner "Mae" for testing Phase 4 interactions.
// Sends you a heart, then a visit; logs anything you send back.
const WebSocket = require('ws');
const URL = process.env.URL || 'ws://13.233.57.69:8080';
const ws = new WebSocket(URL);

ws.on('open', () => {
  ws.send(JSON.stringify({ type: 'join', code: 'our-secret-code', name: 'Mae' }));
  console.log('Mae is ONLINE in your room.');
  setTimeout(() => { console.log('Mae -> sends you a HEART');
    ws.send(JSON.stringify({ type: 'event', event: 'heart', data: {} })); }, 4000);
  setTimeout(() => { console.log("Mae -> sends her KITTY to VISIT");
    ws.send(JSON.stringify({ type: 'event', event: 'visit', data: { edge: 'right' } })); }, 8000);
});

ws.on('message', (raw) => {
  const m = JSON.parse(raw);
  if (m.type === 'event') console.log(`>>> YOU sent Mae a "${m.event}"`, JSON.stringify(m.data || {}));
});

setTimeout(() => { console.log('Mae going offline. Test over.'); ws.close(); process.exit(0); }, 30000);
