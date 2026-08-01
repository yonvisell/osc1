import { useEffect, useRef } from 'react'

export type AxisScale = 'linear' | 'log'

export interface PlotSeries {
  x: ArrayLike<number>
  y: ArrayLike<number>
  stroke?: string
  width?: number
}

interface CanvasPlotProps {
  series: readonly PlotSeries[]
  xDomain: readonly [number, number]
  yDomain: readonly [number, number]
  xScale?: AxisScale
  yScale?: AxisScale
  xLabel: string
  yLabel: string
  className?: string
  showXAxis?: boolean
}

const FONT = '9px Inter, ui-sans-serif, system-ui, sans-serif'
const MAX_DOMAIN_MAGNITUDE = 1e12
const MIN_LOG_VALUE = 1e-12

export function normalizeCanvasDomain(
  domain: readonly [number, number],
  scale: AxisScale,
): [number, number] {
  const fallback: [number, number] = scale === 'log' ? [1e-3, 1] : [0, 1]
  if (
    !Number.isFinite(domain[0]) ||
    !Number.isFinite(domain[1]) ||
    domain[1] <= domain[0] ||
    (scale === 'log' && domain[0] <= 0)
  ) {
    return fallback
  }

  if (scale === 'log') {
    const min = Math.max(MIN_LOG_VALUE, Math.min(MAX_DOMAIN_MAGNITUDE, domain[0]))
    const max = Math.max(MIN_LOG_VALUE, Math.min(MAX_DOMAIN_MAGNITUDE, domain[1]))
    return max > min ? [min, max] : fallback
  }

  const min = Math.max(-MAX_DOMAIN_MAGNITUDE, Math.min(MAX_DOMAIN_MAGNITUDE, domain[0]))
  const max = Math.max(-MAX_DOMAIN_MAGNITUDE, Math.min(MAX_DOMAIN_MAGNITUDE, domain[1]))
  return max > min ? [min, max] : fallback
}

function formatTick(value: number, step?: number) {
  const absolute = Math.abs(value)
  if (absolute === 0) return '0'
  if (absolute >= 1000 || absolute < 0.001) return value.toExponential(1)
  if (step && Number.isFinite(step) && step > 0) {
    const decimals = Math.min(6, Math.max(0, Math.ceil(-Math.log10(step)) + 2))
    return value.toFixed(decimals).replace(/0+$/, '').replace(/\.$/, '')
  }
  if (absolute >= 100) return value.toFixed(0)
  if (absolute >= 10) return value.toFixed(1)
  if (absolute >= 1) return value.toFixed(2).replace(/\.00$/, '')
  return value.toFixed(3).replace(/0+$/, '').replace(/\.$/, '')
}

function linearTicks(min: number, max: number, count = 4) {
  return Array.from({ length: count + 1 }, (_, index) => min + ((max - min) * index) / count)
}

function logTicks(min: number, max: number) {
  const first = Math.ceil(Math.log10(Math.max(min, Number.MIN_VALUE)))
  const last = Math.floor(Math.log10(max))
  const values: number[] = []
  for (let exponent = first; exponent <= last; exponent += 1) values.push(10 ** exponent)
  if (values.length < 2) return [min, Math.sqrt(min * max), max]
  if (values.length <= 6) return values
  const stride = Math.ceil((values.length - 1) / 5)
  return values.filter((_, index) => index % stride === 0 || index === values.length - 1)
}

function mapValue(value: number, domain: readonly [number, number], scale: AxisScale) {
  if (scale === 'log') {
    if (value <= 0 || domain[0] <= 0 || domain[1] <= 0) return Number.NaN
    return (Math.log(value) - Math.log(domain[0])) / (Math.log(domain[1]) - Math.log(domain[0]))
  }
  return (value - domain[0]) / (domain[1] - domain[0])
}

