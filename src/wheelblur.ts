// Radial wheel profiles adapted for Formula View from osadavc/vegas-gp-2026-replay,
// src/engine/cars/wheelBlur.ts. The Baku renderer owns no global per-car textures.
import * as THREE from 'three'
import type { State } from './data'

const SIZE = 192,
  RINGS = 64,
  STEPS = 48
type Overlay = {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>
  target: THREE.WebGLRenderTarget
}
type Slot = {
  wheel: THREE.Object3D
  wall: THREE.MeshStandardMaterial
  overlay?: Overlay
  paint?: THREE.Texture | null
}
let nextBuild = 0
function drop(slot: Slot) {
  const o = slot.overlay
  if (!o) return
  o.mesh.removeFromParent()
  o.mesh.material.dispose()
  o.mesh.geometry.dispose()
  o.target.dispose()
  slot.overlay = undefined
}

export class WheelBlur {
  private slots: Slot[] = []
  private renderer?: THREE.WebGLRenderer
  private release?: () => void
  private lastTime = NaN
  private unavailable = false

  constructor(root: THREE.Group) {
    const probes: THREE.Mesh[] = []
    for (const id of ['FL', 'FR', 'RL', 'RR']) {
      const wheel = root.getObjectByName('wheel_' + id)
      if (!wheel) continue
      let wall: THREE.MeshStandardMaterial | undefined
      wheel.traverse((m) => {
        if (!(m instanceof THREE.Mesh)) return
        const mats: THREE.Material[] = Array.isArray(m.material) ? m.material : [m.material]
        for (const mat of mats) {
          if (mat instanceof THREE.MeshStandardMaterial && mat.name.startsWith('M_TyreWall')) {
            wall = mat
            probes.push(m)
          }
        }
      })
      if (wall) this.slots.push({ wheel, wall })
    }
    // Capture the actual scene renderer once. Render the profiles later from
    // update(), never recursively from a render callback.
    const callbacks = probes.map((mesh) => mesh.onBeforeRender)
    this.release = () => {
      probes.forEach((mesh, i) => {
        mesh.onBeforeRender = callbacks[i]
      })
    }
    probes.forEach((mesh, i) => {
      mesh.onBeforeRender = (...args) => {
        this.renderer = args[0]
        this.release?.()
        this.release = undefined
        callbacks[i].apply(mesh, args)
      }
    })
  }

  update(row: State, t: number) {
    const delta = t - this.lastTime
    this.lastTime = t
    if (!this.renderer || this.unavailable) return
    const arcs = row.driver.team === 'McLaren'
    const speed = row.speed / 3.6
    // Counter-rotate McLaren's coloured arcs to prevent strobing.
    const drift = (slot: Slot) =>
      arcs ? (slot.wheel.name.startsWith('wheel_F') ? row.frontS / 0.3525 : row.s / 0.355) * -0.994 : 0
    // A freshly sought or paused still keeps the sharp wheel, including its lettering.
    const alpha = delta > 0 && delta < 1 ? THREE.MathUtils.clamp((speed - 9) / 16, 0, 1) * 0.96 : 0
    const opacity = (slot: Slot) => slot.wheel.name.startsWith('wheel_F') ? alpha * (1 - row.slip) : alpha
    for (const slot of this.slots) {
      if (slot.paint !== slot.wall.map) {
        drop(slot)
        slot.paint = slot.wall.map
      }
      if (slot.overlay) {
        const { mesh } = slot.overlay
        mesh.material.opacity = opacity(slot)
        mesh.visible = mesh.material.opacity > 0
        mesh.rotation.x = drift(slot)
      }
    }
    if (alpha <= 0 || performance.now() < nextBuild) return
    const slot = this.slots.find((x) => !x.overlay && x.paint)
    if (!slot) return
    try {
      const { geometry, target } = profile(this.renderer, slot.wheel, arcs)
      const material = new THREE.MeshStandardMaterial({
        map: target.texture,
        roughness: 0.55,
        metalness: 0.1,
        transparent: true,
        opacity: opacity(slot),
        depthWrite: false,
        polygonOffset: true,
        polygonOffsetFactor: -2,
        polygonOffsetUnits: -2,
      })
      const mesh = new THREE.Mesh(geometry, material)
      mesh.name = 'blur'
      mesh.rotation.x = drift(slot)
      mesh.receiveShadow = true
      mesh.renderOrder = 2
      slot.wheel.add(mesh)
      slot.overlay = { mesh, target }
    } catch (e) {
      this.unavailable = true
      for (const item of this.slots) drop(item)
      console.warn('Wheel profile unavailable', e)
    } finally {
      nextBuild = performance.now() + 5
    }
  }

