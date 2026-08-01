import { useCallback, useEffect, useMemo, useState } from 'react'
import { PlotStack } from '../charts/PlotStack'
import { ControlsPanel } from '../controls/ControlsPanel'
import { PresetStore, type Preset } from '../controls/presetStore'
import { createCompositeCapture } from '../export/capture'
import { BASE_CONFIG, type AppConfig } from '../physics/types'
import { MechanismScene, type CameraView } from '../rendering/MechanismScene'
import { BUILT_IN_PRESETS, cloneModel, clonePlots } from './builtInPresets'
import {
  DEFAULT_PLOT_SETTINGS,
  historyRequired,
  isPresetConfig,
  type PlotSettings,
  type PresetConfig,
  type Representation,
} from './state'
import { useSimulation } from './useSimulation'

const MOTION_SCALE = 1

function builtInFallback(): readonly Preset<PresetConfig>[] {
  return BUILT_IN_PRESETS.map((preset) => ({
    id: preset.id,
    name: preset.name,
    config: structuredClone(preset.config),
    source: 'built-in' as const,
  }))
}

function safePresetList(store: PresetStore<PresetConfig>) {
  try {
    return store.list()
  } catch {
    return builtInFallback()
  }
}

function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob)
  const anchor = document.createElement('a')
  anchor.href = url
  anchor.download = filename
  anchor.click()
  window.setTimeout(() => URL.revokeObjectURL(url), 0)
}

function mechanismCanvas(): HTMLCanvasElement | null {
  return document.querySelector<HTMLCanvasElement>('.mechanism-scene canvas')
}

function selectedPlotCanvases(): HTMLCanvasElement[] {
  return Array.from(document.querySelectorAll<HTMLCanvasElement>('.plot-dock .canvas-plot'))
}

