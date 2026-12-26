// Model format and pivot conventions from osadavc/vegas-gp-2026-replay.
// Keep all per-entry state separate, even when two drivers share a chassis.
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { asset, json, piaLockStart, type State, type Driver, clamp, mix } from './data'
import { bakeFarCar, bakeMidCar, mergeCar } from './merge'
import {armSolver,frontAngle} from './driver'
import { Instruments } from './instruments'
import { TyreSmoke } from './tyresmoke'
import { blob } from './paint'

interface Entry {
  team: string
  rf: number
  rr: number
  length: number
  helmet: string
  livery: string
  liverySmall: string
  suit?: string
  glove?: string
  tcam: string
  numberPatch?: boolean
}
export interface Lens {
  p: T.Vector3
  pitch: number
  yaw: number
  fov: number
}
const base = 'models/cars/'
const X = new T.Vector3(1, 0, 0),
  Y = new T.Vector3(0, 1, 0),
  Z = new T.Vector3(0, 0, 1),
  delta = new T.Quaternion()
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
type Mat = T.MeshStandardMaterial
const ground = new T.PlaneGeometry(1, 1)
const lightwell = new T.MeshBasicMaterial({
  map: blob(),
  transparent: true,
  depthWrite: false,
  opacity: 0.85,
  polygonOffset: true,
  polygonOffsetFactor: -1,
})

