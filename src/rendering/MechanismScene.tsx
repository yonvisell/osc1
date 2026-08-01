import { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'

export type MechanismRepresentation = 'simple' | 'minimal' | 'planar-lra'
export type CameraView = 'perspective' | 'front' | 'top'

export interface MechanismSceneProps {
  displacementM: number
  forceN: number
  forcePeakN: number
  currentA: number
  representation: MechanismRepresentation
  cameraView: CameraView
  running: boolean
  showLraCurrent: boolean
  showDriveForce: boolean
  motionScale: number
  liveOutputRef?: {
    readonly current: {
      displacementM: number
      driveForceN: number
      currentA: number
    }
  }
}

interface DynamicRepresentation {
  group: THREE.Group
  movingGroup: THREE.Group
  springs: readonly SpringLink[]
  forceArrow: OpenArrow
  forceArrowCenterX: number
  forceArrowHeightZ: number
  forceArrowTopDepthY: number
  currentFlow?: CurrentFlow
}

interface OpenArrow {
  group: THREE.Group
  shaft: THREE.Mesh
  head: readonly THREE.Mesh[]
  length: number
  direction: number
  magnitudeFraction: number
}

interface ForceLabel {
  sprite: THREE.Sprite
  texture: THREE.CanvasTexture
  pixelWidth: number
  pixelHeight: number
}

interface CurrentFlow {
  curves: readonly [THREE.CurvePath<THREE.Vector3>, THREE.CurvePath<THREE.Vector3>]
  particles: readonly [THREE.InstancedMesh, THREE.InstancedMesh]
  phaseOffsets: readonly [Float64Array, Float64Array]
  phase: number
}

interface SpringAssembly {
  mesh: THREE.InstancedMesh
  update: (startX: number, endX: number, centerY: number, centerZ: number) => void
}

interface SpringLink {
  assembly: SpringAssembly
  startAtRestX: number
  endAtRestX: number
  startMoves: boolean
  endMoves: boolean
  centerY: number
  centerZ: number
}

const HELIX_SEGMENTS = 192
const SPRING_INSTANCE_COUNT = HELIX_SEGMENTS + 2
const SPRING_TURNS = 9
// Constant linear mapping: visual motion is never normalized to the live signal.
export const SCENE_UNITS_PER_METER = 80
const FORCE_ARROW_MAX_LENGTH = 0.92
const FORCE_ARROW_MIN_VISIBLE_LENGTH = 0.08
const FORCE_ARROW_RADIUS_PX = 1.5
const FORCE_LABEL_FONT_PX = 9.5
const FORCE_LABEL_HEIGHT_PX = 15
const FORCE_LABEL_OFFSET_PX = 22
const Y_AXIS = new THREE.Vector3(0, 1, 0)

interface ViewBounds {
  min: readonly [number, number, number]
  max: readonly [number, number, number]
  topMaxY: number
  perspectiveDirection: readonly [number, number, number]
}

const VIEW_BOUNDS: Record<MechanismRepresentation, ViewBounds> = {
  simple: {
    min: [-3.82, -1.28, -1.28],
    max: [3.82, 1.28, 1.68],
    topMaxY: 1.85,
    perspectiveDirection: [0.35, -0.93, 0.14],
  },
  minimal: {
    min: [-3.30, -0.42, -0.84],
    max: [1.04, 0.42, 1.08],
    topMaxY: 0.82,
    perspectiveDirection: [0.35, -0.93, 0.14],
  },
  'planar-lra': {
    min: [-3.82, -1.52, -1.24],
    max: [3.82, 1.52, 0.82],
    topMaxY: 1.96,
    perspectiveDirection: [0.42, -0.84, 0.34],
  },
}

const HORIZONTAL_FRAME_FRACTION = 0.78
const VERTICAL_FRAME_FRACTION = 0.72
const PERSPECTIVE_VERTICAL_FRAME_FRACTION = 0.86
const PERSPECTIVE_DISTANCE_FACTOR: Record<MechanismRepresentation, number> = {
  simple: 0.88,
  minimal: 0.88,
  'planar-lra': 0.92,
}

export interface ForceArrowEncoding {
  direction: -1 | 0 | 1
  magnitudeFraction: number
  length: number
}

export function forceArrowEncoding(signedForce: number, forcePeak: number): ForceArrowEncoding {
  const magnitudeFraction = forcePeak > 0 && Number.isFinite(forcePeak) && Number.isFinite(signedForce)
    ? THREE.MathUtils.clamp(Math.abs(signedForce) / forcePeak, 0, 1)
    : 0
  return {
    direction: signedForce > 0 ? 1 : signedForce < 0 ? -1 : 0,
    magnitudeFraction,
    length: FORCE_ARROW_MAX_LENGTH * magnitudeFraction,
  }
}

function material(color: number, roughness = 0.7, metalness = 0.08): THREE.MeshStandardMaterial {
  return new THREE.MeshStandardMaterial({ color, roughness, metalness })
}

function addBox(
  parent: THREE.Object3D,
  size: [number, number, number],
  position: [number, number, number],
  boxMaterial: THREE.Material,
  edgeMaterial?: THREE.Material,
  shadows = true,
): THREE.Mesh {
  const geometry = new THREE.BoxGeometry(...size)
  const mesh = new THREE.Mesh(geometry, boxMaterial)
  mesh.position.set(...position)
  mesh.castShadow = shadows
  mesh.receiveShadow = shadows
  parent.add(mesh)

  if (edgeMaterial) {
    const edges = new THREE.LineSegments(new THREE.EdgesGeometry(geometry, 24), edgeMaterial)
    edges.position.copy(mesh.position)
    parent.add(edges)
  }
  return mesh
}

function createSpring(springMaterial: THREE.Material, coilRadius = 0.19): SpringAssembly {
  const segmentGeometry = new THREE.CylinderGeometry(0.03, 0.03, 1, 12, 1, false)
  const mesh = new THREE.InstancedMesh(segmentGeometry, springMaterial, SPRING_INSTANCE_COUNT)
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
  mesh.castShadow = false
  mesh.frustumCulled = false

  const start = new THREE.Vector3()
  const end = new THREE.Vector3()
  const direction = new THREE.Vector3()
  const midpoint = new THREE.Vector3()
  const instance = new THREE.Object3D()

  const setPoint = (
    target: THREE.Vector3,
    fraction: number,
    startX: number,
    endX: number,
    centerY: number,
    centerZ: number,
  ) => {
    const angle = fraction * Math.PI * 2 * SPRING_TURNS
    target.set(
      THREE.MathUtils.lerp(startX, endX, fraction),
      centerY + coilRadius * Math.sin(angle),
      centerZ + coilRadius * Math.cos(angle),
    )
  }

  const setSegment = (index: number, segmentStart: THREE.Vector3, segmentEnd: THREE.Vector3) => {
    direction.subVectors(segmentEnd, segmentStart)
    const segmentLength = direction.length()
    midpoint.addVectors(segmentStart, segmentEnd).multiplyScalar(0.5)
    instance.position.copy(midpoint)
    direction.multiplyScalar(1 / segmentLength)
    instance.quaternion.setFromUnitVectors(Y_AXIS, direction)
    instance.scale.set(1, segmentLength * 1.025, 1)
    instance.updateMatrix()
    mesh.setMatrixAt(index, instance.matrix)
  }

  const update = (startX: number, endX: number, centerY: number, centerZ: number) => {
    start.set(startX, centerY, centerZ)
    setPoint(end, 0, startX, endX, centerY, centerZ)
    setSegment(0, start, end)

    for (let index = 0; index < HELIX_SEGMENTS; index += 1) {
      setPoint(start, index / HELIX_SEGMENTS, startX, endX, centerY, centerZ)
      setPoint(end, (index + 1) / HELIX_SEGMENTS, startX, endX, centerY, centerZ)
      setSegment(index + 1, start, end)
    }

    setPoint(start, 1, startX, endX, centerY, centerZ)
    end.set(endX, centerY, centerZ)
    setSegment(SPRING_INSTANCE_COUNT - 1, start, end)
    mesh.instanceMatrix.needsUpdate = true
  }

  return { mesh, update }
}

function placeCylinder(
  mesh: THREE.Mesh,
  start: THREE.Vector3,
  end: THREE.Vector3,
  radius: number,
): void {
  const direction = new THREE.Vector3().subVectors(end, start)
  const length = direction.length()
  mesh.position.copy(start).add(end).multiplyScalar(0.5)
  mesh.quaternion.setFromUnitVectors(Y_AXIS, direction.normalize())
  mesh.scale.set(radius, length, radius)
}

function createForceArrow(): OpenArrow {
  const arrowMaterial = new THREE.MeshBasicMaterial({ color: 0x111111 })
  const segmentGeometry = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true)
  const shaft = new THREE.Mesh(segmentGeometry, arrowMaterial)
  const head = Array.from({ length: 2 }, () => new THREE.Mesh(segmentGeometry, arrowMaterial))
  const group = new THREE.Group()
  group.add(shaft, ...head)
  return { group, shaft, head, length: 0, direction: 1, magnitudeFraction: 0 }
}

