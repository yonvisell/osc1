# Product specification

## Purpose

The application, titled “resonant actuator,” is a compact pedagogical workbench for a current-driven, one-degree-of-freedom oscillator. It makes the relation among coil current, net force on the moving mass, displacement, and resonance visible without claiming device-level realism.

## Initial state

- controls collapsed;
- README text at the bottom of the control rail;
- plots visible with independent force and displacement traces selected;
- simple mechanism depiction;
- simulation running;
- continuous 0.75 Hz, 50 mA-peak sinusoidal current;
- drive-force marker visible;
- 10 g moving mass, 2 Hz resonance, mechanical Q of 3;
- 256 Hz analysis sampling.

## Layout

- A docked control rail occupies about 280–300 px when open and 34–42 px when collapsed.
- The Three.js panel is permanent and expands into all recovered space. With the default plot pair, the collapsed 1920×1080 layout fits one viewport; additional selected plots extend the browser's main scroll.
- The plot stack follows the scene in the main browser scroll and has no headings or legends.
- Selected plots stack with hairline separators and no inter-plot gap or nested scrollbar.
- A compact definition list sits at the bottom of the control rail; there is no separate README panel.
- At narrow widths the control rail becomes a full-width row, never a floating drawer.

All panels except the Three.js panel are independently hideable. Panel visibility does not alter the simulation.

## Visual system

Use white and light-gray surfaces, black text, near-black traces, one-pixel borders, 5 px gutters, 5–7 px internal padding, and 9–11 px UI text. Control-panel inputs are 22 px tall; micro view controls are 20 px; range tracks are 1 px inside a larger transparent hit area. Avoid decorative shadows, gradients, decorative animation, title bars, badges, legends, scene labels, and large headings. LRA-only color is limited to red/blue magnet poles, orange/yellow coils, and light-blue current particles.

## Controls

Controls are flat, not accordion-based. Show only controls relevant to the selected input pattern. Provide:

- one context-sensitive play/pause button at the upper-left of the scene, plus deterministic “reset state” immediately above the readme;
- perspective, front, and top camera buttons above presets, followed by a compact mouse rotate/zoom hint;
- twelve built-in teaching presets and user presets;
- user-preset save/delete plus JSON import/export;
- current amplitude and input pattern;
- resonance, Q, moving mass, and motor constant;
- pattern-specific timing or modulation settings;
- simple/minimal/planar-LRA representation selector, a drive-force-marker visibility toggle, and an LRA-only current-flow visibility toggle;
- panel and plot selection;
- a 6 s default strip-plot span, slow deterministic y autoscaling, manual symmetric y ranges, and explicit spectrum domains;
- a two-handle spectrum-frequency-domain control and single maximum controls for magnitude scales;
- linear/log frequency-axis and magnitude-axis choices;
- analysis sample frequency.
- scene-only and scene-plus-selected-plots PNG export, plus corresponding WebM recording with a configurable duration.

Drive-frequency and current-amplitude controls include exact-zero detents followed by logarithmic ranges. Current amplitude extends to 400 mA peak. Resonance and sweep endpoints retain a strictly positive 0.01 Hz floor. An explicit zero-current setting stops the drive. Smooth-FM carrier and depth limits are coupled so every selectable combination remains within the fixed-step accuracy envelope.

The built-in catalog contains ten sinusoidal cases spanning compliance, resonance, Q, mass, stiffness, representation, and above-resonance response, plus one periodic-burst and one repeating-sweep case. Each is numerically bounded and selected so its motion is readily visible at 1× scene scale.

## Input patterns

1. Continuous sinusoid with continuous phase.
2. Periodic sine burst: tone-on duration and duty cycle. At the default 2 s and 50%, 2 s of tone is followed by 2 s off.
3. Alternating tones: two settable frequencies with a settable dwell, using continuous phase through the switch.
4. Smooth FM: sinusoidal frequency modulation around a carrier, with settable deviation and modulation rate; phase is the integral of instantaneous frequency.
5. Repeating logarithmic frequency sweep: settable minimum frequency, maximum frequency, and sweep duration with continuous phase.

