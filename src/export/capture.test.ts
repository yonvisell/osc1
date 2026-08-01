import { describe, expect, it } from 'vitest'
import { planCompositeLayout } from './capture'

describe('plot-inclusive export layout', () => {
  it('crops only the scene bottom and stacks plots without gaps', () => {
    const layout = planCompositeLayout(
      { width: 2000, height: 1000 },
      [{ width: 2000, height: 200 }, { width: 2000, height: 200 }],
    )

    expect(layout).not.toBeNull()
    expect(layout?.width).toBe(1920)
    expect(layout?.sceneSourceHeight).toBe(840)
    expect(layout?.sceneHeight).toBe(806)
    expect(layout?.plotHeights).toEqual([192, 192])
    expect(layout?.separatorPx).toBe(1)
    expect(layout?.contentHeight).toBe(1192)
    expect(layout?.height).toBe(1192)
  })

  it('never enlarges a smaller capture and keeps encoder-friendly even dimensions', () => {
    const layout = planCompositeLayout(
      { width: 801, height: 600 },
      [{ width: 801, height: 100 }],
    )

    expect(layout?.width).toBe(800)
    expect(layout?.height).toBeGreaterThanOrEqual(layout?.contentHeight ?? 0)
    expect((layout?.width ?? 1) % 2).toBe(0)
    expect((layout?.height ?? 1) % 2).toBe(0)
  })

  it('requires at least one valid plot surface', () => {
    expect(planCompositeLayout({ width: 800, height: 600 }, [])).toBeNull()
    expect(planCompositeLayout({ width: 800, height: 600 }, [{ width: 0, height: 100 }])).toBeNull()
  })
})