function createForceLabel(): ForceLabel {
  const pixelRatio = 4
  const label = 'drive force'
  const measureCanvas = document.createElement('canvas')
  const measureContext = measureCanvas.getContext('2d')
  const font = `500 ${FORCE_LABEL_FONT_PX}px Inter, ui-sans-serif, system-ui, sans-serif`
  if (measureContext) measureContext.font = font
  const pixelWidth = Math.ceil(measureContext?.measureText(label).width ?? 48) + 6
  const canvas = document.createElement('canvas')
  canvas.width = pixelWidth * pixelRatio
  canvas.height = FORCE_LABEL_HEIGHT_PX * pixelRatio
  const context = canvas.getContext('2d')
  if (context) {
    context.setTransform(pixelRatio, 0, 0, pixelRatio, 0, 0)
    context.font = font
    context.textAlign = 'center'
    context.textBaseline = 'middle'
    context.lineJoin = 'round'
    context.strokeStyle = '#f8f8f8'
    context.lineWidth = 1.5
    context.strokeText(label, pixelWidth / 2, FORCE_LABEL_HEIGHT_PX / 2)
    context.fillStyle = '#202020'
    context.fillText(label, pixelWidth / 2, FORCE_LABEL_HEIGHT_PX / 2)
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.generateMipmaps = false
  texture.minFilter = THREE.LinearFilter
  texture.magFilter = THREE.LinearFilter
  const sprite = new THREE.Sprite(new THREE.SpriteMaterial({
    map: texture,
    transparent: true,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  }))
  sprite.renderOrder = 30
  return { sprite, texture, pixelWidth, pixelHeight: FORCE_LABEL_HEIGHT_PX }
}

function updateForceArrow(
  arrow: OpenArrow,
  signedForce: number,
  forcePeak: number,
  centerX: number,
  originY: number,
  originZ: number,
  cameraView: CameraView,
  radius: number,
  visible: boolean,
): void {
  const encoding = forceArrowEncoding(signedForce, forcePeak)
  const { length, magnitudeFraction } = encoding
  const direction = encoding.direction === 0 ? 1 : encoding.direction
  arrow.length = length
  arrow.direction = direction
  arrow.magnitudeFraction = magnitudeFraction
  arrow.group.visible = visible && Number.isFinite(length) && length >= FORCE_ARROW_MIN_VISIBLE_LENGTH
  if (!arrow.group.visible) return
  const origin = new THREE.Vector3(centerX - direction * length / 2, originY, originZ)
  const tip = new THREE.Vector3(centerX + direction * length / 2, originY, originZ)
  placeCylinder(arrow.shaft, origin, tip, radius)

  const headLength = Math.min(0.16, length * 0.34)
  const headWidth = Math.min(0.11, length * 0.24)
  // Keep the open head slightly behind the shaft endpoint. This removes the
  // dark cap overlap at the apex while retaining a conventional open arrow.
  const headInset = Math.min(radius * 1.4, length * 0.06)
  const headTip = new THREE.Vector3(tip.x - direction * headInset, tip.y, tip.z)
  const backX = headTip.x - direction * headLength
  if (cameraView === 'top') {
    placeCylinder(arrow.head[0], headTip, new THREE.Vector3(backX, tip.y + headWidth, tip.z), radius)
    placeCylinder(arrow.head[1], headTip, new THREE.Vector3(backX, tip.y - headWidth, tip.z), radius)
  } else {
    placeCylinder(arrow.head[0], headTip, new THREE.Vector3(backX, tip.y, tip.z + headWidth), radius)
    placeCylinder(arrow.head[1], headTip, new THREE.Vector3(backX, tip.y, tip.z - headWidth), radius)
  }
}

function worldRadiusForPixels(
  camera: THREE.Camera,
  position: THREE.Vector3,
  viewportHeight: number,
  radiusPx: number,
): number {
  const safeHeight = Math.max(1, viewportHeight)
  if (camera instanceof THREE.OrthographicCamera) {
    return ((camera.top - camera.bottom) / (safeHeight * camera.zoom)) * radiusPx
  }
  if (camera instanceof THREE.PerspectiveCamera) {
    const viewDirection = new THREE.Vector3()
    camera.getWorldDirection(viewDirection)
    const depth = Math.max(0.1, position.clone().sub(camera.position).dot(viewDirection))
    const verticalSpan = 2 * depth * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / camera.zoom
    return (verticalSpan / safeHeight) * radiusPx
  }
  return 0.01
}

function createSimpleRepresentation(palette: Palette): DynamicRepresentation {
  const group = new THREE.Group()

  addBox(group, [7.42, 2.32, 0.14], [0, 0, -1.16], palette.housing, palette.edge)
  addBox(group, [0.18, 2.32, 2.28], [-3.62, 0, -0.08], palette.housing, palette.edge)
  addBox(group, [0.18, 2.32, 2.28], [3.62, 0, -0.08], palette.housing, palette.edge)

  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.035, 0.035, 6.96, 24), palette.steel)
  shaft.rotation.z = Math.PI / 2
  shaft.position.set(0, 0, -0.24)
  shaft.castShadow = true
  group.add(shaft)

  const movingGroup = new THREE.Group()
  addBox(movingGroup, [1.32, 1.38, 1.25], [0, 0, -0.24], palette.mass, palette.massEdge)
  group.add(movingGroup)

  const leftSpring = createSpring(palette.spring)
  const rightSpring = createSpring(palette.spring)
  leftSpring.update(-3.51, -0.66, 0, -0.24)
  rightSpring.update(0.66, 3.51, 0, -0.24)
  group.add(leftSpring.mesh, rightSpring.mesh)

  const forceArrow = createForceArrow()
  group.add(forceArrow.group)

  return {
    group,
    movingGroup,
    springs: [
      {
        assembly: leftSpring,
        startAtRestX: -3.51,
        endAtRestX: -0.66,
        startMoves: false,
        endMoves: true,
        centerY: 0,
        centerZ: -0.24,
      },
      {
        assembly: rightSpring,
        startAtRestX: 0.66,
        endAtRestX: 3.51,
        startMoves: true,
        endMoves: false,
        centerY: 0,
        centerZ: -0.24,
      },
    ],
    forceArrow,
    forceArrowCenterX: 0,
    forceArrowHeightZ: 1.46,
    forceArrowTopDepthY: 1.72,
  }
}