## Mechanism views

All mechanism geometry uses (x) as the axial motion coordinate and (z) as upward. The simple view contains a fixed housing, one thin horizontal shaft, two smooth constant-diameter helical springs concentric with the shaft and attached symmetrically to opposite sides of the gray moving mass, and one open-head force arrow positioned above the mass. Motion is mapped linearly at a fixed 1× visual scale, reads the live solver output every animation frame, and is not clipped, normalized, or filtered; the scale is stated in the control-panel readme rather than placed in the scene.

The minimal view removes the shaft and lower (z)-wall, retaining one fixed wall at (-x), one centered wall-to-mass spring, the moving mass, and the open force arrow. It is a geometry-only physics illustration using the same state.

The optional planar-LRA view is an exposed schematic section inspired by compact linear resonant actuators: a shallow open tray with uniformly dark-gray walls, a fixed dark carrier with two face-up orange/yellow racetrack coils, red/blue moving magnets, a shorter 65%-opaque moving flux-guide slab above them, and an end spring attached between the slab and the (-x) housing wall. Coils, magnets, and flux guide share the same transverse depth. Ancillary mounting tabs are omitted. Seventy-two tiny light-blue instanced particles per coil lie flush with the coil faces at deterministic pseudorandom phase positions. They render as a didactic overlay so the paths remain visible in perspective and orthographic views. Their velocity is proportional to signed current, their directions are opposite between coil loops, their electron direction is opposite conventional current, and pause freezes their accumulated phase. An LRA-only toggle suppresses or restores these particles without resetting their phase. It is representative rather than dimensionally faithful. Switching views preserves numerical and plot state.

The drive-force glyph is a thin line with a single open two-stroke arrowhead and a small “drive force” label. Both are rendered on the capturable WebGL surface. The inclined head strokes begin approximately two screen pixels behind the shaft endpoint to avoid an overlapping-cap artifact. Its line radius and label size are held screen-consistent across cameras. It is a position-fixed free vector centered above the active depiction, and its arrowhead lies in the active camera plane. Its direction is exactly the sign of (F_d=K_i i) along screen-right (+x) in the bounded default views; its length is the instantaneous force magnitude divided by the configured peak force, mapped linearly to 0–0.92 scene units. The degenerate arrow hides cleanly near zero force, while the label remains fixed and visible whenever the marker setting is enabled. Neither position nor encoding uses displacement. Plots remain quantitative.

Plot-inclusive exports stack the currently selected plot canvases immediately below an export-only 84%-height crop of the scene. This removes lower scene whitespace without altering the browser layout, camera, simulation, or plot configuration. The same composite surface drives PNG and WebM output.

Perspective mode supports standard pointer orbit and wheel zoom with damping, bounded distance, elevation, and azimuth, and no panning. The azimuth bound keeps (+x) on screen-right. Front and top remain fixed orthographic views. Default camera framing is representation-specific, centered, and bounded to at most 78% of the available width before the additional conservative perspective margin.

## Plots

Selectable traces are independently stackable:

1. applied moving-mass force (N) over time;
2. moving-mass displacement (mm) over time;
3. current (A) over time;
4. signed inertial power \(p_k=m\ddot x\dot x\) (W) over time;
5. acceleration magnitude spectrum (m/s²);
6. displacement magnitude spectrum (mm).

No plot has a title or legend. Axis labels and units remain. Time-domain traces use a sliding history, symmetric y ranges, and a dark zero line. Slow autoscaling evaluates every 2 s, expands with coefficient 0.65, contracts with coefficient 0.12, and retains a signal-specific positive floor; disabling it exposes the configured manual ranges directly. Spectrum views use the shared analysis window and allow independent linear/log x and y axes.
