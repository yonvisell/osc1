import { useCallback, useEffect, useRef, useState } from 'react'
import { DrivenOscillatorSimulator, type SimulationSnapshot } from '../physics/simulator'
import type { AppConfig } from '../physics/types'

export function useSimulation(config: AppConfig) {
  const simulatorRef = useRef<DrivenOscillatorSimulator | null>(null)
  if (!simulatorRef.current) simulatorRef.current = new DrivenOscillatorSimulator(config)
  const [snapshot, setSnapshot] = useState<SimulationSnapshot>(() => simulatorRef.current!.snapshot())
  const liveOutputRef = useRef(simulatorRef.current.outputSnapshot())
  const [runRequested, setRunRequested] = useState(true)

  useEffect(() => {
    const simulator = simulatorRef.current!
    simulator.updateConfig(config)
    simulator.setRunning(runRequested)
    const nextSnapshot = simulator.snapshot()
    liveOutputRef.current = nextSnapshot.output
    setSnapshot(nextSnapshot)
  }, [config, runRequested])

  useEffect(() => {
    let frame = 0
    let previousMs = performance.now()
    let lastPublishMs = previousMs
    const tick = (nowMs: number) => {
      const simulator = simulatorRef.current!
      const elapsedS = Math.max(0, (nowMs - previousMs) / 1000)
      previousMs = nowMs
      simulator.advance(elapsedS)
      liveOutputRef.current = simulator.outputSnapshot()
      if (nowMs - lastPublishMs >= 50) {
        setSnapshot(simulator.snapshot())
        lastPublishMs = nowMs
      }
      frame = requestAnimationFrame(tick)
    }
    frame = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(frame)
  }, [])

  const setRunning = useCallback((next: boolean) => {
    simulatorRef.current!.setRunning(next)
    setRunRequested(next)
    const nextSnapshot = simulatorRef.current!.snapshot()
    liveOutputRef.current = nextSnapshot.output
    setSnapshot(nextSnapshot)
  }, [])

  const reset = useCallback(() => {
    simulatorRef.current!.reset()
    simulatorRef.current!.setRunning(runRequested)
    const nextSnapshot = simulatorRef.current!.snapshot()
    liveOutputRef.current = nextSnapshot.output
    setSnapshot(nextSnapshot)
  }, [runRequested])

  return { snapshot, running: snapshot.running, liveOutputRef, setRunning, reset }
}
