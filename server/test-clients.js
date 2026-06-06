// Quick end-to-end check of the relay WITHOUT needing two laptops or the UI.
// Opens two sockets with the same code (you + "partner") and prints what each
// receives, so we can confirm presence + relay work. Run the server first.
const WebSocket = require('ws');

const URL = process.env.URL || 'ws://localhost:8080';
const CODE = 'test-room';

function client(name, onReady) {
  const ws = new WebSocket(URL);
  ws.on('open', () => {
    ws.send(JSON.stringify({ type: 'join', code: CODE, name }));
    onReady && onReady(ws);
  });
  ws.on('message', (raw) => console.log(`(${name} received)`, raw.toString()));
  return ws;
}

console.log('Connecting "Rameez"...');
const a = client('Rameez');

// Bring the partner online 1s later so we can see the presence event fire.
setTimeout(() => {
  console.log('\nConnecting "Mae"...');
  const b = client('Mae', () => {
    // Mae sends a heart after another second.
    setTimeout(() => {
      console.log('\nMae sends a heart...');
      b.send(JSON.stringify({ type: 'event', event: 'heart', data: { x: 0.5, y: 0.5 } }));
    }, 1000);
    // Then Mae disconnects so we can see the offline event.
    setTimeout(() => { console.log('\nMae disconnects...'); b.close(); }, 2000);
  });
}, 1000);

// Wrap up.
setTimeout(() => { a.close(); console.log('\nDone.'); process.exit(0); }, 4500);
