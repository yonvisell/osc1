# Project instructions

## Product

Build a deterministic, compact browser demonstration of a current-driven, one-degree-of-freedom mass–spring–damper. It is a teaching instrument, not a product-identification model and not a photorealistic reconstruction.

Read every file in `docs/` before changing architecture, physics, signals, or presentation.

## Priorities

1. Physical and numerical correctness
2. Clear correspondence among current, force, motion, and plots
3. Compact, high-contrast presentation
4. Deterministic and auditable behavior
5. Maintainability

## Invariants

- Use `docs/PHYSICS_AND_SIGNALS.md` unless a dated decision replaces it.
- Keep simulation, analysis, rendering, persistence, and React state separable.
- The arrow and ordinary force traces use the electromagnetic force applied to the moving mass, `F_d = K_i i`; do not introduce fixture force.
- Signed inertial power uses `p_k = F_i v = m a v`, as documented.
- The simple, minimal, and planar-LRA depictions are views of the same numerical state.
- The planar-LRA view is explicitly schematic and must not claim dimensional fidelity to an Apple part.
- Use fixed-step simulation independent of render cadence.
- Preserve oscillator state and continuous input phase across parameter edits where physically appropriate.
- Show units on every plot axis.
- Do not smooth, normalize, clip, or rescale a signal without a visible setting or documented deterministic rule.
- Keep runtime local-only and deterministic. Do not use unseeded randomness.
- Keep the interface light, grayscale, and compact; the schematic LRA alone may use red/blue magnet poles and orange/yellow coils.
- Keep controls collapsed initially. Every panel except the main Three.js panel must be hideable.
- Do not put explanatory titles inside the mechanism view; retain only the requested force mark and compact camera controls.

## Implementation

- Prefer React, TypeScript, Three.js, Canvas 2D, and small local numerical modules over additional UI or plotting frameworks.
- Store constants in typed configuration.
- Use semantic, keyboard-operable controls and visible focus styles.
- Keep UI text at 11 px or smaller, except browser-native accessibility zoom.
- Keep panel gaps near 5 px and avoid floating drawers.
- Keep the 1920×1080 view useful at laptop width.

## Validation

Before completion run type checking, unit tests, linting, browser interaction checks, and a production build. Add tests for physics, drive timing/phase, FFT scaling, preset serialization, and any scenario-state logic. Visually inspect all mechanism depictions and the collapsed/default layout.
