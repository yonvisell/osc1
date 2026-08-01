import { describe, expect, it } from 'vitest'
import { forceArrowEncoding } from './MechanismScene'

describe('force arrow encoding', () => {
  it('maps signed drive force directly to the x direction', () => {
    expect(forceArrowEncoding(0.003, 0.005).direction).toBe(1)
    expect(forceArrowEncoding(-0.003, 0.005).direction).toBe(-1)
    expect(forceArrowEncoding(0, 0.005).direction).toBe(0)
  })

  it('uses force magnitude relative to the selected peak, not displacement', () => {
    expect(forceArrowEncoding(0.0025, 0.005).magnitudeFraction).toBeCloseTo(0.5, 14)
    expect(forceArrowEncoding(-0.005, 0.005).magnitudeFraction).toBe(1)
    expect(forceArrowEncoding(0.005, 0).length).toBe(0)
  })
})