function createMinimalRepresentation(palette: Palette): DynamicRepresentation {
  const group = new THREE.Group()

  addBox(group, [0.12, 0.60, 2.0], [-3.15, 0, -0.16], palette.illustrationHousing, palette.illustrationEdge, false)

  const movingGroup = new THREE.Group()
  addBox(movingGroup, [1.28, 0.60, 1.22], [0, 0, -0.16], palette.illustrationMass, palette.illustrationEdge, false)
  group.add(movingGroup)

  const spring = createSpring(palette.illustrationSpring, 0.2)
  spring.update(-3.09, -0.64, 0, -0.16)
  group.add(spring.mesh)

  const forceArrow = createForceArrow()
  group.add(forceArrow.group)

  return {
    group,
    movingGroup,
    springs: [
      {
        assembly: spring,
        startAtRestX: -3.09,
        endAtRestX: -0.64,
        startMoves: false,
        endMoves: true,
        centerY: 0,
        centerZ: -0.16,
      },
    ],
    forceArrow,
    forceArrowCenterX: -1.12,
    forceArrowHeightZ: 0.84,
    forceArrowTopDepthY: 0.72,
  }
}

function traceRoundedRectangle(
  path: THREE.Path,
  width: number,
  height: number,
  radius: number,
): void {
  const left = -width / 2
  const right = width / 2
  const bottom = -height / 2
  const top = height / 2
  const r = Math.min(radius, width / 2, height / 2)
  path.moveTo(left + r, bottom)
  path.lineTo(right - r, bottom)
  path.quadraticCurveTo(right, bottom, right, bottom + r)
  path.lineTo(right, top - r)
  path.quadraticCurveTo(right, top, right - r, top)
  path.lineTo(left + r, top)
  path.quadraticCurveTo(left, top, left, top - r)
  path.lineTo(left, bottom + r)
  path.quadraticCurveTo(left, bottom, left + r, bottom)
  path.closePath()
}

