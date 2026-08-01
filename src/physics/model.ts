import type {
  AppConfig,
  DerivedMechanical,
  DriveValue,
  MechanicalConfig,
  ModelOutput,
  ModelState,
} from './types'

export interface ExactTransition {
  readonly dtS: number
  readonly phi11: number
  readonly phi12: number
  readonly phi21: number
  readonly phi22: number
  step(state: ModelState, heldDriveForceN: number): ModelState
}

export function deriveMechanical(config: MechanicalConfig): DerivedMechanical {
  const omega0RadS = 2 * Math.PI * config.resonanceHz
  const decayRateRadS = omega0RadS / (2 * config.mechanicalQ)
  return {
    omega0RadS,
    stiffnessNm: config.massKg * omega0RadS ** 2,
    dampingNsM: 2 * config.massKg * decayRateRadS,
    decayRateRadS,
  }
}

function transitionCoefficients(
  omega0RadS: number,
  decayRateRadS: number,
  dtS: number,
): [number, number, number, number] {
  const omegaSquared = omega0RadS ** 2
  const discriminant = omegaSquared - decayRateRadS ** 2
  const criticalTolerance = 1e-12 * Math.max(omegaSquared, decayRateRadS ** 2, Number.MIN_VALUE)
  let expCos: number
  let expSinOverRate: number

  if (discriminant > criticalTolerance) {
    const dampedRate = Math.sqrt(discriminant)
    const decay = Math.exp(-decayRateRadS * dtS)
    expCos = decay * Math.cos(dampedRate * dtS)
    expSinOverRate = (decay * Math.sin(dampedRate * dtS)) / dampedRate
  } else if (discriminant < -criticalTolerance) {
    const realRate = Math.sqrt(-discriminant)
    const slowEigenvalue = -omegaSquared / (decayRateRadS + realRate)
    const fastEigenvalue = -decayRateRadS - realRate
    const slowDecay = Math.exp(slowEigenvalue * dtS)
    const fastDecay = Math.exp(fastEigenvalue * dtS)
    expCos = (slowDecay + fastDecay) / 2
    expSinOverRate = (slowDecay - fastDecay) / (2 * realRate)
  } else {
    const decay = Math.exp(-decayRateRadS * dtS)
    expCos = decay
    expSinOverRate = decay * dtS
  }

  return [
    expCos + decayRateRadS * expSinOverRate,
    expSinOverRate,
    -omegaSquared * expSinOverRate,
    expCos - decayRateRadS * expSinOverRate,
  ]
}

export function createExactTransition(config: MechanicalConfig, dtS: number): ExactTransition {
  if (!(dtS > 0) || !Number.isFinite(dtS)) throw new Error('Simulation step must be finite and positive.')
  if (!(config.massKg > 0) || !(config.resonanceHz > 0) || !(config.mechanicalQ > 0)) {
    throw new Error('Mass, resonance, and Q must be positive.')
  }

  const derived = deriveMechanical(config)
  const [phi11, phi12, phi21, phi22] = transitionCoefficients(
    derived.omega0RadS,
    derived.decayRateRadS,
    dtS,
  )
  const inverseMass = 1 / config.massKg
  const omegaSquared = derived.omega0RadS ** 2

  return {
    dtS,
    phi11,
    phi12,
    phi21,
    phi22,
    step(state, heldDriveForceN) {
      // Exact zero-order-hold response. The force is sampled at the step midpoint,
      // making the approximation second order for the smooth drive waveforms.
      const equilibriumDisplacementM = heldDriveForceN * inverseMass / omegaSquared
      const relativeDisplacementM = state.displacementM - equilibriumDisplacementM
      return {
        displacementM:
          phi11 * relativeDisplacementM +
          phi12 * state.velocityMps +
          equilibriumDisplacementM,
        velocityMps: phi21 * relativeDisplacementM + phi22 * state.velocityMps,
      }
    },
  }
}

export function exactStep(
  state: ModelState,
  heldDriveForceN: number,
  config: MechanicalConfig,
  dtS: number,
): ModelState {
  return createExactTransition(config, dtS).step(state, heldDriveForceN)
}

export function observeState(
  state: ModelState,
  drive: DriveValue,
  config: MechanicalConfig,
): ModelOutput {
  const derived = deriveMechanical(config)
  const inertialForceN =
    drive.driveForceN -
    derived.dampingNsM * state.velocityMps -
    derived.stiffnessNm * state.displacementM
  return {
    ...state,
    ...drive,
    inertialForceN,
    accelerationMps2: inertialForceN / config.massKg,
    kineticPowerW: inertialForceN * state.velocityMps,
  }
}

