import { validateConfig } from '../physics/model'
import { PARAMETER_LIMITS, type AppConfig, type DriveMode } from '../physics/types'

export type Representation = 'simple' | 'minimal' | 'planar-lra'
export type PlotId =
  | 'force'
  | 'displacement'
  | 'current'
  | 'reactive-power'
  | 'acceleration-spectrum'
  | 'displacement-spectrum'

export interface PlotSettings {
  panelVisible: boolean
  autoScaleY: boolean
  selected: Record<PlotId, boolean>
  timeWindowS: number
  analysisWindowS: number
  currentRangeA: number
  forceRangeN: number
  displacementRangeMm: number
  powerRangeW: number
  frequencyMinHz: number
  frequencyMaxHz: number
  accelerationMin: number
  accelerationMax: number
  displacementSpectrumMinMm: number
  displacementSpectrumMaxMm: number
  spectrumLogX: boolean
  spectrumLogY: boolean
}

export interface PresetConfig {
  model: AppConfig
  representation: Representation
  plots: PlotSettings
  /** Optional only for backward compatibility with schema-v3 presets. */
  showLraCurrent?: boolean
  /** Optional only for backward compatibility with schema-v3 presets. */
  showDriveForce?: boolean
}

export const PLOT_LIMITS = {
  timeWindowS: [0.1, 30],
  analysisWindowS: [0.1, 30],
  currentRangeA: [1e-6, 0.4],
  forceRangeN: [1e-6, 1],
  displacementRangeMm: [1e-3, 10000],
  powerRangeW: [1e-9, 1],
  frequencyHz: [0, 2048],
  accelerationMagnitude: [0, 1e6],
  displacementMagnitudeMm: [0, 1e6],
} as const

export const DEFAULT_PLOT_SETTINGS: PlotSettings = {
  panelVisible: true,
  autoScaleY: true,
  selected: {
    force: true,
    displacement: true,
    current: false,
    'reactive-power': false,
    'acceleration-spectrum': false,
    'displacement-spectrum': false,
  },
  timeWindowS: 6,
  analysisWindowS: 4,
  currentRangeA: 0.05,
  forceRangeN: 0.005,
  displacementRangeMm: 5,
  powerRangeW: 5e-6,
  frequencyMinHz: 0.1,
  frequencyMaxHz: 20,
  accelerationMin: 0,
  accelerationMax: 0.1,
  displacementSpectrumMinMm: 0,
  displacementSpectrumMaxMm: 2.5,
  spectrumLogX: false,
  spectrumLogY: false,
}

const PLOT_IDS: readonly PlotId[] = [
  'force',
  'displacement',
  'current',
  'reactive-power',
  'acceleration-spectrum',
  'displacement-spectrum',
]
const DRIVE_MODES = new Set<DriveMode>(['sine', 'burst', 'alternating', 'fm', 'sweep'])

function finite(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value)
}

function within(value: number, limits: readonly [number, number]) {
  return value >= limits[0] && value <= limits[1]
}

