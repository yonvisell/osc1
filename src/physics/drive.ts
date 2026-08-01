import type { DriveConfig, DriveState, DriveStep, DriveValue } from './types'

export const BURST_EDGE_FRACTION = 0.05

export function initialDriveState(timeS = 0): DriveState {
  return { timeS, phaseRad: 0, burstEpochS: timeS }
}

function wrapPhase(phaseRad: number): number {
  const wrapped = phaseRad % (2 * Math.PI)
  return wrapped < 0 ? wrapped + 2 * Math.PI : wrapped
}

function alternatingFrequencyAt(timeS: number, config: DriveConfig): number {
  const segment = Math.floor(Math.max(0, timeS) / config.dwellS)
  return segment % 2 === 0 ? config.frequencyHz : config.alternateFrequencyHz
}

function fmFrequencyAt(timeS: number, config: DriveConfig): number {
  const exponent = config.fmDepthOctaves * Math.sin(2 * Math.PI * config.fmRateHz * timeS)
  return config.frequencyHz * 2 ** exponent
}

function sweepFrequencyAt(timeS: number, config: DriveConfig): number {
  if (!(config.fMinHz > 0) || !(config.fMaxHz >= config.fMinHz) || !(config.sweepDurationS > 0)) {
    return 0
  }
  const cycleTimeS = ((timeS % config.sweepDurationS) + config.sweepDurationS) % config.sweepDurationS
  const progress = cycleTimeS / config.sweepDurationS
  return config.fMinHz * (config.fMaxHz / config.fMinHz) ** progress
}

function cumulativeSweepCycles(timeS: number, config: DriveConfig): number {
  const durationS = config.sweepDurationS
  const ratio = config.fMaxHz / config.fMinHz
  const logRatio = Math.log(ratio)
  const completedSweeps = Math.floor(Math.max(0, timeS) / durationS)
  const localTimeS = Math.max(0, timeS) - completedSweeps * durationS
  if (Math.abs(logRatio) < 1e-12) return config.fMinHz * Math.max(0, timeS)
  const scale = (config.fMinHz * durationS) / logRatio
  const cyclesPerSweep = scale * (ratio - 1)
  const localCycles = scale * Math.expm1((logRatio * localTimeS) / durationS)
  return completedSweeps * cyclesPerSweep + localCycles
}

export function instantaneousFrequencyAt(timeS: number, config: DriveConfig): number {
  if (config.mode === 'alternating') return alternatingFrequencyAt(timeS, config)
  if (config.mode === 'fm') return fmFrequencyAt(timeS, config)
  if (config.mode === 'sweep') return sweepFrequencyAt(timeS, config)
  return config.frequencyHz
}

function burstEnvelope(localTimeS: number, onDurationS: number, frequencyHz: number): number {
  if (localTimeS < 0 || localTimeS >= onDurationS || frequencyHz <= 0) return 0
  const quarterPeriodS = 0.25 / frequencyHz
  const edgeDurationS = Math.min(BURST_EDGE_FRACTION * onDurationS, quarterPeriodS)
  if (!(edgeDurationS > 0)) return 1
  if (localTimeS < edgeDurationS) {
    return 0.5 * (1 - Math.cos((Math.PI * localTimeS) / edgeDurationS))
  }
  const remainingS = onDurationS - localTimeS
  if (remainingS < edgeDurationS) {
    return 0.5 * (1 - Math.cos((Math.PI * remainingS) / edgeDurationS))
  }
  return 1
}

function makeValue(
  phaseRad: number,
  frequencyHz: number,
  envelope: number,
  config: DriveConfig,
  motorConstantNA: number,
): DriveValue {
  const activeEnvelope = frequencyHz > 0 ? envelope : 0
  const currentA = activeEnvelope === 0 ? 0 : config.currentPeakA * activeEnvelope * Math.sin(phaseRad)
  return {
    currentA,
    driveForceN: motorConstantNA * currentA,
    instantaneousFrequencyHz: frequencyHz,
    envelope: activeEnvelope,
  }
}

function burstValueAt(
  timeS: number,
  burstEpochS: number,
  config: DriveConfig,
  motorConstantNA: number,
): DriveValue {
  const periodS = config.burstOnS / config.dutyCycle
  const elapsedS = Math.max(0, timeS - burstEpochS)
  const localTimeS = elapsedS % periodS
  const envelope = burstEnvelope(localTimeS, config.burstOnS, config.frequencyHz)
  const phaseRad = 2 * Math.PI * config.frequencyHz * Math.min(localTimeS, config.burstOnS)
  return makeValue(phaseRad, config.frequencyHz, envelope, config, motorConstantNA)
}

export function advanceDrive(
  state: DriveState,
  config: DriveConfig,
  motorConstantNA: number,
  dtS: number,
): DriveStep {
  if (!(dtS > 0) || !Number.isFinite(dtS)) throw new Error('Drive step must be finite and positive.')
  const midpointTimeS = state.timeS + dtS / 2
  const endpointTimeS = state.timeS + dtS

  if (config.mode === 'burst') {
    const midpoint = burstValueAt(midpointTimeS, state.burstEpochS, config, motorConstantNA)
    const endpoint = burstValueAt(endpointTimeS, state.burstEpochS, config, motorConstantNA)
    const periodS = config.burstOnS / config.dutyCycle
    const localTimeS = Math.max(0, endpointTimeS - state.burstEpochS) % periodS
    return {
      midpoint,
      endpoint,
      state: {
        timeS: endpointTimeS,
        phaseRad: wrapPhase(2 * Math.PI * config.frequencyHz * Math.min(localTimeS, config.burstOnS)),
        burstEpochS: state.burstEpochS,
      },
    }
  }

  if (config.mode === 'sweep') {
    const midpointFrequencyHz = instantaneousFrequencyAt(midpointTimeS, config)
    const endpointFrequencyHz = instantaneousFrequencyAt(endpointTimeS, config)
    const initialCycles = cumulativeSweepCycles(state.timeS, config)
    const midpointPhaseRad =
      state.phaseRad + 2 * Math.PI * (cumulativeSweepCycles(midpointTimeS, config) - initialCycles)
    const endpointPhaseRad =
      state.phaseRad + 2 * Math.PI * (cumulativeSweepCycles(endpointTimeS, config) - initialCycles)
    return {
      midpoint: makeValue(midpointPhaseRad, midpointFrequencyHz, 1, config, motorConstantNA),
      endpoint: makeValue(endpointPhaseRad, endpointFrequencyHz, 1, config, motorConstantNA),
      state: {
        timeS: endpointTimeS,
        phaseRad: wrapPhase(endpointPhaseRad),
        burstEpochS: state.burstEpochS,
      },
    }
  }

  const midpointFrequencyHz = instantaneousFrequencyAt(midpointTimeS, config)
  const endpointFrequencyHz = instantaneousFrequencyAt(endpointTimeS, config)
  const midpointPhaseRad = state.phaseRad + Math.PI * midpointFrequencyHz * dtS
  const endpointPhaseRad = state.phaseRad + 2 * Math.PI * midpointFrequencyHz * dtS
  return {
    midpoint: makeValue(midpointPhaseRad, midpointFrequencyHz, 1, config, motorConstantNA),
    endpoint: makeValue(endpointPhaseRad, endpointFrequencyHz, 1, config, motorConstantNA),
    state: {
      timeS: endpointTimeS,
      phaseRad: wrapPhase(endpointPhaseRad),
      burstEpochS: state.burstEpochS,
    },
  }
}
