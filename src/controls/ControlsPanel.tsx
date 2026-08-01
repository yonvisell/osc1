import { useEffect, useState, type ChangeEvent, type KeyboardEvent } from 'react'
import { PARAMETER_LIMITS, type AppConfig, type DriveMode } from '../physics/types'
import {
  normalizePlotSettings,
  PLOT_LIMITS,
  type PlotId,
  type PlotSettings,
  type PresetConfig,
  type Representation,
} from '../app/state'
import type { CameraView } from '../rendering/MechanismScene'
import type { Preset } from './presetStore'

function clamp(value: number, min: number, max: number, fallback: number): number {
  if (!Number.isFinite(value)) return fallback
  return Math.max(min, Math.min(max, value))
}

function formatted(value: number, digits: number): string {
  if (!Number.isFinite(value)) return ''
  const absolute = Math.abs(value)
  if (absolute > 0 && (absolute < 10 ** -digits || absolute >= 1e6)) {
    return value.toExponential(Math.min(4, Math.max(1, digits)))
  }
  return String(Number(value.toFixed(digits)))
}

interface FiniteNumberInputProps {
  label: string
  value: number
  min: number
  max: number
  step: number
  digits?: number
  onCommit: (value: number) => void
}

function FiniteNumberInput({
  label,
  value,
  min,
  max,
  step,
  digits = 3,
  onCommit,
}: FiniteNumberInputProps) {
  const [draft, setDraft] = useState(() => formatted(value, digits))

  useEffect(() => {
    setDraft(formatted(value, digits))
  }, [digits, value])

  const commit = (rawValue = draft) => {
    const parsed = rawValue.trim() === '' ? Number.NaN : Number(rawValue)
    const next = clamp(parsed, min, max, value)
    setDraft(formatted(next, digits))
    if (next !== value) onCommit(next)
  }

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === 'Enter') event.currentTarget.blur()
    if (event.key === 'Escape') {
      setDraft(formatted(value, digits))
      event.currentTarget.blur()
    }
  }

  return (
    <input
      aria-label={label}
      type="number"
      value={draft}
      min={min}
      max={max}
      step={step}
      onChange={(event) => setDraft(event.target.value)}
      onBlur={(event) => commit(event.currentTarget.value)}
      onKeyDown={handleKeyDown}
    />
  )
}

interface RangeFieldProps {
  label: string
  value: number
  min: number
  max: number
  step: number
  unit?: string
  scale?: 'linear' | 'log'
  digits?: number
  onChange: (value: number) => void
}

function RangeField({
  label,
  value,
  min,
  max,
  step,
  unit = '',
  scale = 'linear',
  digits = 2,
  onChange,
}: RangeFieldProps) {
  const safeValue = clamp(value, min, max, min)
  const positiveFloor = Math.max(step, 1e-9)
  const zeroStop = 0.04
  const normalized = scale === 'log'
    ? min === 0
      ? safeValue <= 0
        ? 0
        : zeroStop + (1 - zeroStop) * (
          (Math.log(Math.max(safeValue, positiveFloor)) - Math.log(positiveFloor)) /
          (Math.log(max) - Math.log(positiveFloor))
        )
      : (Math.log(Math.max(safeValue, min)) - Math.log(min)) / (Math.log(max) - Math.log(min))
    : (safeValue - min) / (max - min)
  const sliderValue = clamp(normalized, 0, 1, 0)
  const fromSlider = (position: number) => {
    if (scale !== 'log') return min + (max - min) * position
    if (min > 0) return min * (max / min) ** position
    if (position < zeroStop / 2) return 0
    const positivePosition = clamp((position - zeroStop) / (1 - zeroStop), 0, 1, 0)
    return positiveFloor * (max / positiveFloor) ** positivePosition
  }
  const snapToStep = (next: number) => {
    if (!(step > 0)) return next
    const snapped = min + Math.round((next - min) / step) * step
    return Number(snapped.toPrecision(12))
  }
  const sliderStep = scale === 'linear'
    ? Math.max(0.0001, Math.min(1, step / Math.max(step, max - min)))
    : 0.001

  return (
    <label className="range-field">
      <span className="field-line">
        <span>{label}</span>
        <span className="number-wrap">
          <FiniteNumberInput
            label={label}
            value={safeValue}
            min={min}
            max={max}
            step={step}
            digits={digits}
            onCommit={onChange}
          />
          {unit && <span>{unit}</span>}
        </span>
      </span>
      <input
        className="slim-range"
        aria-label={`${label} slider`}
        type="range"
        min={0}
        max={1}
        step={sliderStep}
        value={sliderValue}
        onChange={(event) => {
          const position = clamp(Number(event.target.value), 0, 1, sliderValue)
          onChange(clamp(snapToStep(fromSlider(position)), min, max, safeValue))
        }}
      />
    </label>
  )
}

