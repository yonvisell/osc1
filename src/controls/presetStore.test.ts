import { describe, expect, it } from 'vitest'
import {
  DEFAULT_PRESET_STORAGE_KEY,
  PRESET_FILE_KIND,
  PRESET_SCHEMA_VERSION,
  PresetStore,
  PresetValidationError,
  parsePresetJson,
  type StorageLike,
} from './presetStore'

interface DemoConfig {
  frequencyHz: number
  showPlots: boolean
  nested: { gain: number }
}

function isDemoConfig(value: unknown): value is DemoConfig {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false
  const candidate = value as Record<string, unknown>
  if (
    typeof candidate.frequencyHz !== 'number' ||
    !Number.isFinite(candidate.frequencyHz) ||
    typeof candidate.showPlots !== 'boolean' ||
    typeof candidate.nested !== 'object' ||
    candidate.nested === null ||
    Array.isArray(candidate.nested)
  ) {
    return false
  }
  return typeof (candidate.nested as Record<string, unknown>).gain === 'number'
}

class MemoryStorage implements StorageLike {
  readonly values = new Map<string, string>()
  setCalls = 0

  getItem(key: string): string | null {
    return this.values.get(key) ?? null
  }

  setItem(key: string, value: string): void {
    this.setCalls += 1
    this.values.set(key, value)
  }

  removeItem(key: string): void {
    this.values.delete(key)
  }
}

const CONFIG: DemoConfig = {
  frequencyHz: 1,
  showPlots: true,
  nested: { gain: 0.02 },
}

describe('PresetStore', () => {
  it('keeps supplied built-ins immutable and returns defensive copies', () => {
    const builtIn = { id: 'builtin.reference', name: 'Reference', config: CONFIG }
    const store = new PresetStore({
      builtIns: [builtIn],
      storage: new MemoryStorage(),
      validateConfig: isDemoConfig,
    })

    const listed = store.list()[0]
    listed.config.nested.gain = 9

    expect(store.get('builtin.reference')?.config.nested.gain).toBe(0.02)
    expect(builtIn.config.nested.gain).toBe(0.02)
    expect(() => store.remove('builtin.reference')).toThrow('Built-in presets cannot be changed')
  })

  it('uses stable name-derived IDs and updates an existing name', () => {
    const storage = new MemoryStorage()
    const store = new PresetStore({ storage, validateConfig: isDemoConfig })

    expect(store.save(' Low tone ', CONFIG).id).toBe('user.low-tone')
    expect(store.save('Low/tone alt', CONFIG).id).toBe('user.low-tone-alt')
    expect(store.save('Low tone', { ...CONFIG, frequencyHz: 2 }).id).toBe('user.low-tone')
    expect(store.list().filter((preset) => preset.source === 'user')).toHaveLength(2)
    expect(store.get('user.low-tone')?.config.frequencyHz).toBe(2)
  })

  it('resolves deterministic slug collisions', () => {
    const store = new PresetStore({ storage: new MemoryStorage(), validateConfig: isDemoConfig })

    expect(store.save('A/B', CONFIG).id).toBe('user.a-b')
    expect(store.save('A - B', CONFIG).id).toBe('user.a-b-2')
  })

  it('round-trips exported user presets without including built-ins', () => {
    const first = new PresetStore({
      builtIns: [{ id: 'builtin.reference', name: 'Reference', config: CONFIG }],
      storage: new MemoryStorage(),
      validateConfig: isDemoConfig,
    })
    first.save('Burst', { ...CONFIG, frequencyHz: 2 })

    const json = first.exportJson()
    const parsed = parsePresetJson(json, isDemoConfig)
    expect(parsed.presets.map((preset) => preset.name)).toEqual(['Burst'])

    const second = new PresetStore({ storage: new MemoryStorage(), validateConfig: isDemoConfig })
    second.importJson(json)
    expect(second.get('user.burst')?.config.frequencyHz).toBe(2)
  })

  it.each([
    ['malformed JSON', '{'],
    [
      'wrong schema',
      JSON.stringify({ kind: PRESET_FILE_KIND, schemaVersion: 99, presets: [] }),
    ],
    [
      'invalid config',
      JSON.stringify({
        kind: PRESET_FILE_KIND,
        schemaVersion: PRESET_SCHEMA_VERSION,
        presets: [{ id: 'user.bad', name: 'Bad', config: { frequencyHz: 'fast' } }],
      }),
    ],
  ])('rejects %s without overwriting current presets', (_label, invalidJson) => {
    const storage = new MemoryStorage()
    const store = new PresetStore({ storage, validateConfig: isDemoConfig })
    store.save('Keep', CONFIG)
    const before = storage.getItem(store.storageKey)
    const callsBefore = storage.setCalls

    expect(() => store.importJson(invalidJson)).toThrow(PresetValidationError)
    expect(storage.getItem(store.storageKey)).toBe(before)
    expect(storage.setCalls).toBe(callsBefore)
  })

  it('does not overwrite malformed persisted data during a save', () => {
    const storage = new MemoryStorage()
    storage.values.set(DEFAULT_PRESET_STORAGE_KEY, 'not-json')
    const store = new PresetStore({ storage, validateConfig: isDemoConfig })

    expect(() => store.save('New', CONFIG)).toThrow(PresetValidationError)
    expect(storage.getItem(store.storageKey)).toBe('not-json')
    expect(storage.setCalls).toBe(0)
  })
})
