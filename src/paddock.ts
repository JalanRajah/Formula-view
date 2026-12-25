import * as T from 'three'
import { Race, Road, clamp } from './data'
import { paints } from './cars'

/** Small pool of mechanics. Each slot is scheduled by an observed stop, not
 * every pit-lane crossing. Their gestures and wheel-change timing are estimates. */
export function paddock(scene: T.Scene, race: Race, road: Road) {
  const plan = race.drivers.flatMap((d) =>
    d.pits
      .filter((p) => p.change != null)
      .map((p) => ({
        at: p.change!,
        box: p.box!,
        length: p.stop ?? 2.8,
        paint: d.team === 'Mercedes' ? '#17232a' : paints[d.team][0],
        accent: paints[d.team][1],
      }))
  )
  const helmet = new T.SphereGeometry(1, 10, 7),
    suit = new T.CapsuleGeometry(1, 1.5, 4, 9)
  const rubber = new T.CylinderGeometry(0.337, 0.337, 0.276, 20),
    hub = new T.CylinderGeometry(0.165, 0.165, 0.282, 15)
  const black = new T.MeshStandardMaterial({ color: 0x16191d })
  const glass = new T.MeshStandardMaterial({ color: 0x193452, metalness: 0.85, roughness: 0.14 })
  function member() {
    const group = new T.Group()
    const paint = new T.MeshStandardMaterial(),
      accent = new T.MeshStandardMaterial()
    function shape(
      geo: T.BufferGeometry,
      mat: T.Material,
      x: number,
      y: number,
      z: number,
      sx = 1,
      sy = 1,
      sz = 1
    ) {
      const m = new T.Mesh(geo, mat)
      m.position.set(x, y, z)
      m.scale.set(sx, sy, sz)
      group.add(m)
      return m
    }
    shape(suit, paint, 0, 0.586, 0, 0.2, 0.218, 0.22).rotation.z = 0.51
    shape(suit, accent, -0.061, 0.704, 0, 0.21, 0.073, 0.226).rotation.z = 0.51
    shape(suit, black, 0.061, 0.454, 0, 0.203, 0.058, 0.218).rotation.z = 0.51
    shape(helmet, paint, -0.194, 0.962, 0, 0.168, 0.18, 0.161)
    shape(helmet, accent, -0.194, 1.034, 0, 0.163, 0.037, 0.157)
    shape(helmet, black, -0.194, 0.895, 0, 0.167, 0.046, 0.158)
    shape(suit, black, -0.489, 0.353, 0, 0.055, 0.141, 0.055).rotation.z = Math.PI / 2
    shape(suit, accent, -0.388, 0.336, 0, 0.047, 0.074, 0.061).rotation.z = 0.3
    shape(helmet, glass, -0.232, 0.968, 0, 0.154, 0.095, 0.162)
    for (const z of [-1, 1]) {
      shape(suit, black, 0.026, 0.252, 0.16 * z, 0.09, 0.172, 0.106).rotation.z = 1.25
      shape(suit, paint, -0.241, 0.54, 0.21 * z, 0.082, 0.171, 0.082).rotation.z = -0.74
      shape(suit, accent, -0.328, 0.445, 0.21 * z, 0.084, 0.044, 0.087).rotation.z = -0.74
      shape(helmet, black, -0.427, 0.362, 0.195 * z, 0.09, 0.075, 0.092)
      shape(suit, black, -0.427, 0.362, 0.096 * z, 0.036, 0.065, 0.036).rotation.x = Math.PI / 2
      shape(helmet, accent, -0.18, 0.96, 0.145 * z, 0.046, 0.046, 0.024)
    }
    shape(rubber, black, -0.473, 0.345, 0.463).rotation.z = Math.PI / 2
    shape(hub, glass, -0.473, 0.345, 0.463).rotation.z = Math.PI / 2
    return { group, paint, accent }
  }
  const slots = Array.from({ length: 4 }, () => {
    const group = new T.Group(),
      crew = Array.from({ length: 4 }, member)
    group.add(...crew.map((c) => c.group))
    scene.add(group)
    return { group, crew }
  })
  return (t: number, eye: T.Vector3) => {
    let used = 0
    for (const stop of plan) {
      const dt = Math.abs(t - stop.at)
      if (dt > stop.length / 2 + 1.48 || used >= slots.length) continue
      const pt = road.at(stop.box, 15.6, 0.03)
      if (pt.distanceTo(eye) > 76) continue
      const { group, crew } = slots[used++]
      group.visible = true
      group.position.copy(pt)
      group.rotation.y = road.yaw(stop.box)
      const away = clamp((dt - stop.length / 2 + 0.16) * 1.24, 0, 1)
      for (let j = 0; j < 4; j++) {
        const sign = j < 2 ? 1 : -1
        const m = crew[j]
        m.paint.color.set(stop.paint)
        m.accent.color.set(stop.accent)
        m.group.position.set(
          sign * (1.54 + away * 0.51),
          0.06 * Math.cos(t * 9),
          (j % 2 ? 1 : -1) * (1.695 + away * 0.71)
        )
        m.group.rotation.y = sign === 1 ? 0 : Math.PI
      }
    }
    for (let i = used; i < slots.length; i++) slots[i].group.visible = false
  }
}
