import { advanceDrive, initialDriveState } from './drive'
import {
  configWarnings,
  createExactTransition,
  observeState,
  validateConfig,
  type ExactTransition,
} from './model'
import type {
  AppConfig,
  DriveState,
  ModelOutput,
  ModelState,
  SignalSample,
} from './types'
import { RingBuffer } from '../signals/ringBuffer'

export interface SimulationSnapshot {
  timeS: number
  running: boolean
  output: ModelOutput
  samples: SignalSample[]
  numericalError: string | null
  warnings: string[]
}

function cloneConfig(config: AppConfig): AppConfig {
  return {
    mechanical: { ...config.mechanical },
    drive: { ...config.drive },
    analysis: { ...config.analysis },
    simulationRateHz: config.simulationRateHz,
  }
}

function zeroOutput(): ModelOutput {
  return {
    displacementM: 0,
    velocityMps: 0,
    accelerationMps2: 0,
    currentA: 0,
    driveForceN: 0,
    inertialForceN: 0,
    kineticPowerW: 0,
    instantaneousFrequencyHz: 0,
    envelope: 0,
  }
}

function interpolateOutput(start: ModelOutput, end: ModelOutput, fraction: number): ModelOutput {
  const mix = (a: number, b: number) => a + (b - a) * fraction
  const velocityMps = mix(start.velocityMps, end.velocityMps)
  const inertialForceN = mix(start.inertialForceN, end.inertialForceN)
  return {
    displacementM: mix(start.displacementM, end.displacementM),
    velocityMps,
    accelerationMps2: mix(start.accelerationMps2, end.accelerationMps2),
    currentA: mix(start.currentA, end.currentA),
    driveForceN: mix(start.driveForceN, end.driveForceN),
    inertialForceN,
    kineticPowerW: inertialForceN * velocityMps,
    instantaneousFrequencyHz: mix(
      start.instantaneousFrequencyHz,
      end.instantaneousFrequencyHz,
    ),
    envelope: mix(start.envelope, end.envelope),
  }
}

export class DrivenOscillatorSimulator {
  private configValue: AppConfig
  private state: ModelState = { displacementM: 0, velocityMps: 0 }
  private driveState: DriveState = initialDriveState()
  private output = zeroOutput()
  private accumulatedS = 0
  private nextAnalysisTimeS: number
  private runRequested = true
  private running = true
  private numericalError: string | null = null
  private buffer: RingBuffer<SignalSample>
  private transition: ExactTransition

  constructor(config: AppConfig) {
    this.configValue = cloneConfig(config)
    this.buffer = this.createBuffer()
    this.nextAnalysisTimeS = 1 / this.configValue.analysis.sampleRateHz
    this.transition = createExactTransition(this.configValue.mechanical, 1 / this.configValue.simulationRateHz)
    this.applyValidation()
  }

  get config(): Readonly<AppConfig> {
    return this.configValue
  }

  private createBuffer(): RingBuffer<SignalSample> {
    return new RingBuffer<SignalSample>(
      Math.max(1, Math.ceil(this.configValue.analysis.sampleRateHz * this.configValue.analysis.historySeconds)),
    )
  }

  private applyValidation(): void {
    const errors = validateConfig(this.configValue)
    this.numericalError = errors.length > 0 ? errors.join(' ') : null
    this.running = this.runRequested && !this.numericalError
  }

  setRunning(running: boolean): void {
    this.runRequested = running
    this.applyValidation()
  }

  updateConfig(nextConfig: AppConfig): void {
    const wasRunRequested = this.runRequested
    const oldConfig = this.configValue
    const next = cloneConfig(nextConfig)
    const sampleRateChanged = oldConfig.analysis.sampleRateHz !== next.analysis.sampleRateHz
    const historyCapacityChanged = oldConfig.analysis.historySeconds !== next.analysis.historySeconds
    const rateChanged = oldConfig.simulationRateHz !== next.simulationRateHz
    const enteringBurst = oldConfig.drive.mode !== 'burst' && next.drive.mode === 'burst'

    this.configValue = next
    this.transition = createExactTransition(next.mechanical, 1 / next.simulationRateHz)
    if (sampleRateChanged) {
      this.buffer = this.createBuffer()
      this.nextAnalysisTimeS = this.driveState.timeS + 1 / next.analysis.sampleRateHz
    } else if (historyCapacityChanged) {
      const retained = this.buffer.toArray()
      this.buffer = this.createBuffer()
      retained.slice(-this.buffer.capacity).forEach((sample) => this.buffer.push(sample))
    }
    if (rateChanged) {
      this.accumulatedS = 0
      this.buffer.clear()
      this.nextAnalysisTimeS = this.driveState.timeS + 1 / next.analysis.sampleRateHz
    }
    if (enteringBurst) {
      this.driveState = {
        ...this.driveState,
        phaseRad: 0,
        burstEpochS: this.driveState.timeS,
      }
    }
    this.numericalError = null
    this.runRequested = wasRunRequested
    this.applyValidation()
  }

  reset(): void {
    this.state = { displacementM: 0, velocityMps: 0 }
    this.driveState = initialDriveState()
    this.output = zeroOutput()
    this.accumulatedS = 0
    this.nextAnalysisTimeS = 1 / this.configValue.analysis.sampleRateHz
    this.buffer.clear()
    this.numericalError = null
    this.applyValidation()
  }

  private step(): void {
    if (!this.running) return
    const dtS = 1 / this.configValue.simulationRateHz
    const startTimeS = this.driveState.timeS
    const startOutput = this.output
    const driveStep = advanceDrive(
      this.driveState,
      this.configValue.drive,
      this.configValue.mechanical.motorConstantNA,
      dtS,
    )
    this.state = this.transition.step(this.state, driveStep.midpoint.driveForceN)
    this.driveState = driveStep.state
    this.output = observeState(this.state, driveStep.endpoint, this.configValue.mechanical)

    if (!Object.values(this.output).every(Number.isFinite)) {
      this.numericalError = 'Numerical instability detected. The simulation has been paused.'
      this.running = false
      return
    }

    const sampleIntervalS = 1 / this.configValue.analysis.sampleRateHz
    while (this.nextAnalysisTimeS <= this.driveState.timeS + dtS * 1e-9) {
      const fraction = Math.max(
        0,
        Math.min(1, (this.nextAnalysisTimeS - startTimeS) / dtS),
      )
      this.buffer.push({
        timeS: this.nextAnalysisTimeS,
        ...interpolateOutput(startOutput, this.output, fraction),
      })
      this.nextAnalysisTimeS += sampleIntervalS
    }
  }

  advance(durationS: number): void {
    if (!this.running || !Number.isFinite(durationS)) return
    this.accumulatedS += Math.max(0, Math.min(durationS, 0.12))
    const dtS = 1 / this.configValue.simulationRateHz
    const steps = Math.floor((this.accumulatedS + dtS * 1e-9) / dtS)
    for (let index = 0; index < steps; index += 1) this.step()
    this.accumulatedS -= steps * dtS
    if (Math.abs(this.accumulatedS) < dtS * 1e-9) this.accumulatedS = 0
  }

  snapshot(): SimulationSnapshot {
    return {
      timeS: this.driveState.timeS,
      running: this.running,
      output: { ...this.output },
      samples: this.buffer.toArray(),
      numericalError: this.numericalError,
      warnings: configWarnings(this.configValue),
    }
  }

  outputSnapshot(): ModelOutput {
    return { ...this.output }
  }
}
