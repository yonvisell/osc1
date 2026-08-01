import { useMemo, useRef } from 'react'
import type { PlotSettings } from '../app/state'
import type { SignalSample } from '../physics/types'
import { computeMagnitudeSpectrum } from '../signals/spectrum'
import { CanvasPlot, type AxisScale } from './CanvasPlot'

interface PlotStackProps {
  samples: readonly SignalSample[]
  sampleRateHz: number
  massKg: number
  settings: PlotSettings
}

function positiveFinite(value: number, fallback: number): number {
  return Number.isFinite(value) && value > 0 ? value : fallback
}

function validDomain(min: number, max: number, fallback: readonly [number, number]): [number, number] {
  return Number.isFinite(min) && Number.isFinite(max) && max > min ? [min, max] : [...fallback]
}

export function recentSamples(samples: readonly SignalSample[], durationS: number) {
  if (samples.length === 0) return []
  const safeDurationS = Math.min(300, positiveFinite(durationS, 1))
  const startTime = samples[samples.length - 1].timeS - safeDurationS
  let start = 0
  while (start < samples.length && samples[start].timeS < startTime) start += 1
  return samples.slice(start)
}

export function instantaneousKineticPowerW(
  sample: Pick<SignalSample, 'accelerationMps2' | 'velocityMps'>,
  massKg: number,
): number {
  if (
    !(massKg > 0) ||
    !Number.isFinite(massKg) ||
    !Number.isFinite(sample.accelerationMps2) ||
    !Number.isFinite(sample.velocityMps)
  ) {
    return Number.NaN
  }
  return massKg * sample.accelerationMps2 * sample.velocityMps
}

export function spectrumRefreshRateHz(windowLength: number): number {
  if (windowLength > 16_384) return 1
  if (windowLength > 8_192) return 2
  return 4
}

export function frequencyDisplayDomain(
  requestedMinHz: number,
  requestedMaxHz: number,
  nyquistHz: number,
  logarithmic: boolean,
): [number, number] {
  const minimum = logarithmic ? Math.max(0.0001, requestedMinHz) : Math.max(0, requestedMinHz)
  const requested = validDomain(
    minimum,
    requestedMaxHz,
    [logarithmic ? 0.0001 : 0, Math.max(1, nyquistHz)],
  )
  const clippedMaximum = Math.min(nyquistHz, requested[1])
  return clippedMaximum > requested[0] ? [requested[0], clippedMaximum] : requested
}

export function maximumAbsolute(values: ArrayLike<number>): number {
  let maximum = 0
  for (let index = 0; index < values.length; index += 1) {
    const magnitude = Math.abs(values[index])
    if (Number.isFinite(magnitude)) maximum = Math.max(maximum, magnitude)
  }
  return maximum
}

export function slowlyAdjustedRange(
  previous: number,
  values: ArrayLike<number>,
  minimum: number,
): number {
  const safeMinimum = positiveFinite(minimum, 1e-9)
  const target = Math.max(safeMinimum, maximumAbsolute(values) * 1.2)
  const safePrevious = positiveFinite(previous, target)
  const coefficient = target > safePrevious ? 0.65 : 0.12
  return safePrevious + (target - safePrevious) * coefficient
}

interface AutoRanges {
  currentA: number
  forceN: number
  displacementMm: number
  powerW: number
  acceleration: number
  displacementSpectrumMm: number
}