function record(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function clampFinite(
  value: number,
  limits: readonly [number, number],
  fallback: number,
): number {
  if (!Number.isFinite(value)) return fallback
  return Math.max(limits[0], Math.min(limits[1], value))
}

function normalizeDomain(
  min: number,
  max: number,
  limits: readonly [number, number],
  fallback: readonly [number, number],
): [number, number] {
  const boundedMin = clampFinite(min, limits, fallback[0])
  const boundedMax = clampFinite(max, limits, fallback[1])
  return boundedMax > boundedMin ? [boundedMin, boundedMax] : [fallback[0], fallback[1]]
}

/**
 * Clamps externally supplied plot state before it reaches a canvas or history buffer.
 * Domain-row controls additionally preserve the endpoint not being edited.
 */
export function normalizePlotSettings(settings: PlotSettings): PlotSettings {
  const frequency = normalizeDomain(
    settings.frequencyMinHz,
    settings.frequencyMaxHz,
    PLOT_LIMITS.frequencyHz,
    [DEFAULT_PLOT_SETTINGS.frequencyMinHz, DEFAULT_PLOT_SETTINGS.frequencyMaxHz],
  )
  const acceleration = normalizeDomain(
    settings.accelerationMin,
    settings.accelerationMax,
    PLOT_LIMITS.accelerationMagnitude,
    [DEFAULT_PLOT_SETTINGS.accelerationMin, DEFAULT_PLOT_SETTINGS.accelerationMax],
  )
  const displacement = normalizeDomain(
    settings.displacementSpectrumMinMm,
    settings.displacementSpectrumMaxMm,
    PLOT_LIMITS.displacementMagnitudeMm,
    [
      DEFAULT_PLOT_SETTINGS.displacementSpectrumMinMm,
      DEFAULT_PLOT_SETTINGS.displacementSpectrumMaxMm,
    ],
  )

  return {
    ...settings,
    autoScaleY: settings.autoScaleY !== false,
    selected: Object.fromEntries(
      PLOT_IDS.map((id) => [id, settings.selected[id] === true]),
    ) as Record<PlotId, boolean>,
    timeWindowS: clampFinite(
      settings.timeWindowS,
      PLOT_LIMITS.timeWindowS,
      DEFAULT_PLOT_SETTINGS.timeWindowS,
    ),
    analysisWindowS: clampFinite(
      settings.analysisWindowS,
      PLOT_LIMITS.analysisWindowS,
      DEFAULT_PLOT_SETTINGS.analysisWindowS,
    ),
    currentRangeA: clampFinite(
      settings.currentRangeA,
      PLOT_LIMITS.currentRangeA,
      DEFAULT_PLOT_SETTINGS.currentRangeA,
    ),
    forceRangeN: clampFinite(
      settings.forceRangeN,
      PLOT_LIMITS.forceRangeN,
      DEFAULT_PLOT_SETTINGS.forceRangeN,
    ),
    displacementRangeMm: clampFinite(
      settings.displacementRangeMm,
      PLOT_LIMITS.displacementRangeMm,
      DEFAULT_PLOT_SETTINGS.displacementRangeMm,
    ),
    powerRangeW: clampFinite(
      settings.powerRangeW,
      PLOT_LIMITS.powerRangeW,
      DEFAULT_PLOT_SETTINGS.powerRangeW,
    ),
    frequencyMinHz: frequency[0],
    frequencyMaxHz: frequency[1],
    accelerationMin: acceleration[0],
    accelerationMax: acceleration[1],
    displacementSpectrumMinMm: displacement[0],
    displacementSpectrumMaxMm: displacement[1],
  }
}

function isAppConfig(value: unknown): value is AppConfig {
  if (!record(value) || !record(value.mechanical) || !record(value.drive) || !record(value.analysis)) {
    return false
  }
  const mechanical = value.mechanical
  const drive = value.drive
  const analysis = value.analysis
  const structurallyValid = (
    finite(mechanical.massKg) &&
    finite(mechanical.resonanceHz) &&
    finite(mechanical.mechanicalQ) &&
    finite(mechanical.motorConstantNA) &&
    typeof drive.mode === 'string' &&
    DRIVE_MODES.has(drive.mode as DriveMode) &&
    finite(drive.currentPeakA) &&
    finite(drive.frequencyHz) &&
    finite(drive.burstOnS) &&
    finite(drive.dutyCycle) &&
    finite(drive.alternateFrequencyHz) &&
    finite(drive.dwellS) &&
    finite(drive.fmDepthOctaves) &&
    finite(drive.fmRateHz) &&
    finite(drive.fMinHz) &&
    finite(drive.fMaxHz) &&
    finite(drive.sweepDurationS) &&
    finite(analysis.sampleRateHz) &&
    finite(analysis.historySeconds) &&
    finite(value.simulationRateHz)
  )
  if (!structurallyValid) return false
  const config = value as unknown as AppConfig
  return (
    within(config.mechanical.massKg, PARAMETER_LIMITS.massKg) &&
    within(config.mechanical.resonanceHz, PARAMETER_LIMITS.resonanceHz) &&
    within(config.mechanical.mechanicalQ, PARAMETER_LIMITS.mechanicalQ) &&
    within(config.mechanical.motorConstantNA, PARAMETER_LIMITS.motorConstantNA) &&
    within(config.drive.currentPeakA, PARAMETER_LIMITS.currentPeakA) &&
    within(config.drive.frequencyHz, PARAMETER_LIMITS.frequencyHz) &&
    within(config.drive.alternateFrequencyHz, PARAMETER_LIMITS.frequencyHz) &&
    within(config.drive.burstOnS, PARAMETER_LIMITS.burstOnS) &&
    within(config.drive.dutyCycle, PARAMETER_LIMITS.dutyCycle) &&
    within(config.drive.dwellS, PARAMETER_LIMITS.dwellS) &&
    within(config.drive.fmDepthOctaves, PARAMETER_LIMITS.fmDepthOctaves) &&
    within(config.drive.fmRateHz, PARAMETER_LIMITS.fmRateHz) &&
    within(config.drive.fMinHz, PARAMETER_LIMITS.fMinHz) &&
    within(config.drive.fMaxHz, PARAMETER_LIMITS.fMaxHz) &&
    config.drive.fMaxHz > config.drive.fMinHz &&
    within(config.drive.sweepDurationS, PARAMETER_LIMITS.sweepDurationS) &&
    within(config.analysis.sampleRateHz, PARAMETER_LIMITS.analysisSampleRateHz) &&
    within(config.analysis.historySeconds, PARAMETER_LIMITS.historySeconds) &&
    validateConfig(config).length === 0
  )
}

function isPlotSettings(value: unknown): value is PlotSettings {
  if (!record(value) || !record(value.selected)) return false
  const selected = value.selected
  const numericKeys: Array<keyof PlotSettings> = [
    'timeWindowS',
    'analysisWindowS',
    'currentRangeA',
    'forceRangeN',
    'displacementRangeMm',
    'powerRangeW',
    'frequencyMinHz',
    'frequencyMaxHz',
    'accelerationMin',
    'accelerationMax',
    'displacementSpectrumMinMm',
    'displacementSpectrumMaxMm',
  ]
  const structurallyValid = (
    typeof value.panelVisible === 'boolean' &&
    typeof value.autoScaleY === 'boolean' &&
    PLOT_IDS.every((key) => typeof selected[key] === 'boolean') &&
    numericKeys.every((key) => finite(value[key])) &&
    typeof value.spectrumLogX === 'boolean' &&
    typeof value.spectrumLogY === 'boolean'
  )
  if (!structurallyValid) return false
  const settings = value as unknown as PlotSettings
  return (
    within(settings.timeWindowS, PLOT_LIMITS.timeWindowS) &&
    within(settings.analysisWindowS, PLOT_LIMITS.analysisWindowS) &&
    within(settings.currentRangeA, PLOT_LIMITS.currentRangeA) &&
    within(settings.forceRangeN, PLOT_LIMITS.forceRangeN) &&
    within(settings.displacementRangeMm, PLOT_LIMITS.displacementRangeMm) &&
    within(settings.powerRangeW, PLOT_LIMITS.powerRangeW) &&
    within(settings.frequencyMinHz, PLOT_LIMITS.frequencyHz) &&
    within(settings.frequencyMaxHz, PLOT_LIMITS.frequencyHz) &&
    settings.frequencyMaxHz > settings.frequencyMinHz &&
    within(settings.accelerationMin, PLOT_LIMITS.accelerationMagnitude) &&
    within(settings.accelerationMax, PLOT_LIMITS.accelerationMagnitude) &&
    settings.accelerationMax > settings.accelerationMin &&
    within(settings.displacementSpectrumMinMm, PLOT_LIMITS.displacementMagnitudeMm) &&
    within(settings.displacementSpectrumMaxMm, PLOT_LIMITS.displacementMagnitudeMm) &&
    settings.displacementSpectrumMaxMm > settings.displacementSpectrumMinMm &&
    (!settings.spectrumLogX || settings.frequencyMinHz > 0) &&
    (!settings.spectrumLogY || (
      settings.accelerationMin > 0 && settings.displacementSpectrumMinMm > 0
    ))
  )
}

export function isPresetConfig(value: unknown): value is PresetConfig {
  return (
    record(value) &&
    isAppConfig(value.model) &&
    (value.representation === 'simple' || value.representation === 'minimal' || value.representation === 'planar-lra') &&
    (value.showLraCurrent === undefined || typeof value.showLraCurrent === 'boolean') &&
    (value.showDriveForce === undefined || typeof value.showDriveForce === 'boolean') &&
    isPlotSettings(value.plots)
  )
}

export function historyRequired(settings: PlotSettings) {
  const normalized = normalizePlotSettings(settings)
  return Math.min(30, Math.max(normalized.timeWindowS, normalized.analysisWindowS))
}
