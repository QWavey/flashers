/* Shows the real device as a pixel relief in a board page's figure slab — the same
   signature effect as the hub — in place of the auto-traced sketch.

   The page marks its figure `<figure class="fig" data-relief="../assets/devices/<slug>.webp">`.
   This wraps the figure's graphic (the traced <img> or inline <svg>, whichever it is) in a
   sized box and mounts the relief over it. The traced graphic stays as the no-WebGL
   fallback: without WebGL the module adds `pixel-relief-fallback` and the drawing shows.

   Load after pixel-relief.js. The relief is decorative (its canvas is aria-hidden), so it
   changes nothing a screen reader reads — the figure keeps its alt text / <title> and the
   page keeps its full spec and prose. */
(function () {
  'use strict';
  if (!window.PixelRelief) return;

  function mount() {
    var fig = document.querySelector('figure.fig[data-relief]');
    if (!fig) return;
    var dev = fig.querySelector('.device');
    if (!dev) return;
    var wrap = fig.querySelector('.fig-relief');
    if (!wrap) {
      wrap = document.createElement('div');
      wrap.className = 'fig-relief';
      dev.parentNode.insertBefore(wrap, dev);
      wrap.appendChild(dev);
    }
    var reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    PixelRelief.mount(wrap, {
      source: fig.getAttribute('data-relief'),
      cell: 4,                 // the slab figure is small; fine pixels. The module re-grids on resize.
      background: '#15181D',   // = --surface-2, the slab colour, so the gaps vanish
      fit: 'contain',
      depth: 0.05,
      tiltX: 0.4,
      tiltY: 0.22,
      intro: (reduced || /[?&]still\b/.test(location.search)) ? 0 : 1600,
    });
  }

  // Run after the traced figure's own setup (traced-draw.js swaps the <img> for an inline
  // <svg> on some pages); either order is fine since we wrap whatever `.device` is present.
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', mount);
  else mount();
})();