export function PlotStack({ samples, sampleRateHz, massKg, settings }: PlotStackProps) {
  const latestTime = samples.at(-1)?.timeS ?? 0
  const timeWindowS = positiveFinite(settings.timeWindowS, 6)
  const analysisWindowS = positiveFinite(settings.analysisWindowS, 4)
  const safeSampleRateHz = positiveFinite(sampleRateHz, 256)
  const timeSamples = useMemo(
    () => recentSamples(samples, timeWindowS),
    [samples, timeWindowS],
  )
  const powerSamples = useMemo(
    () => recentSamples(samples, analysisWindowS),
    [analysisWindowS, samples],
  )
  const latestSamplesRef = useRef(samples)
  latestSamplesRef.current = samples
  const windowLength = Math.max(4, Math.round(analysisWindowS * safeSampleRateHz))
  const spectrumRevision = Math.floor(latestTime * spectrumRefreshRateHz(windowLength))
  const spectralSamples = useMemo(
    () => recentSamples(latestSamplesRef.current, analysisWindowS),
    [analysisWindowS, spectrumRevision],
  )
  const relativeTime = useMemo(
    () => timeSamples.map((sample) => sample.timeS - latestTime),
    [timeSamples, latestTime],
  )
  const analysisRelativeTime = useMemo(
    () => powerSamples.map((sample) => sample.timeS - latestTime),
    [powerSamples, latestTime],
  )

  const accelerationSpectrum = useMemo(() => {
    if (!settings.selected['acceleration-spectrum']) return null
    return computeMagnitudeSpectrum(
      spectralSamples.map((sample) => sample.accelerationMps2),
      safeSampleRateHz,
      windowLength,
    )
  }, [safeSampleRateHz, settings.selected, spectralSamples, windowLength])
  const displacementSpectrum = useMemo(() => {
    if (!settings.selected['displacement-spectrum']) return null
    const spectrum = computeMagnitudeSpectrum(
      spectralSamples.map((sample) => sample.displacementM),
      safeSampleRateHz,
      windowLength,
    )
    if (!spectrum) return null
    return {
      ...spectrum,
      peakMagnitude: Float64Array.from(spectrum.peakMagnitude, (value) => value * 1000),
    }
  }, [safeSampleRateHz, settings.selected, spectralSamples, windowLength])

  const timeDomain: [number, number] = [-timeWindowS, 0]
  const analysisTimeDomain: [number, number] = [-analysisWindowS, 0]
  const nyquist = safeSampleRateHz / 2
  const frequencyDomain = frequencyDisplayDomain(
    settings.frequencyMinHz,
    settings.frequencyMaxHz,
    nyquist,
    settings.spectrumLogX,
  )
  const xScale: AxisScale = settings.spectrumLogX ? 'log' : 'linear'
  const yScale: AxisScale = settings.spectrumLogY ? 'log' : 'linear'

  const current = timeSamples.map((sample) => sample.currentA)
  const force = timeSamples.map((sample) => sample.driveForceN)
  const displacementMm = timeSamples.map((sample) => sample.displacementM * 1000)
  const kineticPowerW = powerSamples.map((sample) => instantaneousKineticPowerW(sample, massKg))
  const manualRanges: AutoRanges = {
    currentA: positiveFinite(settings.currentRangeA, 0.05),
    forceN: positiveFinite(settings.forceRangeN, 0.005),
    displacementMm: positiveFinite(settings.displacementRangeMm, 5),
    powerW: positiveFinite(settings.powerRangeW, 5e-6),
    acceleration: positiveFinite(settings.accelerationMax, 0.1),
    displacementSpectrumMm: positiveFinite(settings.displacementSpectrumMaxMm, 2.5),
  }
  const autoRangesRef = useRef<AutoRanges>(manualRanges)
  const autoRevisionRef = useRef(-1)
  const autoRevision = Math.floor(latestTime * 0.5)
  if (!settings.autoScaleY) {
    autoRangesRef.current = manualRanges
    autoRevisionRef.current = autoRevision
  } else if (autoRevision !== autoRevisionRef.current) {
    const previous = autoRangesRef.current
    autoRangesRef.current = {
      currentA: slowlyAdjustedRange(previous.currentA, current, 1e-4),
      forceN: slowlyAdjustedRange(previous.forceN, force, 1e-5),
      displacementMm: slowlyAdjustedRange(previous.displacementMm, displacementMm, 0.01),
      powerW: slowlyAdjustedRange(previous.powerW, kineticPowerW, 1e-9),
      acceleration: slowlyAdjustedRange(previous.acceleration, accelerationSpectrum?.peakMagnitude ?? [], 1e-5),
      displacementSpectrumMm: slowlyAdjustedRange(previous.displacementSpectrumMm, displacementSpectrum?.peakMagnitude ?? [], 1e-6),
    }
    autoRevisionRef.current = autoRevision
  }
  const displayedRanges = settings.autoScaleY ? autoRangesRef.current : manualRanges
  const accelerationMinimum = settings.spectrumLogY ? Math.max(1e-12, settings.accelerationMin) : 0
  const displacementSpectrumMinimum = settings.spectrumLogY
    ? Math.max(1e-12, settings.displacementSpectrumMinMm)
    : 0

  return (
    <div className="plot-stack">
      {settings.selected.force && <div className="plot-view plot-single">
        <CanvasPlot series={[{ x: relativeTime, y: force, stroke: '#080808', width: 1.8 }]} xDomain={timeDomain} yDomain={[-displayedRanges.forceN, displayedRanges.forceN]} xLabel="t (s)" yLabel="Force (N)" />
      </div>}

      {settings.selected.displacement && <div className="plot-view plot-single">
        <CanvasPlot series={[{ x: relativeTime, y: displacementMm, stroke: '#151515', width: 1.8 }]} xDomain={timeDomain} yDomain={[-displayedRanges.displacementMm, displayedRanges.displacementMm]} xLabel="t (s)" yLabel="x (mm)" />
      </div>}

      {settings.selected.current && <div className="plot-view plot-single">
        <CanvasPlot series={[{ x: relativeTime, y: current, stroke: '#080808', width: 1.8 }]} xDomain={timeDomain} yDomain={[-displayedRanges.currentA, displayedRanges.currentA]} xLabel="t (s)" yLabel="Current (A)" />
      </div>}

      {settings.selected['reactive-power'] && <div className="plot-view plot-single">
        <CanvasPlot series={[{ x: analysisRelativeTime, y: kineticPowerW, stroke: '#111111', width: 1.8 }]} xDomain={analysisTimeDomain} yDomain={[-displayedRanges.powerW, displayedRanges.powerW]} xLabel="t (s)" yLabel="pₖ (W)" />
      </div>}

      {settings.selected['acceleration-spectrum'] && <div className="plot-view plot-single">
        <CanvasPlot
          series={accelerationSpectrum ? [{ x: accelerationSpectrum.frequenciesHz, y: accelerationSpectrum.peakMagnitude, stroke: '#080808', width: 1.8 }] : []}
          xDomain={frequencyDomain}
          yDomain={validDomain(accelerationMinimum, Math.max(displayedRanges.acceleration, accelerationMinimum * 10), [settings.spectrumLogY ? 1e-6 : 0, 0.1])}
          xScale={xScale}
          yScale={yScale}
          xLabel="f (Hz)"
          yLabel="|a| (m/s²)"
        />
      </div>}

      {settings.selected['displacement-spectrum'] && <div className="plot-view plot-single">
        <CanvasPlot
          series={displacementSpectrum ? [{ x: displacementSpectrum.frequenciesHz, y: displacementSpectrum.peakMagnitude, stroke: '#101010', width: 1.8 }] : []}
          xDomain={frequencyDomain}
          yDomain={validDomain(displacementSpectrumMinimum, Math.max(displayedRanges.displacementSpectrumMm, displacementSpectrumMinimum * 10), [settings.spectrumLogY ? 1e-6 : 0, 2.5])}
          xScale={xScale}
          yScale={yScale}
          xLabel="f (Hz)"
          yLabel="|x| (mm)"
        />
      </div>}
    </div>
  )
}
