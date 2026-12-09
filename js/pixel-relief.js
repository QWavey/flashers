/* PixelRelief: a photo drawn as a fine relief of square pixels in WebGL. The pixels fly in from depth
   once, the relief tilts toward the pointer, pixels near the pointer lift, and a click sends a wave
   through them. Bright pixels stand slightly forward of dark ones, which is what makes it a relief.

     const relief = PixelRelief.mount(element, { source: 'photo.webp', columns: 140, background: '#101013' });
     relief.swap('other.webp');   // same canvas, new photo, flies in again
     relief.destroy();

   The element needs position: relative; the canvas goes in at z-index 0, so anything drawn over it
   needs z-index 1 or more. Without WebGL the element gets the class "pixel-relief-fallback" and
   nothing else changes, so a plain <img> inside it stays as the picture.

   Transparent pixels in the source are skipped, so a cut-out product photo turns into just the
   product. The source must be same-origin (or a data URL): its pixels are read through a canvas.

   Adapted from the pixel-relief skill's module. Changes here: `columns` downsamples any photo to
   the grid it should have, `swap()` changes the photo without a second WebGL context, and
   `destroy()` releases the context instead of waiting for garbage collection. */
(function () {
  'use strict';

  const DEFAULTS = {
    source: null,            // image URL (same origin) or data URL
    columns: 0,              // downsample to this many pixels across; 0 keeps the image's own size
    cell: 0,                 // or: pick the columns so each pixel is about this many CSS px (overrides columns)
    background: '#101013',   // colour between the pixels: use exactly the colour of the element
    size: 0.86,              // pixel size in the grid, 1 = no gaps
    depth: 0.045,            // relief depth relative to width; bright pixels stand forward
    tiltX: 0.42,             // tilt toward the pointer, horizontal (radians, full range)
    tiltY: 0.24,             // tilt toward the pointer, vertical
    lift: 1.5,               // pixels lifting at the pointer (multiple of depth), 0 = off
    liftRadius: 0.2,         // lift radius relative to the element's height
    drift: 0.05,             // slow sway without a pointer (radians), 0 = off
    intro: 2200,             // fly-in duration in ms, 0 = none
    fit: 'contain',          // 'contain' shows the whole image, 'cover' fills the element
    brightness: 1.12,        // makes up for the darkening the gaps cause
    minLuminance: 0.03,      // drop near-black pixels
    maxDpr: 2,
    antialias: false,        // true: multisampled pixel edges; helps bright subjects that flicker into moiré
    click: true,             // a click (or Enter/Space while focused) sends a wave through the pixels
  };

  const VERTEX = `
    attribute vec2 a_grid; attribute vec3 a_color; attribute vec2 a_extra;
    uniform vec2 u_view; uniform vec2 u_offset; uniform float u_cell; uniform vec2 u_rot; uniform vec2 u_mouse;
    uniform float u_hover; uniform float u_intro; uniform float u_depth; uniform float u_size; uniform float u_lift; uniform float u_radius;
    uniform vec4 u_waves[4];
    varying vec3 v_color; varying float v_mix;
    void main() {
      vec2 base = u_offset + (a_grid + 0.5) * u_cell;
      vec2 c = u_view * 0.5;
      vec3 p = vec3(base - c, a_extra.x * u_depth);
      vec2 dm = base - u_mouse;
      float r = u_view.y * u_radius;
      p.z += u_depth * u_lift * u_hover * exp(-dot(dm, dm) / (r * r));
      for (int i = 0; i < 4; i++) {
        vec4 w = u_waves[i];
        if (w.z < 0.0 || w.z > 2.4) continue;
        float d = length(base - w.xy) / u_view.x;
        float front = (d - w.z * 0.75) / 0.06;
        p.z += u_depth * 5.0 * w.w * exp(-front * front) * exp(-w.z * 1.6) * (0.7 + 0.6 * a_extra.y);
      }
      float t = clamp((u_intro - a_extra.y * 0.45) / 0.55, 0.0, 1.0);
      t = 1.0 - pow(1.0 - t, 3.0);
      p.z -= (1.0 - t) * (0.35 + a_extra.y) * u_view.x;
      float cy = cos(u_rot.y), sy = sin(u_rot.y);
      p = vec3(p.x * cy + p.z * sy, p.y, -p.x * sy + p.z * cy);
      float cx = cos(u_rot.x), sx = sin(u_rot.x);
      p = vec3(p.x, p.y * cx - p.z * sx, p.y * sx + p.z * cx);
      float focal = u_view.x * 1.2;
      float s = focal / max(focal - p.z, 1.0);
      vec2 clip = (c + p.xy * s) / u_view * 2.0 - 1.0;
      gl_Position = vec4(clip.x, -clip.y, clamp(-p.z / (focal * 2.0), -1.0, 1.0), 1.0);
      gl_PointSize = max(1.0, u_cell * s * u_size);
      v_color = a_color;
      v_mix = t;
    }`;
  const FRAGMENT = `
    precision mediump float;
    uniform vec3 u_bg; uniform float u_bright; varying vec3 v_color; varying float v_mix;
    void main() { gl_FragColor = vec4(mix(u_bg, min(v_color * u_bright, 1.0), v_mix), 1.0); }`;

  const hexToRgb = hex => {
    const v = parseInt(hex.replace('#', ''), 16);
    return [(v >> 16 & 255) / 255, (v >> 8 & 255) / 255, (v & 255) / 255];
  };

  // Downsample in halving steps: one big drawImage step skips source pixels and aliases.
  function rasterize(image, columns) {
    let w = image.naturalWidth, h = image.naturalHeight;
    const cols = columns > 0 ? Math.min(columns, w) : w;
    const rows = Math.max(1, Math.round(cols * h / w));
    let src = image;
    while (w / 2 >= cols * 1.5) {
      const step = document.createElement('canvas');
      step.width = Math.round(w / 2);
      step.height = Math.round(h / 2);
      const sc = step.getContext('2d');
      sc.imageSmoothingQuality = 'high';
      sc.drawImage(src, 0, 0, step.width, step.height);
      src = step; w = step.width; h = step.height;
    }
    const out = document.createElement('canvas');
    out.width = cols;
    out.height = rows;
    const ctx = out.getContext('2d', { willReadFrequently: true });
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(src, 0, 0, cols, rows);
    return { cols, rows, px: ctx.getImageData(0, 0, cols, rows).data };
  }

  function load(url) {
    const image = new Image();
    image.decoding = 'async';
    image.src = url;
    if (image.complete && image.naturalWidth) return Promise.resolve(image);
    return new Promise((resolve, reject) => {
      image.addEventListener('load', () => resolve(image), { once: true });
      image.addEventListener('error', reject, { once: true });
    });
  }

  function mount(container, userOptions) {
    const o = Object.assign({}, DEFAULTS, userOptions || {});
    const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    const canvas = document.createElement('canvas');
    canvas.className = 'pixel-relief';
    canvas.setAttribute('aria-hidden', 'true');
    Object.assign(canvas.style, { position: 'absolute', inset: '0', width: '100%', height: '100%', display: 'block', pointerEvents: 'none', zIndex: '0' });
    const gl = o.source && canvas.getContext('webgl', { antialias: !!o.antialias, alpha: false });
    if (!gl) {
      container.classList.add('pixel-relief-fallback');
      return { swap() { return Promise.resolve(false); }, destroy() {} };
    }

    const compile = (type, code) => {
      const shader = gl.createShader(type);
      gl.shaderSource(shader, code);
      gl.compileShader(shader);
      if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader));
      return shader;
    };
    const program = gl.createProgram();
    gl.attachShader(program, compile(gl.VERTEX_SHADER, VERTEX));
    gl.attachShader(program, compile(gl.FRAGMENT_SHADER, FRAGMENT));
    gl.linkProgram(program);
    gl.useProgram(program);
    const uni = {};
    ['u_view', 'u_offset', 'u_cell', 'u_rot', 'u_mouse', 'u_hover', 'u_intro', 'u_depth', 'u_size', 'u_bg', 'u_bright', 'u_lift', 'u_radius', 'u_waves']
      .forEach(n => { uni[n] = gl.getUniformLocation(program, n); });
    const bg = hexToRgb(o.background);
    gl.uniform3f(uni.u_bg, bg[0], bg[1], bg[2]);
    gl.uniform1f(uni.u_bright, o.brightness);
    gl.uniform1f(uni.u_lift, o.lift);
    gl.uniform1f(uni.u_radius, o.liftRadius);
    gl.uniform1f(uni.u_size, o.size);
    gl.enable(gl.DEPTH_TEST);
    gl.depthFunc(gl.LEQUAL);
    gl.clearColor(bg[0], bg[1], bg[2], 1);
    const buffer = gl.createBuffer();
    gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
    [['a_grid', 2, 0], ['a_color', 3, 8], ['a_extra', 2, 20]].forEach(([name, size, offset]) => {
      const loc = gl.getAttribLocation(program, name);
      gl.enableVertexAttribArray(loc);
      gl.vertexAttribPointer(loc, size, gl.FLOAT, false, 28, offset);
    });

    let cols = 0, rows = 0, count = 0, width = 0, height = 0, dpr = 1;
    let visible = true, running = false, destroyed = false, introStart = null, loadId = 0, shown = null, lost = false;

    // If the browser drops the GL context (GPU reset, memory pressure, a long
    // spell in a background tab), the canvas would otherwise go blank with no
    // recovery. Fall back to the plain <img> instead: drop the active class so
    // the photo under the canvas shows again, and stop the draw loop.
    canvas.addEventListener('webglcontextlost', function (e) {
      e.preventDefault();
      lost = true;
      running = false;
      container.classList.remove('pixel-relief-active');
      container.classList.add('pixel-relief-fallback');
    }, false);
    let pointer = { x: 0.5, y: 0.5, inside: false };
    let mouse = { x: -1e5, y: -1e5 };
    let hover = 0, rotX = 0, rotY = 0;
    const waves = [];   // {x, y, at} in CSS pixels and ms

    // With `cell`, the grid follows the element: as many columns as fit at that pixel size.
    const wantedColumns = image => {
      if (!(o.cell > 0) || !width || !height) return o.columns;
      const aspect = image.naturalWidth / image.naturalHeight;
      return Math.max(24, Math.floor(Math.min(width / o.cell, (height / o.cell) * aspect)));
    };

    const upload = image => {
      shown = image;
      const grid = rasterize(image, wantedColumns(image));
      cols = grid.cols;
      rows = grid.rows;
      const px = grid.px;
      const data = [];
      for (let y = 0; y < rows; y++) {
        for (let x = 0; x < cols; x++) {
          const i = (y * cols + x) * 4;
          if (px[i + 3] < 128) continue;
          const r = px[i] / 255, g = px[i + 1] / 255, b = px[i + 2] / 255;
          const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
          if (lum < o.minLuminance) continue;
          data.push(x, y, r, g, b, lum, Math.random());
        }
      }
      count = data.length / 7;
      gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
      gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(data), gl.STATIC_DRAW);
    };

    const resize = () => {
      dpr = Math.min(o.maxDpr, devicePixelRatio || 1);
      width = container.clientWidth;
      height = container.clientHeight;
      canvas.width = Math.max(1, Math.round(width * dpr));
      canvas.height = Math.max(1, Math.round(height * dpr));
      gl.viewport(0, 0, canvas.width, canvas.height);
      // The element changed size a lot: rebuild the grid so pixels keep their intended size.
      if (shown && o.cell > 0) {
        const want = wantedColumns(shown);
        if (Math.abs(want - cols) / cols > 0.2) upload(shown);
      }
    };

    const cellSize = () => {
      if (o.fit === 'cover') return Math.max(width / cols, height / rows) * 1.06;
      return Math.min(width / cols, height / rows);
    };

    const packed = new Float32Array(16);
    const frame = now => {
      if (destroyed || !visible || lost) { running = false; return; }
      const drift = reduced ? 0 : Math.sin(now / 3800) * o.drift;
      rotY += ((pointer.x - 0.5) * o.tiltX + drift - rotY) * 0.06;
      rotX += ((pointer.y - 0.5) * -o.tiltY - rotX) * 0.06;
      hover += ((pointer.inside ? 1 : 0) - hover) * 0.08;
      let intro = 1;
      if (!reduced && o.intro > 0) intro = introStart === null ? 0 : Math.min(1, (now - introStart) / o.intro);
      const cell = cellSize();
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.uniform2f(uni.u_view, canvas.width, canvas.height);
      gl.uniform2f(uni.u_offset, (width - cols * cell) / 2 * dpr, (height - rows * cell) / 2 * dpr);
      gl.uniform1f(uni.u_cell, cell * dpr);
      gl.uniform2f(uni.u_rot, rotX, rotY);
      gl.uniform2f(uni.u_mouse, mouse.x * dpr, mouse.y * dpr);
      gl.uniform1f(uni.u_hover, hover);
      gl.uniform1f(uni.u_intro, intro);
      gl.uniform1f(uni.u_depth, width * o.depth * dpr);
      packed.fill(-1);
      waves.forEach((w, i) => {
        packed.set([w.x * dpr, w.y * dpr, (now - w.at) / 1000, reduced ? 0.4 : 1], i * 4);
      });
      gl.uniform4fv(uni.u_waves, packed);
      gl.drawArrays(gl.POINTS, 0, count);
      requestAnimationFrame(frame);
    };
    const run = () => {
      if (running || !count || destroyed || !visible || lost) return;
      running = true;
      requestAnimationFrame(frame);
    };

    const onMove = event => {
      const rect = container.getBoundingClientRect();
      pointer = { x: (event.clientX - rect.left) / rect.width, y: (event.clientY - rect.top) / rect.height, inside: true };
      mouse = { x: event.clientX - rect.left, y: event.clientY - rect.top };
    };
    const onLeave = () => { pointer = { x: 0.5, y: 0.5, inside: false }; };
    const wave = (x, y) => {
      waves.unshift({ x, y, at: performance.now() });
      waves.length = Math.min(waves.length, 4);
    };
    const onClick = event => {
      const rect = container.getBoundingClientRect();
      wave(event.clientX - rect.left, event.clientY - rect.top);
    };
    const onKey = event => {
      if (event.target !== container || (event.key !== 'Enter' && event.key !== ' ')) return;
      event.preventDefault();
      wave(width / 2, height / 2);
    };
    container.addEventListener('pointermove', onMove);
    container.addEventListener('pointerleave', onLeave);
    if (o.click) {
      container.addEventListener('click', onClick);
      container.addEventListener('keydown', onKey);
    }
    const resizeObserver = new ResizeObserver(resize);
    resizeObserver.observe(container);
    const observer = new IntersectionObserver(([entry]) => { visible = entry.isIntersecting; if (visible) run(); });
    observer.observe(container);

    // Load a photo into the grid and fly it in. A newer call wins over one still loading.
    const show = url => {
      const id = ++loadId;
      return load(url).then(image => {
        if (destroyed || id !== loadId) return false;
        shown = null;
        resize();
        upload(image);
        if (!canvas.parentNode) {
          container.insertBefore(canvas, container.firstChild);
          container.classList.add('pixel-relief-active');
        }
        return Promise.resolve(o.startAfter).then(() => {
          if (destroyed || id !== loadId) return false;
          introStart = performance.now();
          waves.length = 0;
          run();
          return true;
        });
      });
    };

    show(o.source).catch(() => {
      container.classList.add('pixel-relief-fallback');
    });

    return {
      swap(url) { return show(url).catch(() => false); },
      destroy() {
        destroyed = true;
        observer.disconnect();
        resizeObserver.disconnect();
        container.removeEventListener('pointermove', onMove);
        container.removeEventListener('pointerleave', onLeave);
        container.removeEventListener('click', onClick);
        container.removeEventListener('keydown', onKey);
        container.classList.remove('pixel-relief-active');
        canvas.remove();
        const lose = gl.getExtension('WEBGL_lose_context');
        if (lose) lose.loseContext();
      },
    };
  }

  window.PixelRelief = { mount, defaults: DEFAULTS };
})();
