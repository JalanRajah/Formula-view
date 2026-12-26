import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { asset, compound, Driver, State, clamp } from './data'
import { graphics, unwrap } from './livery'
import { canvas, lettering, blob } from './paint'
export const paints: Record<string, string[]> = {
  Mercedes: ['#c5cdd2', '#00f5ce', '#101924', 'MERCEDES'],
  Ferrari: ['#ee1025', '#fffafa', '#9d0316', 'FERRARI'],
  'Red Bull Racing': ['#101f5e', '#ffb606', '#111531', 'RED BULL'],
  McLaren: ['#ff7900', '#ffb11d', '#101623', 'McLAREN'],
  Williams: ['#1143cf', '#6df0ff', '#0e205f', 'WILLIAMS'],
  'Haas F1 Team': ['#f3f4f5', '#fc1226', '#303138', 'HAAS'],
  Audi: ['#c7c9cb', '#ff303c', '#18191c', 'AUDI'],
  Alpine: ['#1267df', '#fa8bcc', '#131d4c', 'ALPINE'],
  'Racing Bulls': ['#f1f3ff', '#f12635', '#1f40d5', 'RACING BULLS'],
  'Aston Martin': ['#007464', '#cefa29', '#013738', 'ASTON MARTIN'],
  Cadillac: ['#e9eef8', '#c5aa86', '#171923', 'CADILLAC'],
}
const hats = [
  '#62c5ff',
  '#ffdf12',
  '#ff6a13',
  '#ef162c',
  '#dfef00',
  '#fff834',
  '#4bf',
  '#f44',
  '#f8fbff',
  '#f4e811',
  '#df0023',
  '#40a7fb',
  '#ef1250',
  '#f42',
  '#dfed10',
  '#52c4fa',
  '#87e542',
  '#f90',
  '#bd73ff',
  '#e0ef44',
  '#cc1',
  '#3139fb',
]
const gltf = new GLTFLoader()
export async function model(path: string) {
  return (await gltf.parseAsync(await asset('models/' + path + '.glb'), './models/')).scene
}
const dot = blob(),
  plane = new T.PlaneGeometry(1, 1)
function decal(
  group: T.Object3D,
  tex: T.Texture,
  w: number,
  h: number,
  x: number,
  y: number,
  z: number,
  ry = 0,
  rx = 0
) {
  const m = new T.Mesh(
    plane,
    new T.MeshBasicMaterial({
      map: tex,
      transparent: true,
      depthWrite: false,
      side: T.DoubleSide,
      polygonOffset: true,
      polygonOffsetFactor: -1,
    })
  )
  // Flat decals never need a second transparent back-face pass.
  m.material.forceSinglePass = true
  m.position.set(x, y, z)
  m.rotation.set(rx, ry, 0, 'YXZ')
  m.scale.set(w, h, 1)
  group.add(m)
  return m
}
const sidewalls = new Map<string, T.Texture>()
function tyre(color: string) {
  if (!sidewalls.has(color))
    sidewalls.set(
      color,
      canvas(512, 512, (c) => {
        c.translate(256, 256)
        c.font = 'italic 900 39px Barlow'
        c.textAlign = 'center'
        c.textBaseline = 'middle'
        c.fillStyle = color
        for (const word of ['P  Z E R O', 'S P O R T']) {
          c.save()
          c.rotate(-0.59)
          for (const ch of word) {
            c.fillText(ch, 0, -190)
            c.rotate(1.25 / word.length)
          }
          c.restore()
          c.rotate(Math.PI)
        }
        c.beginPath()
        c.lineWidth = 3
        c.strokeStyle = color
        c.arc(0, 0, 216, 0, Math.PI * 2)
        c.stroke()
        c.fillStyle = 'white'
        c.fillRect(-195, -4, 8, 19)
        c.fillStyle = '#aaa'
        for (let i = 0; i < 2; i++) {
          c.rotate(Math.PI)
          for (let j = 0; j < 26; j++) c.fillRect(184, -54 + 2.1 * j, j % 4 ? 14 : 11, 1.35)
          c.fillStyle = color
          c.fillRect(184, 16, 17, 13)
          c.fillRect(178, 16, 3, 13)
          c.fillStyle = '#777'
        }
      })
    )
  return sidewalls.get(color)!
}
function mark(d: Driver, ink: string) {
  const shape = canvas(512, 256, (c) => {
    c.font = 'italic 900 236px Barlow'
    c.fillStyle = ink
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    c.lineWidth = 8
    c.strokeStyle = '#030913'
    c.strokeText('' + d.n, 256, 128)
    c.fillText('' + d.n, 256, 128)
  })
  return shape
}
// Combine the distant field into one draw call per vehicle. Geometry and
// normals are baked in the neutral pose, close wheels retain their pivots.
export function proxy(base: T.Group) {
  base.updateMatrixWorld()
  const parts: T.BufferGeometry[] = []
  base.traverse((item) => {
    if (!(item instanceof T.Mesh)) return
    const g: T.BufferGeometry = item.geometry.clone().applyMatrix4(item.matrixWorld)
    g.deleteAttribute('uv')
    const n = g.attributes.position.count
    const c = new Float32Array(n * 3)
    let color = item.material.color
    if (item.material.map) {
      const cnv = item.material.map.image
      const rgb = cnv.getContext('2d').getImageData(cnv.width * 0.75, cnv.height * 0.36, 1, 1).data
      color = new T.Color().setRGB(rgb[0] / 255, rgb[1] / 255, rgb[2] / 255, T.SRGBColorSpace)
    }
    for (let i = 0; i < n; i++) color.toArray(c, i * 3)
    g.setAttribute('color', new T.BufferAttribute(c, 3))
    parts.push(g)
  })
  const mesh = new T.Mesh(mergeGeometries(parts), new T.MeshLambertMaterial({ vertexColors: true }))
  mesh.castShadow = true
  mesh.receiveShadow = true
  return mesh
}

