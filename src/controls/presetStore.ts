export const PRESET_SCHEMA_VERSION = 3 as const
export const PRESET_FILE_KIND = 'motion-demonstrator-presets' as const
export const DEFAULT_PRESET_STORAGE_KEY = 'motion-demonstrator.presets.v3'

export interface PresetDefinition<TConfig> {
  readonly id: string
  readonly name: string
  readonly config: TConfig
}

export interface Preset<TConfig> extends PresetDefinition<TConfig> {
  readonly source: 'built-in' | 'user'
}

export interface PresetFile<TConfig> {
  readonly kind: typeof PRESET_FILE_KIND
  readonly schemaVersion: typeof PRESET_SCHEMA_VERSION
  readonly presets: readonly PresetDefinition<TConfig>[]
}

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

export type PresetConfigGuard<TConfig> = (value: unknown) => value is TConfig

export interface PresetStoreOptions<TConfig> {
  readonly validateConfig: PresetConfigGuard<TConfig>
  readonly builtIns?: readonly PresetDefinition<TConfig>[]
  readonly storage?: StorageLike | null
  readonly storageKey?: string
}

export type PresetImportMode = 'replace' | 'merge'

export class PresetValidationError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'PresetValidationError'
  }
}

interface PresetEnvelope {
  readonly kind: typeof PRESET_FILE_KIND
  readonly schemaVersion: typeof PRESET_SCHEMA_VERSION
  readonly presets: readonly unknown[]
}

const ID_PATTERN = /^[a-z0-9][a-z0-9._-]{0,79}$/
const USER_ID_PREFIX = 'user.'
const MAX_NAME_LENGTH = 80

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value)
}

function isJsonValue(value: unknown, seen = new Set<object>()): boolean {
  if (
    value === null ||
    typeof value === 'string' ||
    typeof value === 'boolean'
  ) {
    return true
  }

  if (typeof value === 'number') return Number.isFinite(value)
  if (typeof value !== 'object') return false
  if (seen.has(value)) return false

  seen.add(value)
  const valid = Array.isArray(value)
    ? value.every((entry) => isJsonValue(entry, seen))
    : Object.getPrototypeOf(value) === Object.prototype &&
      Object.values(value).every((entry) => isJsonValue(entry, seen))
  seen.delete(value)
  return valid
}

function cloneConfig<TConfig>(config: TConfig): TConfig {
  return structuredClone(config)
}

function cloneDefinition<TConfig>(preset: PresetDefinition<TConfig>): PresetDefinition<TConfig> {
  return {
    id: preset.id,
    name: preset.name,
    config: cloneConfig(preset.config),
  }
}

function freezeDeep<T>(value: T, seen = new Set<object>()): T {
  if (typeof value !== 'object' || value === null || seen.has(value)) return value
  seen.add(value)
  for (const child of Object.values(value)) freezeDeep(child, seen)
  return Object.freeze(value)
}

function normalizeName(name: string): string {
  const normalized = name.trim().replace(/\s+/g, ' ')
  if (normalized.length === 0) throw new PresetValidationError('Preset name is required')
  if (normalized.length > MAX_NAME_LENGTH) {
    throw new PresetValidationError(`Preset name must be at most ${MAX_NAME_LENGTH} characters`)
  }
  return normalized
}

function validateId(id: unknown, requireUserPrefix: boolean): string {
  if (typeof id !== 'string' || !ID_PATTERN.test(id)) {
    throw new PresetValidationError('Preset ID is invalid')
  }
  if (requireUserPrefix && !id.startsWith(USER_ID_PREFIX)) {
    throw new PresetValidationError(`User preset ID must begin with "${USER_ID_PREFIX}"`)
  }
  return id
}

function validateDefinition<TConfig>(
  value: unknown,
  validateConfig: PresetConfigGuard<TConfig>,
  requireUserPrefix: boolean,
): PresetDefinition<TConfig> {
  if (!isRecord(value)) throw new PresetValidationError('Preset entry must be an object')

  const id = validateId(value.id, requireUserPrefix)
  if (typeof value.name !== 'string') throw new PresetValidationError('Preset name is invalid')
  const name = normalizeName(value.name)

  if (!isJsonValue(value.config) || !validateConfig(value.config)) {
    throw new PresetValidationError(`Preset "${name}" has an invalid configuration`)
  }

  return { id, name, config: cloneConfig(value.config) }
}