export function steadyStateDisplacementAmplitude(
  config: MechanicalConfig,
  driveForcePeakN: number,
  frequencyHz: number,
): number {
  const omega = 2 * Math.PI * Math.max(0, frequencyHz)
  const derived = deriveMechanical(config)
  const dynamicStiffness = Math.hypot(
    derived.stiffnessNm - config.massKg * omega ** 2,
    derived.dampingNsM * omega,
  )
  return dynamicStiffness > 0 ? Math.abs(driveForcePeakN) / dynamicStiffness : 0
}

export function maximumDriveFrequencyHz(config: AppConfig['drive']): number {
  if (config.mode === 'alternating') return Math.max(config.frequencyHz, config.alternateFrequencyHz)
  if (config.mode === 'fm') return config.frequencyHz * 2 ** config.fmDepthOctaves
  if (config.mode === 'sweep') return config.fMaxHz
  return config.frequencyHz
}

export function validateConfig(config: AppConfig): string[] {
  const finiteValues = [
    config.mechanical.massKg,
    config.mechanical.resonanceHz,
    config.mechanical.mechanicalQ,
    config.mechanical.motorConstantNA,
    config.drive.currentPeakA,
    config.drive.frequencyHz,
    config.drive.burstOnS,
    config.drive.dutyCycle,
    config.drive.alternateFrequencyHz,
    config.drive.dwellS,
    config.drive.fmDepthOctaves,
    config.drive.fmRateHz,
    config.drive.fMinHz,
    config.drive.fMaxHz,
    config.drive.sweepDurationS,
    config.analysis.sampleRateHz,
    config.analysis.historySeconds,
    config.simulationRateHz,
  ]
  const errors: string[] = []
  if (finiteValues.some((value) => !Number.isFinite(value))) errors.push('All parameters must be finite.')
  if (config.mechanical.massKg <= 0) errors.push('Moving mass must be positive.')
  if (config.mechanical.resonanceHz <= 0) errors.push('Natural frequency must be positive.')
  if (config.mechanical.mechanicalQ <= 0) errors.push('Mechanical Q must be positive.')
  if (config.mechanical.motorConstantNA < 0) errors.push('Motor constant cannot be negative.')
  if (config.drive.currentPeakA < 0) errors.push('Current amplitude cannot be negative.')
  if (config.drive.frequencyHz < 0 || config.drive.alternateFrequencyHz < 0) {
    errors.push('Drive frequencies cannot be negative.')
  }
  if (config.drive.burstOnS <= 0) errors.push('Burst duration must be positive.')
  if (config.drive.dutyCycle <= 0 || config.drive.dutyCycle > 1) {
    errors.push('Duty cycle must be greater than zero and no greater than one.')
  }
  if (config.drive.dwellS <= 0) errors.push('Tone dwell must be positive.')
  if (config.drive.fmDepthOctaves < 0 || config.drive.fmRateHz <= 0) {
    errors.push('FM depth cannot be negative and FM rate must be positive.')
  }
  if (config.drive.fMinHz <= 0 || config.drive.fMaxHz < config.drive.fMinHz) {
    errors.push('Sweep frequencies must be positive and ordered from minimum to maximum.')
  }
  if (config.drive.sweepDurationS <= 0) errors.push('Sweep duration must be positive.')
  if (config.analysis.sampleRateHz <= 0 || config.analysis.historySeconds <= 0) {
    errors.push('Analysis rate and history must be positive.')
  }
  if (config.simulationRateHz <= 0) errors.push('Simulation rate must be positive.')
  if (config.analysis.sampleRateHz > config.simulationRateHz) {
    errors.push('Analysis rate cannot exceed the simulation rate.')
  }
  if (config.simulationRateHz < 20 * maximumDriveFrequencyHz(config.drive)) {
    errors.push('Simulation rate must provide at least 20 steps per highest drive cycle.')
  }
  return errors
}

export function configWarnings(config: AppConfig): string[] {
  const warnings: string[] = []
  const highestDriveHz = maximumDriveFrequencyHz(config.drive)
  if (highestDriveHz >= 0.45 * config.analysis.sampleRateHz) {
    warnings.push('Analysis Nyquist margin is insufficient for the active drive.')
  }
  return warnings
}