function racetrackGeometry(
  outerWidth: number,
  outerHeight: number,
  innerWidth: number,
  innerHeight: number,
  depth: number,
): THREE.ExtrudeGeometry {
  const shape = new THREE.Shape()
  traceRoundedRectangle(shape, outerWidth, outerHeight, outerWidth * 0.42)
  const hole = new THREE.Path()
  traceRoundedRectangle(hole, innerWidth, innerHeight, innerWidth * 0.42)
  shape.holes.push(hole)
  const geometry = new THREE.ExtrudeGeometry(shape, {
    depth,
    steps: 1,
    curveSegments: 24,
    bevelEnabled: true,
    bevelSegments: 3,
    bevelSize: 0.018,
    bevelThickness: 0.012,
  })
  geometry.center()
  return geometry
}

function addRacetrackCoil(parent: THREE.Object3D, x: number, palette: Palette): void {
  const lower = new THREE.Mesh(
    racetrackGeometry(1.04, 2.06, 0.54, 1.38, 0.075),
    palette.coilOrange,
  )
  lower.position.set(x, 0, -0.94)
  lower.castShadow = true
  lower.receiveShadow = true
  parent.add(lower)

  const copperFace = new THREE.Mesh(
    racetrackGeometry(0.94, 1.96, 0.60, 1.46, 0.038),
    palette.coilYellow,
  )
  copperFace.position.set(x, 0, -0.86)
  copperFace.castShadow = true
  parent.add(copperFace)
}

function createRacetrackCurve(centerX: number, heightZ: number): THREE.CurvePath<THREE.Vector3> {
  const path = new THREE.CurvePath<THREE.Vector3>()
  const halfWidth = 0.43
  const halfDepth = 0.86
  const radius = 0.24
  const point = (x: number, y: number) => new THREE.Vector3(centerX + x, y, heightZ)
  path.add(new THREE.LineCurve3(point(-halfWidth + radius, -halfDepth), point(halfWidth - radius, -halfDepth)))
  path.add(new THREE.QuadraticBezierCurve3(point(halfWidth - radius, -halfDepth), point(halfWidth, -halfDepth), point(halfWidth, -halfDepth + radius)))
  path.add(new THREE.LineCurve3(point(halfWidth, -halfDepth + radius), point(halfWidth, halfDepth - radius)))
  path.add(new THREE.QuadraticBezierCurve3(point(halfWidth, halfDepth - radius), point(halfWidth, halfDepth), point(halfWidth - radius, halfDepth)))
  path.add(new THREE.LineCurve3(point(halfWidth - radius, halfDepth), point(-halfWidth + radius, halfDepth)))
  path.add(new THREE.QuadraticBezierCurve3(point(-halfWidth + radius, halfDepth), point(-halfWidth, halfDepth), point(-halfWidth, halfDepth - radius)))
  path.add(new THREE.LineCurve3(point(-halfWidth, halfDepth - radius), point(-halfWidth, -halfDepth + radius)))
  path.add(new THREE.QuadraticBezierCurve3(point(-halfWidth, -halfDepth + radius), point(-halfWidth, -halfDepth), point(-halfWidth + radius, -halfDepth)))
  path.closePath()
  return path
}

function seededOffsets(count: number, seed: number): Float64Array {
  let state = seed >>> 0
  const offsets = new Float64Array(count)
  for (let index = 0; index < count; index += 1) {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0
    offsets[index] = state / 0x1_0000_0000
  }
  return offsets
}

function createCurrentFlow(group: THREE.Group): CurrentFlow {
  const curves = [createRacetrackCurve(-0.62, -0.805), createRacetrackCurve(0.62, -0.805)] as const
  const particleCount = 72
  const particleGeometry = new THREE.SphereGeometry(0.0125, 7, 5)
  const particleMaterial = new THREE.MeshBasicMaterial({
    color: 0x75d5ff,
    transparent: true,
    opacity: 1,
    depthTest: false,
    depthWrite: false,
    toneMapped: false,
  })
  const makeParticles = () => {
    const particles = new THREE.InstancedMesh(particleGeometry, particleMaterial, particleCount)
    particles.instanceMatrix.setUsage(THREE.DynamicDrawUsage)
    particles.frustumCulled = false
    particles.renderOrder = 20
    group.add(particles)
    return particles
  }
  return {
    curves,
    particles: [makeParticles(), makeParticles()],
    phaseOffsets: [seededOffsets(particleCount, 0x17a2c31d), seededOffsets(particleCount, 0x5e6f7081)],
    phase: 0,
  }
}