  dispose() {
    this.release?.()
    this.release = undefined
    for (const slot of this.slots) drop(slot)
    this.slots = []
    this.renderer = undefined
  }
}
/** Average round the axle, done on the graphics card: reading pixels back would stop the picture for a tenth of a second. */
const spin = new THREE.ShaderMaterial({
  uniforms: { t: { value: null }, side: { value: 1 }, arc: { value: 6.2831853 } },
  depthTest: false,
  depthWrite: false,
  blending: THREE.NoBlending,
  vertexShader:
    'varying vec2 vR; void main(){ vR = uv; gl_Position = vec4(position.xy * 2.0, 0.0, 1.0); }',
  fragmentShader: `uniform sampler2D t; uniform float side, arc; varying vec2 vR; void main(){ vec4 s = vec4(0.0); for (int i = 0; i < 96; i++) { float a = vR.y * 6.2831853 + ((float(i) + 0.5) / 96.0 - 0.5) * arc; vec4 c = texture2D(t, vec2(-side * sin(a), cos(a)) * vR.x * 0.5 + 0.5); s += vec4(c.rgb * c.a, c.a); } gl_FragColor = vec4(s.rgb / max(s.a, 0.01), 1.0); }`,
})
const sheet = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), spin)
sheet.frustumCulled = false
const page = new THREE.Scene()
page.add(sheet)

/** Mean depth of the outer face for every ring, from a small depth buffer drawn on the processor; the same for all tyres of one model. */
function shape(wheel: THREE.Object3D, face: number, side: number, radius: number): THREE.BufferGeometry {
  const N = 112,
    parts: {
      p: THREE.BufferAttribute | THREE.InterleavedBufferAttribute
      i: THREE.BufferAttribute | null
      m: THREE.Matrix4
    }[] = []
  wheel.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh || m.name === 'blur') return
    parts.push({ p: m.geometry.getAttribute('position'), i: m.geometry.index, m: m.matrixWorld })
  })

  const z = new Float32Array(N * N).fill(-1e9),
    v = [new THREE.Vector3(), new THREE.Vector3(), new THREE.Vector3()],
    q = N / 2 / radius
  for (const { p, i, m } of parts)
    for (let k = 0, n = i ? i.count : p.count; k < n; k += 3) {
      for (let c = 0; c < 3; c++) {
        v[c].fromBufferAttribute(p, i ? i.getX(k + c) : k + c).applyMatrix4(m)
        v[c].set(v[c].z * q + N / 2, v[c].y * q + N / 2, v[c].x * side)
      }
      const [a, b, c] = v,
        det = (b.x - a.x) * (c.y - a.y) - (c.x - a.x) * (b.y - a.y)
      if (Math.abs(det) < 1e-6) continue
      const x0 = Math.max(0, Math.floor(Math.min(a.x, b.x, c.x))),
        x1 = Math.min(N - 1, Math.ceil(Math.max(a.x, b.x, c.x))),
        y0 = Math.max(0, Math.floor(Math.min(a.y, b.y, c.y))),
        y1 = Math.min(N - 1, Math.ceil(Math.max(a.y, b.y, c.y)))
      for (let y = y0; y <= y1; y++)
        for (let x = x0; x <= x1; x++) {
          const px = x + 0.5,
            py = y + 0.5,
            s = ((px - a.x) * (c.y - a.y) - (c.x - a.x) * (py - a.y)) / det,
            t = ((b.x - a.x) * (py - a.y) - (px - a.x) * (b.y - a.y)) / det
          if (s < 0 || t < 0 || s + t > 1) continue
          const d = a.z + (b.z - a.z) * s + (c.z - a.z) * t
          if (d > z[y * N + x]) z[y * N + x] = d
        }
    }
  const sum = new Float32Array(RINGS),
    count = new Float32Array(RINGS),
    low = face * side - 0.22
  for (let y = 0; y < N; y++)
    for (let x = 0; x < N; x++) {
      const d = z[y * N + x],
        k = Math.floor((Math.hypot(x + 0.5 - N / 2, y + 0.5 - N / 2) / (N / 2)) * RINGS)
      if (k < RINGS && d > low) {
        sum[k] += d
        count[k]++
      }
    }
  let last = face * side - 0.05
  const depths = Array.from(sum, (d, k) => (count[k] ? (last = d / count[k]) : last)),
    points: THREE.Vector2[] = []
  for (let k = 0; k < RINGS - 1; k++) {
    const mean = (depths[Math.max(0, k - 1)] + depths[k] * 2 + depths[Math.min(RINGS - 1, k + 1)]) / 4
    points.push(new THREE.Vector2(((k + 0.5) / RINGS) * radius, side * (mean + 0.003)))
  }
  return lathe(points, radius, side)
}

