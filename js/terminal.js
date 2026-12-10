/* Shared command terminal for the ESP board flashers.

   It reuses the esptool-js loader the flasher already connected (exposed by
   flasher.js as window.__flasher) and runs real esptool-style commands over
   that same USB-serial session — erase, mac, flash_id, read_flash, and so on.
   It never opens its own connection and never touches the flashing wizard:
   connect with the Connect step first, then type commands here.

   The drawer open/close + tab button are handled by flasher.js (it registers
   `terminal` in its DRAWERS map); this module only drives the input line. */
(function () {
  'use strict';
  var out = document.getElementById('termOut');
  var form = document.getElementById('termForm');
  var input = document.getElementById('termIn');
  if (!out || !form || !input) return;            // page has no terminal

  function api() { return window.__flasher || null; }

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

  // ---- helpers -----------------------------------------------------------
  function num(s) {                                // 0x.. / decimal / 64k / 1m
    if (s == null) return NaN;
    s = String(s).trim().toLowerCase();
    var mult = 1;
    var m = s.match(/([km])b?$/);
    if (m) { mult = m[1] === 'm' ? 1048576 : 1024; s = s.slice(0, m.index); }
    var v = s.indexOf('0x') === 0 ? parseInt(s, 16) : parseInt(s, 10);
    return isNaN(v) ? NaN : v * mult;
  }
  function hex(n, w) { var s = (n >>> 0).toString(16); while (w && s.length < w) s = '0' + s; return '0x' + s; }
  function loader() {                              // returns loader or prints why not
    var a = api();
    if (!a) { line('flasher not ready — reload the page.', 'err'); return null; }
    if (a.flashing && a.flashing()) { line('busy flashing — wait for it to finish.', 'err'); return null; }
    var l = a.loader && a.loader();
    if (!l) { line('not connected. Run the Connect step first, then use commands here.', 'err'); return null; }
    return l;
  }

  // ---- commands ----------------------------------------------------------
  var COMMANDS = {
    help: { help: 'list these commands', run: function () {
      line('commands (addresses/sizes take 0x.. or decimal; sizes also 64k, 1m):');
      ORDER.forEach(function (k) { line('  ' + pad(k) + COMMANDS[k].help); });
    }},
    clear: { help: 'clear the screen', run: function () { out.textContent = ''; } },
    info: { help: 'chip, MAC, crystal, flash id + size', run: async function () {
      var l = loader(); if (!l) return;
      await tryline('chip    ', function () { return l.chip.getChipDescription(l); });
      await tryline('features', function () { return l.chip.getChipFeatures(l).then(function (f) { return f.join(', '); }); });
      await tryline('crystal ', function () { return l.chip.getCrystalFreq(l).then(function (v) { return v + ' MHz'; }); });
      await tryline('mac     ', function () { return l.chip.readMac(l); });
      await tryline('flash id', function () { return l.flashId().then(hex); });
      await tryline('flash sz', function () { return l.getFlashSize().then(function (v) { return v + ' KB'; }); });
    }},
    chip:       { help: 'chip description',               run: async function () { var l = loader(); if (!l) return; line(await l.chip.getChipDescription(l)); } },
    mac:        { help: 'read the MAC address',           run: async function () { var l = loader(); if (!l) return; line(await l.chip.readMac(l)); } },
    features:   { help: 'chip feature list',              run: async function () { var l = loader(); if (!l) return; line((await l.chip.getChipFeatures(l)).join(', ')); } },
    freq:       { help: 'crystal frequency',              run: async function () { var l = loader(); if (!l) return; line(await l.chip.getCrystalFreq(l) + ' MHz'); } },
    flash_id:   { help: 'SPI flash manufacturer/device',  run: async function () { var l = loader(); if (!l) return; line(hex(await l.flashId())); } },
    flash_size: { help: 'detected flash size',            run: async function () { var l = loader(); if (!l) return; line(await l.getFlashSize() + ' KB'); } },
    read_reg:   { help: 'read_reg <addr> — 32-bit register', run: async function (a) {
      var l = loader(); if (!l) return;
      var addr = num(a[0]); if (isNaN(addr)) { line('usage: read_reg <addr>', 'err'); return; }
      line(hex(await l.readReg(addr), 8));
    }},
    read_flash: { help: 'read_flash <offset> <size> — save to a file', run: async function (a) {
      var l = loader(); if (!l) return;
      var off = num(a[0]), size = num(a[1]);
      if (isNaN(off) || isNaN(size)) { line('usage: read_flash <offset> <size>   e.g. read_flash 0 0x100000', 'err'); return; }
      line('reading ' + size + ' bytes @ ' + hex(off) + ' …');
      var data = await l.readFlash(off, size, function (packet, total) {
        if (total) line('  ' + Math.round(100 * packet / total) + '%');
      });
      var bytes = data instanceof Uint8Array ? data : new Uint8Array(data);
      var url = URL.createObjectURL(new Blob([bytes], { type: 'application/octet-stream' }));
      var dl = document.createElement('a'); dl.href = url;
      dl.download = 'flash_' + hex(off) + '_' + size + '.bin'; dl.click();
      setTimeout(function () { URL.revokeObjectURL(url); }, 5000);
      line('read ' + bytes.length + ' bytes → downloaded.', 'ok');
    }},
    erase: { help: 'erase the WHOLE flash (destructive)', run: async function () {
      var l = loader(); if (!l) return;
      if (!confirm('Erase the entire flash chip? This wipes firmware, NVS and saved settings. It cannot be undone.')) { line('cancelled.'); return; }
      line('erasing whole flash … (this can take a while)');
      await l.eraseFlash();
      line('erase complete.', 'ok');
    }},
    reset: { help: 'hard-reset the board', run: async function () {
      var l = loader(); if (!l) return;
      await l.after('hard_reset'); line('reset sent.', 'ok');
    }},
  };
  // aliases
  COMMANDS.erase_flash = COMMANDS.erase;
  COMMANDS.read_mac = COMMANDS.mac;
  COMMANDS.chip_id = COMMANDS.chip;
  COMMANDS.cls = COMMANDS.clear;

  var ORDER = ['help', 'info', 'chip', 'mac', 'features', 'freq', 'flash_id', 'flash_size', 'read_reg', 'read_flash', 'erase', 'reset', 'clear'];
  function pad(s) { s = s + '            '; return s.slice(0, 13); }
  async function tryline(label, fn) { try { line(label + '  ' + await fn()); } catch (e) { line(label + '  —', 'err'); } }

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
        line('flasher terminal — type "help" for commands.');
        line('connect the board first (Connect step), then run commands here.');
      }
      if (document.getElementById('terminal').classList.contains('is-open')) input.focus();
    }, 70);
  });
})();
