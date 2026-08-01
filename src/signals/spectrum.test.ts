import { describe, expect, it } from 'vitest'
import { computeMagnitudeSpectrum, estimateDominantTone } from './spectrum'

describe('one-sided magnitude spectrum', () => {
  it('recovers sine frequency and peak amplitude with at least eightfold zero padding', () => {
    const sampleRateHz = 256
    const windowLength = 1024
    const frequencyHz = 7.3
    const amplitude = 2.4
    const input = Array.from({ length: windowLength }, (_, index) =>
      amplitude * Math.sin((2 * Math.PI * frequencyHz * index) / sampleRateHz),
    )
    const spectrum = computeMagnitudeSpectrum(input, sampleRateHz, windowLength)
    const tone = estimateDominantTone(input, sampleRateHz, windowLength)
    expect(spectrum).not.toBeNull()
    expect(spectrum!.fftSize).toBeGreaterThanOrEqual(8 * windowLength)
    expect(tone).not.toBeNull()
    expect(tone!.frequencyHz).toBeCloseTo(frequencyHz, 3)
    expect(tone!.peakAmplitude).toBeCloseTo(amplitude, 3)
  })

  it('removes DC and reports no tone for a constant signal', () => {
    const input = new Array(256).fill(4.2)
    const spectrum = computeMagnitudeSpectrum(input, 256, 256)
    expect(spectrum).not.toBeNull()
    expect(Math.max(...spectrum!.peakMagnitude)).toBeLessThan(1e-14)
    expect(estimateDominantTone(input, 256, 256)).toBeNull()
  })
})
