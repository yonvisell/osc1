# Validation

## Automated

- Configuration: finite ranges and correct (k,c) derivation.
- Mechanics: rest, free decay, natural frequency, force identity, steady-state amplitude, extreme-range finiteness, and cadence-independent advancement.
- Inputs: sine phase continuity, burst timing/duty, alternating-tone boundaries, smooth-FM integration, repeating-sweep frequency and phase, deterministic reset.
- Analysis: bounded history, Hann coherent-gain scaling, 8× zero padding, known-tone frequency and amplitude, log-axis filtering.
- Presets: schema round-trip, invalid import rejection without state loss, built-in immutability.
- Presentation state: view, camera, panel, and plot-domain changes leave numerical state unchanged.

## Browser acceptance

At 1920×1080 and laptop width:

1. controls begin collapsed and restore as a docked rail;
2. compact README definitions remain at the bottom of the controls;
3. all plot choices toggle and stack without gaps;
4. every non-scene panel hides and restores;
5. the merged scene play/pause control, bottom “reset state,” parameters, all input modes, safe strip ranges, spectrum domains, log toggles, and presets respond;
6. simple scene shows two constant-diameter springs concentric with the shaft, symmetrically anchored to the mass and housing, and smooth axial motion;
7. minimal scene shows a (-x) wall, one centered wall-to-mass spring, no shaft, and no lower (z)-wall;
8. planar-LRA scene shows fixed orange coils, equal-depth moving magnets and shortened translucent flux guide, uniformly gray housing walls, spring suspension, red/blue poles, and tiny light-blue oppositely circulating current particles that remain visible in perspective and top views and can be independently hidden and restored;
9. representation and camera changes preserve oscillator and explicit plot-selection state;
10. no titles, legends, floating controls, clipped controls, nested plot scrolling, or horizontal overflow appear;
11. scene-only and plot-inclusive PNG and short WebM exports complete, with the selected plot order preserved and no material scene-to-plot gap;
12. perspective pointer orbit changes orientation while front/top stay orthographic;
13. current-flow phase changes with signed live current and remains exactly fixed across time-separated paused probes;
14. the force arrow sign follows drive force rather than displacement, including above-resonance intervals where their signs differ;
15. every default camera centers its depiction with side margins, stays below the 80% width ceiling, and leaves the complete mechanism and force glyph visible;
16. a sustained run and repeated domain/input edits do not pause, freeze, or accumulate console errors.
17. all twelve built-in presets load, remain finite, and produce readily visible bounded motion; the catalog contains ten sine, one burst, and one sweep case.
18. the drive-force toggle hides both arrow and label, the marker has consistent screen weight without a head-junction artifact or a dot-like zero-crossing glyph, and the label alone remains fixed through force zero crossings.

## Completion commands

```sh
npm run typecheck
npm test
npm run lint
npm run build
```

## 2026-08-01 result

- Type checking: passed.
- Unit tests: 68/68 passed across eleven files, including direct force-glyph sign and peak-normalization tests, plot-inclusive export-layout tests, and a 14 s deterministic motion run for every built-in preset.
- Lint: passed.
- Production build: passed; Vite reported only its advisory single-chunk size warning for the Three.js bundle.
- Browser acceptance: passed at 1280x720 and 1920x1080 for the collapsed default; simple, minimal, and planar-LRA views; perspective, front, and top cameras; all five input modes; all six independent plot selections; all twelve built-in presets; the dual frequency-domain control; exact-zero and 400 mA current states; merged play/pause, reset state, scene-only PNG/WebM export, and plot-inclusive PNG/WebM export.
- Visual inspection: passed for smooth symmetric shaft-concentric springs; the minimal illustration with only its retained (-x) wall; exposed dual-racetrack-coil LRA; equal-depth coils, magnets, and shortened translucent flux guide; uniform housing walls; red/blue pole faces; attached end spring; a fixed-position open axial drive-force arrow with screen-consistent weight and a clean inset head; seeded light-blue current-flow particles with an independent visibility toggle; dark plot traces and zero lines; and compact consistent controls.
- Edge cases: exact-zero drive remained running; coupled FM carrier/depth edits could not exceed the fixed-step accuracy envelope; an entirely above-Nyquist 150–200 Hz domain remained a truthful empty 150–200 Hz plot with a 128 Hz warning; history expansion and contraction retained the newest compatible samples.
- Maximum-drive soak: a 400 mA production run with all six canvases active remained finite and responsive with no numerical error. Fifteen one-second probes preserved force/current sign while the mechanism, particles, time plots, and spectra updated concurrently. The fixed 1x depiction retained geometric clearance at maximum configured drive.
- Signal/transport probes: a paused same-frame sample gave `F_d/i = 0.1 N/A` exactly; paused simulation time and current-flow phase were identical across a 2.2 s interval; both advanced after run resumed. Hiding the LRA current overlay left its deterministic phase continuous, and switching representation left the selected plot set unchanged.
- Force-glyph probes: positive and negative force peaks reversed the open arrow at one fixed screen location; an above-resonance sample with opposite displacement and force signs confirmed that direction follows `F_d = K_i i`, not displacement. Full-scale force produced a 0.92-scene-unit arrow.
- Revised force-glyph probes: the default-on control hid and restored the complete marker; the label read “drive force”; camera-dependent world radii preserved a 1.5 px screen radius; and a 5.2%-of-peak zero-crossing probe did not render a dot-like arrow remnant.
- Export revision: the “drive force” label moved onto the WebGL surface and remained fixed through a zero-force probe while the degenerate arrow alone disappeared. Scene-only and plot-inclusive PNGs retained the label and one shared arrow rendering. One-second WebM exports completed in both modes. Simple, minimal, and planar-LRA plot-inclusive stills retained complete geometry after the export-only 84% scene crop, with a narrow safety margin before the first plot and no live-layout change.
- Preset catalog: twelve unique configurations validated structurally and dynamically. Ten use sinusoidal drive, one uses a periodic burst, and one uses a repeating logarithmic sweep. Fourteen-second deterministic runs produced 1.5–18 mm peak motion without numerical errors; a live high-Q preset reached 6.57 mm during a 3 s browser probe.
- Framing: all three representations remained centered with side margins in perspective, front, and top views; orthographic widths were held near 70-76% and perspective widths near 60-66%, below the 80% ceiling without clipping.
- Orbit probe: a perspective pointer drag changed the recorded camera position; front and top remained fixed projections.
- Layout: the narrow control layout uses a docked two-column control surface and the selected plots extend the browser's main scroll with no nested plot scroller or horizontal overflow.
- Production console: no application errors; the sole Three.js deprecation warning found during inspection was removed before the final build and recheck.
- Local server: production preview is bound only to `127.0.0.1:5174`.