function wrapUnit(value: number): number {
  return ((value % 1) + 1) % 1
}

function updateCurrentFlow(
  flow: CurrentFlow,
  currentA: number,
  elapsedS: number,
  running: boolean,
  visible: boolean,
): void {
  if (running && Number.isFinite(currentA) && Number.isFinite(elapsedS)) {
    flow.phase = wrapUnit(flow.phase + currentA * 18 * Math.min(elapsedS, 0.05))
  }
  for (const particles of flow.particles) particles.visible = visible
  if (!visible) return
  const particle = new THREE.Object3D()
  for (let coilIndex = 0; coilIndex < 2; coilIndex += 1) {
    // Electron motion is opposite conventional current; the two coil tracks
    // carry opposite current around their respective loops.
    const direction = coilIndex === 0 ? -1 : 1
    const particles = flow.particles[coilIndex]
    const offsets = flow.phaseOffsets[coilIndex]
    for (let index = 0; index < offsets.length; index += 1) {
      particle.position.copy(flow.curves[coilIndex].getPointAt(wrapUnit(direction * flow.phase + offsets[index])))
      particle.updateMatrix()
      particles.setMatrixAt(index, particle.matrix)
    }
    particles.instanceMatrix.needsUpdate = true
  }
}

function createPlanarLraRepresentation(palette: Palette): DynamicRepresentation {
  const group = new THREE.Group()

  // Sectioned planar actuator: fixed racetrack coils below the moving magnets
  // and their translucent flux guide. Geometry is intentionally schematic.
  addBox(group, [7.4, 2.9, 0.12], [0, 0, -1.15], palette.housing, palette.edge)
  addBox(group, [7.4, 0.12, 0.16], [0, -1.39, -1.09], palette.housing, palette.edge)
  addBox(group, [7.4, 0.12, 0.42], [0, 1.39, -0.97], palette.housing, palette.edge)
  addBox(group, [0.14, 2.9, 1.2], [-3.63, 0, -0.55], palette.housing, palette.edge)
  addBox(group, [0.14, 2.9, 0.34], [3.63, 0, -0.98], palette.housing, palette.edge)

  addBox(group, [3.04, 2.24, 0.06], [0, 0, -1.055], palette.coilCarrier, palette.coilCarrierEdge)
  addRacetrackCoil(group, -0.62, palette)
  addRacetrackCoil(group, 0.62, palette)
  const currentFlow = createCurrentFlow(group)

  const movingGroup = new THREE.Group()
  addBox(movingGroup, [0.48, 2.06, 0.16], [-0.62, 0, -0.58], palette.north, palette.magnetEdge)
  addBox(movingGroup, [0.48, 2.06, 0.16], [0.62, 0, -0.58], palette.south, palette.magnetEdge)
  addBox(movingGroup, [2.42, 2.06, 0.15], [0, 0, -0.36], palette.fluxGuide, palette.massEdge)
  group.add(movingGroup)

  const spring = createSpring(palette.spring, 0.16)
  spring.update(-3.55, -1.21, 0, -0.36)
  group.add(spring.mesh)

  const forceArrow = createForceArrow()
  group.add(forceArrow.group)

  return {
    group,
    movingGroup,
    springs: [
      {
        assembly: spring,
        startAtRestX: -3.55,
        endAtRestX: -1.21,
        startMoves: false,
        endMoves: true,
        centerY: 0,
        centerZ: -0.36,
      },
    ],
    forceArrow,
    forceArrowCenterX: 0,
    forceArrowHeightZ: 0.52,
    forceArrowTopDepthY: 1.78,
    currentFlow,
  }
}

interface Palette {
  housing: THREE.MeshStandardMaterial
  steel: THREE.MeshStandardMaterial
  mass: THREE.MeshStandardMaterial
  fluxGuide: THREE.MeshStandardMaterial
  coilOrange: THREE.MeshStandardMaterial
  coilYellow: THREE.MeshStandardMaterial
  coilCarrier: THREE.MeshStandardMaterial
  north: THREE.MeshStandardMaterial
  south: THREE.MeshStandardMaterial
  edge: THREE.LineBasicMaterial
  edgeLight: THREE.LineBasicMaterial
  massEdge: THREE.LineBasicMaterial
  magnetEdge: THREE.LineBasicMaterial
  coilCarrierEdge: THREE.LineBasicMaterial
  spring: THREE.MeshStandardMaterial
  illustrationHousing: THREE.MeshBasicMaterial
  illustrationMass: THREE.MeshBasicMaterial
  illustrationSpring: THREE.MeshStandardMaterial
  illustrationEdge: THREE.LineBasicMaterial
}