function profile(renderer: THREE.WebGLRenderer, wheel: THREE.Object3D, arcs: boolean) {
  const copy = wheel.clone(true)
  for (const o of [...copy.children]) if (o.name === 'blur') copy.remove(o)
  copy.position.set(0, 0, 0)
  copy.quaternion.identity()
  copy.scale.set(1, 1, 1)
  copy.updateMatrixWorld(true)
  const box = new THREE.Box3().setFromObject(copy)
  const side = wheelSide(wheel)
  const radius = Math.max(box.max.y, -box.min.y, box.max.z, -box.min.z),
    face = side > 0 ? box.max.x : box.min.x,
    depth = 0.22
  const geometry = shape(copy, face, side, radius)
  const scene = new THREE.Scene()
  const colour = new Map<THREE.Material, THREE.MeshBasicMaterial>()
  const flat = (m: THREE.Material) => {
    let b = colour.get(m)
    const s = m as THREE.MeshStandardMaterial
    if (!b) {
      const f = new THREE.MeshBasicMaterial({
        map: s.map ?? null,
        vertexColors: s.vertexColors,
        side: THREE.DoubleSide,
      })
      if (s.color) f.color.copy(s.color)
      else f.color.setScalar(1)
      if ((s.metalness ?? 0) > 0.6) f.color.multiplyScalar(0.55)
      b = f
      colour.set(m, b)
    }
    return b
  }
  copy.traverse((o) => {
    o.layers.mask = 1
    o.visible = true
    const m = o as THREE.Mesh
    if (m.isMesh) {
      m.frustumCulled = false
      m.material = Array.isArray(m.material) ? m.material.map(flat) : flat(m.material)
    }
  })
  scene.add(copy)
  const camera = new THREE.OrthographicCamera(-radius, radius, radius, -radius, 0.001, depth + 0.02)
  camera.position.set(face + side * 0.01, 0, 0)
  camera.up.set(0, 1, 0)
  camera.lookAt(0, 0, 0)
  camera.updateMatrixWorld()
  const photo = new THREE.WebGLRenderTarget(SIZE, SIZE)
  const target = new THREE.WebGLRenderTarget(RINGS, arcs ? STEPS : 1, {
    depthBuffer: false,
    wrapT: THREE.RepeatWrapping,
  })
  const previous = renderer.getRenderTarget()
  const alpha = renderer.getClearAlpha(),
    clear = renderer.getClearColor(new THREE.Color())
  const shadow = renderer.shadowMap.enabled
  try {
    renderer.shadowMap.enabled = false
    renderer.setRenderTarget(photo)
    renderer.setClearColor(0, 0)
    renderer.clear()
    renderer.render(scene, camera)
    spin.uniforms.t.value = photo.texture
    spin.uniforms.side.value = side
    spin.uniforms.arc.value = arcs ? 1.92 : Math.PI * 2
    renderer.setRenderTarget(target)
    renderer.render(page, camera)
    return { geometry, target }
  } catch (e) {
    target.dispose()
    geometry.dispose()
    throw e
  } finally {
    spin.uniforms.t.value = null
    renderer.setRenderTarget(previous)
    renderer.setClearColor(clear, alpha)
    renderer.shadowMap.enabled = shadow
    photo.dispose()
    for (const mat of colour.values()) mat.dispose()
  }
}

/** Outer side of a wheel: its world x sign inside the car. */
function wheelSide(wheel: THREE.Object3D) {
  return /L$/.test(wheel.name) ? 1 : -1
}

function lathe(points: THREE.Vector2[], radius: number, side: number) {
  const seg = 42,
    pos: number[] = [],
    uv: number[] = [],
    idx: number[] = []
  points.forEach((p) => {
    for (let i = 0; i <= seg; i++) {
      const a = (i / seg) * Math.PI * 2
      pos.push(p.y, Math.cos(a) * p.x, Math.sin(a) * p.x)
      uv.push(p.x / radius, i / seg)
    }
  })
  const row = seg + 1
  for (let j = 0; j < points.length - 1; j++)
    for (let i = 0; i < seg; i++) {
      const a = j * row + i,
        b = a + row
      if (side > 0) idx.push(a, b, a + 1, a + 1, b, b + 1)
      else idx.push(a, a + 1, b, a + 1, b + 1, b)
    }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}
