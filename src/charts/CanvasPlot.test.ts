import { describe, expect, it } from 'vitest'
import { normalizeCanvasDomain } from './CanvasPlot'

describe('canvas plot domains', () => {
  it('falls back for incomplete, non-finite, or inverted edits', () => {
    expect(normalizeCanvasDomain([Number.NaN, 2], 'linear')).toEqual([0, 1])
    expect(normalizeCanvasDomain([2, 2], 'linear')).toEqual([0, 1])
    expect(normalizeCanvasDomain([2, 1], 'linear')).toEqual([0, 1])
  })

  it('bounds extreme domains before drawing', () => {
    expect(normalizeCanvasDomain([-1e300, 1e300], 'linear')).toEqual([-1e12, 1e12])
    expect(normalizeCanvasDomain([1e-300, 1e300], 'log')).toEqual([1e-12, 1e12])
  })

  it('rejects nonpositive logarithmic domains', () => {
    expect(normalizeCanvasDomain([0, 10], 'log')).toEqual([0.001, 1])
  })
})
