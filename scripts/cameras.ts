// Sample the line of sight against actual meshes, without a WebGL framebuffer.
import * as T from 'three'
import { Road, Race, Trace, asset, json } from '../src/data'
import { World } from '../src/scene'
import { city } from '../src/city'
import { model } from '../src/cars'
export async function inspect() {
  const race = await json<Race>('data/race.json')
  const road = new Road(await json<number[][]>('data/track.json'))
  const trace = new Trace(race.drivers[0], await asset('data/telemetry.bin'), race.hz)
  const scene = new T.Scene()
  city(scene, road, await model('boulevard'))
  scene.updateMatrixWorld()
  const meshes: T.Mesh[] = []
  scene.traverse((m) => {
    if (!(m instanceof T.Mesh) || m.renderOrder < 0 || m.material.alphaTest > 0) return
    m.geometry.computeBoundingBox()
    meshes.push(m)
  })
  const director: World = Object.assign(Object.create(World.prototype), {
    road,
    zoom: 1,
    look: 0,
    orbit: -0.76,
    tilt: 0.26,
    camera: new T.PerspectiveCamera(46, 16 / 9, 0.07, 3650),
  })
  const ray = new T.Raycaster()
  const report: Record<string, unknown> = {}
  for (const mode of ['tv', 'heli', 'chase', 'orbit'] as const) {
    const errors: number[] = []
    const zoneCounts: Record<string, number> = {}
    let samples = 0
    // One full flying lap plus the pit stop and diversion.
    for (const [begin, end] of [
      [trace.d.cross[1], trace.d.cross[2]],
      [3372, 3409],
      [4174, 4199],
    ]) {
      for (let t = begin; t < end; t += 0.5) {
        const state = trace.sample(t, road)
        director.pose(state, t, mode, false)
        const p = director.camera.position
        const to = state.pos.clone()
        to.y += 0.55
        ray.near = director.camera.near
        ray.far = to.distanceTo(p) - 0.05
        ray.set(p, to.sub(p).normalize())
        samples++
        const hit = ray.intersectObjects(meshes, false)[0]
        if (hit) {
          const zone = hit.object.userData.zone ?? hit.object.name
          zoneCounts[zone] = (zoneCounts[zone] || 0) + 1
          errors.push(Math.round(state.s % 6003))
        }
      }
    }
    report[mode] = { samples, blocked: errors.length, zoneCounts, metres: errors }
  }
  return report
}