interface DualRangeFieldProps {
  label: string
  lower: number
  upper: number
  hardMin: number
  hardMax: number
  minSpan: number
  unit: string
  logarithmic: boolean
  onChange: (lower: number, upper: number) => void
}

function DualRangeField({
  label,
  lower,
  upper,
  hardMin,
  hardMax,
  minSpan,
  unit,
  logarithmic,
  onChange,
}: DualRangeFieldProps) {
  const safeHardMin = logarithmic ? Math.max(0.0001, hardMin) : hardMin
  const safeLower = clamp(lower, safeHardMin, hardMax - minSpan, safeHardMin)
  const safeUpper = clamp(upper, safeLower + minSpan, hardMax, hardMax)
  const toPosition = (value: number) => logarithmic
    ? (Math.log(value) - Math.log(safeHardMin)) / (Math.log(hardMax) - Math.log(safeHardMin))
    : (value - safeHardMin) / (hardMax - safeHardMin)
  const fromPosition = (position: number) => logarithmic
    ? safeHardMin * (hardMax / safeHardMin) ** position
    : safeHardMin + (hardMax - safeHardMin) * position
  const lowerPosition = clamp(toPosition(safeLower), 0, 1, 0)
  const upperPosition = clamp(toPosition(safeUpper), 0, 1, 1)

  return (
    <div className="dual-range-field">
      <div className="dual-range-line">
        <span>{label}</span>
        <output>{formatted(safeLower, 3)}–{formatted(safeUpper, 3)} {unit}</output>
      </div>
      <div className="dual-range-track">
        <div
          className="dual-range-fill"
          style={{ left: `${lowerPosition * 100}%`, right: `${(1 - upperPosition) * 100}%` }}
        />
        <input
          type="range"
          aria-label={`${label} minimum`}
          min={0}
          max={1}
          step={0.001}
          value={lowerPosition}
          onChange={(event) => {
            const next = Math.min(fromPosition(Number(event.target.value)), safeUpper - minSpan)
            onChange(next, safeUpper)
          }}
        />
        <input
          type="range"
          aria-label={`${label} maximum`}
          min={0}
          max={1}
          step={0.001}
          value={upperPosition}
          onChange={(event) => {
            const next = Math.max(fromPosition(Number(event.target.value)), safeLower + minSpan)
            onChange(safeLower, next)
          }}
        />
      </div>
    </div>
  )
}

const PLOT_CHOICES: Array<{ id: PlotId; label: string }> = [
  { id: 'force', label: 'force' },
  { id: 'displacement', label: 'displacement' },
  { id: 'current', label: 'current' },
  { id: 'reactive-power', label: 'reactive power pₖ' },
  { id: 'acceleration-spectrum', label: 'acceleration spectrum' },
  { id: 'displacement-spectrum', label: 'displacement spectrum' },
]

interface ControlsPanelProps {
  config: AppConfig
  plots: PlotSettings
  representation: Representation
  showLraCurrent: boolean
  showDriveForce: boolean
  cameraView: CameraView
  recordingMovie: boolean
  movieDurationS: number
  captureStatus: string
  presets: readonly Preset<PresetConfig>[]
  selectedPresetId: string
  presetName: string
  presetStatus: string
  spectrumWarning: string
  onConfig: (config: AppConfig) => void
  onPlots: (plots: PlotSettings) => void
  onRepresentation: (representation: Representation) => void
  onShowLraCurrent: (visible: boolean) => void
  onShowDriveForce: (visible: boolean) => void
  onCameraView: (view: CameraView) => void
  onReset: () => void
  onCollapse: () => void
  onPresetSelect: (id: string) => void
  onPresetName: (name: string) => void
  onPresetSave: () => void
  onPresetDelete: () => void
  onPresetExport: () => void
  onPresetImport: (file: File) => void
  onMovieDuration: (durationS: number) => void
  onExportImage: () => void
  onExportImageWithPlots: () => void
  onExportMovie: () => void
  onExportMovieWithPlots: () => void
}

