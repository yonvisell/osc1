import { describe, expect, it } from 'vitest'
import { advanceDrive, initialDriveState, instantaneousFrequencyAt } from './drive'
import { BASE_CONFIG, type DriveConfig, type DriveState } from './types'

function drive(overrides: Partial<DriveConfig>): DriveConfig {
  return { ...BASE_CONFIG.drive, ...overrides }
}

describe('deterministic current patterns', () => {
  it('generates a continuous sine with the moving-mass force sign convention', () => {
    const step = advanceDrive(initialDriveState(), drive({ mode: 'sine', frequencyHz: 1 }), 2, 0.25)
    expect(step.endpoint.currentA).toBeCloseTo(BASE_CONFIG.drive.currentPeakA, 14)
    expect(step.endpoint.driveForceN).toBeCloseTo(2 * BASE_CONFIG.drive.currentPeakA, 14)
    expect(step.state.phaseRad).toBeCloseTo(Math.PI / 2, 14)
  })

  it('uses a raised-cosine burst edge and the requested on/off duty', () => {
    const config = drive({ mode: 'burst', frequencyHz: 1, burstOnS: 2, dutyCycle: 0.5 })
    const edge = advanceDrive(initialDriveState(), config, 1, 0.05)
    expect(edge.endpoint.envelope).toBeCloseTo(0.5, 12)
    const offState: DriveState = { timeS: 2.49, phaseRad: 0, burstEpochS: 0 }
    const off = advanceDrive(offState, config, 1, 0.01)
    expect(off.endpoint.envelope).toBe(0)
    expect(off.endpoint.currentA).toBe(0)
  })

  it('alternates frequencies while preserving accumulated phase', () => {
    const config = drive({
      mode: 'alternating',
      frequencyHz: 1,
      alternateFrequencyHz: 3,
      dwellS: 1,
    })
    const state: DriveState = { timeS: 0.999, phaseRad: 1.234, burstEpochS: 0 }
    const step = advanceDrive(state, config, 1, 0.002)
    expect(step.midpoint.instantaneousFrequencyHz).toBe(3)
    expect(step.state.phaseRad).not.toBe(0)
    expect(step.state.phaseRad).toBeCloseTo(1.234 + 2 * Math.PI * 3 * 0.002, 12)
  })

  it('uses smooth logarithmic FM with the configured octave depth', () => {
    const config = drive({ mode: 'fm', frequencyHz: 2, fmDepthOctaves: 1, fmRateHz: 0.1 })
    const state: DriveState = { timeS: 2.499, phaseRad: 0.5, burstEpochS: 0 }
    const step = advanceDrive(state, config, 1, 0.002)
    expect(step.midpoint.instantaneousFrequencyHz).toBeCloseTo(4, 10)
    expect(step.midpoint.envelope).toBe(1)
  })

  it('repeats an ascending logarithmic sweep with continuous accumulated phase', () => {
    const config = drive({
      mode: 'sweep',
      fMinHz: 1,
      fMaxHz: 16,
      sweepDurationS: 4,
    })
    expect(instantaneousFrequencyAt(0, config)).toBeCloseTo(1, 14)
    expect(instantaneousFrequencyAt(2, config)).toBeCloseTo(4, 14)
    expect(instantaneousFrequencyAt(3, config)).toBeCloseTo(8, 14)
    expect(instantaneousFrequencyAt(4, config)).toBeCloseTo(1, 14)

    const beforeWrap: DriveState = { timeS: 3.999, phaseRad: 1.234, burstEpochS: 0 }
    const acrossWrap = advanceDrive(beforeWrap, config, 1, 0.002)
    expect(acrossWrap.endpoint.instantaneousFrequencyHz).toBeGreaterThan(1)
    expect(acrossWrap.state.phaseRad).not.toBe(0)
    expect(acrossWrap.state.phaseRad).toBeGreaterThan(1.234)
  })

  it('treats zero frequency as an off state', () => {
    const state: DriveState = { timeS: 1, phaseRad: 1.2, burstEpochS: 0 }
    const step = advanceDrive(state, drive({ mode: 'sine', frequencyHz: 0 }), 1, 0.01)
    expect(step.endpoint.currentA).toBe(0)
    expect(step.endpoint.envelope).toBe(0)
  })
})
