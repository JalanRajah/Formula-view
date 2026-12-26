import * as T from 'three'
import { model } from './cars'
import { json } from './data'

type Placement = [number, number, number, number, number, number, number, number]
export async function loadFronts() {
  const [library, layout] = await Promise.all([
    model('fronts'),
    json<Record<string, Placement[]>>('data/fronts.json'),
  ])
  return { library, layout }
}

// One prototype per draw. Only update the buffers when the camera changes
// its neighbourhood, never by the number of faces on the full city model.
export function architecture(scene: T.Scene, { library, layout }: Awaited<ReturnType<typeof loadFronts>>) {
  const colors = ['#fff6e4', '#f2e5d7', '#fff', '#eeceb2', '#f6ede0', '#fff5df'].map((x) => new T.Color(x))
  const unit = new T.Object3D()
  const stone = new T.MeshLambertMaterial({ side: T.DoubleSide, vertexColors: true })
  const banks = Object.entries(layout).map(([name, list]) => {
    const source = library.getObjectByName(name) as T.Mesh
    if (!source) throw new Error('Missing Baku facade part ' + name)
    const batch = new T.InstancedMesh(source.geometry, stone, list.length)
    const roof = name.startsWith('roof')
    const reach = roof
      ? name === 'rooftop'
        ? 218
        : 430
      : name === 'gallery'
        ? 121
        : name === 'pediment'
          ? 112
          : 178
    batch.name = 'Baku_' + name
    batch.frustumCulled = false
    batch.receiveShadow = true
    batch.castShadow = true
    batch.instanceMatrix.setUsage(T.DynamicDrawUsage)
    batch.setColorAt(0, colors[0])
    batch.instanceColor!.setUsage(T.DynamicDrawUsage)
    const locations = list.map(([x, n, y, angle, sx, sy, sz, color]) => {
      unit.position.set(x, y, -n)
      unit.rotation.y = angle
      unit.scale.set(sx, sy, sz)
      unit.updateMatrix()
      return { x, z: -n, m: unit.matrix.clone(), color }
    })
    batch.count = 0
    scene.add(batch)
    return { batch, locations, reach, roof }
  })
  const old = new T.Vector3(Infinity, Infinity, Infinity)
  let lastMap = false
  return (focus: T.Vector3, map: boolean) => {
    if (lastMap === map && old.distanceToSquared(focus) < 36) return
    old.copy(focus)
    lastMap = map
    for (const { batch, locations, reach, roof } of banks) {
      let count = 0
      const limit = reach * reach
      if (!map || roof)
        for (const p of locations) {
          if (!map && (p.x - focus.x) ** 2 + (p.z - focus.z) ** 2 > limit) continue
          batch.setMatrixAt(count, p.m)
          batch.setColorAt(count, colors[p.color])
          count++
        }
      batch.visible = !!count
      batch.count = count
      if (count) {
        batch.instanceMatrix.needsUpdate = true
        batch.instanceColor!.needsUpdate = true
        batch.boundingSphere = null
      }
    }
  }
}
