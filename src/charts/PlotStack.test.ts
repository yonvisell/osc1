import { describe, expect, it } from 'vitest'
import type { SignalSample } from '../physics/types'
import {
  frequencyDisplayDomain,
  instantaneousKineticPowerW,
  maximumAbsolute,
  recentSamples,
  slowlyAdjustedRange,
  spectrumRefreshRateHz,
} from './PlotStack'

function sample(timeS: number, accelerationMps2 = 0, velocityMps = 0): SignalSample {
  return {
    timeS,
    displacementM: 0,
    velocityMps,
    accelerationMps2,
    currentA: 0,
    driveForceN: 0,
    inertialForceN: 0,
    instantaneousFrequencyHz: 1,
    envelope: 1,
    kineticPowerW: 0,
  }
}

describe('plot signal derivation', () => {
  it('computes signed instantaneous kinetic-storage power p_k = m a v', () => {
    expect(instantaneousKineticPowerW(sample(0, 3, 2), 0.01)).toBeCloseTo(0.06, 12)
    expect(instantaneousKineticPowerW(sample(0, -3, 2), 0.01)).toBeCloseTo(-0.06, 12)
    expect(instantaneousKineticPowerW(sample(0, 3, -2), 0.01)).toBeCloseTo(-0.06, 12)
  })

  it('rejects invalid power inputs without propagating an extreme canvas coordinate', () => {
    expect(instantaneousKineticPowerW(sample(0, 3, 2), 0)).toBeNaN()
    expect(instantaneousKineticPowerW(sample(0, Number.POSITIVE_INFINITY, 2), 0.01)).toBeNaN()
  })

  it('returns only the requested sliding window and bounds an extreme duration', () => {
    const samples = [sample(0), sample(1), sample(2), sample(3)]
    expect(recentSamples(samples, 1.5).map((entry) => entry.timeS)).toEqual([2, 3])
    expect(recentSamples(samples, Number.POSITIVE_INFINITY).map((entry) => entry.timeS)).toEqual([2, 3])
  })

  it('keeps an explicitly requested spectrum domain truthful above Nyquist', () => {
    expect(frequencyDisplayDomain(10, 200, 128, false)).toEqual([10, 128])
    expect(frequencyDisplayDomain(150, 200, 128, false)).toEqual([150, 200])
  })

  it('reduces only the display refresh rate for large FFT windows', () => {
    expect(spectrumRefreshRateHz(4_096)).toBe(4)
    expect(spectrumRefreshRateHz(12_000)).toBe(2)
    expect(spectrumRefreshRateHz(30_720)).toBe(1)
  })

  it('finds finite magnitudes and adjusts an autoscale range asymmetrically', () => {
    expect(maximumAbsolute([Number.NaN, -2, 1])).toBe(2)
    expect(slowlyAdjustedRange(1, [2], 0.1)).toBeCloseTo(1.91, 12)
    expect(slowlyAdjustedRange(2, [0.5], 0.1)).toBeCloseTo(1.832, 12)
  })
})
