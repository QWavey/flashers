# Hub design

The home page (`index.html`, `css/style.css`, `js/pixel-relief.js`, `js/home.js`).
The board pages have their own `DESIGN.md` (see `rubberless-ducky/DESIGN.md`); this
one covers the hub. Same rule as that one: **a value not in this document is a bug.**

## Direction

The hub speaks the board pages' language so the site reads as one tool: one box on a
true-black field, white type, Archivo for words and IBM Plex Mono for values, 16px
radius on the box. It adds one thing of its own, the **stage** — the board you are
pointing at, drawn as a relief of square pixels. That relief is the site's signature
look; it lives here, on the one page that is about choosing, not on the task pages,
where a still technical diagram serves the work better.

The page earns the effect rather than decorating with it: the pixels are the real
product photo of the board, and pointing at a different board in the list draws that
board instead. Nothing else moves on its own.

## Two layouts, one list

The markup is one list of boards. The layout is chosen by viewport and capability, so
the same content serves every case and nothing is JS-only that need not be.

- **Stacked** (the default; phones, short windows, and no JavaScript): every board with
  its own cut-out photo, name, spec line and description, one under the other. The page
  scrolls. This is the no-JS fallback, so the base stylesheet renders it with no help.
- **Bench** (`html.js`, at `min-width: 900px` and `min-height: 600px`): the list on the
  left, the stage on the right. Pointing at, or tabbing to, a board puts it on the stage
  and updates the caption, description and open button. The list rows stay real links, so
  the board pages open by click, middle-click and keyboard whatever the script does.

`js/home.js` sets `html.js` before first paint (a tiny inline script in the head) so the
bench layout does not flash the stacked list first, and keeps the flag in step with the
viewport afterwards. With JavaScript off the flag is never set, so the stacked list
stands as the fallback.

## The stage: pixel relief

`js/pixel-relief.js` is the skill's WebGL module, extended for this page with
`columns`/`cell` downsampling, a `swap()` that changes the photo on the one canvas, and
context cleanup on teardown. `js/home.js` mounts it once and drives it.

- `cell: 5` — about five CSS pixels per relief pixel; the module re-grids on resize so
  the pixels keep that size as the window changes. Fine enough to read as the board,
  coarse enough to read as pixels.
- `background: #101013` — exactly `--surface-2`, the stage's own colour, so the gaps
  between pixels are invisible and only the device reads.
- `fit: contain`, `depth: 0.05`, `tiltX: 0.36`, `tiltY: 0.2` — the whole board shows,
  bright pixels stand slightly forward, and it tilts toward the pointer. A click sends a
  wave through it (the module's own handler).
- `intro: 1600`, dropped to `0` under `prefers-reduced-motion` and under `?still` (which
  freezes the fly-in for screenshots).

The reliefs are real product photos cut out of their studio backgrounds by
`tools/make_device_photos.py` into `assets/devices/*.webp`; transparent pixels are
skipped, so only the device becomes pixels. Without WebGL the module adds
`pixel-relief-fallback` and the plain `<img>` stays as the picture.

## Colour

From the board pages' palette, measured against the box `#0A0A0B`. Orange is **not**
state here (nothing on the hub is live); it is only the focus ring.

| Token | Value | Use |
|---|---|---|
| `--black` | `#000000` | page |
| `--surface-1` | `#0A0A0B` | the box |
| `--surface-2` | `#101013` | the stage, the current row, the figure panels |
| `--line-1` | `#1F1F23` | hairline at rest |
| `--line-2` | `#34343B` | hairline on hover/focus |
| `--white` | `#F5F5F7` | headings, board names, button text |
| `--gray-1` | `#A1A1A6` | descriptions |
| `--gray-2` | `#8A8A8F` | meta, spec lines, captions |
| `--accent` | `#FF6A13` | focus ring only |

## Type

Two faces, as on the board pages: **Archivo** for words, **IBM Plex Mono** for values
(spec lines, the brandline, captions, the footer note). Scale actually used:

| Step | Size / line-height | Use |
|---|---|---|
| headline | `clamp(30px, 3.4vw, 42px)` / 1.1 / −0.03em | "Pick a board." |
| board name | 20px stacked, 17px bench / 1.3 | the one word per row |
| body | 15px / 1.6 | intro and descriptions |
| spec / caption / footer | 12–13px | mono values |

Nothing below 12px.

## Craft floor

Measured on the built page (computed styles, 1366×820), not asserted:

- Contrast: headline 18:1, body 7.7:1, spec 5.5:1, caption 5.5:1, footer 5.8:1 — all
  pass AA (≥4.5:1 body, ≥3:1 large).
- Smallest text 12px; nothing smaller.
- Description measure ≈60 characters (capped at 60ch), inside the ≤~80ch line.
- No horizontal page scroll at phone, tablet and desktop widths.

## Adding a board

See the README's "Adding a new device". In short: a photo into `tools/device-photos/`
(noted in `SOURCES.md`), wired into `tools/make_device_photos.py` and run to write the
`.webp`, then a `<li class="device">` copied from an existing one. Both layouts and the
stage pick it up with no further wiring.
