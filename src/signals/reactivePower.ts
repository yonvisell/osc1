import { estimateDominantTone, type ToneSearchOptions } from './spectrum'

export const OLIVER_POWER_REFERENCE_W = 1e-6

export function computeInstantaneousKineticPower(
  inertialForceN: number,
  velocityMps: number,
): number {
  return inertialForceN * velocityMps
}

export interface OliverReactivePowerEstimate {
  frequencyHz: number
  inertialForcePeakN: number
  powerW: number
  powerDbRe1uW: number
  windowDurationS: number
  fftSize: number
}

export function computeOliverReactivePower(
  inertialForcePeakN: number,
  massKg: number,
  frequencyHz: number,
): number | null {
  if (
    !Number.isFinite(inertialForcePeakN) ||
    !Number.isFinite(massKg) ||
    !Number.isFinite(frequencyHz) ||
    inertialForcePeakN < 0 ||
    massKg <= 0 ||
    frequencyHz <= 0
  ) {
    return null
  }
  return inertialForcePeakN ** 2 / (massKg * 2 * Math.PI * frequencyHz)
}

export function estimateOliverReactivePower(
  inertialForceSamplesN: ArrayLike<number>,
  sampleRateHz: number,
  requestedWindowLength: number,
  massKg: number,
  options: ToneSearchOptions = {},
): OliverReactivePowerEstimate | null {
  const tone = estimateDominantTone(
    inertialForceSamplesN,
    sampleRateHz,
    requestedWindowLength,
    options,
  )
  if (!tone) return null
  const powerW = computeOliverReactivePower(tone.peakAmplitude, massKg, tone.frequencyHz)
  if (!(powerW && powerW > 0)) return null
  return {
    frequencyHz: tone.frequencyHz,
    inertialForcePeakN: tone.peakAmplitude,
    powerW,
    powerDbRe1uW: 10 * Math.log10(powerW / OLIVER_POWER_REFERENCE_W),
    windowDurationS: tone.windowDurationS,
    fftSize: tone.fftSize,
  }
}
