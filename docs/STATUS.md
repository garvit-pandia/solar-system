# STATUS — New interface (2026-12-23)

State: the interface has a new layout, typeface and set of controls. No function
was removed.

- **Layout**: every panel is fixed to an edge of the window. Tools are a column
  on the left, one strip along the bottom holds the date, the focused body and
  the live readings, settings open at the top right and the facts card at the
  bottom left. On phones the tools are a row under the strip.
- **Look**: flat ink, white and grey, so the planets are the only colour. No
  blur, glow, pills or capitals. Tokens are in `src/styles/tokens.scss`.
- **Type**: Barlow, served from `static/fonts/`. The page no longer calls Google
  Fonts.
- **Settings**: grouped into Time, View and Show, with switches and a close
  button.
- **Quiz**: opens at the right edge, so the planets can be clicked as answers.
- **Help**: rewritten as terms and descriptions, without the repeated parts.

## Getting around

- **Opening view**: the camera orbits the Sun, so dragging and scrolling keep
  the system in view. It used to turn on the spot.
- **Travel**: arrows, search, number keys, clicks, event messages and the tour
  all call `goTo()` in `script.ts`. The camera flies there (`setup/flight.ts`)
  and the card always matches the body.
- **Solar System view**: a button, the Home key, the arrows, or scrolling far out from
  a planet lead back to the opening view.
- **Names** beside planets and moons (`setup/body-names.ts`). Clicking one flies
  there. The Labels button hides them.
- **Zoom** glides, and the view is centred in the space the panels leave free.
- **Constellations** start switched off.
- **Free Roam on phones**: a thumb stick (`setup/fly-stick.ts`) moves the camera
  and another finger turns it. The stick speed follows the distance to the
  nearest body, and a flight by touch stays outside the bodies. Done leaves.
- **Dragging at a planet** keeps the planet in the middle. While a finger or the
  mouse moved, the view used to jump to the Sun.
- **Place names** are clipped to the screen. One far outside it could push the
  strip and the tools off a phone screen for a moment.
- **Small screens** (900px or less) show one panel at a time: the settings and
  the quiz replace the facts card, and the view is centred in what is left.
- **Names and orbits** all show in Free Roam and Free Look, as in the opening
  view.
- **Motion trails** are cleared when the scale changes. They used to leave
  straight lines from the Sun.

---

# STATUS — Correct astronomy (2026-12-23)

State: everything on screen follows real data, or its card says that it does
not. Typecheck, lint, 48 unit tests, 18 browser tests and the build pass.

- **Star sky**: stars and constellations now sit in the same frame as the
  planets. They were rotated by the tilt of Earth's axis before.
- **Poles and spin**: the Sun, the planets, Pluto and the Moon use measured
  poles, rates and prime meridians (`src/setup/axes.ts`).
- **Moons**: the Moon and Jupiter's four large moons follow real orbits
  (`src/setup/moons.ts`). Charon's circle is within 0.1 degrees of JPL Horizons
  and Titan's within 3.4. Triton's can be 23 degrees off. The cards of Titan and
  Triton say "Position approximate".
- **Dwarf planets**: Ceres, Eris, Makemake and Haumea use elements fitted to
  JPL Horizons, 1800 to 2050. Largest error: 0.56 degrees, for Ceres.
- **Eclipses**: the shadow on Earth and the red Moon appear only during real
  eclipses, in the right place (`src/setup/eclipse-shadow.ts`).
- **Sky events**: new rules and real dates (`src/setup/sky-events.ts`). An event
  can be announced again after it ends.
- **Surface maps**: the compressed maps were drawn upside down, Earth's
  included. They are the right way up now, and each map's own centre longitude
  is taken into account (`mapCentre` in `planets.json`).
- **Place labels**: they use real latitude and longitude, and fade when the
  place turns away from the camera.
- **Clock**: it stops at the ends of 1800 to 2050, where positions stop being
  accurate.

---