export class Car {
  root = new T.Group()
  detail: T.Group
  far: T.Mesh
  wheels: T.Object3D[] = []
  rotors: T.Object3D[] = []
  labels: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>[] = []
  helmet?: T.Object3D
  steering?: T.Object3D
  cam?: T.Object3D
  flap?: T.Object3D
  tireMat?: T.MeshStandardMaterial
  light?: T.MeshStandardMaterial
  screen?: T.Mesh<T.PlaneGeometry, T.MeshBasicMaterial>
  color = ''
  materials = new Map<string, T.MeshStandardMaterial>()
  constructor(
    public driver: Driver,
    base: T.Group,
    low: T.Group,
    replacement: T.Group | null
  ) {
    const p = paints[driver.team],
      n = driver.n
    const replace: Record<string, string> = {
      M_Livery: p[0],
      M_Accent: p[1],
      M_Secondary: p[2],
      M_Helmet: hats[driver.grid - 1],
      M_Suit: p[0],
      M_TCam: [12, 44, 81, 6, 43, 55, 77, 5, 41, 87, 18].includes(n) ? '#ffee08' : '#151620',
    }
    const maps = graphics(driver, p, replace.M_Helmet)
    const wrap = (src: T.Group) => {
      const g = src.clone()
      g.traverse((item) => {
        if (!(item instanceof T.Mesh)) return
        const name = item.material.name
        const body = item.parent?.name === 'body'
        const key = body && ['M_Livery', 'M_Secondary'].includes(name) ? name + '_shell' : name
        if (!this.materials.has(key)) {
          const mat = item.material.clone() as T.MeshStandardMaterial
          if (replace[name]) mat.color.set(replace[name])
          if (key.endsWith('_shell') || key === 'M_Helmet') {
            mat.color.set('#fff')
            mat.map = key === 'M_Helmet' ? maps.lid : key === 'M_Livery_shell' ? maps.main : maps.spine
          }
          if (key === 'M_TyreTread') {
            mat.color.set('#141419')
            mat.roughness = 0.61
            mat.metalness = 0.03
          }
          if (key === 'M_Carbon' || key === 'M_Dark') {
            mat.color.set(key === 'M_Carbon' ? '#14171b' : '#08090b')
            mat.roughness = 0.32
            mat.metalness = 0.36
          }
          if (key === 'M_Visor') {
            mat.metalness = 0.85
            mat.roughness = 0.12
          }
          if (key === 'M_RainLight') this.light = mat
          if (key === 'M_TyreWall') this.tireMat = mat
          if (['M_Livery', 'M_Secondary', 'M_Accent'].includes(name)) {
            mat.roughness = 0.156
            mat.metalness = driver.team === 'Mercedes' ? 0.63 : 0.33
            mat.envMapIntensity = 0.94
          }
          this.materials.set(key, mat)
        }
        if (src === base && (key.endsWith('_shell') || key === 'M_Helmet'))
          item.geometry = unwrap(item.geometry, key === 'M_Helmet')
        item.material = this.materials.get(key)
        item.castShadow = true
        item.receiveShadow = true
      })
      return g
    }
    this.far = proxy(wrap(low))
    this.detail = replacement || wrap(base)
    if (replacement)
      replacement.traverse((o) => {
        if (!(o instanceof T.Mesh)) return
        if (o.material.name === 'M_TyreWall' && !o.material.map)
          this.tireMat = o.material = o.material.clone()
        if (o.material.name === 'M_RainLight') this.light = o.material = o.material.clone()
      })
    this.root.add(this.far, this.detail)
    const find = (k: string) => this.detail.getObjectByName(k)
    this.helmet = find('driver_helmet')
    this.steering = find('steering_wheel')
    this.cam = find('tcam_housing')
    this.flap = find('rw_flap')
    for (const code of ['FL', 'FR', 'RL', 'RR']) {
      const wheel = find('wheel_' + code),
        side = code[1] === 'L' ? 1 : -1
      if (!wheel) continue
      this.wheels.push(wheel)
      if (!replacement)
        this.labels.push(
          decal(
            wheel,
            tyre('#ffe14c'),
            0.71,
            0.71,
            (code[0] === 'F' ? 0.145 : 0.172) * side,
            0,
            0,
            Math.PI * 0.5 * side
          )
        )
      const turn = find('steer_' + code)
      if (turn) this.rotors.push(turn)
    }
    if (!replacement) {
      const ink = ['Audi', 'Haas F1 Team', 'Racing Bulls', 'Cadillac'].includes(driver.team)
        ? '#142136'
        : '#ffffff'
      const number = mark(driver, driver.team === 'Mercedes' ? '#0e1926' : ink)
      const signature = lettering(p[3], '#fff', undefined, 'italic 900 129px Barlow')
      if (this.flap) decal(this.flap, signature, 1.01, 0.121, 0, 0.009, -0.089, Math.PI)
      decal(this.detail, number, 0.308, 0.225, 0, 0.631, 1.27, 0, -Math.PI / 2 + 0.11)
      decal(this.detail, signature, 0.251, 0.049, 0, 0.568, 1.74, 0, -Math.PI / 2 + 0.23)
      const text = lettering(p[3], ink, undefined, 'italic 900 124px Barlow')
      for (const side of [-1, 1]) {
        decal(this.detail, text, 0.62, 0.095, 0.492 * side, 0.177, 2.315, 0, -1.02)
        for (const z of [-1.695, 1.695])
          decal(this.root, dot, 0.61, 0.94, 0.8 * side, 0.014, z, 0, -Math.PI / 2)
      }
      if (this.steering)
        this.screen = decal(
          this.steering,
          canvas(256, 144, () => {}),
          0.155,
          0.093,
          0,
          0.005,
          -0.037,
          Math.PI
        )
    }
    const shade = decal(this.root, dot, 2.33, 6.06, 0, 0.015, 0, 0, -Math.PI / 2)
    shade.material.opacity = 0.94
  }
  update(s: State, eye: T.Vector3, selected: boolean, mode: string, t: number) {
    if (selected && document.documentElement.dataset.carReady !== String(s.driver.n))
      document.documentElement.dataset.carReady = String(s.driver.n)
    const distance = eye.distanceTo(s.pos)
    this.root.visible = s.visible && (distance < 430 || selected || mode === 'map')
    if (!this.root.visible) return
    this.root.position.copy(s.pos)
    this.root.lookAt(s.pos.clone().add(s.forward))
    this.detail.visible = selected || distance < 22
    this.far.visible = !this.detail.visible
    if (!this.detail.visible) return
    for (const w of this.wheels) w.rotation.x = (w.name.startsWith('wheel_F') ? s.frontS : s.s) / 0.354
    for (const a of this.rotors) a.rotation.y = s.steer
    if (this.flap && this.flap.userData.openDeg == null)
      this.flap.rotation.x = -0.28 * s.flap
    if (this.steering) this.steering.rotation.z = clamp(s.steer * 6, -1.55, 1.55)
    if (this.helmet) {
      this.helmet.rotation.y = s.steer * 0.72
      this.helmet.visible = !selected || !['cockpit', 'visor'].includes(mode)
    }
    if (this.cam) this.cam.visible = !selected || mode !== 'tcam'
    if (this.light)
      this.light.emissive.set(s.brake || (s.pit && Math.floor(t * 5) % 2) ? 0xff1420 : 0x180000)
    const color = compound(s.compound)
    if (color !== this.color) {
      this.tireMat?.color.set(color)
      for (const m of this.labels) m.material.map = tyre(color)
      this.color = color
    }
    if (selected && this.screen && ['cockpit', 'visor', 'tcam'].includes(mode)) {
      const tex = this.screen.material.map!,
        c = (tex.image as HTMLCanvasElement).getContext('2d')!
      c.fillStyle = '#060810'
      c.fillRect(0, 0, 256, 144)
      for (let i = 0; i < 18; i++) {
        c.fillStyle = i < s.rpm / 710 ? (i < 10 ? '#3edc88' : i < 15 ? '#ed2442' : '#6dbaff') : '#344'
        c.fillRect(5 + i * 14, 4, 10, 9)
      }
      c.fillStyle = 'white'
      c.font = 'bold 105px monospace'
      c.fillText('' + s.gear, 95, 107)
      c.font = 'bold 29px monospace'
      c.fillText('' + Math.round(s.speed), 9, 69)
      c.fillText('L' + s.lap, 183, 69)
      c.fillStyle = '#3ce675'
      c.fillRect(9, 82, s.gas * 0.73, 7)
      c.fillStyle = '#ff2746'
      c.fillRect(174, 82, s.brake * 0.73, 7)
      c.fillStyle = '#43ffe9'
      c.font = 'bold 22px monospace'
      c.fillText(this.driver.code + '    ' + Math.round(s.rpm) + '   RPM', 8, 137)
      tex.needsUpdate = true
    }
  }
}
