/* Command terminal for the Rubberless Ducky (Atmel AVR32, WebUSB DFU).

   The ESP boards speak esptool-js (see js/terminal.js); the Ducky speaks
   Atmel's DFU class over WebUSB, so it gets its own small command set
   (info, status, erase, launch) instead of the esptool commands. It reuses
   the DFU session flasher.js already opened (exposed as window.__duckyDfu)
   and never opens its own — connect with the Connect step first, then type
   commands here.

   The drawer open/close + tab button are handled by flasher.js (it registers
   `terminal` in its DRAWERS map); this module only drives the input line. */
(function () {
  'use strict';
  var out = document.getElementById('termOut');
  var form = document.getElementById('termForm');
  var input = document.getElementById('termIn');
  if (!out || !form || !input) return;            // page has no terminal

  function api() { return window.__duckyDfu || null; }

  // DFU bState names (USB DFU 1.1, Table 4.2)
  var STATE = ['appIDLE', 'appDETACH', 'dfuIDLE', 'dfuDNLOAD-SYNC', 'dfuDNBUSY',
               'dfuDNLOAD-IDLE', 'dfuMANIFEST-SYNC', 'dfuMANIFEST',
               'dfuMANIFEST-WAIT-RESET', 'dfuUPLOAD-IDLE', 'dfuERROR'];

  // ---- output ------------------------------------------------------------
  function line(text, cls) {
    String(text).split('\n').forEach(function (part) {
      var div = document.createElement('div');
      div.className = 'term-line' + (cls ? ' ' + cls : '');
      div.textContent = part;
      out.appendChild(div);
    });
    out.scrollTop = out.scrollHeight;
  }
  function echo(cmd) {
    var div = document.createElement('div');
    div.className = 'term-line term-echo';
    var p = document.createElement('span'); p.className = 'term-p'; p.textContent = '> ';
    div.appendChild(p); div.appendChild(document.createTextNode(cmd));
    out.appendChild(div); out.scrollTop = out.scrollHeight;
  }
  function h4(n) { return '0x' + (n >>> 0).toString(16).padStart(4, '0'); }

  // returns the DFU api if connected and idle, else prints why not
  function dfu() {
    var a = api();
    if (!a) { line('flasher not ready — reload the page.', 'err'); return null; }
    if (a.flashing && a.flashing()) { line('busy flashing — wait for it to finish.', 'err'); return null; }
    var d = a.device && a.device();
    if (!d) { line('not connected. Run the Connect step first, then use commands here.', 'err'); return null; }
    return a;
  }

  // ---- commands ----------------------------------------------------------
  var COMMANDS = {
    help: { help: 'list these commands', run: function () {
      line('Atmel DFU commands — connect the board first, then run these:');
      ORDER.forEach(function (k) { line('  ' + pad(k) + COMMANDS[k].help); });
    }},
    clear: { help: 'clear the screen', run: function () { out.textContent = ''; } },
    info: { help: 'USB + device descriptor', run: function () {
      var a = dfu(); if (!a) return; var d = a.device();
      line('product   ' + (d.productName || '—'));
      line('vendor    ' + (d.manufacturerName || '—'));
      line('usb id    ' + h4(d.vendorId) + ':' + h4(d.productId));
      if (d.serialNumber) line('serial    ' + d.serialNumber);
      line('usb ver   ' + d.deviceVersionMajor + '.' + d.deviceVersionMinor);
    }},
    status: { help: 'read DFU state + status', run: async function () {
      var a = dfu(); if (!a) return;
      var s = await a.status();
      line('state   ' + s.state + ' (' + (STATE[s.state] || '?') + ')');
      line('status  ' + s.status + (s.status === 0 ? ' (OK)' : ' (error)'));
      if (s.pollTimeout) line('poll    ' + s.pollTimeout + ' ms');
    }},
    clrstatus: { help: 'clear a stuck DFU error', run: async function () {
      var a = dfu(); if (!a) return;
      await a.clrStatus(); line('DFU status cleared.', 'ok');
    }},
    erase: { help: 'erase the WHOLE chip (destructive)', run: async function () {
      var a = dfu(); if (!a) return;
      if (!confirm('Erase the entire chip? This wipes the Ducky firmware and payload. It cannot be undone.')) { line('cancelled.'); return; }
      line('erasing whole chip … (this can take a while)');
      await a.erase();
      line('erase complete.', 'ok');
    }},
    launch: { help: 'leave DFU and start the payload', run: async function () {
      var a = dfu(); if (!a) return;
      await a.launch();
      line('launch (reset) sent — the device leaves DFU.', 'ok');
    }},
  };
  // aliases
  COMMANDS.cls = COMMANDS.clear;
  COMMANDS.reset = COMMANDS.launch;
  COMMANDS.start = COMMANDS.launch;
  COMMANDS.clear_status = COMMANDS.clrstatus;

  var ORDER = ['help', 'info', 'status', 'clrstatus', 'erase', 'launch', 'clear'];
  function pad(s) { s = s + '            '; return s.slice(0, 12); }

  // ---- history + exec ----------------------------------------------------
  var hist = [], hi = 0, running = false;
  async function exec(raw) {
    var cmd = (raw || '').trim();
    if (!cmd) return;
    echo(cmd);
    hist.push(cmd); hi = hist.length;
    if (running) { line('a command is still running …', 'err'); return; }
    var parts = cmd.split(/\s+/);
    var name = parts[0].toLowerCase();
    var c = COMMANDS[name];
    if (!c) { line('unknown command: ' + name + " — try 'help'", 'err'); return; }
    running = true; input.classList.add('busy');
    try { await c.run(parts.slice(1)); }
    catch (e) { line((e && e.message) ? e.message : String(e), 'err'); }
    finally { running = false; input.classList.remove('busy'); }
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    var v = input.value; input.value = ''; exec(v);
  });
  input.addEventListener('keydown', function (e) {
    if (e.key === 'ArrowUp') { if (hi > 0) { hi--; input.value = hist[hi] || ''; e.preventDefault(); } }
    else if (e.key === 'ArrowDown') { if (hi < hist.length) { hi++; input.value = hist[hi] || ''; e.preventDefault(); } }
  });

  // greet once, when the terminal is first opened, and focus the input
  var greeted = false, btn = document.getElementById('btnTerminal');
  if (btn) btn.addEventListener('click', function () {
    setTimeout(function () {
      if (!greeted) {
        greeted = true;
        line('Ducky DFU terminal — type "help" for commands.');
        line('connect the board first (Connect step), then run commands here.');
      }
      if (document.getElementById('terminal').classList.contains('is-open')) input.focus();
    }, 70);
  });
})();
