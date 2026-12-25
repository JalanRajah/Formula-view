import { loadSurfaces } from './surfaces'
import * as T from 'three'
import { type TeamCar, loadCars } from './fleet'
import { paddock } from './paddock'
import { city } from './city'
import { Car, model } from './cars'
import { environment } from './paint'
import { Road, State, Race, clamp, wrap } from './data'
export const cameraNames = {
  cockpit: '驾驶舱',
  visor: '头盔视角',
  tcam: '车载',
  nose: '车鼻',
  rear: '后视',
  chase: '尾随',
  tv: '转播',
  heli: '航拍',
  orbit: '环绕',
  map: '赛道全景',
}
export type CameraMode = keyof typeof cameraNames
export const cameraList = Object.keys(cameraNames) as CameraMode[]
type Vec = T.Vector3
const up = new T.Vector3(0, 1, 0)
const cameraGrid = [
  -90, 32, 139, 230, 293, 339, 466, 575, 638, 692, 800, 945, 1090, 1250, 1390, 1507, 1573, 1674, 1743,
  1838, 1970, 2065, 2140, 2263, 2401, 2480, 2534, 2620, 2711, 2766, 2818, 2888, 2972, 3086, 3212, 3308,
  3415, 3527, 3647, 3754, 3817, 3935, 4036, 4102, 4173, 4320, 4447, 4553, 4636, 4707, 4810, 4931, 5043,
  5192, 5353, 5518, 5677, 5817, 5913, 6035, 6142,
]
export class World {
  canvas: HTMLCanvasElement
  renderer: T.WebGLRenderer
  camera = new T.PerspectiveCamera(46, 1, 0.07, 3650)
  scene = new T.Scene()
  sun = new T.DirectionalLight(0xffefdc, 3.04)
  cars: (Car | TeamCar)[] = []
  invalidate = () => {}
  mechanics!: ReturnType<typeof paddock>
  sceneData!: ReturnType<typeof city>
  mode: CameraMode = 'chase'
  orbit = -0.76
  tilt = 0.26
  zoom = 1
  look = 0
  quality = 'auto'
  frame = 0
  scale = 1
  shadows = true
  mini = false
  private miniCam = new T.PerspectiveCamera(52, 2.2, 0.047, 800)
  private sunVector = new T.Vector3()
  private afternoon = new T.Color(0xfff0dd)
  private late = new T.Color(0xffddb7)
  constructor(
    public road: Road,
    public race: Race,
    canvas: HTMLCanvasElement
  ) {
    this.canvas = canvas
    const r = (this.renderer = new T.WebGLRenderer({
      canvas,
      antialias: true,
      powerPreference: 'high-performance',
      alpha: false,
    }))
    r.setClearColor(0xd3e6f3)
    r.shadowMap.enabled = true
    r.shadowMap.type = T.PCFSoftShadowMap
    r.shadowMap.autoUpdate = false
    const sun = this.sun
    sun.castShadow = true
    sun.shadow.mapSize.set(2048, 2048)
    Object.assign(sun.shadow.camera, { left: -27, right: 27, top: 27, bottom: -27, near: 40, far: 248 })
    sun.shadow.camera.updateProjectionMatrix()
    sun.shadow.bias = -0.000065
    sun.shadow.normalBias = 0.014
    sun.shadow.radius = 2
    this.scene.add(new T.HemisphereLight(0xd0e1ff, 0xf6dbbc, 1.29), sun, sun.target)
    this.scene.environment = environment()
    this.scene.environmentIntensity = 0.47
    this.resize()
  }
  async init(progress: (p: number, s: string) => void) {
    const [env, cars] = await Promise.all([
      model('boulevard'),
      loadCars(this.race.drivers, () => this.invalidate()),
      loadSurfaces(),
    ])
    progress(56, '装配车队涂装和车手头盔')
    this.cars = cars
    const number = Number(new URLSearchParams(location.search).get('driver'))
    const focus =
      cars[
        Math.max(
          0,
          this.race.drivers.findIndex((d) => d.n === number)
        )
      ]
    if (!(focus instanceof Car)) await focus.prepare()
    for (const car of this.cars) this.scene.add(car.root)
    progress(70, '布置街道、看台和维修区')
    await new Promise((res) => setTimeout(res, 20))
    this.mechanics = paddock(this.scene, this.race, this.road)
    this.sceneData = city(this.scene, this.road, env)
    progress(91, '准备转播机位')
    await new Promise((res) => setTimeout(res, 20))
  }
  resize() {
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 1.6) * this.scale)
    this.renderer.setSize(innerWidth, innerHeight, false)
    this.camera.aspect = innerWidth / innerHeight
    this.camera.updateProjectionMatrix()
  }
  setQuality(level: string) {
    this.quality = level
    this.scale = level === 'low' ? 0.65 : level === 'high' ? 1.15 : 1
    this.shadows = level !== 'low'
    this.renderer.shadowMap.enabled = this.shadows

    this.resize()
  }
  pose(row: State, t: number, mode: CameraMode, opening: boolean, cam = this.camera) {
    const road = this.road,
      { s, d, pos, forward: v } = row,
      k = wrap(s)
    const side = new T.Vector3().crossVectors(up, v).normalize()
    const above = new T.Vector3().crossVectors(v, side).normalize()
    const local = (left: number, h: number, z: number) =>
      pos.clone().addScaledVector(side, left).addScaledVector(above, h).addScaledVector(v, z)
    let eye: Vec,
      aim: Vec,
      fov = 44,
      near = 0.07
    const border = (x: number, offset: number) =>
      road.at(x, clamp(offset, -road.width(x) + 0.74, road.width(x) - 0.74))
    cam.up.copy(up)
    if (opening) {
      eye = local(3.68, 1.17, 6.69)
      aim = local(0, 0.55, 0.21)
      fov = 30
    } else if (['cockpit', 'visor', 'tcam', 'nose', 'rear'].includes(mode)) {
      const car = this.cars?.[row.driver.grid - 1]
      const lens = car && !(car instanceof Car) ? car.anchors?.[mode] : undefined
      if (lens) {
        const { p } = lens
        const yaw = lens.yaw + this.look
        const bump = (Math.sin(t * 38 + s * 0.2) * 0.0015 * row.speed) / 300
        eye = local(p.x, p.y + bump, p.z)
        aim = local(p.x + Math.sin(yaw), p.y + bump + Math.tan(lens.pitch), p.z + Math.cos(yaw))
        fov = lens.fov
        near = mode === 'tcam' ? 0.12 : 0.027
        cam.up.copy(above)
      } else {
        const rear = mode === 'rear'
        const [h, z, angle] = (
          {
            cockpit: [0.866, -0.022, 65],
            visor: [0.847, 0.037, 76],
            tcam: [1.142, -0.311, 57],
            nose: [0.474, 2.137, 67],
            rear: [1.108, -0.654, 58],
          } as Record<string, number[]>
        )[mode]
        eye = local(0, h, z)
        const bump = (Math.sin(t * 38 + s * 0.2) * 0.0015 * row.speed) / 300
        eye.y += bump
        aim = local(
          10 * Math.sin(this.look),
          h + (mode === 'tcam' ? -1.87 : rear ? -0.92 : -1.08),
          z + (rear ? -10 : 10) * Math.cos(this.look)
        )
        fov = angle
        near = 0.028
        cam.up.copy(above)
      }
    } else if (mode === 'chase') {
      const back = 7.12 * this.zoom,
        delta = clamp(1.43, -road.width(s - back) - d + 1, road.width(s - back) - d - 1)
      eye = row.pit ? road.at(s - back, d, 2.09) : border(s - back, d + delta).addScaledVector(up, 2.04)
      aim = road.at(s + 1.32, d * 0.94, 0.68)
      fov = 39
    } else if (mode === 'tv') {
      const i = cameraGrid.findIndex((x, j) => j > 0 && x >= k + 9)
      const st = cameraGrid[i],
        a = road.dir(st - 14),
        b = road.dir(st + 12)
      const sign = Math.abs(a.dot(b)) < 0.97 ? -Math.sign(a.z * b.x - a.x * b.z) : i % 2 ? -1 : 1
      const w = (row.pit ? 16.66 : road.width(st) - 0.87) * sign
      eye = road.at(st, row.pit ? 16.5 : w, st === 293 ? 5.24 : 4.31 + (i % 3) * 1.34)
      aim = local(0, 0.54, 0.38)
      fov = clamp(
        (2 * Math.atan((4.4 + eye.distanceTo(aim) * 0.022) / eye.distanceTo(aim)) * 180) / Math.PI,
        5,
        41
      )
      near = 0.48
      // Avoid sending a broadcast sightline through a chicane or a pit box.
      let blocked = false
      for (const f of [0.25, 0.5, 0.75]) {
        const sample = k + (st - k) * f
        if (
          eye
            .clone()
            .lerp(aim, 1 - f)
            .distanceTo(road.center(sample)) >
          road.width(sample) + 2.3
        )
          blocked = true
      }
      if (blocked || row.pit) {
        const dz = row.pit ? 12 : 19
        eye = road.at(
          s + dz,
          row.pit ? 12.3 : Math.sign(w) * (road.width(s + dz) - 1),
          row.pit ? 2.82 : 5.14
        )
        fov = row.pit ? 31 : 28
      }
      // Outside kerb lens for the brief pan across the Old City gate.
      if (k > 2702 && k < 2727.8) {
        eye = road.at(2731, -road.width(2731) + 0.49, 1.31)
        const dist = eye.distanceTo(row.pos)
        aim = local(0.29, 1.47, 0.22)
        fov = clamp(T.MathUtils.radToDeg(2 * Math.atan(3.25 / dist)), 12, 63)
        near = 0.19
      }
    } else if (mode === 'heli') {
      const straight = k < 211 || k > 5560
      if (straight) {
        // Keep the line of sight above the 14 m Absheron roof even at full zoom.
        const offset = clamp((d + 8.85) * 5.6, 4, 32) * this.zoom
        eye = road.at(s - 25 * this.zoom, d - offset, 111 * this.zoom)
        aim = road.at(s + 3, d + 18 * this.zoom, 0.2)
        fov = 60
      } else {
        // Steeper than the grandstand or the tallest street facade.
        const castle = k > 2680 && k < 3100
        eye = castle
          ? road.at(s - 31 * this.zoom, d - 11 * this.zoom, 56 * this.zoom)
          : road.at(
              s - 20 * this.zoom * T.MathUtils.smoothstep(Math.abs(k - 4020), 1, 47),
              d - 11 * this.zoom,
              65 * this.zoom
            )
        aim = road.at(s + (castle ? 12 : 7), d + 3, 0.2)
        fov = 43
      }
    } else if (mode === 'map') {
      eye = new T.Vector3(-650, 2090, 423)
      aim = new T.Vector3(-650, 0, 422)
      fov = Math.max(48, (2 * Math.atan(1320 / (2070 * cam.aspect)) * 180) / Math.PI)
      near = 10
    } else {
      const r = 6.66 * this.zoom,
        lat = Math.sin(this.orbit) * r * Math.cos(this.tilt),
        dz = -Math.cos(this.orbit) * r * Math.cos(this.tilt)
      const h = 0.5 + Math.sin(this.tilt) * r
      eye = local(lat, h, dz)
      if (h < 4.1) {
        const edge = road.width(s + dz) - 0.66
        eye = road.at(s + dz, row.pit ? clamp(d + lat, 10.04, 17.8) : clamp(d + lat, -edge, edge), h)
      }
      aim = local(0, 0.51, 0.05)
      fov = 35
    }
    cam.position.copy(eye)
    cam.near = near
    cam.fov = fov
    cam.lookAt(aim)
    const py = mode === 'chase' || mode === 'orbit' ? innerHeight * 0.061 : 0
    cam.setViewOffset(
      innerWidth,
      innerHeight,
      opening ? -innerWidth * 0.172 : 0,
      opening ? 0 : py,
      innerWidth,
      innerHeight
    )
    if (cam === this.miniCam) {
      cam.clearViewOffset()
      cam.aspect = 2.2
    }
    cam.updateProjectionMatrix()
    cam.updateMatrixWorld()
  }
  draw(rows: State[], id: number, t: number, opening = false) {
    const row = rows[id],
      mode = this.mode,
      cam = this.camera,
      renderer = this.renderer
    this.pose(row, t, mode, opening)
    const map = mode === 'map'
    this.sceneData.update(cam.position, map)
    this.mechanics(t, cam.position)
    // Solar position at Baku, 26 Sep 2026. Track axes east, up, south.
    // Start at 11:03:51 UTC. Declination and equation of time fixed for the day.
    const hour = T.MathUtils.degToRad(37.97 + t / 240),
      lat = T.MathUtils.degToRad(40.37)
    const decl = T.MathUtils.degToRad(-1.34),
      cosH = Math.cos(hour) * Math.cos(decl)
    const evening = clamp(t / 5882.143, 0, 1)
    this.sunVector.set(
      -Math.sin(hour) * Math.cos(decl),
      Math.sin(lat) * Math.sin(decl) + Math.cos(lat) * cosH,
      Math.sin(lat) * cosH - Math.cos(lat) * Math.sin(decl)
    )
    this.sun.target.position.copy(row.pos)
    this.sun.position.copy(row.pos).addScaledVector(this.sunVector, 145)
    this.sun.color.copy(this.afternoon).lerp(this.late, evening)
    this.sun.intensity = 3.47 - 0.49 * evening
    if (this.shadows && !map) {
      const span = mode === 'heli' ? 111 : mode === 'tv' ? 68 : 36
      const camera = this.sun.shadow.camera
      if (camera.right !== span) {
        Object.assign(camera, { left: -span, right: span, top: span, bottom: -span })
        camera.updateProjectionMatrix()
      }
      renderer.shadowMap.needsUpdate = true
    }
    for (const [i, c] of this.cars.entries()) c.update(rows[i], cam.position, i === id, mode, t)
    const fog = this.scene.fog as T.FogExp2
    fog.density = map ? 0.000085 : mode === 'heli' ? 0.00099 : 0.00142
    renderer.render(this.scene, cam)
    if (this.mini && !opening && innerWidth > 900) {
      const rect = document.getElementById('pip')!.getBoundingClientRect()
      this.pose(row, t, 'tcam', false, this.miniCam)
      const target = this.cars[id],
        en = target instanceof Car ? target.cam?.visible : false
      if (!(target instanceof Car)) target.pip(true)
      else if (target.cam) target.cam.visible = false
      renderer.setScissorTest(true)
      renderer.setViewport(rect.left, innerHeight - rect.bottom, rect.width, rect.height)
      renderer.setScissor(rect.left, innerHeight - rect.bottom, rect.width, rect.height)
      renderer.render(this.scene, this.miniCam)
      renderer.setScissorTest(false)
      renderer.setViewport(0, 0, innerWidth, innerHeight)
      if (!(target instanceof Car)) target.pip(mode === 'tcam')
      else if (target.cam) target.cam.visible = !!en
    }
    this.frame++
  }
}