export function CanvasPlot({
  series,
  xDomain,
  yDomain,
  xScale = 'linear',
  yScale = 'linear',
  xLabel,
  yLabel,
  className = '',
  showXAxis = true,
}: CanvasPlotProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    const draw = () => {
      const bounds = canvas.getBoundingClientRect()
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      const width = Math.max(1, Math.min(16384, Math.round(bounds.width)))
      const height = Math.max(1, Math.min(16384, Math.round(bounds.height)))
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      const context = canvas.getContext('2d')
      if (!context) return
      context.setTransform(dpr, 0, 0, dpr, 0, 0)
      context.clearRect(0, 0, width, height)
      context.fillStyle = '#ffffff'
      context.fillRect(0, 0, width, height)

      const safeXDomain = normalizeCanvasDomain(xDomain, xScale)
      const safeYDomain = normalizeCanvasDomain(yDomain, yScale)
      const xTicks = xScale === 'log' ? logTicks(safeXDomain[0], safeXDomain[1]) : linearTicks(safeXDomain[0], safeXDomain[1])
      const yTicks = yScale === 'log' ? logTicks(safeYDomain[0], safeYDomain[1]) : linearTicks(safeYDomain[0], safeYDomain[1])
      const xTickStep = xScale === 'linear' ? (safeXDomain[1] - safeXDomain[0]) / 4 : undefined
      const yTickStep = yScale === 'linear' ? (safeYDomain[1] - safeYDomain[0]) / 4 : undefined

      context.font = FONT
      const widestYTick = Math.max(
        0,
        ...yTicks.map((value) => context.measureText(formatTick(value, yTickStep)).width),
      )
      const margin = { left: Math.max(49, Math.ceil(widestYTick + 22)), right: 8, top: 5, bottom: showXAxis ? 22 : 5 }
      const plotWidth = Math.max(1, width - margin.left - margin.right)
      const plotHeight = Math.max(1, height - margin.top - margin.bottom)
      context.lineWidth = 1
      context.strokeStyle = '#e2e2e2'
      context.fillStyle = '#555555'
      context.textBaseline = 'middle'

      for (const value of xTicks) {
        const normalized = mapValue(value, safeXDomain, xScale)
        if (!Number.isFinite(normalized)) continue
        const x = margin.left + normalized * plotWidth
        context.beginPath()
        context.moveTo(x, margin.top)
        context.lineTo(x, margin.top + plotHeight)
        context.stroke()
        if (showXAxis) {
          context.textAlign = 'center'
          context.fillText(formatTick(value, xTickStep), x, margin.top + plotHeight + 9)
        }
      }

      for (const value of yTicks) {
        const normalized = mapValue(value, safeYDomain, yScale)
        if (!Number.isFinite(normalized)) continue
        const y = margin.top + (1 - normalized) * plotHeight
        context.beginPath()
        context.moveTo(margin.left, y)
        context.lineTo(margin.left + plotWidth, y)
        context.stroke()
        context.textAlign = 'right'
        context.fillText(formatTick(value, yTickStep), margin.left - 4, y)
      }

      if (yScale === 'linear' && safeYDomain[0] < 0 && safeYDomain[1] > 0) {
        const zeroY = margin.top + (1 - mapValue(0, safeYDomain, 'linear')) * plotHeight
        context.save()
        context.strokeStyle = '#686868'
        context.lineWidth = 1.25
        context.beginPath()
        context.moveTo(margin.left, zeroY)
        context.lineTo(margin.left + plotWidth, zeroY)
        context.stroke()
        context.restore()
      }

      context.strokeStyle = '#a8a8a8'
      context.strokeRect(margin.left + 0.5, margin.top + 0.5, plotWidth - 1, plotHeight - 1)
      context.save()
      context.beginPath()
      context.rect(margin.left, margin.top, plotWidth, plotHeight)
      context.clip()

      for (const [seriesIndex, item] of series.entries()) {
        const length = Math.min(item.x.length, item.y.length)
        context.beginPath()
        context.strokeStyle = item.stroke ?? (seriesIndex === 0 ? '#111111' : '#2f2f2f')
        context.lineWidth = item.width ?? 1.6
        let drawing = false
        for (let index = 0; index < length; index += 1) {
          const xValue = item.x[index]
          const yValue = item.y[index]
          const xNormalized = mapValue(xValue, safeXDomain, xScale)
          const yNormalized = mapValue(yValue, safeYDomain, yScale)
          if (!Number.isFinite(xNormalized) || !Number.isFinite(yNormalized)) {
            drawing = false
            continue
          }
          const boundedX = Math.max(-4, Math.min(5, xNormalized))
          const boundedY = Math.max(-4, Math.min(5, yNormalized))
          const x = margin.left + boundedX * plotWidth
          const y = margin.top + (1 - boundedY) * plotHeight
          if (!drawing) {
            context.moveTo(x, y)
            drawing = true
          } else context.lineTo(x, y)
        }
        context.stroke()
      }
      context.restore()

      if (showXAxis) {
        context.fillStyle = '#222222'
        context.textAlign = 'center'
        context.textBaseline = 'bottom'
        context.fillText(xLabel, margin.left + plotWidth / 2, height - 1)
      }
      context.save()
      context.translate(9, margin.top + plotHeight / 2)
      context.rotate(-Math.PI / 2)
      context.textAlign = 'center'
      context.textBaseline = 'top'
      context.fillText(yLabel, 0, 0)
      context.restore()
    }

    const observer = new ResizeObserver(draw)
    observer.observe(canvas)
    draw()
    return () => observer.disconnect()
  }, [series, xDomain, yDomain, xScale, yScale, xLabel, yLabel, showXAxis])

  return <canvas ref={canvasRef} className={`canvas-plot ${className}`} role="img" aria-label={`${yLabel} by ${xLabel}`} />
}