function createPalette(): Palette {
  return {
    housing: material(0xa8a8a8, 0.82, 0.06),
    steel: material(0x707070, 0.34, 0.7),
    mass: material(0x696969, 0.55, 0.22),
    fluxGuide: new THREE.MeshStandardMaterial({
      color: 0x8d9396,
      roughness: 0.34,
      metalness: 0.62,
      transparent: true,
      opacity: 0.65,
      depthWrite: false,
    }),
    coilOrange: material(0xb86810, 0.48, 0.34),
    coilYellow: material(0xeba51b, 0.42, 0.38),
    coilCarrier: material(0x343434, 0.82, 0.04),
    north: material(0xc43a35, 0.62, 0.1),
    south: material(0x315fbd, 0.62, 0.1),
    edge: new THREE.LineBasicMaterial({ color: 0x777777 }),
    edgeLight: new THREE.LineBasicMaterial({ color: 0xaaaaaa }),
    massEdge: new THREE.LineBasicMaterial({ color: 0x151515 }),
    magnetEdge: new THREE.LineBasicMaterial({ color: 0x252525 }),
    coilCarrierEdge: new THREE.LineBasicMaterial({ color: 0x181818 }),
    spring: material(0x303030, 0.35, 0.68),
    illustrationHousing: new THREE.MeshBasicMaterial({ color: 0xb8b8b8 }),
    illustrationMass: new THREE.MeshBasicMaterial({ color: 0x6d6d6d }),
    illustrationSpring: material(0x252525, 0.95, 0),
    illustrationEdge: new THREE.LineBasicMaterial({ color: 0x222222 }),
  }
}

function disposeScene(scene: THREE.Scene): void {
  const geometries = new Set<THREE.BufferGeometry>()
  const materials = new Set<THREE.Material>()
  scene.traverse((object) => {
    if (object instanceof THREE.Sprite) {
      materials.add(object.material)
    } else if (object instanceof THREE.Mesh || object instanceof THREE.Line || object instanceof THREE.LineSegments) {
      geometries.add(object.geometry)
      const objectMaterials = Array.isArray(object.material) ? object.material : [object.material]
      objectMaterials.forEach((entry) => materials.add(entry))
    }
  })
  geometries.forEach((entry) => entry.dispose())
  materials.forEach((entry) => entry.dispose())
}