function assertUniqueDefinitions<TConfig>(presets: readonly PresetDefinition<TConfig>[]): void {
  const ids = new Set<string>()
  const names = new Set<string>()

  for (const preset of presets) {
    const normalizedName = preset.name.toLocaleLowerCase('en-US')
    if (ids.has(preset.id)) throw new PresetValidationError(`Duplicate preset ID: ${preset.id}`)
    if (names.has(normalizedName)) {
      throw new PresetValidationError(`Duplicate preset name: ${preset.name}`)
    }
    ids.add(preset.id)
    names.add(normalizedName)
  }
}

function parseEnvelope(value: unknown): PresetEnvelope {
  if (!isRecord(value)) throw new PresetValidationError('Preset file must contain an object')
  if (value.kind !== PRESET_FILE_KIND) {
    throw new PresetValidationError('Preset file type is not recognized')
  }
  if (value.schemaVersion !== PRESET_SCHEMA_VERSION) {
    throw new PresetValidationError(
      `Unsupported preset schema version: ${String(value.schemaVersion)}`,
    )
  }
  if (!Array.isArray(value.presets)) {
    throw new PresetValidationError('Preset file must contain a presets array')
  }
  return value as unknown as PresetEnvelope
}

export function parsePresetJson<TConfig>(
  json: string,
  validateConfig: PresetConfigGuard<TConfig>,
): PresetFile<TConfig> {
  let raw: unknown
  try {
    raw = JSON.parse(json) as unknown
  } catch {
    throw new PresetValidationError('Preset file is not valid JSON')
  }

  const envelope = parseEnvelope(raw)
  const presets = envelope.presets.map((entry) =>
    validateDefinition(entry, validateConfig, true),
  )
  assertUniqueDefinitions(presets)

  return {
    kind: PRESET_FILE_KIND,
    schemaVersion: PRESET_SCHEMA_VERSION,
    presets,
  }
}

export function serializePresetJson<TConfig>(
  presets: readonly PresetDefinition<TConfig>[],
  validateConfig: PresetConfigGuard<TConfig>,
): string {
  const validated = presets.map((preset) =>
    validateDefinition(preset, validateConfig, true),
  )
  assertUniqueDefinitions(validated)
  return `${JSON.stringify(
    {
      kind: PRESET_FILE_KIND,
      schemaVersion: PRESET_SCHEMA_VERSION,
      presets: validated,
    } satisfies PresetFile<TConfig>,
    null,
    2,
  )}\n`
}

function browserStorage(): StorageLike | null {
  if (typeof window === 'undefined') return null
  try {
    return window.localStorage
  } catch {
    return null
  }
}

function slugify(name: string): string {
  const slug = name
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase('en-US')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 60)
  return slug || 'preset'
}

function nextUserId(name: string, occupiedIds: ReadonlySet<string>): string {
  const base = `${USER_ID_PREFIX}${slugify(name)}`
  if (!occupiedIds.has(base)) return base

  let suffix = 2
  while (occupiedIds.has(`${base}-${suffix}`)) suffix += 1
  return `${base}-${suffix}`
}

export class PresetStore<TConfig> {
  readonly storageKey: string
  private readonly validateConfig: PresetConfigGuard<TConfig>
  private readonly storage: StorageLike | null
  private readonly builtIns: readonly PresetDefinition<TConfig>[]

  constructor(options: PresetStoreOptions<TConfig>) {
    this.validateConfig = options.validateConfig
    this.storage = options.storage === undefined ? browserStorage() : options.storage
    this.storageKey = options.storageKey ?? DEFAULT_PRESET_STORAGE_KEY

    const builtIns = (options.builtIns ?? []).map((preset) =>
      validateDefinition(preset, this.validateConfig, false),
    )
    assertUniqueDefinitions(builtIns)
    this.builtIns = freezeDeep(builtIns)
  }