# STATUS — Zoom glitch fix (detached free camera) + OrbitControls target alias (2026-09-09)

State: boot-mode wheel-zoom glitching root-caused and fixed, verified live in
headless Chrome (SwiftShader) + vision QA. typecheck ✓ · production build ✓.

## Zoom glitch fix (src/setup/free-camera.ts)

- **Root cause**: `onWheel` re-probed the raycast baseline on EVERY wheel
  event and reset both `zoom` and `zoomTarget` to it. While the dolly ease
  was still in flight the probe arrived stale — each burst event restarted
  the easing from a moving baseline (stutter), and when the crosshair slid
  off a body the probe anchor switched to the scene-origin fallback (jolt).
- **Fix**: an `anchored` flag gates re-probing to settled states only —
  controller (re)entry, dolly settle past 8× the anchor (`DOLLY_SETTLE_FACTOR`,
  re-based without a probe in `update()`), and drag-look end (>5 px of drag
  invalidates once via `dragMoved`). Between anchors, wheel steps compose
  multiplicatively on `zoomTarget` (×1.25/÷1.25) so bursts glide instead of
  fighting the animation. Direction-aware limits unchanged.
- **Verified in-browser** (`window.__solar.freeCamera`): mid-animation wheel
  events never touch `zoom` (dolly uninterrupted); 12 events compose exactly
  (25 → 1.718 target, motion monotonic, settles at exactly 25 − 1.718);
  8 px drag invalidates the anchor once and the next wheel re-probes; a
  click does not. Screenshot `01-boot-roam.png` vision pass: scene + HUD
  render clean, no artifacts.

## OrbitControls target alias (src/script.ts)

- `controls.target` was assigned the Sun mesh's `position` object itself, so
  `controls.target.set(0,0,0)` in `changeFocus` mutated the Sun's real mesh
  position. Now an owned `Vector3` set to (0,0,0); focused-mode sanity check
  on Mars: target (0,0,0), Sun mesh still at origin, limits 0.408/50 ✓.

---

# STATUS — Rounds A/B/C/D/E complete + final pass (2026-09-04)

State: rounds A, B, C, D and E of `docs/IMPROVEMENTS-REPORT.md` are
implemented, verified and pushed to `origin/master`. typecheck ✓ ·
production build ✓ · visually verified in-browser after each round. This
round replaces the 2026-09-03 A/B/C STATUS. Only report item left open is
#7 (procedural WebAudio sound) — deliberately deferred, see "Next".

Commits: `a390e70` (Round A) · `68c76f2` + `0356707` (chore) · `b4dcce7`
(Round B) · `63b0480` (assets) · `19a4bf4` (Round C) · `7325cff`
(Round D+E).

## Round A — quick wins (report #6, #9, #5)

- **Cinematic mode + one-click screenshot** (`setup/cinematic.ts`):
  rail button or `H` fades every UI layer (CSS `body.cinematic`) and slides
  in letterbox bars; a floating capture chip stays bottom-right. `P` or the
  chip saves a PNG (`solar-system_<body>_<timestamp>.png`) by rendering
  through the bloom composer and reading the framebuffer in the same task —
  no `preserveDrawingBuffer`. Feedback via a bottom-center toast.
- **Live telemetry HUD** (`setup/telemetry.ts`): glass strip under the sim
  date — camera→focus distance (AU/km), focus mean orbital velocity (km/s,
  from planets.json — Earth shows 29.8 ✓), on-screen scale ("1 px ≈ N km",
  pinhole model), sim rate (×0.13 · 1.0 h/s format, reverse/pause aware).
  km-per-unit is calibrated at the focused body's heliocentric ratio in view
  mode and exact (1 unit = 6371 km) in true scale. Hidden ≤620px.