export default function App() {
  const [config, setConfig] = useState<AppConfig>(() => cloneModel(BASE_CONFIG))
  const [plots, setPlots] = useState<PlotSettings>(() => clonePlots(DEFAULT_PLOT_SETTINGS))
  const [representation, setRepresentation] = useState<Representation>('simple')
  const [showLraCurrent, setShowLraCurrent] = useState(true)
  const [showDriveForce, setShowDriveForce] = useState(true)
  const [cameraView, setCameraView] = useState<CameraView>('perspective')
  const [controlsOpen, setControlsOpen] = useState(false)
  const [movieDurationS, setMovieDurationS] = useState(6)
  const [recordingMovie, setRecordingMovie] = useState(false)
  const [captureStatus, setCaptureStatus] = useState('')
  const [selectedPresetId, setSelectedPresetId] = useState('')
  const [presetName, setPresetName] = useState('')
  const [presetStatus, setPresetStatus] = useState('')
  const presetStore = useMemo(
    () => new PresetStore<PresetConfig>({ builtIns: BUILT_IN_PRESETS, validateConfig: isPresetConfig }),
    [],
  )
  const [presets, setPresets] = useState<readonly Preset<PresetConfig>[]>(() => safePresetList(presetStore))
  const simulation = useSimulation(config)

  const updatePlots = useCallback((next: PlotSettings) => {
    setPlots(next)
    const required = Math.max(1, historyRequired(next))
    setConfig((current) =>
      Math.abs(current.analysis.historySeconds - required) < 1e-9
        ? current
        : { ...current, analysis: { ...current.analysis, historySeconds: required } },
    )
  }, [])

  const showPresetStatus = useCallback((message: string) => {
    setPresetStatus(message)
  }, [])

  const selectPreset = useCallback((id: string) => {
    setSelectedPresetId(id)
    if (!id) return
    try {
      const preset = presetStore.get(id)
      if (!preset) throw new Error('Preset not found')
      const nextPlots = clonePlots(preset.config.plots)
      const nextModel = cloneModel(preset.config.model)
      nextModel.analysis.historySeconds = Math.max(1, historyRequired(nextPlots))
      setConfig(nextModel)
      setPlots(nextPlots)
      setRepresentation(preset.config.representation)
      setShowLraCurrent(preset.config.showLraCurrent !== false)
      setShowDriveForce(preset.config.showDriveForce !== false)
      setPresetName(preset.source === 'user' ? preset.name : '')
      showPresetStatus('loaded')
    } catch (error) {
      showPresetStatus(error instanceof Error ? error.message : 'load failed')
    }
  }, [presetStore, showPresetStatus])

  const savePreset = useCallback(() => {
    try {
      const saved = presetStore.save(presetName, {
        model: cloneModel(config),
        representation,
        plots: clonePlots(plots),
        showLraCurrent,
        showDriveForce,
      })
      setPresets(safePresetList(presetStore))
      setSelectedPresetId(saved.id)
      setPresetName(saved.name)
      showPresetStatus('saved locally')
    } catch (error) {
      showPresetStatus(error instanceof Error ? error.message : 'save failed')
    }
  }, [config, plots, presetName, presetStore, representation, showDriveForce, showLraCurrent, showPresetStatus])

  const deletePreset = useCallback(() => {
    try {
      if (!selectedPresetId.startsWith('user.')) return
      presetStore.remove(selectedPresetId)
      setPresets(safePresetList(presetStore))
      setSelectedPresetId('')
      setPresetName('')
      showPresetStatus('deleted')
    } catch (error) {
      showPresetStatus(error instanceof Error ? error.message : 'delete failed')
    }
  }, [presetStore, selectedPresetId, showPresetStatus])

  const exportPresets = useCallback(() => {
    try {
      const blob = new Blob([presetStore.exportJson()], { type: 'application/json' })
      const url = URL.createObjectURL(blob)
      const anchor = document.createElement('a')
      anchor.href = url
      anchor.download = 'oscillator-presets.json'
      anchor.click()
      window.setTimeout(() => URL.revokeObjectURL(url), 0)
      showPresetStatus('exported')
    } catch (error) {
      showPresetStatus(error instanceof Error ? error.message : 'export failed')
    }
  }, [presetStore, showPresetStatus])

  const importPresets = useCallback(async (file: File) => {
    try {
      presetStore.importJson(await file.text(), 'replace')
      setPresets(safePresetList(presetStore))
      setSelectedPresetId('')
      showPresetStatus('imported')
    } catch (error) {
      showPresetStatus(error instanceof Error ? error.message : 'import failed')
    }
  }, [presetStore, showPresetStatus])

  const exportImage = useCallback((withPlots: boolean) => {
    const scene = mechanismCanvas()
    if (!scene) {
      setCaptureStatus('image unavailable')
      return
    }
    const composite = withPlots ? createCompositeCapture(scene, selectedPlotCanvases()) : null
    if (withPlots && !composite) {
      setCaptureStatus('plots unavailable')
      return
    }
    const canvas = composite?.canvas ?? scene
    window.requestAnimationFrame(() => {
      composite?.draw()
      canvas.toBlob((blob) => {
        if (!blob) {
          setCaptureStatus('image unavailable')
          return
        }
        downloadBlob(blob, withPlots ? 'oscillator-view-with-plots.png' : 'oscillator-view.png')
        setCaptureStatus(withPlots ? 'image + plots exported' : 'image exported')
      }, 'image/png')
    })
  }, [])

  const exportMovie = useCallback((withPlots: boolean) => {
    if (recordingMovie) return
    const scene = mechanismCanvas()
    if (!scene || typeof scene.captureStream !== 'function' || typeof MediaRecorder === 'undefined') {
      setCaptureStatus('movie unavailable')
      return
    }
    const composite = withPlots ? createCompositeCapture(scene, selectedPlotCanvases()) : null
    if (withPlots && !composite) {
      setCaptureStatus('plots unavailable')
      return
    }
    const canvas = composite?.canvas ?? scene
    let animationFrame = 0
    if (composite) {
      const draw = () => {
        composite.draw()
        animationFrame = window.requestAnimationFrame(draw)
      }
      draw()
    }

    let stream: MediaStream
    let recorder: MediaRecorder
    try {
      stream = canvas.captureStream(30)
      const mimeType = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm']
        .find((candidate) => MediaRecorder.isTypeSupported(candidate))
      recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
    } catch {
      if (animationFrame) window.cancelAnimationFrame(animationFrame)
      setCaptureStatus('movie failed')
      return
    }
    const chunks: Blob[] = []
    let failed = false
    const finishCapture = () => {
      if (animationFrame) window.cancelAnimationFrame(animationFrame)
      stream.getTracks().forEach((track) => track.stop())
    }
    recorder.ondataavailable = (event) => {
      if (event.data.size > 0) chunks.push(event.data)
    }
    recorder.onerror = () => {
      failed = true
      finishCapture()
      setRecordingMovie(false)
      setCaptureStatus('movie failed')
    }
    recorder.onstop = () => {
      finishCapture()
      if (!failed && chunks.length > 0) {
        downloadBlob(
          new Blob(chunks, { type: recorder.mimeType || 'video/webm' }),
          withPlots ? 'oscillator-view-with-plots.webm' : 'oscillator-view.webm',
        )
        setCaptureStatus(withPlots ? 'movie + plots exported' : 'movie exported')
      } else if (!failed) setCaptureStatus('movie failed')
      setRecordingMovie(false)
    }
    try {
      recorder.start(250)
    } catch {
      failed = true
      finishCapture()
      setCaptureStatus('movie failed')
      return
    }
    setRecordingMovie(true)
    setCaptureStatus(withPlots ? 'recording with plots' : 'recording')
    window.setTimeout(() => {
      if (recorder.state !== 'inactive') recorder.stop()
    }, movieDurationS * 1000)
  }, [movieDurationS, recordingMovie])

  useEffect(() => {
    const handleKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement
      if (['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(target.tagName)) return
      if (event.key === ' ') {
        event.preventDefault()
        simulation.setRunning(!simulation.running)
      } else if (event.key.toLowerCase() === 'r') simulation.reset()
      else if (event.key.toLowerCase() === 'c') setControlsOpen((open) => !open)
    }
    window.addEventListener('keydown', handleKey)
    return () => window.removeEventListener('keydown', handleKey)
  }, [simulation])

  const selectedPlotCount = Object.values(plots.selected).filter(Boolean).length
  const plotsVisible = plots.panelVisible && selectedPlotCount > 0
  const highestInputFrequency =
    config.drive.mode === 'alternating'
      ? Math.max(config.drive.frequencyHz, config.drive.alternateFrequencyHz)
      : config.drive.mode === 'fm'
        ? config.drive.frequencyHz * 2 ** config.drive.fmDepthOctaves
        : config.drive.mode === 'sweep'
          ? config.drive.fMaxHz
          : config.drive.frequencyHz
  const warningParts = [...simulation.snapshot.warnings]
  const analysisNyquistHz = config.analysis.sampleRateHz / 2
  if (plots.frequencyMinHz >= analysisNyquistHz) {
    warningParts.push(`frequency view is above the ${analysisNyquistHz} Hz analysis Nyquist limit`)
  } else if (plots.frequencyMaxHz > analysisNyquistHz) {
    warningParts.push(`frequency view limited to ${analysisNyquistHz} Hz`)
  }
  if (highestInputFrequency >= config.analysis.sampleRateHz / 2) warningParts.push('active input exceeds analysis Nyquist')
  const spectrumWarning = [...new Set(warningParts)].join(' ')
  const output = simulation.snapshot.output

  return (
    <div
      className={`app-frame ${controlsOpen ? 'controls-open' : 'controls-collapsed'}`}
      data-sim-time={simulation.snapshot.timeS.toFixed(3)}
      data-sim-running={String(simulation.snapshot.running)}
      data-sim-error={simulation.snapshot.numericalError ?? ''}
      data-current={output.currentA.toExponential(6)}
      data-drive-force={output.driveForceN.toExponential(6)}
      data-displacement={output.displacementM.toExponential(6)}
      data-kinetic-power={output.kineticPowerW.toExponential(6)}
      data-input-frequency={output.instantaneousFrequencyHz.toFixed(6)}
      data-representation={representation}
      data-lra-current-visible={String(showLraCurrent)}
      data-drive-force-visible={String(showDriveForce)}
      data-camera-view={cameraView}
      data-capture-status={captureStatus}
    >
      <aside className={`control-dock ${controlsOpen ? 'open' : 'closed'}`} aria-label="Controls panel">
        {controlsOpen ? (
          <ControlsPanel
            config={config}
            plots={plots}
            representation={representation}
            showLraCurrent={showLraCurrent}
            showDriveForce={showDriveForce}
            cameraView={cameraView}
            recordingMovie={recordingMovie}
            movieDurationS={movieDurationS}
            captureStatus={captureStatus}
            presets={presets}
            selectedPresetId={selectedPresetId}
            presetName={presetName}
            presetStatus={presetStatus}
            spectrumWarning={spectrumWarning}
            onConfig={setConfig}
            onPlots={updatePlots}
            onRepresentation={setRepresentation}
            onShowLraCurrent={setShowLraCurrent}
            onShowDriveForce={setShowDriveForce}
            onCameraView={setCameraView}
            onReset={simulation.reset}
            onCollapse={() => setControlsOpen(false)}
            onPresetSelect={selectPreset}
            onPresetName={setPresetName}
            onPresetSave={savePreset}
            onPresetDelete={deletePreset}
            onPresetExport={exportPresets}
            onPresetImport={(file) => void importPresets(file)}
            onMovieDuration={setMovieDurationS}
            onExportImage={() => exportImage(false)}
            onExportImageWithPlots={() => exportImage(true)}
            onExportMovie={() => exportMovie(false)}
            onExportMovieWithPlots={() => exportMovie(true)}
          />
        ) : (
          <button type="button" className="controls-restore" onClick={() => setControlsOpen(true)} aria-label="Open controls">
            <span>controls</span><b>›</b>
          </button>
        )}
      </aside>

      <div className={`work-area ${plotsVisible ? 'with-plots' : 'scene-only'}`}>
        <main className="scene-panel">
          <div className="scene-transport" role="group" aria-label="Simulation transport">
            <button
              type="button"
              aria-label={simulation.snapshot.running ? 'Pause simulation' : 'Run simulation'}
              aria-pressed={simulation.snapshot.running}
              onClick={() => simulation.setRunning(!simulation.snapshot.running)}
            >
              {simulation.snapshot.running
                ? <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 2h2v8H3zm4 0h2v8H7z" /></svg>
                : <svg viewBox="0 0 12 12" aria-hidden="true"><path d="M3 2.1 9.3 6 3 9.9Z" /></svg>}
            </button>
          </div>
          <MechanismScene
            displacementM={output.displacementM}
            forceN={output.driveForceN}
            forcePeakN={config.mechanical.motorConstantNA * config.drive.currentPeakA}
            currentA={output.currentA}
            representation={representation}
            cameraView={cameraView}
            running={simulation.snapshot.running}
            showLraCurrent={showLraCurrent}
            showDriveForce={showDriveForce}
            motionScale={MOTION_SCALE}
            liveOutputRef={simulation.liveOutputRef}
          />
          {simulation.snapshot.numericalError && <div className="numerical-error" role="alert">{simulation.snapshot.numericalError}</div>}
        </main>

        {plotsVisible && (
          <section className="plot-dock" aria-label="Selected signal plots">
            <PlotStack
              samples={simulation.snapshot.samples}
              sampleRateHz={config.analysis.sampleRateHz}
              massKg={config.mechanical.massKg}
              settings={plots}
            />
          </section>
        )}
      </div>

    </div>
  )
}
