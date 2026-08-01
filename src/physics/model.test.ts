import { describe, expect, it } from 'vitest'
import {
  createExactTransition,
  deriveMechanical,
  observeState,
  steadyStateDisplacementAmplitude,
  validateConfig,
} from './model'
import { DrivenOscillatorSimulator } from './simulator'
import { BASE_CONFIG, type MechanicalConfig, type ModelState } from './types'

describe('exact current-driven oscillator', () => {
  it('derives stiffness and damping from mass, f0, and Q', () => {
    const derived = deriveMechanical(BASE_CONFIG.mechanical)
    expect(derived.stiffnessNm).toBeCloseTo(0.01 * (4 * Math.PI) ** 2, 12)
    expect(derived.dampingNsM).toBeCloseTo((0.01 * 4 * Math.PI) / 3, 12)
  })

  it('matches the analytic underdamped free response', () => {
    const mechanical = BASE_CONFIG.mechanical
    const state: ModelState = { displacementM: 0.003, velocityMps: -0.007 }
    const timeS = 0.37
    const next = createExactTransition(mechanical, timeS).step(state, 0)
    const { omega0RadS, decayRateRadS } = deriveMechanical(mechanical)
    const dampedRate = Math.sqrt(omega0RadS ** 2 - decayRateRadS ** 2)
    const expectedX =
      Math.exp(-decayRateRadS * timeS) *
      (state.displacementM * Math.cos(dampedRate * timeS) +
        ((state.velocityMps + decayRateRadS * state.displacementM) / dampedRate) *
          Math.sin(dampedRate * timeS))
    expect(next.displacementM).toBeCloseTo(expectedX, 14)
  })

  it('remains finite at every requested range corner', () => {
    const masses = [0.00025, 0.25]
    const frequencies = [0.01, 200]
    const qualityFactors = [0.01, 0.5, 30]
    for (const massKg of masses) {
      for (const resonanceHz of frequencies) {
        for (const mechanicalQ of qualityFactors) {
          const mechanical: MechanicalConfig = {
            massKg,
            resonanceHz,
            mechanicalQ,
            motorConstantNA: 1,
          }
          const transition = createExactTransition(mechanical, 1 / 8192)
          let state: ModelState = { displacementM: 0.001, velocityMps: -0.01 }
          for (let index = 0; index < 1000; index += 1) state = transition.step(state, 0.001)
          expect(Object.values(state).every(Number.isFinite)).toBe(true)
        }
      }
    }
  })

  it('keeps the explicit force balance Fdrive - cv - kx = ma', () => {
    const state: ModelState = { displacementM: 0.002, velocityMps: -0.03 }
    const drive = {
      currentA: 0.001,
      driveForceN: 0.001,
      instantaneousFrequencyHz: 1,
      envelope: 1,
    }
    const output = observeState(state, drive, BASE_CONFIG.mechanical)
    const derived = deriveMechanical(BASE_CONFIG.mechanical)
    expect(output.inertialForceN).toBeCloseTo(
      drive.driveForceN - derived.dampingNsM * state.velocityMps - derived.stiffnessNm * state.displacementM,
      14,
    )
    expect(output.inertialForceN).toBeCloseTo(BASE_CONFIG.mechanical.massKg * output.accelerationMps2, 14)
    expect(output.kineticPowerW).toBeCloseTo(output.inertialForceN * state.velocityMps, 14)
  })

  it('gives the expected default steady-state displacement', () => {
    const amplitude = steadyStateDisplacementAmplitude(BASE_CONFIG.mechanical, 0.001, 1)
    expect(amplitude).toBeCloseTo(0.000824, 6)
  })

  it('is independent of wall-clock chunking', () => {
    const oneChunk = new DrivenOscillatorSimulator(BASE_CONFIG)
    const manyChunks = new DrivenOscillatorSimulator(BASE_CONFIG)
    oneChunk.advance(0.1)
    for (let index = 0; index < 10; index += 1) manyChunks.advance(0.01)
    const first = oneChunk.snapshot().output
    const second = manyChunks.snapshot().output
    expect(second.displacementM).toBeCloseTo(first.displacementM, 15)
    expect(second.velocityMps).toBeCloseTo(first.velocityMps, 15)
    expect(second.currentA).toBeCloseTo(first.currentA, 15)
  })

  it('exposes the current render output without serializing signal history', () => {
    const simulator = new DrivenOscillatorSimulator(BASE_CONFIG)
    simulator.advance(0.05)
    const live = simulator.outputSnapshot()
    expect(live).toEqual(simulator.snapshot().output)
    live.displacementM = 123
    expect(simulator.outputSnapshot().displacementM).not.toBe(123)
  })

  it('resets to an identical deterministic sequence at 256 analysis samples/s', () => {
    const simulator = new DrivenOscillatorSimulator(BASE_CONFIG)
    simulator.advance(0.1)
    const first = simulator.snapshot().samples
    expect(first).toHaveLength(25)
    simulator.reset()
    simulator.advance(0.1)
    expect(simulator.snapshot().samples).toEqual(first)
  })

  it('preserves mechanical state when configuration changes', () => {
    const simulator = new DrivenOscillatorSimulator(BASE_CONFIG)
    simulator.advance(0.1)
    const before = simulator.snapshot().output.displacementM
    simulator.updateConfig({
      ...BASE_CONFIG,
      mechanical: { ...BASE_CONFIG.mechanical, mechanicalQ: 5 },
    })
    expect(simulator.snapshot().output.displacementM).toBe(before)
  })

  it('samples an arbitrary valid analysis rate without pausing or time jitter', () => {
    const config = {
      ...BASE_CONFIG,
      analysis: { ...BASE_CONFIG.analysis, sampleRateHz: 300 },
    }
    expect(validateConfig(config)).toEqual([])
    const simulator = new DrivenOscillatorSimulator(config)
    simulator.advance(0.101)
    const snapshot = simulator.snapshot()
    expect(snapshot.running).toBe(true)
    expect(snapshot.samples).toHaveLength(30)
    for (let index = 1; index < snapshot.samples.length; index += 1) {
      expect(snapshot.samples[index].timeS - snapshot.samples[index - 1].timeS).toBeCloseTo(1 / 300, 14)
    }
  })

  it('retains recent samples when only the history capacity changes', () => {
    const simulator = new DrivenOscillatorSimulator({
      ...BASE_CONFIG,
      analysis: { ...BASE_CONFIG.analysis, historySeconds: 1 },
    })
    simulator.advance(0.5)
    const before = simulator.snapshot().samples
    simulator.updateConfig({
      ...BASE_CONFIG,
      analysis: { ...BASE_CONFIG.analysis, historySeconds: 2 },
    })
    expect(simulator.snapshot().samples).toEqual(before)
    simulator.updateConfig({
      ...BASE_CONFIG,
      analysis: { ...BASE_CONFIG.analysis, historySeconds: 0.25 },
    })
    expect(simulator.snapshot().samples).toEqual(before.slice(-64))
    simulator.updateConfig({
      ...BASE_CONFIG,
      analysis: { ...BASE_CONFIG.analysis, historySeconds: 1 },
    })
    expect(simulator.snapshot().samples).toEqual(before.slice(-64))
  })

  it('runs continuously through sustained valid parameter and analysis edits', () => {
    const simulator = new DrivenOscillatorSimulator(BASE_CONFIG)
    const configurations = [
      {
        ...BASE_CONFIG,
        mechanical: {
          ...BASE_CONFIG.mechanical,
          massKg: 0.00025,
          resonanceHz: 200,
          mechanicalQ: 0.01,
        },
        drive: {
          ...BASE_CONFIG.drive,
          mode: 'sweep' as const,
          fMinHz: 0.5,
          fMaxHz: 200,
          sweepDurationS: 1,
        },
      },
      {
        ...BASE_CONFIG,
        mechanical: {
          ...BASE_CONFIG.mechanical,
          massKg: 0.25,
          resonanceHz: 0.01,
          mechanicalQ: 30,
        },
        analysis: { sampleRateHz: 300, historySeconds: 3.5 },
      },
      {
        ...BASE_CONFIG,
        drive: {
          ...BASE_CONFIG.drive,
          mode: 'fm' as const,
          frequencyHz: 2,
          fmDepthOctaves: 2,
          fmRateHz: 0.2,
        },
        analysis: { sampleRateHz: 512, historySeconds: 2 },
      },
    ]

    for (const config of configurations) {
      simulator.updateConfig(config)
      for (let index = 0; index < 50; index += 1) simulator.advance(0.01)
      const snapshot = simulator.snapshot()
      expect(snapshot.running).toBe(true)
      expect(snapshot.numericalError).toBeNull()
      expect(Object.values(snapshot.output).every(Number.isFinite)).toBe(true)
    }
    expect(simulator.snapshot().timeS).toBeGreaterThan(1.49)
  })

  it('automatically resumes a requested run after an invalid edit is corrected', () => {
    const simulator = new DrivenOscillatorSimulator(BASE_CONFIG)
    simulator.advance(0.05)
    const timeBeforeInvalidEdit = simulator.snapshot().timeS
    simulator.updateConfig({
      ...BASE_CONFIG,
      drive: { ...BASE_CONFIG.drive, mode: 'sweep', fMinHz: 4, fMaxHz: 1 },
    })
    expect(simulator.snapshot().running).toBe(false)
    simulator.advance(0.05)
    expect(simulator.snapshot().timeS).toBe(timeBeforeInvalidEdit)

    simulator.updateConfig({
      ...BASE_CONFIG,
      drive: { ...BASE_CONFIG.drive, mode: 'sweep', fMinHz: 1, fMaxHz: 4 },
    })
    expect(simulator.snapshot().running).toBe(true)
    simulator.advance(0.05)
    expect(simulator.snapshot().timeS).toBeGreaterThan(timeBeforeInvalidEdit)
  })
})