  list(): readonly Preset<TConfig>[] {
    return [
      ...this.builtIns.map((preset) => ({
        ...cloneDefinition(preset),
        source: 'built-in' as const,
      })),
      ...this.readUsers().map((preset) => ({
        ...cloneDefinition(preset),
        source: 'user' as const,
      })),
    ]
  }

  get(id: string): Preset<TConfig> | undefined {
    return this.list().find((preset) => preset.id === id)
  }

  save(name: string, config: TConfig): Preset<TConfig> {
    const canonicalName = normalizeName(name)
    const validated = validateDefinition(
      { id: `${USER_ID_PREFIX}pending`, name: canonicalName, config },
      this.validateConfig,
      true,
    )
    const users = this.readUsers()
    const existingIndex = users.findIndex(
      (preset) => preset.name.toLocaleLowerCase('en-US') === canonicalName.toLocaleLowerCase('en-US'),
    )

    let saved: PresetDefinition<TConfig>
    if (existingIndex >= 0) {
      saved = { ...validated, id: users[existingIndex].id }
      users[existingIndex] = saved
    } else {
      const occupiedIds = new Set([
        ...this.builtIns.map((preset) => preset.id),
        ...users.map((preset) => preset.id),
      ])
      saved = { ...validated, id: nextUserId(canonicalName, occupiedIds) }
      users.push(saved)
    }

    this.writeUsers(users)
    return { ...cloneDefinition(saved), source: 'user' }
  }

  rename(id: string, name: string): Preset<TConfig> {
    this.assertUserId(id)
    const canonicalName = normalizeName(name)
    const users = this.readUsers()
    const index = users.findIndex((preset) => preset.id === id)
    if (index < 0) throw new PresetValidationError(`User preset not found: ${id}`)
    if (
      users.some(
        (preset, presetIndex) =>
          presetIndex !== index &&
          preset.name.toLocaleLowerCase('en-US') === canonicalName.toLocaleLowerCase('en-US'),
      )
    ) {
      throw new PresetValidationError(`Preset name already exists: ${canonicalName}`)
    }

    const renamed = { ...users[index], name: canonicalName }
    users[index] = renamed
    this.writeUsers(users)
    return { ...cloneDefinition(renamed), source: 'user' }
  }

  remove(id: string): boolean {
    this.assertUserId(id)
    const users = this.readUsers()
    const remaining = users.filter((preset) => preset.id !== id)
    if (remaining.length === users.length) return false
    this.writeUsers(remaining)
    return true
  }

  clearUsers(): void {
    if (this.storage) this.storage.removeItem(this.storageKey)
  }

  exportJson(): string {
    return serializePresetJson(this.readUsers(), this.validateConfig)
  }

  importJson(json: string, mode: PresetImportMode = 'replace'): readonly Preset<TConfig>[] {
    const incoming = parsePresetJson(json, this.validateConfig).presets.map(cloneDefinition)
    let next = incoming

    if (mode === 'merge') {
      const merged = new Map(this.readUsers().map((preset) => [preset.id, preset]))
      for (const preset of incoming) merged.set(preset.id, preset)
      next = [...merged.values()]
      assertUniqueDefinitions(next)
    }

    const builtInIds = new Set(this.builtIns.map((preset) => preset.id))
    for (const preset of next) {
      if (builtInIds.has(preset.id)) {
        throw new PresetValidationError(`User preset conflicts with built-in ID: ${preset.id}`)
      }
    }

    this.writeUsers(next)
    return next.map((preset) => ({ ...cloneDefinition(preset), source: 'user' as const }))
  }

  private assertUserId(id: string): void {
    if (this.builtIns.some((preset) => preset.id === id)) {
      throw new PresetValidationError('Built-in presets cannot be changed')
    }
    validateId(id, true)
  }

  private readUsers(): PresetDefinition<TConfig>[] {
    if (!this.storage) return []
    const stored = this.storage.getItem(this.storageKey)
    if (stored === null) return []
    return parsePresetJson(stored, this.validateConfig).presets.map(cloneDefinition)
  }

  private writeUsers(presets: readonly PresetDefinition<TConfig>[]): void {
    if (!this.storage) return
    const serialized = serializePresetJson(presets, this.validateConfig)
    this.storage.setItem(this.storageKey, serialized)
  }
}
