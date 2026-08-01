export type DriveMode = 'sine' | 'burst' | 'alternating' | 'fm' | 'sweep'

export interface MechanicalConfig {
  massKg: number
  resonanceHz: number
  mechanicalQ: number
  motorConstantNA: number
}

export interface DriveConfig {
  mode: DriveMode
  currentPeakA: number
  frequencyHz: number
  burstOnS: number
  dutyCycle: number
  alternateFrequencyHz: number
  dwellS: number
  fmDepthOctaves: number
  fmRateHz: number
  fMinHz: number
  fMaxHz: number
  sweepDurationS: number
}

export interface AnalysisConfig {
  sampleRateHz: number
  historySeconds: number
}

export interface AppConfig {
  mechanical: MechanicalConfig
  drive: DriveConfig
  analysis: AnalysisConfig
  simulationRateHz: number
}

export interface DerivedMechanical {
  omega0RadS: number
  stiffnessNm: number
  dampingNsM: number
  decayRateRadS: number
}

export interface ModelState {
  displacementM: number
  velocityMps: number
}

export interface DriveState {
  timeS: number
  phaseRad: number
  burstEpochS: number
}

export interface DriveValue {
  currentA: number
  driveForceN: number
  instantaneousFrequencyHz: number
  envelope: number
}

export interface DriveStep {
  midpoint: DriveValue
  endpoint: DriveValue
  state: DriveState
}

export interface ModelOutput extends ModelState, DriveValue {
  accelerationMps2: number
  inertialForceN: number
  kineticPowerW: number
}

export interface SignalSample extends ModelOutput {
  timeS: number
}

export const BASE_CONFIG: AppConfig = {
  mechanical: {
    massKg: 0.01,
    resonanceHz: 2,
    mechanicalQ: 3,
    motorConstantNA: 0.1,
  },
  drive: {
    mode: 'sine',
    currentPeakA: 0.05,
    frequencyHz: 0.75,
    burstOnS: 2,
    dutyCycle: 0.5,
    alternateFrequencyHz: 2,
    dwellS: 2,
    fmDepthOctaves: 0.5,
    fmRateHz: 0.1,
    fMinHz: 0.5,
    fMaxHz: 4,
    sweepDurationS: 8,
  },
  analysis: {
    sampleRateHz: 256,
    historySeconds: 6,
  },
  simulationRateHz: 8192,
}

export const PARAMETER_LIMITS = {
  massKg: [0.00025, 0.25],
  resonanceHz: [0.01, 200],
  mechanicalQ: [0.01, 30],
  motorConstantNA: [0.01, 2],
  currentPeakA: [0, 0.4],
  frequencyHz: [0, 200],
  burstOnS: [0.05, 20],
  dutyCycle: [0.05, 1],
  dwellS: [0.05, 20],
  fmDepthOctaves: [0, 4],
  fmRateHz: [0.01, 10],
  fMinHz: [0.01, 200],
  fMaxHz: [0.01, 200],
  sweepDurationS: [0.25, 60],
  analysisSampleRateHz: [64, 1024],
  historySeconds: [1, 64],
} as const
