// ---------------------------------------------------------------------------
// Kitten brain — autonomous desktop pet (Shimeji-style)
//   * lives along the BOTTOM of the screen and does its own thing: wanders,
//     sits, naps, looks around. It does NOT chase the cursor (that's what was
//     distracting). It only reacts when you go to it.
//   * on-demand interaction: hover to pet (auto-sends a heart). Everything else
//     is in the menu-bar menu (heart, visit, cuddle, message) so the overlay
//     never needs clicks and can never block work.
//   * reacts to the partner over the network (buddy-event): hearts, a visiting
//     guest kitten, thought bubbles, and cuddle mode (both meet in the middle).
// ---------------------------------------------------------------------------

const el = document.getElementById('kitten');

const W = el.offsetWidth;
const H = el.offsetHeight;

// Tuning knobs.
const WALK_SPEED  = 1.0;      // px/frame — a slow, calm stroll
const EDGE_MARGIN = 12;       // px gap kept from the screen edges
const FLOOR_OFFSET = 130;     // px lifted up from the very bottom (clears the dock)
const PET_HOLD    = 350;      // ms hovering before it counts as petting
const HOVER_PAD   = 14;       // px of slack around the body for easier hovering
const VISIT_AWAY  = 9000;     // ms your kitten spends "on her screen"
const NOTICE_DIST = 150;      // cursor within this -> it turns to look at you
const WAKE_DIST   = 100;      // cursor this close -> it wakes from a nap
const CUDDLE_MS   = 12000;    // ms the two kittens cuddle in the middle
const BUBBLE_MS   = 5000;     // ms a thought bubble stays up

// The line it lives along — a bit above the very bottom of the screen.
function floorY() { return window.innerHeight - H - FLOOR_OFFSET; }
let baseY = floorY();

// Where it starts, based on the configured corner side.
function startX() {
  const c = (window.CONFIG && window.CONFIG.corner) || 'bottom-right';
  return c.includes('left') ? EDGE_MARGIN : window.innerWidth - W - EDGE_MARGIN;
}

let kitten = { x: startX(), y: baseY };
let cursor = { x: kitten.x, y: kitten.y };
let prevCursor = { x: kitten.x, y: kitten.y };

window.addEventListener('resize', () => { baseY = floorY(); });

let facingLeft = false;
let hoverSince = 0;
let happyUntil = 0;
let surpriseUntil = 0;
let lastPetHeart = 0;
let lastHeartSent = 0;        // throttle hearts sent to partner while petting
let paused = false;           // tray "pause" -> just sit/sleep, no wandering

// Autonomous behaviour: 'sit' | 'walk' | 'groom' | 'yawn' | 'sleep' | 'stretch'
let behavior = 'sit';
let behaviorUntil = Date.now() + 1500;
let walkTargetX = kitten.x;
// Map a behaviour to the CSS animation state used to draw it.
const STATE_OF = {
  walk: 'walk', sit: 'idle', groom: 'groom',
  yawn: 'yawn', sleep: 'sleep', stretch: 'stretch',
};

// Visit (sending your kitten over) state machine.
let visiting = false;
let visitPhase = null;        // 'leaving' | 'away' | 'returning'
let exitPoint = null;
let visitReturnAt = 0;
let returnX = kitten.x;

// Cuddle + thought-bubble state.
let cuddling = false;
let cuddleUntil = 0;
let cuddleSlotX = 0;
let cuddleHeartTimer = null;
let bubbleUntil = 0;

