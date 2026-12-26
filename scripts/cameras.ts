import { loadDistrict } from '../src/district'
// Sample the line of sight against actual meshes, without a WebGL framebuffer.
import * as T from 'three'
import { acceleratedRaycast, computeBoundsTree } from 'three-mesh-bvh'
T.Mesh.prototype.raycast = acceleratedRaycast
T.BufferGeometry.prototype.computeBoundsTree = computeBoundsTree
import { Road, Race, Trace, asset, json } from '../src/data'
import { World } from '../src/scene'
import { city } from '../src/city'
import { model } from '../src/cars'
export async function inspect() {
  const race = await json<Race>('data/race.json')
  const road = new Road(await json<number[][]>('data/track.json'))
  const buf = await asset('data/telemetry.bin')
  const traces = race.drivers.map((d) => new Trace(d, buf, race.hz, race.sc))
  const leader = traces[0],
    ver = traces.find((tr) => tr.d.n === 3)!
  const tests: [Trace, number, number][] = [
    [leader, 0, leader.d.cross[2]],
    [leader, 3365, 3412],
    [leader, 4170, 4208],
    [ver, ver.d.cross[11] - 8, ver.d.cross[12] + 6],
    [ver, ver.d.end - 110, ver.d.end + 1.59],
  ]
  const scene = new T.Scene()
  const visible = city(
    scene,
    road,
    await model('boulevard'),
    await loadDistrict(),
    await model('service'),
    traces
  )
  scene.updateMatrixWorld()
  const meshes: T.Mesh[] = []
  scene.traverse((m) => {
    if (!(m instanceof T.Mesh) || m.renderOrder < 0 || m.material.alphaTest > 0) return
    m.geometry.computeBoundingBox()
    if (!m.geometry.boundsTree && m.geometry.attributes.position.count > 300)
      m.geometry.computeBoundsTree()
    meshes.push(m)
  })
  const director: World = Object.assign(Object.create(World.prototype), {
    road,
    traces,
    zoom: 1,
    look: 0,
    orbit: -0.76,
    tilt: 0.26,
    camera: new T.PerspectiveCamera(46, 16 / 9, 0.07, 3650),
  })
  const ray = new T.Raycaster()
  ray.firstHitOnly = true
  const report: Record<string, unknown> = {}
  for (const mode of ['tv', 'heli', 'drone', 'long', 'chase', 'orbit'] as const) {
    const errors: number[] = []
    const zoneCounts: Record<string, number> = {}
    const issues: unknown[] = []
    let samples = 0
    const step = mode === 'chase' || mode === 'orbit' ? 0.5 : 0.125
    const blocked = (trace: Trace, t: number) => {
      const state = trace.sample(t, road)
      director.pose(state, t, mode, false)
      const p = director.camera.position
      visible.update(p, false, state.pos)
      const to = state.pos.clone()
      to.y += 0.55
      ray.near = director.camera.near
      ray.far = to.distanceTo(p) - 0.05
      ray.set(p, to.sub(p).normalize())
      return ray.intersectObjects(meshes, false)[0]
    }
    for (const [trace, begin, end] of tests) {
      for (let t = begin; t < end; t += step) {
        const hit = blocked(trace, t)
        samples++
        if (hit) {
          const state = trace.sample(t, road)
          const p = director.camera.position
          function untilClear(direction: number) {
            for (let i = 1; i <= 30; i++) {
              if (!blocked(trace, t + (direction * i) / 240)) return i
            }
            return 31
          }
          issues.push({
            t,
            driver: trace.d.code,
            lens: director.camera.userData.lens,
            s: Math.round(state.s % 6003),
            pit: state.pit,
            d: state.d,
            side: (hit.object as T.Mesh<T.BufferGeometry, T.MeshLambertMaterial>).material.map?.image
              ?.width,
            hit: hit.point.toArray().map((x) => x.toFixed(2)),
            eye: p.toArray().map((x) => x.toFixed(2)),
            hiddenMs: Math.ceil((1000 * (untilClear(-1) + untilClear(1))) / 240),
            height: Math.round(100 * (hit.point.y - state.pos.y)) / 100,
          })
          const zone = hit.object.userData.zone ?? hit.object.name
          zoneCounts[zone] = (zoneCounts[zone] || 0) + 1
          errors.push(Math.round(state.s % 6003))
        }
      }
    }
    if (mode === 'heli') {
      for (const pilot of traces) {
        const i = pilot.dist.findIndex((s) => s >= 1800)
        if (i < 0) continue
        for (let t = i / pilot.hz; t < i / pilot.hz + 1.5 && pilot.motion(t).s < 1844; t += 0.125) {
          const hit = blocked(pilot, t)
          if (hit && hit.point.y > pilot.sample(t, road).pos.y + 12) {
            throw new Error('T4 rooftop obstruction at ' + t + ' for ' + pilot.d.code)
          }
        }
      }
    }
    report[mode] = { samples, blocked: errors.length, zoneCounts, metres: errors, issues }
  }
  return report
}
