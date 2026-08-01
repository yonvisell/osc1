export const COMPOSITE_MAX_WIDTH_PX = 1920
export const COMPOSITE_SCENE_VISIBLE_FRACTION = 0.84
export const COMPOSITE_SEPARATOR_PX = 1

export interface PixelSize {
  width: number
  height: number
}

export interface CompositeLayout {
  width: number
  height: number
  contentHeight: number
  sceneSourceHeight: number
  sceneHeight: number
  plotHeights: readonly number[]
  separatorPx: number
}

export interface CompositeCapture {
  canvas: HTMLCanvasElement
  draw: () => void
  layout: CompositeLayout
}

function positiveFinite(value: number): boolean {
  return Number.isFinite(value) && value > 0
}

function evenFloor(value: number): number {
  const rounded = Math.max(2, Math.floor(value))
  return rounded % 2 === 0 ? rounded : rounded - 1
}

function evenCeil(value: number): number {
  const rounded = Math.max(2, Math.ceil(value))
  return rounded % 2 === 0 ? rounded : rounded + 1
}

export function planCompositeLayout(
  scene: PixelSize,
  plots: readonly PixelSize[],
  maximumWidthPx = COMPOSITE_MAX_WIDTH_PX,
  sceneVisibleFraction = COMPOSITE_SCENE_VISIBLE_FRACTION,
  separatorPx = COMPOSITE_SEPARATOR_PX,
): CompositeLayout | null {
  if (
    !positiveFinite(scene.width) ||
    !positiveFinite(scene.height) ||
    !positiveFinite(maximumWidthPx) ||
    plots.length === 0 ||
    plots.some((plot) => !positiveFinite(plot.width) || !positiveFinite(plot.height))
  ) return null

  const safeVisibleFraction = Math.max(0.5, Math.min(1, sceneVisibleFraction))
  const width = evenFloor(Math.min(scene.width, maximumWidthPx))
  const scale = width / scene.width
  const sceneSourceHeight = Math.max(1, Math.floor(scene.height * safeVisibleFraction))
  const sceneHeight = Math.max(1, Math.round(sceneSourceHeight * scale))
  const plotHeights = plots.map((plot) => Math.max(1, Math.round(plot.height * width / plot.width)))
  const safeSeparator = Math.max(1, Math.round(separatorPx))
  const contentHeight = sceneHeight
    + plotHeights.reduce((sum, height) => sum + height, 0)
    + safeSeparator * plots.length

  return {
    width,
    height: evenCeil(contentHeight),
    contentHeight,
    sceneSourceHeight,
    sceneHeight,
    plotHeights,
    separatorPx: safeSeparator,
  }
}

export function createCompositeCapture(
  scene: HTMLCanvasElement,
  plots: readonly HTMLCanvasElement[],
): CompositeCapture | null {
  const layout = planCompositeLayout(
    { width: scene.width, height: scene.height },
    plots.map((plot) => ({ width: plot.width, height: plot.height })),
  )
  if (!layout) return null

  const canvas = document.createElement('canvas')
  canvas.width = layout.width
  canvas.height = layout.height
  const context = canvas.getContext('2d', { alpha: false })
  if (!context) return null

  const draw = () => {
    context.save()
    context.setTransform(1, 0, 0, 1, 0, 0)
    context.fillStyle = '#ffffff'
    context.fillRect(0, 0, canvas.width, canvas.height)
    context.imageSmoothingEnabled = true
    context.imageSmoothingQuality = 'high'
    context.drawImage(
      scene,
      0,
      0,
      scene.width,
      layout.sceneSourceHeight,
      0,
      0,
      layout.width,
      layout.sceneHeight,
    )

    let top = layout.sceneHeight
    for (let index = 0; index < plots.length; index += 1) {
      context.fillStyle = '#b8b8b8'
      context.fillRect(0, top, layout.width, layout.separatorPx)
      top += layout.separatorPx
      const plot = plots[index]
      const height = layout.plotHeights[index]
      context.drawImage(plot, 0, 0, plot.width, plot.height, 0, top, layout.width, height)
      top += height
    }
    context.restore()
  }

  draw()
  return { canvas, draw, layout }
}
