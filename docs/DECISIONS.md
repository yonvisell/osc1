# Decisions

## D-001 — Fresh product boundary

**Date:** 2026-07-31  
**Decision:** Replace the prior voice-coil demonstrative, scenarios, measured-data path, and presenter chrome with a current-driven pedagogical oscillator and compact analysis workbench.  
**Consequence:** Legacy data, prompts, scenario code, fixture force, labels, titles, and disclosures are removed rather than retained behind the new UI.

## D-002 — Minimal runtime architecture

**Date:** 2026-07-31  
**Decision:** Retain React, TypeScript, Vite, Three.js, Canvas 2D, and Vitest; add no UI or chart framework.  
**Rationale:** Native grid, semantic controls, and small canvas plots implement the required density without a second design system or unnecessary bundle weight.

## D-003 — Force convention

**Date:** 2026-07-31  
**Decision:** Current produces electromagnetic drive \(F_d=K_i i\). The arrow and ordinary force traces show \(F_d\); Oliver-style reactive power alone uses inertial response force \(F_i=m\ddot x\).  
**Rationale:** This keeps current and the applied force it controls visually direct, while matching the locally verified Oliver derivation for the resonance-sensitive power metric. Fixture force is absent.

## D-004 — Stable full-range update

**Date:** 2026-07-31  
**Decision:** Use an exact linear second-order state transition with midpoint-held drive at a fixed 8192 Hz mechanical rate.  
**Rationale:** The requested 0.01–200 Hz resonance and 0.01–30 Q range is too stiff for the legacy low-rate explicit solver.

## D-005 — Commercial depiction boundary

**Date:** 2026-07-31  
**Decision:** The alternate view is a schematic planar linear-resonant-actuator section, visually informed by the common magnet/flat-coil arrangement but not named or dimensioned as a particular Apple part.  
**Rationale:** It provides the requested physical context without implying reverse-engineered geometric fidelity.

## D-006 — Preset persistence

**Date:** 2026-07-31  
**Decision:** Store schema-versioned user presets in local storage and support JSON import/export. Built-in presets are immutable.  
**Consequence:** Runtime remains static and offline; no cached server file or account is required.

## D-007 — Signed inertial power trace

**Date:** 2026-07-31  
**Supersedes:** D-003 only for the power metric; its drive-force convention remains active.  
**Decision:** Plot the instantaneous rate of kinetic-energy transfer to the moving mass,
\(p_k=F_i\dot x=m\ddot x\dot x=d(\tfrac12m\dot x^2)/dt\), as a signed time trace.  
**Rationale:** A positive amplitude-derived scalar suppresses the alternating flow into and out of the mass and is therefore unsuitable for the requested pedagogical construction.

## D-008 — One scrolling work surface

**Date:** 2026-07-31  
**Decision:** The scene and selected plot stack share the browser's main vertical scroll; the plot region does not create a second scrolling viewport. Controls remain a docked rail.

## D-009 — Production localhost delivery

**Date:** 2026-07-31  
**Decision:** Deliver the long-running localhost app from the production build on `127.0.0.1:5174`; reserve port 5175 for development hot reload.  
**Rationale:** Development-only React performance instrumentation failed after sustained high-frequency rendering. The production runtime removes that instrumentation and is the runtime under acceptance test.

## D-010 — Reference-consistent schematic LRA and signal-faithful scene

**Date:** 2026-08-01  
**Decision:** Depict the alternate actuator as a shallow open tray containing fixed face-up racetrack coils and a moving open magnetic yoke with horizontal pole faces. Replace commercial flexures with a visible helical end spring. Render displacement, force, and current directly from the latest numerical state with a fixed linear motion scale; do not low-pass filter or clamp scene motion.  
**Rationale:** The supplied references establish a planar layer stack, while pedagogical correspondence requires the mechanism and plots to show the same phase and amplitude behavior.

## D-011 — Bounded analysis display work

**Date:** 2026-08-01  
**Decision:** Preserve every configured analysis sample and FFT window while reducing only spectrum redraw cadence for large transforms: 4 Hz through 8192 samples, 2 Hz through 16,384 samples, and 1 Hz above that. Keep an entirely above-Nyquist requested domain visible as an empty requested axis.  
**Rationale:** The maximum 30 s × 1024 Hz dual-spectrum case uses two 262,144-point transforms. Bounded deterministic redraws keep the interface responsive without changing the signal, window, FFT scaling, or user-entered domain.

## D-012 — Electrical and mechanical axis polarity

**Date:** 2026-08-01  
**Supersedes:** D-003 only for the algebraic current-to-force sign.  
**Decision:** Define positive current by the schematic dual-coil winding convention and positive displacement by scene (+x), giving (F_d=-K_i i) with (K_i>0). The force trace and open arrow show this same (F_d) without an additional rendering sign change.  
**Rationale:** One explicit convention prevents the plotted force, moving-mass equation, and arrow direction from diverging.

## D-013 — Independent plots and deterministic autoscaling

**Date:** 2026-08-01  
**Decision:** Treat force, displacement, and current as independent selectable strip plots. Representation and camera changes do not alter selections. Autoscaling updates at 0.5 Hz with fixed asymmetric expansion/contraction coefficients and documented floors; manual scale controls remain available.  
**Rationale:** Plot composition is an analysis choice, not a side effect of mechanism depiction. A slow deterministic scale avoids both clipping and visually distracting frame-rate-dependent zoom.

