import { describe, expect, it } from 'vitest'
import {
  computeInstantaneousKineticPower,
  computeOliverReactivePower,
  estimateOliverReactivePower,
  OLIVER_POWER_REFERENCE_W,
} from './reactivePower'

describe('signed instantaneous kinetic-energy power', () => {
  it('equals Fi v = m a v and preserves sign', () => {
    expect(computeInstantaneousKineticPower(0.4, 0.25)).toBeCloseTo(0.1, 14)
    expect(computeInstantaneousKineticPower(-0.4, 0.25)).toBeCloseTo(-0.1, 14)
  })

  it('equals the analytic time derivative of one-half m v squared', () => {
    const massKg = 0.01
    const velocityMps = -0.3
    const accelerationMps2 = 1.7
    const inertialForceN = massKg * accelerationMps2
    const expectedDerivativeW = massKg * velocityMps * accelerationMps2
    expect(computeInstantaneousKineticPower(inertialForceN, velocityMps)).toBeCloseTo(
      expectedDerivativeW,
      14,
    )
  })
})

describe('legacy Oliver amplitude measure', () => {
  it('implements P = Fpeak^2 / (m omega)', () => {
    const power = computeOliverReactivePower(0.01, 0.01, 2)
    expect(power).toBeCloseTo(0.01 ** 2 / (0.01 * 4 * Math.PI), 14)
  })

  it('estimates the measure from the inertial-force window', () => {
    const sampleRateHz = 256
    const windowLength = 1024
    const frequencyHz = 8
    const forcePeakN = 0.004
    const massKg = 0.01
    const input = Array.from({ length: windowLength }, (_, index) =>
      forcePeakN * Math.sin((2 * Math.PI * frequencyHz * index) / sampleRateHz),
    )
    const result = estimateOliverReactivePower(input, sampleRateHz, windowLength, massKg)
    const expectedW = forcePeakN ** 2 / (massKg * 2 * Math.PI * frequencyHz)
    expect(result).not.toBeNull()
    expect(result!.frequencyHz).toBeCloseTo(frequencyHz, 5)
    expect(result!.inertialForcePeakN).toBeCloseTo(forcePeakN, 5)
    expect(result!.powerW).toBeCloseTo(expectedW, 5)
    expect(result!.powerDbRe1uW).toBeCloseTo(10 * Math.log10(expectedW / OLIVER_POWER_REFERENCE_W), 5)
  })

  it('does not invent power during silence or at zero frequency', () => {
    expect(estimateOliverReactivePower(new Array(256).fill(0), 256, 256, 0.01)).toBeNull()
    expect(computeOliverReactivePower(1, 0.01, 0)).toBeNull()
  })
})
