import type { PresetDefinition } from '../controls/presetStore'
import { BASE_CONFIG, type AppConfig } from '../physics/types'
import {
  DEFAULT_PLOT_SETTINGS,
  type PlotId,
  type PlotSettings,
  type PresetConfig,
  type Representation,
} from './state'

export function cloneModel(config: AppConfig): AppConfig {
  return {
    mechanical: { ...config.mechanical },
    drive: { ...config.drive },
    analysis: { ...config.analysis },
    simulationRateHz: config.simulationRateHz,
  }
}

export function clonePlots(settings: PlotSettings): PlotSettings {
  return { ...settings, selected: { ...settings.selected } }
}

interface PresetOptions {
  representation?: Representation
  mechanical?: Partial<AppConfig['mechanical']>
  drive?: Partial<AppConfig['drive']>
  plots?: Partial<Record<PlotId, boolean>>
  showLraCurrent?: boolean
  showDriveForce?: boolean
}

function makeConfig(options: PresetOptions = {}): PresetConfig {
  const model = cloneModel(BASE_CONFIG)
  model.mechanical = { ...model.mechanical, ...options.mechanical }
  model.drive = { ...model.drive, ...options.drive }
  const plots = clonePlots(DEFAULT_PLOT_SETTINGS)
  if (options.plots) plots.selected = { ...plots.selected, ...options.plots }
  return {
    model,
    plots,
    representation: options.representation ?? 'simple',
    showLraCurrent: options.showLraCurrent ?? true,
    showDriveForce: options.showDriveForce ?? true,
  }
}

function preset(
  id: string,
  name: string,
  options?: PresetOptions,
): PresetDefinition<PresetConfig> {
  return { id: `builtin.${id}`, name, config: makeConfig(options) }
}

/**
 * Bounded teaching cases with roughly 3–8 mm steady or transient motion.
 * Ten use a sinusoidal drive; the last two demonstrate burst and sweep input.
 */
export const BUILT_IN_PRESETS: readonly PresetDefinition<PresetConfig>[] = [
  preset('baseline', 'Baseline · 0.75 Hz'),
  preset('compliance', 'Compliance · 0.5 Hz', {
    mechanical: { resonanceHz: 1.2, mechanicalQ: 2.5 },
    drive: { currentPeakA: 0.035, frequencyHz: 0.5 },
  }),
  preset('near-resonance', 'Near resonance · 1.8 Hz', {
    drive: { currentPeakA: 0.035, frequencyHz: 1.8 },
  }),
  preset('resonance', 'Resonance · Q 3', {
    drive: { currentPeakA: 0.03, frequencyHz: 2 },
  }),
  preset('high-q', 'High-Q resonance · Q 10', {
    mechanical: { mechanicalQ: 10 },
    drive: { currentPeakA: 0.012, frequencyHz: 2 },
  }),
  preset('low-q', 'Low-Q resonance · Q 0.7', {
    mechanical: { mechanicalQ: 0.7 },
    drive: { currentPeakA: 0.08, frequencyHz: 2 },
  }),
  preset('above-resonance', 'Above resonance · 3 Hz', {
    drive: { currentPeakA: 0.08, frequencyHz: 3 },
  }),
  preset('light-mass', 'Light mass · 2 g', {
    mechanical: { massKg: 0.002, resonanceHz: 3 },
    drive: { currentPeakA: 0.02, frequencyHz: 2.4 },
  }),
  preset('stiff', 'Stiff actuator · 6 Hz', {
    mechanical: { resonanceHz: 6, mechanicalQ: 4 },
    drive: { currentPeakA: 0.2, frequencyHz: 4.5 },
  }),
  preset('minimal', 'Minimal · resonance', {
    representation: 'minimal',
    mechanical: { resonanceHz: 1.5, mechanicalQ: 2.2 },
    drive: { currentPeakA: 0.025, frequencyHz: 1.5 },
  }),
  preset('lra-burst', 'Planar LRA · burst', {
    representation: 'planar-lra',
    mechanical: { resonanceHz: 2.5, mechanicalQ: 4 },
    drive: {
      mode: 'burst',
      currentPeakA: 0.035,
      frequencyHz: 2.5,
      burstOnS: 1,
      dutyCycle: 0.5,
    },
    plots: { force: false, current: true },
  }),
  preset('lra-sweep', 'Planar LRA · sweep', {
    representation: 'planar-lra',
    mechanical: { resonanceHz: 2, mechanicalQ: 4 },
    drive: {
      mode: 'sweep',
      currentPeakA: 0.06,
      fMinHz: 0.5,
      fMaxHz: 4,
      sweepDurationS: 12,
    },
    plots: { force: false, current: true },
  }),
]
