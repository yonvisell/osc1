export interface MagnitudeSpectrum {
  frequenciesHz: Float64Array
  peakMagnitude: Float64Array
  fftSize: number
  windowLength: number
  windowDurationS: number
  binWidthHz: number
}

export interface DominantToneEstimate {
  frequencyHz: number
  peakAmplitude: number
  binIndex: number
  windowDurationS: number
  fftSize: number
}

export interface ToneSearchOptions {
  minFrequencyHz?: number
  maxFrequencyHz?: number
  minPeakAmplitude?: number
}

function reverseBits(value: number, bits: number): number {
  let reversed = 0
  for (let bit = 0; bit < bits; bit += 1) {
    reversed = (reversed << 1) | (value & 1)
    value >>>= 1
  }
  return reversed
}

function fft(real: Float64Array, imag: Float64Array): void {
  const size = real.length
  const bits = Math.log2(size)
  for (let index = 0; index < size; index += 1) {
    const reversed = reverseBits(index, bits)
    if (reversed > index) {
      ;[real[index], real[reversed]] = [real[reversed], real[index]]
      ;[imag[index], imag[reversed]] = [imag[reversed], imag[index]]
    }
  }

  for (let length = 2; length <= size; length *= 2) {
    const angle = (-2 * Math.PI) / length
    const stepReal = Math.cos(angle)
    const stepImag = Math.sin(angle)
    for (let start = 0; start < size; start += length) {
      let twiddleReal = 1
      let twiddleImag = 0
      for (let offset = 0; offset < length / 2; offset += 1) {
        const even = start + offset
        const odd = even + length / 2
        const oddReal = real[odd] * twiddleReal - imag[odd] * twiddleImag
        const oddImag = real[odd] * twiddleImag + imag[odd] * twiddleReal
        real[odd] = real[even] - oddReal
        imag[odd] = imag[even] - oddImag
        real[even] += oddReal
        imag[even] += oddImag
        const nextReal = twiddleReal * stepReal - twiddleImag * stepImag
        twiddleImag = twiddleReal * stepImag + twiddleImag * stepReal
        twiddleReal = nextReal
      }
    }
  }
}

export function computeMagnitudeSpectrum(
  input: ArrayLike<number>,
  sampleRateHz: number,
  requestedWindowLength: number,
): MagnitudeSpectrum | null {
  const windowLength = Math.floor(requestedWindowLength)
  if (input.length < windowLength || windowLength < 4 || !(sampleRateHz > 0)) return null
  const fftSize = 2 ** Math.ceil(Math.log2(8 * windowLength))
  const real = new Float64Array(fftSize)
  const imag = new Float64Array(fftSize)
  const offset = input.length - windowLength
  let mean = 0
  for (let index = 0; index < windowLength; index += 1) mean += input[offset + index]
  mean /= windowLength

  let windowSum = 0
  const centeringTolerance = 64 * Number.EPSILON * Math.max(1, Math.abs(mean))
  for (let index = 0; index < windowLength; index += 1) {
    const weight = 0.5 * (1 - Math.cos((2 * Math.PI * index) / (windowLength - 1)))
    const centered = input[offset + index] - mean
    real[index] = (Math.abs(centered) <= centeringTolerance ? 0 : centered) * weight
    windowSum += weight
  }
  fft(real, imag)

  const binCount = fftSize / 2 + 1
  const frequenciesHz = new Float64Array(binCount)
  const peakMagnitude = new Float64Array(binCount)
  for (let bin = 0; bin < binCount; bin += 1) {
    frequenciesHz[bin] = (bin * sampleRateHz) / fftSize
    const isEdge = bin === 0 || bin === fftSize / 2
    const oneSidedScale = isEdge ? 1 : 2
    peakMagnitude[bin] = (oneSidedScale * Math.hypot(real[bin], imag[bin])) / windowSum
  }

  return {
    frequenciesHz,
    peakMagnitude,
    fftSize,
    windowLength,
    windowDurationS: windowLength / sampleRateHz,
    binWidthHz: sampleRateHz / fftSize,
  }
}

export function estimateDominantTone(
  input: ArrayLike<number>,
  sampleRateHz: number,
  requestedWindowLength: number,
  options: ToneSearchOptions = {},
): DominantToneEstimate | null {
  const spectrum = computeMagnitudeSpectrum(input, sampleRateHz, requestedWindowLength)
  if (!spectrum) return null
  const physicalResolutionHz = 1 / spectrum.windowDurationS
  const minFrequencyHz = Math.max(options.minFrequencyHz ?? physicalResolutionHz, physicalResolutionHz)
  const maxFrequencyHz = Math.min(options.maxFrequencyHz ?? sampleRateHz / 2, sampleRateHz / 2)
  let peakBin = -1
  for (let bin = 1; bin < spectrum.peakMagnitude.length - 1; bin += 1) {
    const frequencyHz = spectrum.frequenciesHz[bin]
    if (frequencyHz < minFrequencyHz || frequencyHz > maxFrequencyHz) continue
    if (peakBin < 0 || spectrum.peakMagnitude[bin] > spectrum.peakMagnitude[peakBin]) peakBin = bin
  }
  if (peakBin < 0) return null

  const minimumAmplitude = options.minPeakAmplitude ?? 1e-15
  if (!(spectrum.peakMagnitude[peakBin] > minimumAmplitude)) return null
  const left = Math.log(Math.max(spectrum.peakMagnitude[peakBin - 1], Number.MIN_VALUE))
  const center = Math.log(Math.max(spectrum.peakMagnitude[peakBin], Number.MIN_VALUE))
  const right = Math.log(Math.max(spectrum.peakMagnitude[peakBin + 1], Number.MIN_VALUE))
  const denominator = left - 2 * center + right
  const rawOffset = denominator === 0 ? 0 : 0.5 * (left - right) / denominator
  const binOffset = Math.max(-0.5, Math.min(0.5, rawOffset))
  const interpolatedLogMagnitude = center - 0.25 * (left - right) * binOffset

  return {
    frequencyHz: (peakBin + binOffset) * spectrum.binWidthHz,
    peakAmplitude: Math.exp(interpolatedLogMagnitude),
    binIndex: peakBin,
    windowDurationS: spectrum.windowDurationS,
    fftSize: spectrum.fftSize,
  }
}
