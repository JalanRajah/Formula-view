import * as T from 'three'
import { generator } from './paint'

type Point = T.Vector3
type Emit = (material: string, a: Point, b: Point, c: Point, d: Point, tint: string) => void

const bark = ['#756452', '#71614d', '#796653', '#695a4a', '#86745b']
const leaves = [
  ['#b4cc9d', '#e4efbf', '#ffefbc'], // sun-dried plane
  ['#a0bfac', '#c8deca', '#e0efcf'], // cool green
  ['#b6c596', '#ecdfae', '#ffdfa3'], // late September
  ['#a7c9ae', '#dce9cf', '#efffce'],
]

/** Reuse the city's two existing opaque and cutout batches in each culling zone. */
export function streetTrees(materials: Map<string, T.Material>, quad: Emit) {
  const canopy = materials.get('foliage') as T.MeshLambertMaterial
  // Curve the normal across each leaf cluster. Build the tangent from world up
  // so the apparent sun direction stays fixed when the camera turns.
  canopy.onBeforeCompile = (shader) => {
    shader.fragmentShader = shader.fragmentShader.replace(
      '#include <normal_fragment_maps>',
      `#include <normal_fragment_maps>
       vec3 skyward = mat3(viewMatrix) * vec3(0., 1., 0.);
       vec3 across = normalize(cross(skyward, normal)) * faceDirection;
       vec3 along = cross(normal, across) * faceDirection;
       normal = normalize(0.54 * normal + 0.40 * skyward
                          + (vMapUv.x - 0.5) * 1.72 * across
                          + (vMapUv.y - 0.5) * 1.60 * along);
       totalEmissiveRadiance += diffuseColor.rgb * vec3(0.16, 0.20, 0.12);`
    )
  }
  canopy.color.setRGB(1.2, 1.18, 1.09)

  // A tapering bark section has a small polygonal cross-section around its axis.
  function limb(start: Point, end: Point, r0: number, r1: number, sides: number, phase: number) {
    const axis = end.clone().sub(start).normalize()
    const x = new T.Vector3(axis.y, -axis.x, 0).normalize()
    const z = new T.Vector3().crossVectors(axis, x)
    let bottom = start.clone().addScaledVector(x, r0)
    let top = end.clone().addScaledVector(x, r1)
    for (let i = 1; i <= sides; i++) {
      const a = (i * Math.PI * 2) / sides
      const dir = x.clone().multiplyScalar(Math.cos(a)).addScaledVector(z, Math.sin(a))
      const b = start.clone().addScaledVector(dir, r0)
      const t = end.clone().addScaledVector(dir, r1)
      quad('solid', bottom, b, t, top, bark[(phase + i) % bark.length])
      bottom = b
      top = t
    }
  }

  // Canted foliage patches expose a rounded shoulder from the helicopter
  // while preserving a lace-like edge when viewed through the street fence.
  function patch(c: Point, yaw: number, tilt: number, w: number, h: number, tint: string) {
    const dx = new T.Vector3(Math.cos(yaw), 0, -Math.sin(yaw)).multiplyScalar(w * 0.5)
    const dy = new T.Vector3(
      Math.sin(yaw) * Math.sin(tilt),
      Math.cos(tilt),
      Math.cos(yaw) * Math.sin(tilt)
    ).multiplyScalar(h * 0.5)
    quad(
      'foliage',
      c.clone().sub(dx).sub(dy),
      c.clone().add(dx).sub(dy),
      c.clone().add(dx).add(dy),
      c.clone().sub(dx).add(dy),
      tint
    )
  }

  return (root: Point, h: number, rotation: number) => {
    const random = generator(Math.round(root.x * 6971 + root.z * 11627))
    const palette = leaves[Math.floor(random() * leaves.length)]
    const spread = h * (0.79 + random() * 0.2)
    const radius = Math.min(0.31, h * (0.016 + random() * 0.007))
    const fork = root
      .clone()
      .add(new T.Vector3((random() - 0.5) * 0.44, h * 0.31, (random() - 0.5) * 0.44))
    const leader = fork
      .clone()
      .add(new T.Vector3((random() - 0.5) * 0.075 * h, h * 0.46, (random() - 0.5) * 0.075 * h))
    limb(root, fork, radius * 1.22, radius, 5, 0)
    limb(fork, leader, radius, radius * 0.22, 4, 2)
    // Unequal branch levels and spiral phyllotaxis keep the crowns asymmetric.
    for (let i = 0; i < 4; i++) {
      const a = rotation + i * 2.4 + random() * 0.4
      const reach = spread * (0.15 + random() * 0.085)
      const tip = fork
        .clone()
        .add(
          new T.Vector3(
            Math.cos(a) * reach,
            h * (0.22 + i * 0.058 + random() * 0.076),
            Math.sin(a) * reach
          )
        )
      limb(fork.clone().lerp(leader, 0.16 * i), tip, radius * 0.55, radius * 0.11, 3, i)
      const width = spread * (0.39 + random() * 0.11)
      const height = h * (0.37 + random() * 0.11)
      patch(tip, Math.PI / 2 - a, -0.37 - random() * 0.39, width, height, palette[i < 2 ? 0 : 1])
      tip.y += h * 0.031
      patch(tip, -a, 0.55 + random() * 0.67, width * 0.95, height, palette[1])
    }
    patch(leader, rotation, -0.38, spread * 0.62, h * 0.49, palette[1])
    patch(leader, rotation + 1.46, 0.48, spread * 0.57, h * 0.53, palette[1])
    leader.y += h * 0.085
    patch(leader, rotation - 0.9, 1.24, spread * 0.55, h * 0.42, palette[2])
  }
}