## D-014 — Capturable scene surface

**Date:** 2026-08-01  
**Decision:** Preserve the WebGL drawing buffer for explicit PNG capture and record only the Three.js canvas to WebM at 30 frames/s for a user-selected duration.  
**Consequence:** Exports reproduce the mechanism view without controls or plots; simulation continues during recording.

## D-015 — Final scene axes and drive-force polarity

**Date:** 2026-08-01  
**Supersedes:** D-012.  
**Decision:** Use (x) for axial motion and (z) for upward in the scene. Define positive current to produce positive moving-mass force, (F_d=K_i i), and use that identical signed quantity in the solver, force strip plot, and arrow. Front and perspective cameras preserve (+x) to the visual right.  
**Rationale:** A shared world, plot, and camera convention removes the previous sign and handedness ambiguity.

## D-016 — Current-flow depiction

**Date:** 2026-08-01  
**Decision:** Use deterministic instanced white particles on the two racetrack faces rather than a UV-animated texture. Particle phase integrates signed live current, with opposite loop direction and electron motion opposite conventional current; simulation pause freezes phase.  
**Rationale:** Instancing gives explicit direction reversal without requiring a fragile custom UV parameterization, while seeded phase offsets preserve deterministic behavior.

## D-017 — Restrained scene interaction

**Date:** 2026-08-01  
**Decision:** Place 20 px play/pause glyphs at the scene upper-left and enable bounded pointer orbit only in perspective mode. Keep front and top orthographic.  
**Rationale:** Transport remains available when controls are collapsed, and standard orbit interaction adds inspection value without adding a larger toolbar.

## D-018 — Motion display scale

**Date:** 2026-08-01  
**Decision:** Show displacement with a fixed, unclipped 2× linear visual scale in every representation and state that factor in the control-panel readme.  
**Rationale:** Default motion remains plainly visible while ordinary maximum-drive operation is less likely to carry moving geometry through an anchor wall.

## D-019 — Expanded current range and revised motion depiction

**Date:** 2026-08-01  
**Supersedes:** D-018.  
**Decision:** Use 50 mA peak as the initial current, permit 0–400 mA peak, and show displacement with a fixed unclipped 1× linear visual scale in every representation.  
**Rationale:** The 1× depiction preserves visible default motion while keeping ordinary 400 mA operation within the schematic housing at the default mechanical settings.

## D-020 — Force glyph and deterministic framing

**Date:** 2026-08-01  
**Decision:** Map force sign directly to world (+/-x), scale glyph length by the instantaneous magnitude divided by the configured peak force, orient the open head in the active camera plane, and keep the free vector position fixed above the mechanism. Fit each default camera from documented representation bounds with a 78% horizontal ceiling and explicit margins.  
**Rationale:** Fixed placement and force-only encoding separate the glyph from displacement, make reversals legible in every camera, and prevent representation-specific clipping or arbitrary framing.

## D-021 — Optional LRA current overlay

**Date:** 2026-08-01  
**Decision:** Provide an LRA-only current-flow visibility setting. Hiding the particles suppresses rendering work but continues deterministic phase integration; re-enabling therefore restores the current-consistent phase. New presets retain the setting, while schema-v3 presets without it default to visible.

## D-022 — Screen-consistent drive-force marker

**Date:** 2026-08-01  
**Decision:** Label the marker “drive force,” provide an independent default-on visibility setting, use a 1.5-screen-pixel radius in every camera, inset the two open-head strokes slightly behind the shaft endpoint, and suppress the degenerate glyph near zero. Schema-v3 presets without the new setting default to visible.  
**Rationale:** The force encoding remains quantitative while its stroke weight, head junction, and label remain legible and visually consistent across differently framed representations.

## D-023 — Compact teaching catalog and signal visibility

**Date:** 2026-08-01  
**Supersedes:** D-017 only for the two-button transport arrangement; bounded perspective orbit remains active.  
**Decision:** Supply twelve validated built-in cases: ten sinusoidal, one periodic-burst, and one repeating-sweep configuration. Replace separate scene play/pause controls with one state-dependent button, move “reset state” above the readme, and render the deterministic LRA particles in light blue as an always-legible didactic overlay when enabled.  
**Rationale:** A bounded catalog exposes useful response regimes without inviting unstable combinations, while the revised controls and current overlay improve recognition without adding panels or runtime dependencies.

## D-024 — Unified marker and plot-inclusive exports

**Date:** 2026-08-01
**Supersedes:** D-014 for the available export compositions and D-022 only for zero-crossing label visibility.
**Decision:** Render the “drive force” label as a screen-scaled WebGL sprite on the same capturable surface as the open arrow. Keep the label visible whenever its view toggle is enabled, while suppressing only the degenerate arrow near zero force. Retain scene-only PNG/WebM export and add PNG/WebM composition of the scene plus every currently selected plot. The composite crops only the lower 16% of the scene surface, leaves the live layout unchanged, places a one-pixel separator before each plot, and limits output width to 1920 px.
**Rationale:** One rendered marker source makes browser, PNG, and WebM output agree. Export-only cropping removes unused lower scene margin without changing camera framing or risking regressions in the interactive layout.
