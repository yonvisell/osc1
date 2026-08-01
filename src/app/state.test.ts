import { describe, expect, it } from 'vitest'
import { BASE_CONFIG, PARAMETER_LIMITS } from '../physics/types'
import {
  DEFAULT_PLOT_SETTINGS,
  PLOT_LIMITS,
  historyRequired,
  isPresetConfig,
  normalizePlotSettings,
  type PresetConfig,
} from './state'

function validPreset(): PresetConfig {
  return {
    model: structuredClone(BASE_CONFIG),
    representation: 'simple' as const,
    plots: structuredClone(DEFAULT_PLOT_SETTINGS),
  }
}

describe('application preset validation', () => {
  it('starts with independent force and displacement plots and slow autoscaling', () => {
    expect(isPresetConfig(validPreset())).toBe(true)
    expect(DEFAULT_PLOT_SETTINGS.selected.force).toBe(true)
    expect(DEFAULT_PLOT_SETTINGS.selected.displacement).toBe(true)
    expect(DEFAULT_PLOT_SETTINGS.selected.current).toBe(false)
    expect(DEFAULT_PLOT_SETTINGS.autoScaleY).toBe(true)
    expect(DEFAULT_PLOT_SETTINGS.timeWindowS).toBe(6)
    expect(DEFAULT_PLOT_SETTINGS.currentRangeA).toBe(0.05)
    expect(DEFAULT_PLOT_SETTINGS.forceRangeN).toBe(0.005)
    expect(DEFAULT_PLOT_SETTINGS.displacementRangeMm).toBe(5)
    expect(BASE_CONFIG.drive.currentPeakA).toBe(0.05)
    expect(PARAMETER_LIMITS.currentPeakA).toEqual([0, 0.4])
    expect(PLOT_LIMITS.currentRangeA[1]).toBe(0.4)
  })

  it('accepts the periodic logarithmic sweep configuration', () => {
    const preset = validPreset()
    preset.model.drive.mode = 'sweep'
    preset.model.drive.fMinHz = 0.5
    preset.model.drive.fMaxHz = 4
    preset.model.drive.sweepDurationS = 8
    expect(isPresetConfig(preset)).toBe(true)
  })

  it('accepts the minimal mechanism representation in presets', () => {
    const preset = validPreset()
    preset.representation = 'minimal'
    expect(isPresetConfig(preset)).toBe(true)
  })

  it('preserves optional view settings and accepts legacy presets', () => {
    const legacy = validPreset()
    expect(isPresetConfig(legacy)).toBe(true)

    const hidden = validPreset()
    hidden.showLraCurrent = false
    hidden.showDriveForce = false
    expect(isPresetConfig(hidden)).toBe(true)

    const invalid = validPreset() as unknown as Record<string, unknown>
    invalid.showLraCurrent = 'yes'
    expect(isPresetConfig(invalid)).toBe(false)

    const invalidForce = validPreset() as unknown as Record<string, unknown>
    invalidForce.showDriveForce = 'yes'
    expect(isPresetConfig(invalidForce)).toBe(false)
  })

  it('rejects physical values and plot domains outside the contract', () => {
    const excessiveMass = validPreset()
    excessiveMass.model.mechanical.massKg = 0.251
    expect(isPresetConfig(excessiveMass)).toBe(false)

    const invertedDomain = validPreset()
    invertedDomain.plots.frequencyMinHz = 20
    invertedDomain.plots.frequencyMaxHz = 10
    expect(isPresetConfig(invertedDomain)).toBe(false)

    const nonFiniteRange = validPreset()
    nonFiniteRange.plots.powerRangeW = Number.POSITIVE_INFINITY
    expect(isPresetConfig(nonFiniteRange)).toBe(false)
  })

  it('normalizes non-finite and extreme state before plotting', () => {
    const plots = structuredClone(DEFAULT_PLOT_SETTINGS)
    plots.timeWindowS = Number.NaN
    plots.currentRangeA = Number.POSITIVE_INFINITY
    plots.frequencyMinHz = -1e100
    plots.frequencyMaxHz = 1e100
    const normalized = normalizePlotSettings(plots)

    expect(normalized.timeWindowS).toBe(DEFAULT_PLOT_SETTINGS.timeWindowS)
    expect(normalized.currentRangeA).toBe(DEFAULT_PLOT_SETTINGS.currentRangeA)
    expect(normalized.frequencyMinHz).toBe(0)
    expect(normalized.frequencyMaxHz).toBe(2048)
  })

  it('sizes history to the longer trace or shared analysis window', () => {
    const plots = structuredClone(DEFAULT_PLOT_SETTINGS)
    plots.timeWindowS = 4
    plots.analysisWindowS = 12
    expect(historyRequired(plots)).toBe(12)
  })
})
