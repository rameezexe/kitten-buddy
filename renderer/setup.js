// Pairing screen logic. Collects the couple's names and a shared private code
// (created here or pasted from a partner), then hands it to the main process,
// which saves it on this machine and launches the kitten overlay.

const $ = (id) => document.getElementById(id);

function genCode() {
  const a = new Uint8Array(8);
  crypto.getRandomValues(a);
  return 'kb-' + [...a].map((b) => b.toString(16).padStart(2, '0')).join('');
}

// "new" = create a fresh code to share; "join" = paste a partner's code.
let mode = 'new';
function setMode(m) {
  mode = m;
  $('tab-new').classList.toggle('active', m === 'new');
  $('tab-join').classList.toggle('active', m === 'join');
  $('panel-new').classList.toggle('active', m === 'new');
  $('panel-join').classList.toggle('active', m === 'join');
  $('err').textContent = '';
}

$('tab-new').onclick = () => setMode('new');
$('tab-join').onclick = () => setMode('join');

$('copy').onclick = async () => {
  try {
    await navigator.clipboard.writeText($('newcode').value);
    const h = $('newhint');
    const prev = h.innerHTML;
    h.innerHTML = '<span class="copied">Copied! Now send it to your partner. 💌</span>';
    setTimeout(() => { h.innerHTML = prev; }, 2000);
  } catch { /* clipboard blocked; user can select + copy manually */ }
};

$('save').onclick = async () => {
  const name = $('name').value.trim();
  const partnerName = $('partner').value.trim();
  const code = (mode === 'new' ? $('newcode').value : $('joincode').value).trim();

  if (!name) { fail('Please enter your name.'); return; }
  if (!code) { fail('Please enter or generate a pairing code.'); return; }
  if (code.length < 6) { fail("That code looks too short — double-check it."); return; }

  $('save').disabled = true;
  await window.buddy.saveConfig({ name, partnerName, code });
  // The main process closes this window and opens the kitten overlay.
};

function fail(msg) {
  $('err').textContent = msg;
  $('save').disabled = false;
}

// Prefill when re-opened from the tray ("Pairing & names…"), or generate a
// fresh code on a true first run.
(function init() {
  const cfg = window.buddy.getConfig() || {};
  if (cfg.name) $('name').value = cfg.name;
  if (cfg.partnerName) $('partner').value = cfg.partnerName;
  if (cfg.code) {
    // Already paired before — show their existing code under "new" so they can
    // re-copy/share it, and keep it as the default to save.
    $('newcode').value = cfg.code;
  } else {
    $('newcode').value = genCode();
  }
})();