- **Motion trails** (`setup/trail.ts`): fading comet-tails for all 13
  Sun-orbiting bodies. Fixed-length ring buffers (160 pts) per body, ordered
  draw buffer with black-faded colour ramp (additive blending), zero
  per-frame allocations, raycast disabled, jump detection clears the tail on
  mode switches. GUI toggle "Motion Trails" (default on).
- **Orbit dash flow** (`setup/path.ts`): Sun-orbiting rings now use
  `LineDashedMaterial` with an injected `uDashOffset` uniform animated in
  the tick — dashes drift along the ring showing travel direction. Dash
  pattern lives in the unit-geometry line-distance attribute, so it is
  scale-independent (view/true-scale) and PathFader's opacity machinery is
  untouched.

## Round B — the science core (report #1)

- **Real Keplerian orbits** (`setup/ephemeris.ts` rewritten): JPL
  "Approximate Positions of the Major Planets" Table 1 (J2000 elements +
  per-century rates, valid 1800–2050) for the 8 planets + Pluto; Newton–
  Raphson Kepler solver (JPL recipe). Positions are heliocentric ecliptic
  AU mapped into the scene frame (Y-up, north ecliptic pole on +Y).
- **Accuracy verified against JPL Horizons**: Earth @2026-09-05 09:00 —
  solver 342.46°/1.0083 AU vs Horizons 342.47°/1.0081 AU (node replica of
  the sim code matches the browser sim to 0.03°).
- **Ecliptic frame fix**: the Sun's rig carried its axial tilt
  (`rotation.x = 7.25°`), which silently tilted the whole orbital frame —
  invisible before (circular orbits), wrong now. The Sun's rig no longer
  tilts (its visual mesh still spins; planets' real inclinations are now
  visible: Mercury +5.1°, Pluto −4.2° ecliptic latitude at load).
- **Inclined ellipse orbit paths**: unit-ellipse geometry baked from the
  elements (`orbitEllipsePointsAU`), scaled uniformly per mode — view mode
  keeps the stylised √-compression (semi-major = stylised a), true scale
  uses real 1-unit-per-Earth-radius. PathFader/dash-flow work unchanged.
  Remaining dwarfs (Ceres, Eris, Makemake, Haumea) and moons keep stylised
  circular orbits (documented in help).
- **Time travel**: click the sim-date chip → glass popover with a UTC
  datetime picker + "Now" + "Go" (range clamped 1800–2050 with a toast).
  Writing the clock re-solves every Keplerian position on the next tick and
  clears motion trails. HUD date and planet positions share one clock
  (`simDateMsFromElapsed` / `elapsedFromSimDateMs`).

## Round C — sensory (report #3, #4)

- **Fresnel atmosphere rims**: additive back-side shells with a
  `pow(0.62 − dot(N, viewZ), p)` falloff, tinted per world (Rayleigh-blue
  Earth, creamy Venus, dusty Mars, faint haze on the gas giants, orange
  smog on Titan). Earth keeps its rotating cloud sphere under the shell.
- **Earth city lights**: NASA-Black-Marble-style night map (Solar System
  Scope 2k nightmap, CC BY 4.0 — credited in `static/textures/CREDITS.md`)
  injected into Earth's Phong material via `onBeforeCompile`; additive
  city glow masked by a world-normal sun-direction smoothstep, sun
  direction tracked per-frame. Best viewed with the ambient light dimmed
  (toolbar night preset).
- **Animated true-scale morph**: the True Scale toggle now tweens every
  body's scale, activeDistance, path scale and AU-factor over 1.6 s
  (ease-in-out cubic) instead of snapping — the Sun visibly swells while
  orbits stream outward. `captureScaleState` / `applyScaleState` /
  `lerpScaleState` in solar-system.ts; belts/bloom/far-plane flip
  immediately; PathFader caches refresh at tween end. Annotation toast:
  "True scale — the Sun is 109 × Earth · space is mostly emptiness".

## Housekeeping

- Screenshots from automated verification live in
  `docs/screenshots/captures/` (tracked, one folder as requested).