// Race-specific plate in UV space. Haas ran a different second entry at Vegas.
// The page generates the Ocon markings and the provisional helmet at runtime.
function ocon(surface?: ImageBitmap) {
  const c = document.createElement('canvas')
  c.width = surface?.width ?? 1024
  c.height = surface?.height ?? 512
  const g = c.getContext('2d')!
  if (surface) {
    g.drawImage(surface, 0, 0)
    g.scale(c.width / 4096, c.height / 4096)
    g.fillStyle = '#f2f3f4'
    g.fillRect(2722, 3397, 125, 216)
    g.save()
    g.translate(2789, 3501)
    g.rotate(Math.PI / 2)
    g.scale(1.17, 1)
    g.fillStyle = '#15171c'
    g.font = 'italic 900 154px Barlow'
    g.textAlign = 'center'
    g.textBaseline = 'middle'
    g.fillText('31', 0, -2, 166)
    g.restore()
    for (const [y, sign] of [
      [3245, 1],
      [3336, -1],
    ]) {
      g.fillStyle = '#0f1012'
      g.fillRect(510, y - 10, 96, 20)
      g.fillStyle = '#ffffff'
      g.textAlign = 'center'
      g.font = 'bold 13px Barlow'
      g.save()
      g.translate(558, y)
      g.rotate(sign > 0 ? Math.PI : 0)
      g.fillText('E. OCON', 0, 4)
      g.restore()
    }
    surface.close()
  } else {
    g.fillStyle = '#f02026'
    g.fillRect(0, 0, c.width, c.height)
    for (const [color, y, width] of [
      ['#111524', 0.29, 0.19],
      ['#fff', 0.35, 0.07],
      ['#111524', 0.71, 0.18],
      ['#fff', 0.74, 0.04],
    ] as const) {
      g.fillStyle = color
      g.beginPath()
      g.moveTo(0, y * 512)
      for (let x = 0; x <= 1024; x += 4) g.lineTo(x, y * 512 + Math.cos((x * Math.PI) / 256) * 42)
      for (let x = 1024; x >= 0; x -= 4)
        g.lineTo(x, (y + width) * 512 + Math.cos((x * Math.PI) / 256) * 42)
      g.fill()
    }
  }
  return c
}
async function coat(file: string, patch = false) {
  const bitmap = file
    ? await createImageBitmap(new Blob([await asset(base + file)], { type: 'image/webp' }), {
        colorSpaceConversion: 'none',
      })
    : undefined
  const tex = new T.Texture(patch ? ocon(bitmap) : bitmap)
  tex.colorSpace = T.SRGBColorSpace
  tex.flipY = false
  tex.anisotropy = 4
  tex.needsUpdate = true
  return tex
}
function disposeTexture(tex: T.Texture) {
  tex.dispose()
  tex.image?.close?.()
}
const teams = new Map<string, Promise<T.Group>>()
async function chassis(team: string, level: number) {
  const key = team + '_lod' + level + '.glb'
  let pending = teams.get(key)
  if (!pending) {
    pending = asset(base + key)
      .then((buf) => loader.parseAsync(buf, ''))
      .then((gltf) => [mergeCar, bakeMidCar, bakeFarCar][level](gltf.scene))
    // Near geometry is only kept for the selected driver. The two compact tiers are shared.
    if (level > 0) teams.set(key, pending)
  }
  return pending
}
const walls: Record<string, T.Texture> = {}
class Rig {
  group: T.Group
  anchors: Record<string, Lens> = {}
  private anim: ((s: State, f: number) => void)[] = []
  private housing: T.Object3D[] = []
  private rubber: Mat[] = []
  private lights: Mat[] = []
  private disc: Mat[] = []
  private gear?: Instruments
  private helmet?: T.Object3D
  private mats = new Map<T.Material, Mat>()
  constructor(
    source: T.Group,
    spec: Entry,
    public level: number,
    private paint: T.Texture,
    private hat?: T.Texture
  ) {
    const group = (this.group = source.clone())
    group.updateMatrixWorld(true)
    const inv = group.matrixWorld.clone().invert()
    const bind = (m: Mat) => {
      const cache = this.mats.get(m)
      if (cache) return cache
      const mat = m.clone()
      this.mats.set(m, mat)
      const name = m.name
      if (/^M_Livery/.test(name)) {
        mat.map = paint
        mat.color.set(0xffffff)
      }
      if (name === 'M_Helmet' && hat) {
        mat.map = hat
        mat.color.set(0xffffff)
      }
      if (name === 'M_Suit' && spec.suit) mat.color.set(spec.suit)
      if (name === 'M_Glove' && spec.glove) mat.color.set(spec.glove)
      if (name === 'M_TCam') mat.color.set(spec.tcam === 'yellow' ? 0xe6f000 : 0x0b0b0c)
      if (name.startsWith('M_TyreWall')) {
        mat.color.set(0xffffff)
        this.rubber.push(mat)
      }
      if (!mat.map && mat.color?.r > 0.4 && /^M_(Tyre|Carbon)/.test(name))
        mat.color.setScalar(/Tread/.test(name) ? 0.055 : 0.016)
      if (/^M_(RainLight|SideLight|ErsLight|Lens)/.test(name))
        Object.assign(mat, { polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -4 })
      if (name.startsWith('M_RainLight')) {
        mat.emissive.set(0xff1408)
        this.lights.push(mat)
      }
      if (name.startsWith('M_BrakeDisc')) {
        mat.emissive.set(0xff3a08)
        this.disc.push(mat)
      }
      for (const tex of [mat.map, mat.normalMap, mat.roughnessMap]) if (tex) tex.anisotropy = 4
      return mat
    }
    group.traverse((o) => {
      const n = o.name,
        info = o.userData
      if (n.startsWith('cam_')) {
        const mode = n.slice(4)
        const p = new T.Vector3().setFromMatrixPosition(
          new T.Matrix4().multiplyMatrices(inv, o.matrixWorld)
        )
        const fov = (
          { tcam: 49.3, visor: 54.5, cockpit: 60, rear: 62, nose: 70 } as Record<string, number>
        )[mode]
        if (mode === 'visor') p.add(new T.Vector3(-0.087, 0.001, 0.03))
        if (mode === 'tcam' && info.pitchDeg === undefined) p.add(new T.Vector3(0.125, 0.032, -0.26))
        this.anchors[mode] = {
          p,
          fov: info.fovDeg ?? fov,
          yaw: T.MathUtils.degToRad(info.yawDeg ?? (mode === 'rear' ? 180 : 0)),
          pitch: T.MathUtils.degToRad(
            info.pitchDeg ?? (mode === 'tcam' ? -17.2 : mode === 'rear' ? 2 : -2.6)
          ),
        }
      }
      const hinge = (axis: T.Vector3, angle: (s: State, f: number) => number) => {
        const q = o.quaternion.clone()
        this.anim.push((s, f) => {
          o.quaternion.copy(q).multiply(delta.setFromAxisAngle(axis, angle(s, f)))
        })
      }
      if (n === 'driver_helmet') {
        this.helmet = o
        hinge(Y, (s) => s.steer * 0.82)
      }
      if (n === 'steering_wheel') hinge(Z, (s) => -clamp(s.steer * 10.8, -2.85, 2.85))
      if (/^steer_F[LR]$/.test(n)) hinge(Y, (s) => frontAngle(s.steer, n==='steer_FL'))
      if (/^wheel_[FR][LR]$/.test(n)) hinge(X, (s) => n.startsWith('wheel_F') ? s.frontS / spec.rf : s.s / spec.rr)
      if (/^(fw|rw)_flap/.test(n) && 'closedDeg' in info)
        hinge(X, (_, f) => T.MathUtils.degToRad(mix(+info.closedDeg, Number(info.openDeg ?? 0), f)))
      if (n === 'flaps_open' || n === 'flaps_closed')
        this.anim.push((_, f) => {
          o.visible = f > 0.5 === (n === 'flaps_open')
        })
      if (n === 'tcam_housing') this.housing.push(o)
      if (!(o instanceof T.Mesh)) return
      if (/^M_(TCam|Lens)/.test(o.material.name)) this.housing.push(o)
      o.material = Array.isArray(o.material) ? o.material.map(bind) : bind(o.material)
      o.receiveShadow = true
      o.castShadow = level < 2
    })
    if (level === 0) {
      this.gear = new Instruments(group)
      for (const side of ['L','R'] as const) {
        const move=armSolver(group,side)
        if(move) this.anim.push(move)
      }
    }
  }
  showHousing(on: boolean) {
    for (const o of this.housing) o.visible = on
  }
  cameraParts(mode: string){
    if (this.helmet) this.helmet.visible = !['cockpit', 'visor'].includes(mode)
    this.showHousing(mode !== 'tcam')
  }
  update(s: State, t: number, mode: string) {
    const tex = walls[s.compound[0]] ?? walls.M
    for (const m of this.rubber)
      if (m.map !== tex) {
        m.map = tex
        m.needsUpdate = true
      }
    const flap = s.flap
    for (const animate of this.anim) animate(s, flap)
    this.cameraParts(mode)
    for (const m of this.lights) m.emissiveIntensity = s.pit && Math.floor(t * 5) % 2 ? 6 : 0.07
    for (const m of this.disc)
      m.emissiveIntensity = s.brake > 0 ? clamp((s.speed - 110) / 175, 0, 1) ** 2 * 2.5 : 0
    this.gear?.update(s, t)
  }
  release() {
    this.gear?.dispose()
    this.group.removeFromParent()
    if (this.level === 0) {
      const textures = new Set<T.Texture>()
      this.group.traverse((o) => {
        if (o instanceof T.Mesh) o.geometry.dispose()
      })
      for (const mat of this.mats.values())
        for (const val of Object.values(mat)) if (val instanceof T.Texture) textures.add(val)
      for (const v of Object.values(walls)) textures.delete(v)
      textures.add(this.paint)
      if (this.hat) textures.add(this.hat)
      for (const val of textures) disposeTexture(val)
    }
    for (const mat of this.mats.values()) mat.dispose()
  }
}
export class TeamCar {
  root = new T.Group()
  private rigs = new Map<number, Rig>()
  private loading = new Set<number>()
  private smoke?: TyreSmoke
  private focused = false
  private nextTry = 0
  private active?: Rig
  get anchors() {
    return (this.rigs.get(0) ?? this.rigs.get(2))?.anchors
  }
  constructor(
    private entry: Entry,
    private small: T.Texture,
    private refresh: () => void
  ) {
    for (const [x, z, w, h] of [
      [0, 0.04, 2.46, 6.08],
      [0.78, 1.69, 0.67, 0.94],
      [-0.78, 1.69, 0.67, 0.94],
      [0.78, -1.69, 0.75, 0.94],
      [-0.78, -1.69, 0.75, 0.94],
    ]) {
      const plane = new T.Mesh(ground, lightwell)
      plane.position.set(x, 0.006, z)
      plane.rotation.x = -Math.PI / 2
      plane.scale.set(w, h, 1)
      this.root.add(plane)
    }
  }
  async request(level: number) {
    if (this.loading.has(level) || this.rigs.has(level) || performance.now() < this.nextTry) return
    this.loading.add(level)
    const e = this.entry
    try {
      const [src, livery, helmet] = await Promise.all([
        chassis(e.team, level),
        level === 0 ? coat(e.livery, e.numberPatch) : this.small,
        level === 0 ? coat(e.helmet, e.numberPatch) : undefined,
      ])
      const rig = new Rig(src, e, level, livery, helmet)
      if (level === 0 && !this.focused) {
        rig.release()
        return
      }
      this.rigs.set(level, rig)
      rig.group.visible = false
      this.root.add(rig.group)
      this.refresh()
    } catch (err) {
      this.nextTry = performance.now() + 12000
      if (level === 2) throw err
      console.warn('Unable to stream detail', e.team, level, err)
    } finally {
      this.loading.delete(level)
    }
  }
  prepare() {
    this.focused = true
    return this.request(0)
  }
  pip(mode: string) {
    this.active?.cameraParts(mode)
  }
  update(s: State, eye: T.Vector3, selected: boolean, mode: string, t: number) {
    if (this.focused && !selected) {
      this.rigs.get(0)?.release()
      this.rigs.delete(0)
    }
    this.focused = selected
    if (selected) {
      if (!this.rigs.has(0)) void this.request(0)
      const ready = this.rigs.has(0) ? String(s.driver.n) : ''
      if (document.documentElement.dataset.carReady !== ready)
        document.documentElement.dataset.carReady = ready
    }
    const dist = eye.distanceTo(s.pos)
    this.root.visible = s.visible && (dist < 470 || selected || mode === 'map')
    if (!this.root.visible) return
    if (s.driver.n === 81 && ((s.s > piaLockStart && s.s < piaLockStart + 54) || this.smoke)) {
      if (!this.smoke) {
        this.smoke = new TyreSmoke()
        this.root.add(this.smoke.group)
      }
      this.smoke.update(s)
    }
    this.root.position.copy(s.pos)
    this.root.lookAt(s.pos.clone().add(s.forward))
    if (dist < 48 && !selected && !this.rigs.has(1)) void this.request(1)
    const rig =
      (selected ? this.rigs.get(0) : undefined) ??
      (dist < 48 ? this.rigs.get(1) : undefined) ??
      this.rigs.get(2)!
    if (rig !== this.active) {
      if (this.active) this.active.group.visible = false
      rig.group.visible = true
      this.active = rig
    }
    rig.update(s, t, selected ? mode : '')
  }
}
export async function fleet(drivers: Driver[], refresh: () => void) {
  const entries = await json<Record<number, Entry>>(base + 'teams.json')
  await Promise.all(
    ['medium', 'hard', 'soft'].map(async (k) => {
      walls[k[0].toUpperCase()] = await coat(k + '.webp')
    })
  )
  return Promise.all(
    drivers.map(async (d) => {
      const e = entries[d.n]
      const car = new TeamCar(e, await coat(e.liverySmall, e.numberPatch), refresh)
      await car.request(2)
      return car
    })
  )
}