export function MechanismScene({
  displacementM,
  forceN,
  forcePeakN,
  currentA,
  representation,
  cameraView,
  running,
  showLraCurrent,
  showDriveForce,
  motionScale,
  liveOutputRef,
}: MechanismSceneProps) {
  const hostRef = useRef<HTMLDivElement>(null)
  const latestRef = useRef({ displacementM, forceN, forcePeakN, currentA, representation, running, showLraCurrent, showDriveForce, motionScale, liveOutputRef })
  const cameraViewRef = useRef<CameraView>(cameraView)
  const [webglUnavailable, setWebglUnavailable] = useState(false)
  latestRef.current = { displacementM, forceN, forcePeakN, currentA, representation, running, showLraCurrent, showDriveForce, motionScale, liveOutputRef }
  cameraViewRef.current = cameraView

  useEffect(() => {
    const host = hostRef.current
    if (!host) return

    let renderer: THREE.WebGLRenderer
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: false,
        powerPreference: 'high-performance',
        preserveDrawingBuffer: true,
      })
    } catch {
      setWebglUnavailable(true)
      return
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
    renderer.outputColorSpace = THREE.SRGBColorSpace
    renderer.setClearColor(0xf8f8f8, 1)
    renderer.shadowMap.enabled = true
    renderer.shadowMap.type = THREE.PCFShadowMap
    renderer.domElement.style.width = '100%'
    renderer.domElement.style.height = '100%'
    renderer.domElement.style.display = 'block'
    host.appendChild(renderer.domElement)

    const scene = new THREE.Scene()
    scene.background = new THREE.Color(0xf8f8f8)
    const perspectiveCamera = new THREE.PerspectiveCamera(31, 1, 0.1, 50)
    perspectiveCamera.up.set(0, 0, 1)
    perspectiveCamera.position.set(5.15, -10.2, 3.4)
    perspectiveCamera.lookAt(0, 0, -0.12)

    const frontCamera = new THREE.OrthographicCamera(-4.8, 4.8, 2.55, -2.55, 0.1, 50)
    frontCamera.up.set(0, 0, 1)
    frontCamera.position.set(0, -11, 0.25)
    frontCamera.lookAt(0, 0, -0.12)

    const topCamera = new THREE.OrthographicCamera(-4.8, 4.8, 2.55, -2.55, 0.1, 50)
    topCamera.position.set(0, 0.001, 11)
    topCamera.up.set(0, 1, 0)
    topCamera.lookAt(0, 0, 0)

    const hemisphere = new THREE.HemisphereLight(0xffffff, 0xa8a8a8, 2.15)
    hemisphere.position.set(0, 0, 1)
    scene.add(hemisphere)
    const key = new THREE.DirectionalLight(0xffffff, 2.5)
    key.position.set(-3.5, 7, 7)
    key.castShadow = true
    key.shadow.mapSize.set(1024, 1024)
    key.shadow.camera.left = -5
    key.shadow.camera.right = 5
    key.shadow.camera.top = 4
    key.shadow.camera.bottom = -4
    scene.add(key)

    const palette = createPalette()
    const simple = createSimpleRepresentation(palette)
    const minimal = createMinimalRepresentation(palette)
    const planarLra = createPlanarLraRepresentation(palette)
    const forceLabel = createForceLabel()
    scene.add(simple.group, minimal.group, planarLra.group, forceLabel.sprite)

    const orbitControls = new OrbitControls(perspectiveCamera, renderer.domElement)
    orbitControls.enableDamping = true
    orbitControls.dampingFactor = 0.08
    orbitControls.enablePan = false
    orbitControls.rotateSpeed = 0.55
    orbitControls.zoomSpeed = 0.7
    orbitControls.minDistance = 5
    orbitControls.maxDistance = 18
    orbitControls.minPolarAngle = 0.22
    orbitControls.maxPolarAngle = Math.PI / 2.02

    const frameOrthographicCamera = (
      camera: THREE.OrthographicCamera,
      horizontal: readonly [number, number],
      vertical: readonly [number, number],
      aspect: number,
    ) => {
      const horizontalSpan = horizontal[1] - horizontal[0]
      const verticalSpan = vertical[1] - vertical[0]
      const halfHeight = Math.max(
        verticalSpan / (2 * VERTICAL_FRAME_FRACTION),
        horizontalSpan / (2 * aspect * HORIZONTAL_FRAME_FRACTION),
      )
      camera.left = -halfHeight * aspect
      camera.right = halfHeight * aspect
      camera.top = halfHeight
      camera.bottom = -halfHeight
      camera.updateProjectionMatrix()
    }

    const frameCameras = (activeRepresentation: MechanismRepresentation, aspect: number) => {
      const bounds = VIEW_BOUNDS[activeRepresentation]
      const center = new THREE.Vector3(
        (bounds.min[0] + bounds.max[0]) / 2,
        (bounds.min[1] + bounds.max[1]) / 2,
        (bounds.min[2] + bounds.max[2]) / 2,
      )

      frameOrthographicCamera(frontCamera, [bounds.min[0], bounds.max[0]], [bounds.min[2], bounds.max[2]], aspect)
      frontCamera.position.set(center.x, -11, center.z)
      frontCamera.lookAt(center.x, 0, center.z)

      const topCenterY = (bounds.min[1] + bounds.topMaxY) / 2
      frameOrthographicCamera(topCamera, [bounds.min[0], bounds.max[0]], [bounds.min[1], bounds.topMaxY], aspect)
      topCamera.position.set(center.x, topCenterY, 11)
      topCamera.lookAt(center.x, topCenterY, 0)

      perspectiveCamera.aspect = aspect
      perspectiveCamera.updateProjectionMatrix()
      const direction = new THREE.Vector3(...bounds.perspectiveDirection).normalize()
      const corners: THREE.Vector3[] = []
      for (const x of [bounds.min[0], bounds.max[0]]) {
        for (const y of [bounds.min[1], bounds.max[1]]) {
          for (const z of [bounds.min[2], bounds.max[2]]) corners.push(new THREE.Vector3(x, y, z))
        }
      }
      const fitsAtDistance = (distance: number) => {
        perspectiveCamera.position.copy(center).addScaledVector(direction, distance)
        perspectiveCamera.lookAt(center)
        perspectiveCamera.updateMatrixWorld(true)
        let maxX = 0
        let maxY = 0
        for (const corner of corners) {
          const projected = corner.clone().project(perspectiveCamera)
          maxX = Math.max(maxX, Math.abs(projected.x))
          maxY = Math.max(maxY, Math.abs(projected.y))
        }
        return maxX <= HORIZONTAL_FRAME_FRACTION && maxY <= PERSPECTIVE_VERTICAL_FRAME_FRACTION
      }
      let nearDistance = 2
      let farDistance = 30
      while (!fitsAtDistance(farDistance) && farDistance < 48) farDistance *= 1.25
      for (let iteration = 0; iteration < 24; iteration += 1) {
        const midpoint = (nearDistance + farDistance) / 2
        if (fitsAtDistance(midpoint)) farDistance = midpoint
        else nearDistance = midpoint
      }
      farDistance *= PERSPECTIVE_DISTANCE_FACTOR[activeRepresentation]
      perspectiveCamera.position.copy(center).addScaledVector(direction, farDistance)
      perspectiveCamera.lookAt(center)
      orbitControls.target.copy(center)
      orbitControls.minDistance = farDistance * 0.72
      orbitControls.maxDistance = farDistance * 2.4
      orbitControls.minAzimuthAngle = -Infinity
      orbitControls.maxAzimuthAngle = Infinity
      orbitControls.update()
      const defaultAzimuth = orbitControls.getAzimuthalAngle()
      orbitControls.minAzimuthAngle = defaultAzimuth - Math.PI / 3
      orbitControls.maxAzimuthAngle = defaultAzimuth + Math.PI / 3
    }

    let activePerspectiveRepresentation = latestRef.current.representation

    const resize = () => {
      const width = Math.max(1, host.clientWidth)
      const height = Math.max(1, host.clientHeight)
      const aspect = width / height
      renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2))
      renderer.setSize(width, height, false)
      frameCameras(activePerspectiveRepresentation, aspect)
    }
    const resizeObserver = new ResizeObserver(resize)
    resizeObserver.observe(host)
    resize()

    let animationFrame = 0
    const forceLabelUp = new THREE.Vector3()
    let previousRenderTimeMs = performance.now()

    const updateRepresentation = (
      mechanism: DynamicRepresentation,
      displacement: number,
      signedForce: number,
      forcePeak: number,
      signedCurrent: number,
      elapsedS: number,
      simulationRunning: boolean,
      currentFlowVisible: boolean,
      activeCameraView: CameraView,
      forceArrowRadius: number,
      forceArrowVisible: boolean,
    ) => {
      mechanism.movingGroup.position.x = displacement
      for (const spring of mechanism.springs) {
        spring.assembly.update(
          spring.startAtRestX + (spring.startMoves ? displacement : 0),
          spring.endAtRestX + (spring.endMoves ? displacement : 0),
          spring.centerY,
          spring.centerZ,
        )
      }
      updateForceArrow(
        mechanism.forceArrow,
        signedForce,
        forcePeak,
        mechanism.forceArrowCenterX,
        activeCameraView === 'top' ? mechanism.forceArrowTopDepthY : 0,
        mechanism.forceArrowHeightZ,
        activeCameraView,
        forceArrowRadius,
        forceArrowVisible,
      )
      if (mechanism.currentFlow) {
        updateCurrentFlow(mechanism.currentFlow, signedCurrent, elapsedS, simulationRunning, currentFlowVisible)
      }
    }

    const render = () => {
      const renderTimeMs = performance.now()
      const elapsedS = Math.max(0, (renderTimeMs - previousRenderTimeMs) / 1000)
      previousRenderTimeMs = renderTimeMs
      const latest = latestRef.current
      const liveOutput = latest.liveOutputRef?.current
      const displayedDisplacement = (liveOutput?.displacementM ?? latest.displacementM) * latest.motionScale * SCENE_UNITS_PER_METER
      const displayedForce = liveOutput?.driveForceN ?? latest.forceN
      const displayedCurrent = liveOutput?.currentA ?? latest.currentA

      simple.group.visible = latest.representation === 'simple'
      minimal.group.visible = latest.representation === 'minimal'
      planarLra.group.visible = latest.representation === 'planar-lra'
      if (activePerspectiveRepresentation !== latest.representation) {
        activePerspectiveRepresentation = latest.representation
        frameCameras(latest.representation, Math.max(0.1, host.clientWidth / Math.max(1, host.clientHeight)))
      }
      orbitControls.enabled = cameraViewRef.current === 'perspective'
      if (orbitControls.enabled) orbitControls.update()
      host.dataset.currentFlowPhase = planarLra.currentFlow?.phase.toFixed(6) ?? '0'
      host.dataset.currentFlowVisible = String(
        latest.showLraCurrent && latest.representation === 'planar-lra',
      )
      host.dataset.orbitPosition = perspectiveCamera.position.toArray().map((value) => value.toFixed(4)).join(',')

      const activeCamera = cameraViewRef.current === 'front'
        ? frontCamera
        : cameraViewRef.current === 'top'
          ? topCamera
          : perspectiveCamera
      const activeMechanism = latest.representation === 'simple'
        ? simple
        : latest.representation === 'minimal'
          ? minimal
          : planarLra
      const forceArrowPosition = new THREE.Vector3(
        activeMechanism.forceArrowCenterX,
        cameraViewRef.current === 'top' ? activeMechanism.forceArrowTopDepthY : 0,
        activeMechanism.forceArrowHeightZ,
      )
      const forceArrowRadius = worldRadiusForPixels(
        activeCamera,
        forceArrowPosition,
        host.clientHeight,
        FORCE_ARROW_RADIUS_PX,
      )
      updateRepresentation(simple, displayedDisplacement, displayedForce, latest.forcePeakN, displayedCurrent, elapsedS, latest.running, false, cameraViewRef.current, forceArrowRadius, latest.showDriveForce)
      updateRepresentation(minimal, displayedDisplacement, displayedForce, latest.forcePeakN, displayedCurrent, elapsedS, latest.running, false, cameraViewRef.current, forceArrowRadius, latest.showDriveForce)
      updateRepresentation(planarLra, displayedDisplacement, displayedForce, latest.forcePeakN, displayedCurrent, elapsedS, latest.running, latest.showLraCurrent, cameraViewRef.current, forceArrowRadius, latest.showDriveForce)
      host.dataset.forceArrowDirection = activeMechanism.forceArrow.group.visible
        ? String(activeMechanism.forceArrow.direction)
        : '0'
      host.dataset.forceArrowFraction = activeMechanism.forceArrow.magnitudeFraction.toFixed(6)
      host.dataset.forceArrowLength = activeMechanism.forceArrow.length.toFixed(6)
      host.dataset.forceArrowShaftScale = activeMechanism.forceArrow.shaft.scale.y.toFixed(6)
      host.dataset.forceArrowRadius = forceArrowRadius.toFixed(6)
      host.dataset.forceArrowVisible = String(activeMechanism.forceArrow.group.visible)
      host.dataset.forceLabelVisible = String(latest.showDriveForce)
      host.dataset.currentFlowColor = '#75d5ff'
      forceLabel.sprite.visible = latest.showDriveForce
      if (forceLabel.sprite.visible) {
        const labelUnitsPerPixel = worldRadiusForPixels(
          activeCamera,
          forceArrowPosition,
          host.clientHeight,
          1,
        )
        forceLabelUp.copy(activeCamera.up).normalize()
        forceLabel.sprite.position
          .copy(forceArrowPosition)
          .addScaledVector(forceLabelUp, labelUnitsPerPixel * FORCE_LABEL_OFFSET_PX)
        forceLabel.sprite.scale.set(
          forceLabel.pixelWidth * labelUnitsPerPixel,
          forceLabel.pixelHeight * labelUnitsPerPixel,
          1,
        )
      }

      renderer.render(scene, activeCamera)
      animationFrame = requestAnimationFrame(render)
    }
    animationFrame = requestAnimationFrame(render)

    return () => {
      cancelAnimationFrame(animationFrame)
      resizeObserver.disconnect()
      orbitControls.dispose()
      forceLabel.texture.dispose()
      disposeScene(scene)
      renderer.dispose()
      renderer.forceContextLoss()
      renderer.domElement.remove()
    }
  }, [])

  return (
    <div
      ref={hostRef}
      className="mechanism-scene"
      role="group"
      aria-label="Mechanism view"
      data-camera-view={cameraView}
    >
      {webglUnavailable && (
        <div className="mechanism-scene__fallback" role="status">
          3D view unavailable
        </div>
      )}
    </div>
  )
}
