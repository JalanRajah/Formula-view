import { direct, directedMode } from './director'
import { loadDistrict } from './district'
import { type Trace } from './data'
import { mapBounds } from './overview'
import { loadSurfaces, elapsedWear } from './surfaces'
import * as T from 'three'
import { type TeamCar, loadCars } from './fleet'
import { paddock } from './paddock'
import { city } from './city'
import { Car, model } from './cars'
import { environment } from './paint'
import { Road, State, Race, clamp } from './data'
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
  drone: '无人机',
  long: '长镜头',
}
export type CameraMode = keyof typeof cameraNames
export const cameraList = Object.keys(cameraNames) as CameraMode[]
type Vec = T.Vector3
const up = new T.Vector3(0, 1, 0)
// A long lens can be 750 m from a tight shot of the pack. Keep rigs,
// buildings and pit equipment loaded around the subject as well as the eye.
function optics(cam: T.PerspectiveCamera, row: State, map: boolean) {
  const tele = cam.userData.lens === 'track'
  const focus = tele ? row.pos : cam.position
  const density = map
    ? 0.000085
    : cam.userData.lens === 'heli'
      ? 0.00099
      : tele
        ? Math.min(0.00142, 0.32 / Math.max(1, cam.position.distanceTo(row.pos)))
        : 0.00142
  return { focus, density }
}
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
  traces?: Trace[]
  private field: State[] = []
  orbit = -0.76
  tilt = 0.26
  zoom = 1
  look = 0
  quality = 'auto'
  frame = 0
  scale = 1
  shadows = true
  mini = false
  alternate: CameraMode = 'tcam'
  refreshPip = true
  // Only the small render target survives between frames. Reuse the main
  // scene, lighting, car geometry, textures and the current group of cars.
  private inset = new T.WebGLRenderTarget(1, 1, { colorSpace: T.SRGBColorSpace })
  private insetLens = new T.OrthographicCamera(-1, 1, 1, -1, 0, 2)
  private insetQuad = new T.Mesh(
    new T.PlaneGeometry(2, 2),
    new T.MeshBasicMaterial({
      map: this.inset.texture,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    })
  )
  private lastInset = -Infinity
  private insetKey = ''
  readonly miniCam = new T.PerspectiveCamera(52, 2.2, 0.047, 3650)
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
  async init(progress: (p: number, s: string) => void, traces: Trace[]) {
    this.traces = traces
    const [env, cars, district, equipment] = await Promise.all([
      model('boulevard'),
      loadCars(this.race.drivers, () => this.invalidate()),
      loadDistrict(),
      model('service'),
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
    this.sceneData = city(this.scene, this.road, env, district, equipment, traces)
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
      { s, d, pos, forward: v } = row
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
    cam.userData.lens = mode
    cam.userData.cut = undefined
    if (!opening && mode === 'map') {
      // A vertical, north-up view. Fit the measured Baku circuit plus a
      // margin for timing labels into the visible area, not under the HUD.
      const main = cam === this.camera
      const w = main ? innerWidth : cam.aspect,
        h = main ? innerHeight : 1
      const { left, right, top, bottom } = main ? mapBounds() : { left: 0, top: 0, right: w, bottom: h }
      const scale = Math.max(2250 / Math.max(0.1, right - left), 1650 / Math.max(0.1, bottom - top))
      cam.position.set(-659, 2090, 372)
      cam.up.set(0, 0, -1)
      cam.lookAt(-659, 0, 372)
      cam.near = 10
      cam.fov = T.MathUtils.radToDeg(2 * Math.atan((0.5 * h * scale) / 2060))
      cam.setViewOffset(w, h, (w - left - right) / 2, (h - top - bottom) / 2, w, h)
      cam.updateProjectionMatrix()
      cam.updateMatrixWorld()
      return
    }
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
        const eyes = mode === 'visor' || mode === 'cockpit'
        const yaw = lens.yaw + this.look + (eyes ? row.steer * 0.82 : 0)
        const bump = (Math.sin(t * 38 + s * 0.2) * 0.0015 * row.speed) / 300
        // Driver head motion and brake dive are small, deterministic effects.
        // The chassis-mounted cameras retain their calibrated yaw.
        const pitch = lens.pitch + row.acceleration * (eyes ? 0.0034 : mode === 'rear' ? -0.0007 : 0.0007)
        const x = p.x + (eyes ? row.steer * 0.066 : 0)
        const z = p.z - (eyes ? row.acceleration * 0.003 : 0)
        eye = local(x, p.y + bump, z)
        aim = local(x + Math.sin(yaw), p.y + bump + Math.tan(pitch), z + Math.cos(yaw))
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
    } else if (directedMode(mode)) {
      const { plan, view } = direct(
        this.road,
        row,
        t,
        mode,
        this.zoom,
        this.traces?.[row.driver.grid - 1],
        this.field
      )
      eye = view.eye
      aim = view.aim
      near = view.near
      fov = view.fov
      cam.up.copy(view.up)
      cam.userData.lens = plan.lens
      cam.userData.cut = plan.cut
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
    this.field = rows
    this.pose(row, t, mode, opening)
    const aerial = cam.userData.lens === 'heli'
    const map = mode === 'map'
    const { focus, density } = optics(cam, row, map)
    this.sceneData.update(cam.position, map, focus)
    this.mechanics(t, focus)
    // Solar position at Baku, 26 Sep 2026. Track axes east, up, south.
    // Start at 11:03:51 UTC. Declination and equation of time fixed for the day.
    const hour = T.MathUtils.degToRad(37.97 + t / 240),
      lat = T.MathUtils.degToRad(40.37)
    const decl = T.MathUtils.degToRad(-1.34),
      cosH = Math.cos(hour) * Math.cos(decl)
    const evening = clamp(t / 5882.143, 0, 1)
    elapsedWear.value = evening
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
      const span = aerial ? 111 : mode === 'tv' ? 90 : 63
      const camera = this.sun.shadow.camera
      if (camera.right !== span) {
        Object.assign(camera, { left: -span, right: span, top: span, bottom: -span })
        camera.updateProjectionMatrix()
      }
      renderer.shadowMap.needsUpdate = true
    }
    for (const [i, c] of this.cars.entries()) c.update(rows[i], focus, i === id, mode, t)
    const fog = this.scene.fog as T.FogExp2
    fog.density = density
    renderer.render(this.scene, cam)
    if (this.mini && !opening) this.drawInset(row, id, t)
    else this.insetKey = ''
    this.frame++
  }
  private drawInset(row: State, id: number, t: number) {
    const rect = document.getElementById('pip')!.getBoundingClientRect()
    if (!rect.width || !rect.height) return
    const r = this.renderer
    const mode = this.alternate,
      now = performance.now()
    const density = clamp(r.getPixelRatio(), 1, 1.5)
    const width = Math.round(rect.width * density),
      height = Math.round(rect.height * density)
    const key = [id, this.mode, mode, width, height].join('/')
    // Low quality and adaptive downscaling can reuse the previous inset for
    // one frame. Pausing, seeking, swapping and selecting always force a draw.
    const fresh =
      this.refreshPip ||
      this.insetKey !== key ||
      (this.scale < 0.93 ? this.frame % 2 === 0 || now - this.lastInset > 95 : now - this.lastInset >= 32)
    if (fresh) {
      this.inset.setSize(width, height)
      this.miniCam.aspect = width / height
      this.pose(row, t, mode, false, this.miniCam)
      this.miniCam.aspect = width / height
      this.miniCam.updateProjectionMatrix()
      const car = this.cars[id]
      const parts = (m: CameraMode) => {
        if (!(car instanceof Car)) car.pip(m)
        else {
          if (car.cam) car.cam.visible = m !== 'tcam'
          if (car.helmet) car.helmet.visible = m !== 'cockpit' && m !== 'visor'
        }
      }
      const fog = this.scene.fog as T.FogExp2
      const prevFog = fog.density
      try {
        parts(mode)
        const optical = optics(this.miniCam, row, mode === 'map')
        fog.density = optical.density
        this.sceneData.update(this.miniCam.position, mode === 'map', optical.focus)
        r.setRenderTarget(this.inset)
        r.render(this.scene, this.miniCam)
      } finally {
        r.setRenderTarget(null)
        fog.density = prevFog
        parts(this.mode)
      }
      this.insetKey = key
      this.lastInset = now
    }
    // A 2-triangle pass places the live texture in the moving gap below
    // the selected driver, without copying the whole framebuffer to the CPU.
    r.setScissorTest(true)
    r.setViewport(rect.left, innerHeight - rect.bottom, rect.width, rect.height)
    r.setScissor(rect.left, innerHeight - rect.bottom, rect.width, rect.height)
    r.render(this.insetQuad, this.insetLens)
    r.setScissorTest(false)
    r.setViewport(0, 0, innerWidth, innerHeight)
  }
}