- `.gitignore` now covers `.tmp-stars/` (star-catalog working dir); the
  34 MB temp CSV was removed from the repo after an over-eager `git add -A`.
- `git config core.filemode false` — an external process on this machine
  kept flipping `scripts/deploy-gh-pages.sh` between 644/755; the recorded
  mode is now frozen at 755.

## Round D — real star sky + asset diet (report #2, #8)

- **Real star sky** (`setup/starfield.ts`): the procedural starfield is
  replaced by 8,913 HYG catalog stars (≤ mag 6.5, RA/Dec/mag/B-V-RGB, 339
  proper names) mapped RA/Dec → unit vectors with the equatorial→ecliptic
  rotation (ε=23.44°), magnitude→size/brightness in the Points shader, plus
  88 IAU constellation figures as `LineSegments` over a galactic-aligned
  Milky Way band. GUI toggle "Constellations" (default on). Verification
  captures: `docs/screenshots/captures/round-d-01` through `-06`.
- **KTX2 asset diet** (`scripts/build-textures-ktx2.mjs`,
  `setup/texture-manifest.ts`, `setup/textures.ts`): all 30 JPG textures
  converted to KTX2/Basis with JPG fallback via the generated
  `KTX2_AVAILABLE` manifest (28 MB textures dir → ~6.7 MB download,
  ~85% less VRAM). Transcoder at `static/basis/`
  (`basis_transcoder.js` + `.wasm`).

## Round E — observatory event scanner (report #10)

- **Alignment & eclipse detector** (`setup/events.ts`): throttled
  500 ms scan over the real Keplerian positions — Sun-line planetary
  alignments, close conjunctions and eclipse geometries — surfaced as
  glass toasts with a "View" button that flies to the event's vantage
  (same flow as a palette select). Per-event cooldown so toasts don't
  flap while bodies drift. `window.__solar` exposes `eventScanner`.

## Final pass — walkthrough, screenshots, close-out (2026-09-04)

- Walked the app as a user view-by-view (Sun/system, Earth, Saturn,
  Pluto, Kuiper belt, search palette, true scale): bloom, trails,
  constellations, Milky Way, telemetry HUD, facts cards and caption
  pill all render; rail collapse, focus flights and GUI toggles work.
- README screenshots refreshed — all 7 PNGs re-captured at 1600×900
  against the current UI (the old set still showed the pre-round-A top
  toolbar). `README.md` references unchanged
  (`docs/screenshots/*.png`).
- typecheck ✓ · production build ✓ (pre-existing >500 kB chunk-size
  warning only).

## Known-not-bugs (verified — do not re-chase)

- The sim date mirrors the OS clock (seeded at page load). This machine's
  clock has been observed jumping ~2 days between sessions — a jumping HUD
  date is the OS clock, not a sim regression.
- Occasional blank-canvas screenshots are in-app-browser capture artifacts;
  the framebuffer renders correctly every frame (verified via readback).
- CUA keyboard events sometimes don't reach the page in the embedded
  browser — drive controllers via `window.__solar` (now also exposes
  `cinematic`, `trails`, `telemetry`, `timeTravel`).
- The camera→focus distance in view mode (~2.7 AU at the Sun) is the honest
  calibration at the focused body's orbit — view mode compresses distances
  non-linearly (Mkm^0.4), so km-per-unit varies across the scene.

## Next (from docs/IMPROVEMENTS-REPORT.md)

Only one top-10 item remains, deliberately deferred:

1. **Round #7 — procedural sound design (WebAudio, zero payload)**:
   mute-by-default-able ambient layer (deep-space drone, UI ticks,
   focus-flight whoosh, quiz chimes), AudioContext lazily created on
   first user gesture, persisted mute in `localStorage`. Skipped as
   out of scope for the visual/science rounds — the roadmap recipe
   (`audio.ts` + ~10 synth presets wired into `changeFocus` / tour
   `flyTo` / quiz `answerWith`) is intact in the report when wanted.
