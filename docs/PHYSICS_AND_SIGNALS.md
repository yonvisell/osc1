# Physics and signal specification

All internal calculations use SI units.

## Mechanical model

The moving mass obeys

\[
m\ddot x+c\dot x+kx=F_d(t),
\qquad F_d(t)=K_i i(t),
\]

where \(x\) is displacement relative to the fixed housing, \(m\) is moving mass, \(c\) is viscous damping, \(k\) is suspension stiffness, \(K_i\) is the motor force constant, and \(i\) is commanded current.

The UI exposes \(m\), resonance \(f_0\), and mechanical quality factor \(Q\), then derives

\[
\omega_0=2\pi f_0,\qquad k=m\omega_0^2,\qquad c=\frac{m\omega_0}{Q}.
\]

The scene and mechanism use a right-handed convention with (x) along motion and (z) upward. Positive current drives the moving mass along (+x), and (K_i>0) is the motor-factor magnitude. The force traces and open force arrow use the signed electromagnetic force applied to the moving mass,

\[
F_d=K_i i.
\]

The inertial response force is retained internally for acceleration and signed kinetic-energy power,

\[
F_i=m\ddot x=F_d-c\dot x-kx.
\]

No fixture-force quantity is defined or displayed. Spring and damping forces are not exposed as competing UI signals.

## Defaults and ranges

| Quantity | Default | Range |
|---|---:|---:|
| Moving mass | 10 g | 0.25–250 g |
| Resonance | 2 Hz | 0.01–200 Hz |
| Mechanical Q | 3 | 0.01–30 |
| Motor constant | 0.1 N/A | 0.01–2 N/A |
| Current amplitude | 50 mA peak | 0–400 mA peak, with an exact-zero detent before the logarithmic range |
| Drive frequency | 0.75 Hz | 0–200 Hz, with an exact-zero detent before the logarithmic range |
| Analysis sample rate | 256 Hz | 64–1024 Hz |
| Time history | 6 s | 0.1–30 s |
| Shared analysis window | 4 s | 0.1–30 s |

These are demonstration parameters, not specifications of a commercial actuator.

## Drive generation

All active patterns use \(i(t)=I_p e(t)\sin\phi(t)\), where \(I_p\) is peak current, \(e(t)\) is a deterministic envelope in \([0,1]\), and phase advances from instantaneous frequency:

\[
\phi_{n+1}=\phi_n+2\pi f_n\Delta t.
\]

Ordinary parameter edits and non-burst pattern changes preserve accumulated phase. Entering burst mode starts a new burst epoch at zero phase. Burst edges use a short deterministic raised-cosine envelope to avoid current steps. Alternating-tone mode changes frequency at deterministic dwell boundaries. Smooth FM uses

\[
f(t)=f_c\,2^{d\sin(2\pi f_m t)}.
\]

Here \(d\) is modulation depth in octaves. The phase is the integral of this strictly positive instantaneous frequency.

The UI couples FM carrier and depth so \(f_c2^d\le f_s/20\), where \(f_s\) is the fixed mechanical update rate. This prevents a selectable control combination from invalidating or silently pausing the run.

A repeating frequency sweep traverses logarithmically from \(f_{\min}\) to \(f_{\max}\) over a set duration, then repeats. Phase remains the integral of instantaneous frequency and is continuous at each sweep boundary.

## Numerical update

Use a fixed 8192 Hz mechanical step independent of render cadence and analysis sampling. Advance the linear state using the exact homogeneous second-order solution with midpoint zero-order-held drive force. Treat underdamped, critical, and overdamped cases separately and evaluate overdamped exponentials without `cosh` overflow. Preserve state when parameters change; reset clears state, phase, time, and buffers.

Analysis samples are taken from the fixed-step state at a configurable rate. Changing sample rate clears only analysis history so one buffer never mixes sample intervals. Changing history capacity retains the most recent compatible samples. History is bounded.

The mechanism renderer reads the latest fixed-step output on every animation frame; plot/history snapshots remain decoupled at a lower React publication rate. This avoids render-rate filtering or 20 Hz scene stepping while keeping plot work bounded.

## Inertial reactive power

The displayed signed power is the instantaneous rate of energy transfer to the moving mass,

\[
p_k(t)=F_i(t)\dot x(t)=m\ddot x(t)\dot x(t)
=\frac{d}{dt}\left(\frac{1}{2}m\dot x^2\right).
\]

Positive values increase kinetic energy and negative values return kinetic energy. This trace is not dissipated average power and is not replaced by a positive peak- or RMS-derived summary.

## Magnitude spectra

Acceleration and displacement spectra use the most recent configurable window:

1. remove the sample mean;
2. apply a Hann window;
3. choose \(N_{\mathrm{FFT}}=2^{\lceil\log_2(8N)\rceil}\), which is at least 8× zero padding;
4. compute the one-sided peak-amplitude spectrum;
5. divide by the Hann coherent gain and double non-DC/non-Nyquist bins.

Zero padding interpolates the displayed spectrum and does not increase physical resolution. Acceleration magnitude is in m/s² and displacement magnitude is converted to mm for display. Log axes omit nonpositive coordinates. A frequency domain that overlaps Nyquist is clipped at Nyquist; a domain entirely above Nyquist remains visible as the requested empty domain rather than silently changing scale. Controls show a compact warning in either case.

Spectrum traces are recomputed at a deterministic display rate of 4 Hz for windows up to 8192 samples, 2 Hz through 16,384 samples, and 1 Hz above that. This changes only redraw cadence; it does not filter, resample, or alter the configured analysis window.
