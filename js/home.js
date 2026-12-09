/* Home page behaviour: the board gallery.

   The page is a grid of board tiles (three over two on a wide screen, stacked on
   a phone). Each tile is a real board photo; this script turns that photo into
   the signature pixel relief — it flies in from depth, tilts toward the pointer,
   lifts under it, and ripples on a click. Clicking a tile ripples it and then,
   a beat later, opens that board's flasher, so the wave is seen first. The board
   name under each tile is also a plain link to the same flasher, so keyboard,
   middle-click and new-tab all work, and the page works without this script.

   Without JavaScript (or WebGL) every tile just shows its photo — the <img> that
   the relief would otherwise cover — and the name link still opens the board. The
   relief canvas is aria-hidden, so nothing here changes what a screen reader
   reads: it still gets each board's name, spec and description.

   Reliefs are mounted lazily, the first time a tile nears the viewport, so a
   phone only ever builds the one or two that are actually on screen. */
(function () {
  'use strict';
  if (!window.PixelRelief) return;   // no module: the photos and name links stay, which is the fallback

  var reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  var still = /[?&]still\b/.test(location.search);   // freeze the fly-in for screenshots
  var cards = Array.prototype.slice.call(document.querySelectorAll('.card'));
  if (!cards.length) return;

  function build(el) {
    PixelRelief.mount(el, {
      source: el.getAttribute('data-relief'),
      cell: 5,                 // pixels about 5 CSS px across; the module re-grids on resize
      background: '#15181D',   // = --surface-2, the tile colour, so the gaps vanish
      fit: 'contain',
      depth: 0.05,
      tiltX: 0.4,
      tiltY: 0.22,
      intro: (reduced || still) ? 0 : 1600,
      // click:true (default): the module draws the ripple wave on a click.
    });
  }

  // Mount each tile's relief just before it scrolls into view. On a wide screen
  // every tile is on screen at once, so all five build immediately; on a phone
  // they build as you scroll. The module then pauses any tile scrolled out of view.
  var io = ('IntersectionObserver' in window) ? new IntersectionObserver(function (entries) {
    entries.forEach(function (entry) {
      if (!entry.isIntersecting) return;
      io.unobserve(entry.target);
      build(entry.target);
    });
  }, { rootMargin: '200px' }) : null;

  cards.forEach(function (card) {
    var art = card.querySelector('.card-art[data-relief]');
    var link = card.querySelector('.card-link');
    if (!art) return;
    if (io) io.observe(art); else build(art);
    if (!link) return;

    // Click the tile: let the ripple play, then open the flasher. The module's own
    // click handler draws the wave; this just adds the delayed navigation. A
    // modified click (new tab, etc.) or keyboard activation is left to the real
    // name link, so those keep working normally.
    art.style.cursor = 'pointer';
    var going = false;
    art.addEventListener('click', function (e) {
      if (going || e.detail === 0 || e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;
      going = true;
      card.classList.add('is-opening');
      setTimeout(function () { location.href = link.getAttribute('href'); }, reduced ? 0 : 520);
    });
  });
})();
