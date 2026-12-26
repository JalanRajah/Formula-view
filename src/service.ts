import * as T from 'three'
import { Road } from './data'
import { blob } from './paint'

// A few service pockets, placed on the pavement, outside the racing envelope.
// Positions reconstruct function and scale, not the precise 2026 parking plan.
export function services(scene: T.Scene, road: Road, library: T.Group) {
  const mat = new T.MeshLambertMaterial({ vertexColors: true, side: T.DoubleSide })
  const contact = new T.MeshBasicMaterial({
    map: blob(),
    depthWrite: false,
    transparent: true,
    opacity: 0.6,
  })
  const parts = new Map<string, T.Mesh>()
  library.traverse((m) => {
    if (m instanceof T.Mesh) parts.set(m.name, m)
  })
  const pad = new T.PlaneGeometry(1, 1)
  pad.rotateX(-Math.PI * 0.5)
  const pending = new Map<T.BufferGeometry, T.Matrix4[]>()
  function add(geometry: T.BufferGeometry, matrix: T.Matrix4) {
    if (!pending.has(geometry)) pending.set(geometry, [])
    pending.get(geometry)!.push(matrix)
  }
  const dummy = new T.Object3D()
  function place(id: string, s: number, sign: number, offset: number, angle = 0) {
    const model = parts.get(id)!
    const g = model.geometry
    if (!g.boundingBox) g.computeBoundingBox()
    const size = g.boundingBox!.getSize(new T.Vector3())
    const width = (Math.abs(Math.cos(angle)) * size.x + Math.abs(Math.sin(angle)) * size.z) / 2
    const d = sign * (road.width(s) + Math.max(offset, width + 0.55))
    const p = road.at(s, d, -0.194 - 0.006 * offset)
    for (let i = 0; i < road.line.length; i += 3) {
      if (Math.abs(s - i) < 15) continue
      if (
        Math.hypot(p.x - road.line[i][0], p.z + road.line[i][1]) <
        road.width(i) + Math.max(size.z, size.x) / 2 + 1.3
      )
        return
    }
    dummy.position.copy(p)
    dummy.position.y -= g.boundingBox!.min.y
    dummy.rotation.y = road.yaw(s) + sign * angle
    dummy.scale.setScalar(1)
    dummy.updateMatrix()
    add(g, dummy.matrix.clone())
    dummy.position.y = p.y + 0.042
    dummy.scale.set(size.x * 1.6, 1, size.z * 1.49)
    dummy.updateMatrix()
    add(pad, dummy.matrix.clone())
  }
  for (const [s, r] of [
    [678, -1],
    [914, 1],
    [1230, -1],
    [1577, 1],
    [1906, -1],
    [2276, -1],
    [2976, -1],
    [3394, 1],
    [3654, -1],
    [3888, -1],
    [4193, 1],
    [4482, -1],
    [4790, -1],
    [5126, 1],
    [5524, -1],
    [5702, 1],
  ]) {
    place('tent', s, r, 2.15)
    place('broadcast', s - 1.05, r, 1.23, 0.34)
    place('case', s + 2.55, r, 1.3)
    place('red', s + 3.53, r, 1.2)
    place('cone', s + 4.54, r, 1.45)
    if (s < 2000 || s > 4100) {
      place('cabin', s - 4, r, 2.41)
      place('cabin', s - 5.4, r, 2.41)
      place('power', s + 8.3, r, 2.22)
      place(s % 3 ? 'truck' : 'van', s + 16.4, r, 2.58)
      place('safety', s + 21.6, r, 2.43, 0.16)
    }
  }
  for (const [s, r, id] of [
    [416, 1, 'loader'],
    [758, 1, 'medical'],
    [1011, -1, 'loader'],
    [1339, 1, 'medical'],
    [1623, -1, 'van'],
    [1984, 1, 'camera'],
    [2487, -1, 'cart'],
    [3043, -1, 'scooter'],
    [3247, 1, 'cart'],
    [3480, -1, 'scooter'],
    [4081, -1, 'loader'],
    [4424, -1, 'camera'],
    [4613, -1, 'medical'],
    [5074, -1, 'van'],
    [5222, -1, 'loader'],
    [5603, 1, 'camera'],
  ] as const) {
    if (s < 500) continue // pit exit escape
    place(id, s, r, 2.37)
    place('cone', s - 4.3, r, 1.64)
    place('cone', s - 5.65, r, 1.94)
    if (id === 'loader') for (let i = 0; i < 5; i++) place('tyres', s + 6 + i * 0.84, r, 2.14)
    else place('red', s + 5.32, r, 1.12)
  }

  const batches = Array.from(pending, ([g, poses]) => {
    const group = new T.InstancedMesh(g, g === pad ? contact : mat, poses.length)
    group.castShadow = group.receiveShadow = g !== pad
    group.frustumCulled = false
    scene.add(group)
    return { group, poses, centers: poses.map((m) => new T.Vector3().setFromMatrixPosition(m)) }
  })
  return (eye: T.Vector3, map: boolean) => {
    for (const { group, poses, centers } of batches) {
      let count = 0
      if (!map)
        for (let i = 0; i < poses.length; i++) {
          if (centers[i].distanceToSquared(eye) < 225 * 225) group.setMatrixAt(count++, poses[i])
        }
      group.visible = count > 0
      group.count = count
      if (count) {
        group.instanceMatrix.needsUpdate = true
        group.boundingSphere = null
      }
    }
  }
}