function rand(a, b) { return a + Math.random() * (b - a); }
function escapeHtml(s) {
  return String(s).replace(/[&<>"]/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
}
function myName() { return (window.CONFIG && window.CONFIG.name) || 'someone'; }
function partnerOnline() { return window.buddyNet && window.buddyNet.isOnline(); }

// ---- cursor stream ----
window.buddy.onCursor((pos) => { cursor.x = pos.x; cursor.y = pos.y; });

// ---- commands from the menu-bar (tray) — all interactions live here, since
//      the overlay itself never receives clicks (it must never block work) ----
window.buddy.onTrayCommand((cmd, arg) => {
  if (cmd === 'heart') {
    happyUntil = Date.now() + 700;
    burstHearts(4);
    if (partnerOnline()) window.buddyNet.send('heart', {});
  } else if (cmd === 'visit') {
    sendVisit();
  } else if (cmd === 'cuddle') {
    startCuddle();
  } else if (cmd === 'bubble') {
    sendBubble(arg);
  } else if (cmd === 'pause') {
    paused = true;
  } else if (cmd === 'resume') {
    paused = false;
  }
});

function sendVisit() {
  if (visiting) return;
  if (!partnerOnline()) { surpriseUntil = Date.now() + 700; return; } // nobody home
  returnX = kitten.x;
  visiting = true;
  visitPhase = 'leaving';
  // Leave by the nearest left/right edge.
  const toLeft = kitten.x < (window.innerWidth - (kitten.x + W));
  exitPoint = {
    x: toLeft ? -W - 30 : window.innerWidth + 30,
    edge: toLeft ? 'left' : 'right',
  };
  facingLeft = toLeft;
}

// ---- receiving interactions ----
window.addEventListener('buddy-event', (e) => {
  const m = e.detail || {};
  if (m.event === 'heart') {
    rainHearts();
    showToast(`💕 from ${m.name || 'her'}`);
    happyUntil = Date.now() + 900;
  } else if (m.event === 'visit') {
    const edge = (m.data && m.data.edge) || 'right';
    guestArrive(m.name || 'kitty', edge);
    showToast(`${m.name || 'her'}'s kitty came to visit!`);
  } else if (m.event === 'bubble') {
    showBubble((m.data && m.data.text) || '💕');
    happyUntil = Date.now() + 700;
  } else if (m.event === 'cuddle') {
    enterCuddle(m.name || 'her');
  } else if (m.event === 'poke') {
    surpriseUntil = Date.now() + 700;
  }
});

// ---- thought bubble (a message that pops over the kitten) ----
function showBubble(text) {
  let b = document.getElementById('bubble');
  if (!b) {
    b = document.createElement('div');
    b.id = 'bubble';
    b.innerHTML = '<span class="bubbletext"></span>';
    document.body.appendChild(b);
  }
  b.querySelector('.bubbletext').textContent = text;
  b.classList.add('show');
  bubbleUntil = Date.now() + BUBBLE_MS;
}
function sendBubble(text) {
  showToast(`💬 ${text}`);                 // your own confirmation
  if (partnerOnline()) window.buddyNet.send('bubble', { text });
}
function updateBubble() {
  const b = document.getElementById('bubble');
  if (!b) return;
  if (Date.now() > bubbleUntil) { b.classList.remove('show'); return; }
  b.style.left = (kitten.x + W / 2 - b.offsetWidth / 2) + 'px';
  b.style.top  = (kitten.y - b.offsetHeight - 4) + 'px';
}

// ---- hearts ----
function spawnHeartAt(x, y) {
  const h = document.createElement('div');
  h.className = 'heart';
  h.style.left = x + 'px';
  h.style.top = y + 'px';
  document.body.appendChild(h);
  setTimeout(() => h.remove(), 1200);
}
function spawnHeart(offsetX, offsetY) { spawnHeartAt(kitten.x + offsetX, kitten.y + offsetY); }
function burstHearts(n) {
  for (let i = 0; i < n; i++) {
    setTimeout(() => spawnHeart(rand(20, W - 20), rand(0, 30)), i * 90);
  }
}
function rainHearts() {
  for (let i = 0; i < 10; i++) {
    setTimeout(() => spawnHeartAt(
      rand(40, window.innerWidth - 40),
      rand(window.innerHeight * 0.4, window.innerHeight * 0.8)
    ), i * 80);
  }
}

// ---- toast ----
function showToast(text) {
  const t = document.createElement('div');
  t.className = 'toast';
  t.textContent = text;
  document.body.appendChild(t);
  setTimeout(() => t.remove(), 2600);
}

// ---- guest kitten (the partner's kitten visiting your screen) ----
let guestLeaveTimer = null;
let guestHeartTimer = null;

function removeGuest() {
  clearTimeout(guestLeaveTimer);
  clearInterval(guestHeartTimer);
  const g = document.getElementById('guest');
  if (g) g.remove();
}

function guestArrive(name, edge) {
  removeGuest();                       // only one guest at a time
  const enterLeft = edge === 'right';  // he left rightward -> enters from her left
  const y = floorY();
  const startPX = enterLeft ? -120 : window.innerWidth + 24;
  const targetX = enterLeft ? window.innerWidth * 0.3 : window.innerWidth * 0.7;

  const guest = document.createElement('div');
  guest.id = 'guest';
  guest.className = 'guest' + (enterLeft ? '' : ' face-left');
  guest.innerHTML =
    `<div class="nametag">${escapeHtml(name)}</div>` +
    `<div class="flip">${document.querySelector('#kitten .cat').outerHTML}</div>`;
  document.body.appendChild(guest);

  // Place at the edge with no transition, then animate inward.
  guest.style.transition = 'none';
  guest.style.transform = `translate(${startPX}px, ${y}px)`;
  guest.getBoundingClientRect();       // force reflow
  requestAnimationFrame(() => {
    guest.style.transition = 'transform 1.5s ease-in-out';
    guest.classList.add('walking');
    guest.style.transform = `translate(${targetX}px, ${y}px)`;
  });

  // Arrived: stop walking, puff hearts while it stays.
  setTimeout(() => {
    guest.classList.remove('walking');
    guestHeartTimer = setInterval(
      () => spawnHeartAt(targetX + rand(20, 70), y + rand(-4, 16)), 850);
  }, 1500);

  // Head home after the visit.
  guestLeaveTimer = setTimeout(() => {
    clearInterval(guestHeartTimer);
    guest.className = 'guest walking' + (enterLeft ? ' face-left' : '');
    guest.style.transform = `translate(${startPX}px, ${y}px)`;
    setTimeout(removeGuest, 1500);
  }, VISIT_AWAY);
}

// ---- state class helper ----
function setState(state) {
  el.classList.remove('idle', 'walk', 'sleep', 'pet', 'happy', 'surprise',
    'groom', 'yawn', 'stretch');
  el.classList.add(state);
}

// ---- the visit movement (your own kitten leaving + returning) ----
function handleVisit(now) {
  if (visitPhase === 'leaving') {
    setState('walk');
    kitten.x += (exitPoint.x - kitten.x) * 0.12;
    kitten.y += (baseY - kitten.y) * 0.2;
    facingLeft = exitPoint.x < kitten.x;
    if (Math.abs(exitPoint.x - kitten.x) < 12) {
      el.classList.add('gone');
      window.buddyNet.send('visit', { from: myName(), edge: exitPoint.edge });
      visitPhase = 'away';
      visitReturnAt = now + VISIT_AWAY;
    }
  } else if (visitPhase === 'away') {
    if (now >= visitReturnAt) {
      kitten.x = exitPoint.x;
      kitten.y = baseY;
      el.classList.remove('gone');
      visitPhase = 'returning';
    }
  } else if (visitPhase === 'returning') {
    setState('walk');
    const dx = returnX - kitten.x;
    kitten.x += dx * 0.12;
    facingLeft = dx < 0;
    if (Math.abs(dx) < 6) {
      visiting = false; visitPhase = null;
      behavior = 'sit'; behaviorUntil = now + rand(2500, 5000);
    }
  }
}

// ---- cuddle mode (both kittens meet in the middle and sit together) ----
function startCuddle() {
  if (cuddling || visiting) return;
  if (!partnerOnline()) { surpriseUntil = Date.now() + 700; return; }
  enterCuddle((window.CONFIG && window.CONFIG.partnerName) || 'her');
  window.buddyNet.send('cuddle', {});
}

function enterCuddle(guestName) {
  if (cuddling) return;
  cuddling = true;
  cuddleUntil = Date.now() + CUDDLE_MS;
  const centerX = window.innerWidth / 2;
  cuddleSlotX = centerX - W + 14;               // your kitten just left of center
  cuddleGuest(guestName, centerX - 14);         // partner's kitten just right of center
  clearInterval(cuddleHeartTimer);
  cuddleHeartTimer = setInterval(
    () => spawnHeartAt(centerX + rand(-22, 22), baseY + rand(-12, 6)), 650);
}

function endCuddle() {
  cuddling = false;
  el.classList.remove('cuddle');
  clearInterval(cuddleHeartTimer);
  guestLeaveNow();
  behavior = 'sit'; behaviorUntil = Date.now() + rand(2000, 4000);
}

function handleCuddle(now) {
  kitten.y = baseY;
  const dx = cuddleSlotX - kitten.x;
  if (Math.abs(dx) > 3) {
    kitten.x += Math.sign(dx) * WALK_SPEED * 1.7;   // amble to the meet-up
    facingLeft = dx < 0;
    el.classList.remove('cuddle');
    setState('walk');
  } else {
    facingLeft = false;                              // face the partner (to the right)
    el.classList.add('cuddle');
    setState('pet');                                 // content, eyes closed, blushing
  }
  if (now > cuddleUntil) endCuddle();
}

// A guest kitten that walks in from the right and stays for the cuddle.
function cuddleGuest(name, slotX) {
  removeGuest();
  const y = floorY();
  const startPX = window.innerWidth + 24;
  const guest = document.createElement('div');
  guest.id = 'guest';
  guest.className = 'guest face-left';               // faces left toward your kitten
  guest.innerHTML =
    `<div class="nametag">${escapeHtml(name)}</div>` +
    `<div class="flip">${document.querySelector('#kitten .cat').outerHTML}</div>`;
  document.body.appendChild(guest);
  guest.style.transition = 'none';
  guest.style.transform = `translate(${startPX}px, ${y}px)`;
  guest.getBoundingClientRect();
  requestAnimationFrame(() => {
    guest.style.transition = 'transform 1.4s ease-in-out';
    guest.classList.add('walking');
    guest.style.transform = `translate(${slotX}px, ${y}px)`;
  });
  setTimeout(() => {
    const g = document.getElementById('guest');
    if (g) { g.classList.remove('walking'); g.classList.add('cuddle'); }
  }, 1450);
}

function guestLeaveNow() {
  const g = document.getElementById('guest');
  if (!g) return;
  g.classList.remove('cuddle', 'face-left');         // face right to leave
  g.classList.add('walking');
  g.style.transform = `translate(${window.innerWidth + 24}px, ${floorY()}px)`;
  setTimeout(removeGuest, 1400);
}

// ---- autonomous behaviour life-cycle ----
// Inspired by oneko's idle chain: wander -> sit -> groom/scratch -> yawn ->
// sleep -> wake & stretch. Calm and varied, never chasing the cursor.
function setBehavior(b, dur) { behavior = b; behaviorUntil = Date.now() + dur; }

function startWalk() {
  behavior = 'walk';
  behaviorUntil = Infinity;          // a walk ends on arrival, not on a timer
  walkTargetX = rand(EDGE_MARGIN, window.innerWidth - W - EDGE_MARGIN);
}

// What to do after a sit (or after arriving from a walk).
function nextFromSit(now) {
  if (paused) { setBehavior('sleep', rand(8000, 14000)); return; }
  const r = Math.random();
  if (r < 0.30)      startWalk();                          // go somewhere new
  else if (r < 0.55) setBehavior('groom', rand(1500, 2600)); // wash/scratch
  else if (r < 0.78) setBehavior('yawn', 1400);            // yawn -> then sleep
  else               setBehavior('sit', rand(3000, 6000)); // just sit longer
}

// Advance to the next behaviour when the current one finishes.
function advanceBehavior(now) {
  switch (behavior) {
    case 'groom':   setBehavior('sit', rand(2500, 5000)); break;
    case 'yawn':    setBehavior('sleep', rand(8000, 16000)); break;
    case 'sleep':   setBehavior('stretch', 1000); break;     // wake with a stretch
    case 'stretch': setBehavior('sit', rand(2500, 5000)); break;
    default:        nextFromSit(now); break;                 // sit / walk-arrival
  }
}

function tick() {
  const now = Date.now();

  // While the kitten is off visiting, the visit machine owns its movement.
  if (visiting) {
    handleVisit(now);
    el.classList.toggle('face-left', facingLeft);
    el.style.transform = `translate(${kitten.x}px, ${kitten.y}px)`;
    updateBubble();
    requestAnimationFrame(tick);
    return;
  }

  // While cuddling, the cuddle routine owns its movement.
  if (cuddling) {
    handleCuddle(now);
    el.classList.toggle('face-left', facingLeft);
    el.style.transform = `translate(${kitten.x}px, ${kitten.y}px)`;
    updateBubble();
    requestAnimationFrame(tick);
    return;
  }

  // Is the cursor over the kitten (with a little padding)? Used only to detect
  // petting — the overlay never actually captures the mouse.
  const over =
    cursor.x >= kitten.x - HOVER_PAD && cursor.x <= kitten.x + W + HOVER_PAD &&
    cursor.y >= kitten.y - HOVER_PAD && cursor.y <= kitten.y + H + HOVER_PAD;

  // Fast swoosh right past it -> startled.
  const cursorSpeed = Math.hypot(cursor.x - prevCursor.x, cursor.y - prevCursor.y);
  const centerDist = Math.hypot(
    cursor.x - (kitten.x + W / 2), cursor.y - (kitten.y + H / 2));
  if (cursorSpeed > 45 && centerDist < 160 && now > surpriseUntil && now > happyUntil) {
    surpriseUntil = now + 600;
  }
  prevCursor.x = cursor.x;
  prevCursor.y = cursor.y;

  // Keep it glued to the floor (autonomous motion is horizontal only).
  kitten.y = baseY;

  // ----- decide what it's doing -----
  if (now < happyUntil) {
    setState('happy');
  } else if (now < surpriseUntil) {
    setState('surprise');
    facingLeft = cursor.x < kitten.x + W / 2;       // look toward the scare
  } else if (over) {
    // You've reached it — hold still so it can be petted.
    if (!hoverSince) hoverSince = now;
    facingLeft = cursor.x < kitten.x + W / 2;
    if (now - hoverSince > PET_HOLD) {
      setState('pet');
      if (now - lastPetHeart > 600) { spawnHeart(rand(20, W - 20), 6); lastPetHeart = now; }
      // Petting your kitten sends a little love to your partner (throttled).
      if (partnerOnline() && now - lastHeartSent > 3000) {
        window.buddyNet.send('heart', {});
        lastHeartSent = now;
      }
    } else {
      setState('idle');
    }
  } else {
    hoverSince = 0;

    // Wake from a nap (with a stretch) if you come close.
    if (behavior === 'sleep' && centerDist < WAKE_DIST) setBehavior('stretch', 1000);

    // Advance when the current behaviour's time is up (walk ends on arrival).
    if (behavior !== 'walk' && now > behaviorUntil) advanceBehavior(now);

    if (behavior === 'walk') {
      const dx = walkTargetX - kitten.x;
      if (Math.abs(dx) < 3) advanceBehavior(now);    // arrived; pick what's next
      else { kitten.x += Math.sign(dx) * WALK_SPEED; facingLeft = dx < 0; }
    }

    setState(STATE_OF[behavior] || 'idle');

    // Glance toward the cursor while sitting/grooming if it's nearby.
    if ((behavior === 'sit' || behavior === 'groom') && centerDist < NOTICE_DIST) {
      facingLeft = cursor.x < kitten.x + W / 2;
    }
  }

  kitten.x = Math.max(0, Math.min(window.innerWidth - W, kitten.x));

  el.classList.toggle('face-left', facingLeft);
  el.style.transform = `translate(${kitten.x}px, ${kitten.y}px)`;
  updateBubble();
  requestAnimationFrame(tick);
}

setState('idle');
requestAnimationFrame(tick);
