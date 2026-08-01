import { describe, expect, it } from 'vitest'
import { DrivenOscillatorSimulator } from '../physics/simulator'
import { isPresetConfig } from './state'
import { BUILT_IN_PRESETS } from './builtInPresets'

describe('built-in teaching presets', () => {
  it('provides twelve unique, valid cases using sine, burst, and sweep drives', () => {
    expect(BUILT_IN_PRESETS).toHaveLength(12)
    expect(new Set(BUILT_IN_PRESETS.map((preset) => preset.id)).size).toBe(12)
    expect(new Set(BUILT_IN_PRESETS.map((preset) => preset.name)).size).toBe(12)
    expect(BUILT_IN_PRESETS.every((preset) => isPresetConfig(preset.config))).toBe(true)

    const modes = BUILT_IN_PRESETS.map((preset) => preset.config.model.drive.mode)
    expect(modes.filter((mode) => mode === 'sine')).toHaveLength(10)
    expect(modes.filter((mode) => mode === 'burst')).toHaveLength(1)
    expect(modes.filter((mode) => mode === 'sweep')).toHaveLength(1)
  })

  it.each(BUILT_IN_PRESETS.map((preset) => [preset.name, preset.config] as const))(
    '%s produces readily visible bounded motion',
    (_name, config) => {
      const simulator = new DrivenOscillatorSimulator(config.model)
      let maximumDisplacementM = 0
      for (let frame = 0; frame < 14 * 60; frame += 1) {
        simulator.advance(1 / 60)
        maximumDisplacementM = Math.max(
          maximumDisplacementM,
          Math.abs(simulator.outputSnapshot().displacementM),
        )
      }

      expect(simulator.snapshot().numericalError).toBeNull()
      expect(maximumDisplacementM * 1000).toBeGreaterThan(1.5)
      expect(maximumDisplacementM * 1000).toBeLessThan(18)
    },
  )
})
