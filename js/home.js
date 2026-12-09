/* Home page behaviour for the bench layout (wide, tall enough windows).

   Without this script the page is the plain stacked list: every board with its
   own picture and full text. This script adds the <html class="js"> that the
   stylesheet keys the bench layout off, then:
     - mounts one pixel relief on the stage,
     - when you point at (or focus, or tab to) a board in the list, puts that
       board on the stage: its photo flies in as pixels, and the heading, blurb,
       open button and source link update,
     - clicking the stage art ripples the relief (it does not navigate); the
       "Open the ... flasher" button and the list rows are what open a board.

   The list rows stay real links, so keyboard and middle-click open the board
   pages whatever this script does. The relief is decorative
   (aria-hidden on the canvas), so nothing here changes what a screen reader
   reads: it still gets the full list with every board's description. */
(function () {
  'use strict';

  var bench = matchMedia('(min-width: 900px) and (min-height: 600px)');
  var reduced = matchMedia('(prefers-reduced-motion: reduce)');
  if (!window.PixelRelief) { document.documentElement.classList.remove('js'); return; }  // module missing -> stacked fallback

  var devices = Array.prototype.map.call(document.querySelectorAll('.device'), function (li) {
    return {
      el: li,
      id: li.id,
      photo: li.getAttribute('data-photo'),
      fig: li.getAttribute('data-fig'),
      name: li.querySelector('.device-name').textContent.trim(),
      desc: li.querySelector('.device-desc').textContent.replace(/\s+/g, ' ').trim(),
      href: li.querySelector('.device-link').getAttribute('href'),
      source: li.querySelector('.device-source').getAttribute('href'),
    };
  });
  if (!devices.length) return;

  var stage = document.querySelector('.stage');
  var art = document.querySelector('.stage-art');
  var els = {
    photo: document.querySelector('.stage-photo'),
    fig: document.querySelector('.stage-fig-text'),
    desc: document.querySelector('.stage-desc'),
    open: document.querySelector('.stage-open'),
    openName: document.querySelector('.stage-open-name'),
    source: document.querySelector('.stage-source'),
  };

  var relief = null;
  var current = -1;

  // A URL hash like #esp32-s3-devkitc names a board, so a link can open the hub
  // with that board already on the stage. In the stacked layout the browser also
  // scrolls to the matching <li id> on its own. Returns -1 when the hash names no board.
  function indexFromHash() {
    var slug;
    try { slug = decodeURIComponent((location.hash || '').replace(/^#/, '')); }
    catch (e) { return -1; }   // a malformed hash like #50% must not throw and abort sync()
    for (var i = 0; i < devices.length; i++) if (devices[i].id && devices[i].id === slug) return i;
    return -1;
  }

  // Only the bench layout shows the stage; building the relief on a phone would
  // read a photo and run a WebGL loop no one sees. Mount when the layout turns
  // on, tear down when it turns off.
  function sync() {
    document.documentElement.classList.toggle('js', bench.matches);
    if (bench.matches && !relief) {
      // Start on the board the URL names, else the first. Mount the relief on that
      // board's photo so its fly-in shows the right one, with no extra swap.
      var start = indexFromHash();
      if (start < 0) start = 0;
      relief = PixelRelief.mount(art, {
        source: devices[start].photo,
        cell: 5,                 // pixels about 5 CSS px across; the module re-grids on resize
        background: '#15181D',   // = --surface-2, the stage colour, so the gaps vanish
        fit: 'contain',
        depth: 0.05,
        tiltX: 0.36,
        tiltY: 0.2,
        // ?still freezes the fly-in for screenshots (it lands mid-intro otherwise).
        intro: (reduced.matches || /[?&]still\b/.test(location.search)) ? 0 : 1600,
      });
      current = -1;
      select(start, false);   // set caption/row/button; the relief already shows this board
    } else if (!bench.matches && relief) {
      relief.destroy();
      relief = null;
    }
  }

  function select(i, fly) {
    if (i === current || i < 0 || i >= devices.length) return;
    current = i;
    var d = devices[i];
    devices.forEach(function (o, k) { o.el.classList.toggle('is-current', k === i); });
    els.photo.src = d.photo;
    els.fig.textContent = 'Fig. ' + (i + 1) + ' · ' + d.fig;
    els.desc.textContent = d.desc;
    els.open.setAttribute('href', d.href);
    els.open.setAttribute('aria-label', 'Open the ' + d.name + ' flasher');
    els.openName.textContent = d.name;
    els.source.setAttribute('href', d.source);
    els.source.setAttribute('aria-label', 'Firmware source for ' + d.name + ' (opens in new tab)');
    if (relief && fly !== false) relief.swap(d.photo);
  }

  // Pointing at or focusing a row selects it. Pointer uses mouse/pen only, so a
  // touch that is really a tap-to-open does not also swap the stage first.
  var hoverTimer = null;
  devices.forEach(function (d, i) {
    d.el.addEventListener('pointerenter', function (e) {
      if (!bench.matches) return;
      if (e.pointerType && e.pointerType !== 'mouse' && e.pointerType !== 'pen') return;
      // Dwell briefly so sweeping the pointer down the list doesn't fire a storm of fly-ins.
      clearTimeout(hoverTimer);
      hoverTimer = setTimeout(function () { select(i, true); }, 90);
    });
    d.el.addEventListener('pointerleave', function () { clearTimeout(hoverTimer); });
    d.el.querySelector('.device-link').addEventListener('focus', function (e) {
      // Keyboard focus moves the stage; a tap/click also focuses the link in Chromium and
      // would start a fly-in just as the page navigates away, so limit this to :focus-visible.
      if (bench.matches && e.target.matches(':focus-visible')) select(i, true);
    });
  });

  // The stage art is the board drawn as a relief: pointing tilts it and a click
  // ripples it (handled inside the relief module). It does not navigate; the
  // "Open the … flasher" button below it does, and so does every list row.

  // Follow the hash if it changes (a link clicked while the hub is open).
  addEventListener('hashchange', function () {
    if (!bench.matches) return;
    var i = indexFromHash();
    if (i >= 0) select(i, true);
  });

  bench.addEventListener('change', sync);
  sync();
})();
