// ---------------------------------------------------------------------------
// Network layer: connect to the relay, track partner presence, and expose
// window.buddyNet.send() for sending interactions (used in Phase 4).
// Incoming interactions are re-emitted as a 'buddy-event' DOM event.
// ---------------------------------------------------------------------------
(function () {
  const cfg = window.CONFIG || {};
  const pill  = document.getElementById('status');
  const dot   = pill.querySelector('.dot');
  const label = pill.querySelector('.label');

  const partners = new Set();   // names of online partners

  function render() {
    if (partners.size > 0) {
      pill.className = 'status online';
      label.textContent = [...partners].join(', ') + ' online';
    } else {
      pill.className = 'status';
      label.textContent = (cfg.partnerName || 'partner') + ' offline';
    }
  }

  let ws = null;
  let retry = 0;

  function connect() {
    pill.classList.add('connecting');
    label.textContent = 'connecting…';

    ws = new WebSocket(cfg.serverUrl);

    ws.onopen = () => {
      retry = 0;
      pill.classList.remove('connecting');
      ws.send(JSON.stringify({ type: 'join', code: cfg.code, name: cfg.name }));
      render();
    };

    ws.onmessage = (e) => {
      let m;
      try { m = JSON.parse(e.data); } catch { return; }

      if (m.type === 'error') {
        // e.g. the pairing code's room is already full (someone else is using it).
        console.warn('[buddy] relay error:', m.message);
        pill.className = 'status error';
        label.textContent = m.code === 'room_full' ? 'code already in use' : (m.message || 'error');
        return;
      } else if (m.type === 'roster') {
        m.members.forEach((n) => partners.add(n));
        render();
      } else if (m.type === 'presence') {
        if (m.online) partners.add(m.name);
        else partners.delete(m.name);
        render();
      } else if (m.type === 'event') {
        // Hand off to the kitten (Phase 4 listens for this).
        window.dispatchEvent(new CustomEvent('buddy-event', { detail: m }));
      }
    };

    ws.onclose = () => {
      partners.clear();
      render();
      // Auto-reconnect with a gentle backoff so it self-heals.
      retry++;
      setTimeout(connect, Math.min(1000 * retry, 8000));
    };

    ws.onerror = () => { try { ws.close(); } catch { /* ignore */ } };
  }

  // Public API for later phases.
  window.buddyNet = {
    send: (event, data) => {
      if (ws && ws.readyState === 1) {
        ws.send(JSON.stringify({ type: 'event', event, data }));
      }
    },
    isOnline: () => partners.size > 0,
  };

  render();
  connect();
})();
