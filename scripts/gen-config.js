// Writes config.defaults.json — the settings that are the SAME for every couple
// (the relay URL + a default corner). Per-couple identity (your names + your
// private pairing code) is NOT baked into the build anymore: each couple sets
// that once in the app's first-run pairing screen, saved to their own machine.
//
// CI can override the relay via BUDDY_SERVER if we ever move it.
const fs = require('fs');
const path = require('path');

const SERVER = process.env.BUDDY_SERVER || 'wss://kittenbuddy.dedyn.io';
const corner = process.env.BUDDY_CORNER || 'bottom-right';

const out = JSON.stringify({ serverUrl: SERVER, corner }, null, 2) + '\n';
fs.writeFileSync(path.join(__dirname, '..', 'config.defaults.json'), out);
console.log(`wrote config.defaults.json (server ${SERVER})`);