export function ControlsPanel({
  config,
  plots,
  representation,
  showLraCurrent,
  showDriveForce,
  cameraView,
  recordingMovie,
  movieDurationS,
  captureStatus,
  presets,
  selectedPresetId,
  presetName,
  presetStatus,
  spectrumWarning,
  onConfig,
  onPlots,
  onRepresentation,
  onShowLraCurrent,
  onShowDriveForce,
  onCameraView,
  onReset,
  onCollapse,
  onPresetSelect,
  onPresetName,
  onPresetSave,
  onPresetDelete,
  onPresetExport,
  onPresetImport,
  onMovieDuration,
  onExportImage,
  onExportImageWithPlots,
  onExportMovie,
  onExportMovieWithPlots,
}: ControlsPanelProps) {
  const updateMechanical = (patch: Partial<AppConfig['mechanical']>) =>
    onConfig({ ...config, mechanical: { ...config.mechanical, ...patch } })
  const updateDrive = (patch: Partial<AppConfig['drive']>) =>
    onConfig({ ...config, drive: { ...config.drive, ...patch } })
  const updateAnalysis = (patch: Partial<AppConfig['analysis']>) =>
    onConfig({ ...config, analysis: { ...config.analysis, ...patch } })
  const updatePlot = (patch: Partial<PlotSettings>) =>
    onPlots(normalizePlotSettings({ ...plots, ...patch }))
  const maximumAccurateDriveHz = config.simulationRateHz / 20
  const maximumFmCarrierHz = Math.min(
    PARAMETER_LIMITS.frequencyHz[1],
    maximumAccurateDriveHz / 2 ** config.drive.fmDepthOctaves,
  )
  const maximumFmDepthOctaves = Math.max(
    0,
    Math.min(
      PARAMETER_LIMITS.fmDepthOctaves[1],
      config.drive.frequencyHz > 0
        ? Math.log2(maximumAccurateDriveHz / config.drive.frequencyHz)
        : PARAMETER_LIMITS.fmDepthOctaves[1],
    ),
  )

  const changeDriveMode = (mode: DriveMode) => {
    if (mode !== 'fm') {
      updateDrive({ mode })
      return
    }
    updateDrive({ mode, frequencyHz: Math.min(config.drive.frequencyHz, maximumFmCarrierHz) })
  }

  const importFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0]
    if (file) onPresetImport(file)
    event.target.value = ''
  }

  return (
    <div className="controls-panel">
      <div className="controls-cap">
        <span>controls</span>
        <button type="button" className="controls-cap__collapse" onClick={onCollapse} aria-label="Collapse controls"><b aria-hidden="true">‹</b></button>
      </div>

      <div className="control-scroll">
        <div className="camera-control">
          <div className="camera-row" role="group" aria-label="Camera view">
            {(['perspective', 'front', 'top'] as const).map((view) => (
              <button key={view} type="button" aria-pressed={cameraView === view} onClick={() => onCameraView(view)}>{view}</button>
            ))}
          </div>
          <p>(Or rotate/zoom using mouse)</p>
        </div>

        <section className="control-block" aria-label="Presets">
          <span className="block-label">preset</span>
          <select value={selectedPresetId} aria-label="preset" onChange={(event) => onPresetSelect(event.target.value)}>
            <option value="">select</option>
            {presets.map((preset) => <option key={preset.id} value={preset.id}>{preset.name}</option>)}
          </select>
          <div className="compact-row preset-save-row">
            <input value={presetName} maxLength={80} placeholder="name" aria-label="Preset name" onChange={(event) => onPresetName(event.target.value)} />
            <button type="button" onClick={onPresetSave}>save</button>
            <button type="button" onClick={onPresetDelete} disabled={!selectedPresetId.startsWith('user.')}>del</button>
          </div>
          <div className="compact-row">
            <button type="button" onClick={onPresetExport}>export</button>
            <label className="file-button">import<input type="file" accept="application/json,.json" onChange={importFile} /></label>
            <span className="micro-status" role="status">{presetStatus}</span>
          </div>
        </section>

        <section className="control-block" aria-label="Drive signal">
          <span className="block-label">drive signal</span>
          <label className="select-line"><span>pattern</span><select value={config.drive.mode} aria-label="pattern" onChange={(event) => changeDriveMode(event.target.value as DriveMode)}>
            <option value="sine">sinusoidal</option>
            <option value="burst">periodic burst</option>
            <option value="alternating">alternating tones</option>
            <option value="fm">smooth FM</option>
            <option value="sweep">log sweep</option>
          </select></label>
          <RangeField label="current" value={config.drive.currentPeakA * 1000} min={0} max={400} step={0.1} unit="mA pk" scale="log" digits={2} onChange={(value) => updateDrive({ currentPeakA: value / 1000 })} />

          {config.drive.mode !== 'sweep' && (
            <RangeField label={config.drive.mode === 'fm' ? 'carrier' : 'frequency'} value={config.drive.frequencyHz} min={0} max={config.drive.mode === 'fm' ? maximumFmCarrierHz : 200} step={0.01} unit="Hz" scale="log" digits={3} onChange={(frequencyHz) => updateDrive({ frequencyHz })} />
          )}

          {config.drive.mode === 'burst' && <>
            <RangeField label="tone on" value={config.drive.burstOnS} min={0.05} max={20} step={0.05} unit="s" digits={2} onChange={(burstOnS) => updateDrive({ burstOnS })} />
            <RangeField label="duty" value={config.drive.dutyCycle * 100} min={5} max={100} step={1} unit="%" digits={0} onChange={(value) => updateDrive({ dutyCycle: value / 100 })} />
          </>}

          {config.drive.mode === 'alternating' && <>
            <RangeField label="second tone" value={config.drive.alternateFrequencyHz} min={0} max={200} step={0.01} unit="Hz" scale="log" digits={3} onChange={(alternateFrequencyHz) => updateDrive({ alternateFrequencyHz })} />
            <RangeField label="dwell" value={config.drive.dwellS} min={0.05} max={20} step={0.05} unit="s" digits={2} onChange={(dwellS) => updateDrive({ dwellS })} />
          </>}

          {config.drive.mode === 'fm' && <>
            <RangeField label="depth" value={config.drive.fmDepthOctaves} min={0} max={maximumFmDepthOctaves} step={0.01} unit="oct" digits={2} onChange={(fmDepthOctaves) => updateDrive({
              fmDepthOctaves,
              frequencyHz: Math.min(config.drive.frequencyHz, maximumAccurateDriveHz / 2 ** fmDepthOctaves),
            })} />
            <RangeField label="rate" value={config.drive.fmRateHz} min={0.01} max={10} step={0.01} unit="Hz" scale="log" digits={3} onChange={(fmRateHz) => updateDrive({ fmRateHz })} />
          </>}

          {config.drive.mode === 'sweep' && <>
            <RangeField label="start" value={config.drive.fMinHz} min={0.01} max={Math.max(0.01, config.drive.fMaxHz - 0.01)} step={0.01} unit="Hz" scale="log" digits={3} onChange={(fMinHz) => updateDrive({ fMinHz })} />
            <RangeField label="end" value={config.drive.fMaxHz} min={Math.min(200, config.drive.fMinHz + 0.01)} max={200} step={0.01} unit="Hz" scale="log" digits={3} onChange={(fMaxHz) => updateDrive({ fMaxHz })} />
            <RangeField label="duration" value={config.drive.sweepDurationS} min={0.25} max={60} step={0.05} unit="s" scale="log" digits={2} onChange={(sweepDurationS) => updateDrive({ sweepDurationS })} />
          </>}
        </section>

        <section className="control-block" aria-label="Mechanics">
          <span className="block-label">mechanics</span>
          <RangeField label="resonant frequency" value={config.mechanical.resonanceHz} min={0.01} max={200} step={0.01} unit="Hz" scale="log" digits={3} onChange={(resonanceHz) => updateMechanical({ resonanceHz })} />
          <RangeField label="Q" value={config.mechanical.mechanicalQ} min={0.01} max={30} step={0.01} digits={2} onChange={(mechanicalQ) => updateMechanical({ mechanicalQ })} />
          <RangeField label="moving mass" value={config.mechanical.massKg * 1000} min={0.25} max={250} step={0.01} unit="g" scale="log" digits={2} onChange={(value) => updateMechanical({ massKg: value / 1000 })} />
          <RangeField label="motor factor" value={config.mechanical.motorConstantNA} min={0.01} max={2} step={0.01} unit="N/A" scale="log" digits={3} onChange={(motorConstantNA) => updateMechanical({ motorConstantNA })} />
        </section>

        <section className="control-block" aria-label="View">
          <span className="block-label">view</span>
          <div className="segment" role="group" aria-label="Mechanism representation">
            <button type="button" aria-pressed={representation === 'simple'} onClick={() => onRepresentation('simple')}>simple</button>
            <button type="button" aria-pressed={representation === 'minimal'} onClick={() => onRepresentation('minimal')}>minimal</button>
            <button type="button" aria-pressed={representation === 'planar-lra'} onClick={() => onRepresentation('planar-lra')}>planar LRA</button>
          </div>
          <label className="check-line"><input type="checkbox" checked={showDriveForce} onChange={(event) => onShowDriveForce(event.target.checked)} /><span>drive force</span></label>
          {representation === 'planar-lra' && (
            <label className="check-line"><input type="checkbox" checked={showLraCurrent} onChange={(event) => onShowLraCurrent(event.target.checked)} /><span>current flow</span></label>
          )}
          <label className="check-line"><input type="checkbox" checked={plots.panelVisible} onChange={(event) => updatePlot({ panelVisible: event.target.checked })} /><span>plots</span></label>
          <div className="check-grid">
            {PLOT_CHOICES.map((choice) => <label className="check-line" key={choice.id}>
              <input
                type="checkbox"
                checked={plots.selected[choice.id]}
                onChange={(event) => updatePlot({ selected: { ...plots.selected, [choice.id]: event.target.checked } })}
              />
              <span>{choice.label}</span>
            </label>)}
          </div>
        </section>

        <section className="control-block domains" aria-label="Plot scales">
          <span className="block-label">plot scales</span>
          <label className="check-line"><input type="checkbox" checked={plots.autoScaleY} onChange={(event) => updatePlot({ autoScaleY: event.target.checked })} /><span>slow auto y</span></label>
          <RangeField label="strip time" value={plots.timeWindowS} min={PLOT_LIMITS.timeWindowS[0]} max={PLOT_LIMITS.timeWindowS[1]} step={0.1} unit="s" scale="log" digits={2} onChange={(timeWindowS) => updatePlot({ timeWindowS })} />
          <RangeField label="current y ±" value={plots.currentRangeA * 1000} min={PLOT_LIMITS.currentRangeA[0] * 1000} max={PLOT_LIMITS.currentRangeA[1] * 1000} step={0.01} unit="mA" scale="log" digits={2} onChange={(value) => updatePlot({ currentRangeA: value / 1000 })} />
          <RangeField label="force y ±" value={plots.forceRangeN * 1000} min={PLOT_LIMITS.forceRangeN[0] * 1000} max={PLOT_LIMITS.forceRangeN[1] * 1000} step={0.01} unit="mN" scale="log" digits={2} onChange={(value) => updatePlot({ forceRangeN: value / 1000 })} />
          <RangeField label="displacement y ±" value={plots.displacementRangeMm} min={PLOT_LIMITS.displacementRangeMm[0]} max={PLOT_LIMITS.displacementRangeMm[1]} step={0.001} unit="mm" scale="log" digits={3} onChange={(displacementRangeMm) => updatePlot({ displacementRangeMm })} />
          <RangeField label="power y ±" value={plots.powerRangeW * 1e6} min={PLOT_LIMITS.powerRangeW[0] * 1e6} max={PLOT_LIMITS.powerRangeW[1] * 1e6} step={0.001} unit="µW" scale="log" digits={3} onChange={(value) => updatePlot({ powerRangeW: value / 1e6 })} />
          <DualRangeField
            label="frequency x"
            lower={plots.frequencyMinHz}
            upper={plots.frequencyMaxHz}
            hardMin={plots.spectrumLogX ? 0.0001 : 0}
            hardMax={200}
            minSpan={0.01}
            unit="Hz"
            logarithmic={plots.spectrumLogX}
            onChange={(frequencyMinHz, frequencyMaxHz) => updatePlot({ frequencyMinHz, frequencyMaxHz })}
          />
          <RangeField label="accel. y max" value={plots.accelerationMax} min={1e-6} max={PLOT_LIMITS.accelerationMagnitude[1]} step={0.001} unit="m/s²" scale="log" digits={3} onChange={(accelerationMax) => updatePlot({ accelerationMin: plots.spectrumLogY ? 1e-6 : 0, accelerationMax })} />
          <RangeField label="disp. FFT y max" value={plots.displacementSpectrumMaxMm} min={1e-6} max={PLOT_LIMITS.displacementMagnitudeMm[1]} step={0.001} unit="mm" scale="log" digits={3} onChange={(displacementSpectrumMaxMm) => updatePlot({ displacementSpectrumMinMm: plots.spectrumLogY ? 1e-6 : 0, displacementSpectrumMaxMm })} />
          <div className="compact-row axis-toggles">
            <span>spectrum</span>
            <label className="check-line"><input type="checkbox" checked={plots.spectrumLogX} onChange={(event) => updatePlot({ spectrumLogX: event.target.checked, frequencyMinHz: event.target.checked ? Math.max(plots.frequencyMinHz, 0.01) : plots.frequencyMinHz })} /><span>x log</span></label>
            <label className="check-line"><input type="checkbox" checked={plots.spectrumLogY} onChange={(event) => updatePlot({ spectrumLogY: event.target.checked, accelerationMin: event.target.checked ? 1e-6 : 0, displacementSpectrumMinMm: event.target.checked ? 1e-6 : 0 })} /><span>y log</span></label>
          </div>
        </section>

        <section className="control-block" aria-label="Analysis">
          <span className="block-label">analysis</span>
          {spectrumWarning && <span className="warning-line">{spectrumWarning}</span>}
          <RangeField label="analysis window" value={plots.analysisWindowS} min={PLOT_LIMITS.analysisWindowS[0]} max={PLOT_LIMITS.analysisWindowS[1]} step={0.1} unit="s" scale="log" digits={2} onChange={(analysisWindowS) => updatePlot({ analysisWindowS })} />
          <label className="select-line"><span>sample rate</span><select aria-label="sample rate" value={config.analysis.sampleRateHz} onChange={(event) => updateAnalysis({ sampleRateHz: Number(event.target.value) })}>
            {[64, 128, 256, 512, 1024].map((rate) => <option key={rate} value={rate}>{rate} Hz</option>)}
          </select></label>
        </section>

        <section className="control-block" aria-label="Export">
          <span className="block-label">export</span>
          <RangeField label="movie duration" value={movieDurationS} min={1} max={30} step={1} unit="s" digits={0} onChange={onMovieDuration} />
          <div className="export-row">
            <button type="button" onClick={onExportImage}>export image</button>
            <button type="button" onClick={onExportImageWithPlots}>image with plots</button>
            <button type="button" disabled={recordingMovie} onClick={onExportMovie}>export movie</button>
            <button type="button" disabled={recordingMovie} onClick={onExportMovieWithPlots}>movie with plots</button>
          </div>
          <span className="micro-status" role="status">{captureStatus}</span>
        </section>

        <div className="reset-state-row">
          <button type="button" onClick={onReset}>reset state</button>
        </div>

        <section className="control-block readme-inline" aria-label="README">
          <span className="block-label">readme</span>
          <dl>
            <dt>current</dt><dd>peak drive; F = Kᵢi</dd>
            <dt>f₀, Q</dt><dd>resonant frequency; mω₀/c</dd>
            <dt>pₖ</dt><dd>signed kinetic-energy flow m·a·v</dd>
            <dt>FFT</dt><dd>Hann; one-sided magnitude; ≥8× zero pad</dd>
            <dt>LRA</dt><dd>schematic geometry; identical dynamics</dd>
            <dt>view</dt><dd>x motion; z up; 1× motion; drag perspective to orbit</dd>
            <dt>arrow</dt><dd>drive force F = Kᵢi; length / selected peak</dd>
            <dt>presets</dt><dd>local storage; JSON import/export</dd>
          </dl>
          <div className="key-row"><kbd>space</kbd> run/pause <kbd>R</kbd> reset <kbd>C</kbd> controls</div>
        </section>
      </div>
    </div>
  )
}
