import { wear } from './wear'
import { districtMeshes, type District } from './district'
import { services } from './service'
import { type Trace } from './data'
import { grandstandCrowd, paddockGlass, signalRack } from './straight'
import { streetTrees } from './trees'
import { useSurfaces } from './surfaces'
import * as T from 'three'
import { Road, L, turns } from './data'
import { textures } from './textures'
import { generator, lettering, canvas } from './paint'
import { paints } from './cars'
const V = T.Vector3,
  up = new V(0, 1, 0)
type Point = T.Vector3
const plus = (p: Point, h: number) => p.clone().addScaledVector(up, h)
const side = (p: Point, d: number, angle: number) =>
  new V(p.x + Math.cos(angle) * d, p.y, p.z - Math.sin(angle) * d)
const forward = (p: Point, d: number, angle: number) =>
  new V(p.x + Math.sin(angle) * d, p.y, p.z + Math.cos(angle) * d)
class Batch {
  p: number[] = []
  uv: number[] = []
  color: number[] = []
  ix: number[] = []
  asphalt: number[] = []
  quad(a: Point, b: Point, c: Point, d: Point, color: T.Color, u: number, v: number) {
    const i = this.p.length / 3
    for (const x of [a, b, c, d]) {
      this.p.push(x.x, x.y, x.z)
      this.color.push(color.r, color.g, color.b)
    }
    this.uv.push(0, 0, u, 0, u, v, 0, v)
    this.ix.push(i, i + 1, i + 2, i, i + 2, i + 3)
  }
  mesh(material: T.Material) {
    const g = new T.BufferGeometry()
    for (const [key, data, n] of [
      ['position', this.p, 3],
      ['uv', this.uv, 2],
      ['color', this.color, 3],
    ] as const)
      g.setAttribute(key, new T.Float32BufferAttribute(data, n))
    if (this.asphalt.length) g.setAttribute('aRoad', new T.Float32BufferAttribute(this.asphalt, 4))
    g.setIndex(this.ix)
    g.computeVertexNormals()
    g.computeBoundingSphere()
    return new T.Mesh(g, material)
  }
}
export function city(
  scene: T.Scene,
  road: Road,
  landmarks: T.Group,
  districtData: District,
  equipment: T.Group,
  traces: Trace[]
) {
  const { dictionary, texture } = textures(),
    rnd = generator(92026),
    detail = generator(8045)
  const cells = new Map<string, Batch>(),
    colors = new Map<string, T.Color>()
  let sector = 0
  function quad(mat: string, a: Point, b: Point, c: Point, d: Point, col = '#ffffff', u = 1, v = 1) {
    const k = mat + '|' + sector
    if (!cells.has(k)) cells.set(k, new Batch())
    if (!colors.has(col)) colors.set(col, new T.Color(col))
    cells.get(k)!.quad(a, b, c, d, colors.get(col)!, u, v)
  }
  const orient = (s: number) => road.yaw(s)
  const q = (s: number, d = 0, h = 0) => road.at(s, d, h)
  function flat(
    s: number,
    e: number,
    left: number,
    right: number,
    h: number,
    color: string,
    mat = 'solid',
    u = 1,
    v = 1
  ) {
    quad(mat, q(s, left, h), q(s, right, h), q(e, right, h), q(e, left, h), color, u, v)
  }
  function wall(
    s: number,
    e: number,
    d: number,
    y: number,
    height: number,
    col: string,
    mat = 'solid',
    u = 1,
    v = 1,
    exit = d
  ) {
    let a = q(s, d, y),
      b = q(e, exit, y)
    if (d < 0) [a, b] = [b, a]
    quad(mat, a, b, plus(b, height), plus(a, height), col, u, v)
  }
  function box(
    p: Point,
    a: number,
    w: number,
    h: number,
    l: number,
    col: string,
    mat = 'solid',
    uv = 1,
    yrep = 1
  ) {
    const c = side(p, -w * 0.5, a),
      d = side(p, w * 0.5, a)
    const pts = [
      forward(c, -l * 0.5, a),
      forward(c, l * 0.5, a),
      forward(d, l * 0.5, a),
      forward(d, -l * 0.5, a),
    ]
    const top = pts.map((v) => plus(v, h))
    for (let j = 0; j < 4; j++) {
      const k = (j + 1) % 4
      quad(
        mat,
        pts[j],
        pts[k],
        top[k],
        top[j],
        col,
        j % 2 === 0 ? uv : Math.max(1, Math.round((uv * w) / l)),
        yrep
      )
    }
    quad('solid', top[0], top[1], top[2], top[3], col)
  }
  function block(
    s: number,
    d: number,
    y: number,
    length: number,
    depth: number,
    h: number,
    col: string,
    mat = 'solid',
    u = 1,
    v = 1
  ) {
    box(q(s, d, y), orient(s), depth, h, length, col, mat, u, v)
  }
  function sign(s: number, h: number, w: number, height: number, mat: string, d = 0) {
    const a = q(s, d + w / 2, h),
      b = q(s, d - w / 2, h)
    quad(mat, a, b, plus(b, height), plus(a, height))
  }
  const clear = (p: Point, r: number) => {
    for (let i = 0; i < L; i += 8)
      if ((road.line[i][0] - p.x) ** 2 + (road.line[i][1] + p.z) ** 2 < r * r) return false
    return true
  }
  // Gradient sky, haze over the water and high cirrus.
  const cloud = canvas(2048, 512, (c) => {
    const gradient = c.createLinearGradient(0, 0, 0, 512)
    gradient.addColorStop(0, '#2975be')
    gradient.addColorStop(0.55, '#479add')
    gradient.addColorStop(0.92, '#cae7f5')
    gradient.addColorStop(1, '#ecf6ff')
    c.fillStyle = gradient
    c.fillRect(0, 0, 2048, 512)
    for (let i = 0; i < 48; i++) {
      const x = rnd() * 2048,
        y = 254 + rnd() * 184,
        w = 30 + rnd() * 145
      for (let j = 0; j < 100; j++) {
        c.fillStyle = 'rgba(255,254,251,' + (0.007 + rnd() * 0.061) + ')'
        c.beginPath()
        c.ellipse(
          x + (rnd() - 0.5) * w * 1.7,
          y + (rnd() - 0.5) * 19,
          12 + rnd() * 47,
          rnd() * 11 + 0.7,
          -0.08,
          0,
          2 * Math.PI
        )
        c.fill()
      }
    }
  })
  const sky = new T.Mesh(
    new T.SphereGeometry(3100, 48, 24, 0, 2 * Math.PI, 0, Math.PI * 0.56),
    new T.MeshBasicMaterial({ map: cloud, side: T.BackSide, fog: false, depthWrite: false })
  )
  sky.renderOrder = -9
  scene.add(sky)
  scene.fog = new T.FogExp2(0xc6e0f0, 0.00152)
  const coast = orient(0)
  const root = q(0)
  const district = (s: number, d: number, h: number) => plus(forward(side(root, d, coast), s, coast), h)
  // Accurate 1 m road centre samples. The strips are in short culling cells.
  let ranges = [
    0, 216, 290, 640, 1500, 1715, 2050, 2480, 2690, 2900, 3200, 3530, 3770, 4120, 4600, 5010, 5250, 5570,
    5830, 6003,
  ]
  const matAt = (s: number) =>
    'ad' +
    ([4, 0, 5, 6, 2, 1, 7, 2, 3, 2, 0, 1, 5, 1, 3, 0, 2, 1, 4][ranges.findIndex((n) => n > s) - 1] ?? 0)
  function pitWidth(s: number) {
    return s < 380
      ? 18
      : s < 530
        ? 18 - ((s - 380) / 150) * 11
        : s > 5750
          ? Math.min(18, 7.8 + (s - 5750) * 0.083)
          : road.width(s)
  }
  function pitInner(s: number) {
    // The timing-line side of the pit exit follows the main carriageway.
    return road.width(s)
  }
  const chunks = 24
  const tread = wear(road, traces)
  for (let i = 0; i < chunks; i++) {
    sector = i
    const begin = Math.floor((i * L) / chunks),
      end = Math.floor(((i + 1) * L) / chunks)
    for (let j = begin; j < end; j += 12) {
      const b = Math.min(end, j + 12)
      const turn = turns.find((t) => Math.abs(j - t) < 39)
      const tight = turn || j < 530
      const steps = tight ? 12 : 3
      for (let l = 0; l < steps; l++) {
        const s = j + ((b - j) * l) / steps,
          e = j + ((b - j) * (l + 1)) / steps
        const w = road.width(s),
          v = road.width(e)
        const a = q(s, w),
          bb = q(s, -w),
          c = q(e, -v),
          d = q(e, v)
        const k = 'asphalt|' + sector
        if (!cells.has(k)) cells.set(k, new Batch())
        const cell = cells.get(k)!
        cell.quad(a, bb, c, d, new T.Color(0xffffff), 1, 1)
        tread(s, w, w, cell.asphalt)
        tread(s, -w, w, cell.asphalt)
        tread(e, -v, v, cell.asphalt)
        tread(e, v, v, cell.asphalt)
        cell.uv.splice(-8, 8, 0, s / 17, 1, s / 17, 1, e / 17, 0, e / 17)
        if (j < 535 || j > 5740) {
          cell.quad(
            q(s, w, -0.001),
            q(s, pitWidth(s), -0.001),
            q(e, pitWidth(e), -0.001),
            q(e, v, -0.001),
            new T.Color('#f4f3ef'),
            1,
            1
          )
          tread(s, w, -pitWidth(s), cell.asphalt)
          tread(s, pitWidth(s), -pitWidth(s), cell.asphalt)
          tread(e, pitWidth(e), -pitWidth(e), cell.asphalt)
          tread(e, v, -pitWidth(e), cell.asphalt)
          cell.uv.splice(-8, 8, 0, s / 17, 0.69, s / 17, 0.69, e / 17, 0, e / 17)
          for (const x of [9.6, 15.6]) if (s > 5795 || s < 260) flat(s, e, x, x + 0.12, 0.016, '#e9eced')
        }
        for (const r of [-1, 1]) {
          const h = r === 1 ? Math.max(w, pitWidth(s)) : w,
            h2 = r === 1 ? Math.max(v, pitWidth(e)) : v
          const out = r * h,
            out2 = r * h2
          quad(
            'walk',
            q(s, out, -0.19),
            q(s, r * (h + 8), -0.26),
            q(e, r * (h2 + 8), -0.26),
            q(e, out2, -0.19),
            s > 2420 && s < 3250 ? '#f5efe7' : '#e2e1de',
            1.5,
            (e - s) / 6
          )
          // Historic gate approach has a painted crossing, not a continuous racing kerb.
          if (s > 2704 && s < 2892 && r === 1) {
            // The entrance runs on a slant along short, faded white marks
            // and a worn green shoulder. Do not narrow the driving surface.
            if (s > 2710 && s < 2739) {
              const shoulder = (m: number) => 0.27 + 0.47 * Math.sin((Math.PI * (m - 2710)) / 29) ** 2
              const iw = w - shoulder(s),
                iv = v - shoulder(e)
              quad(
                'solid',
                q(s, w, 0.011),
                q(s, iw, 0.011),
                q(e, iv, 0.011),
                q(e, v, 0.011),
                Math.floor(s) % 3 ? '#547b72' : '#5d7f74'
              )
              if (Math.floor(s) % 2 === 0) {
                const u = s + (e - s) * 0.74
                const end = road.width(u) - shoulder(u)
                quad(
                  'solid',
                  q(s, iw - 0.05, 0.017),
                  q(s, iw - 0.22, 0.017),
                  q(u, end - 0.22, 0.017),
                  q(u, end - 0.05, 0.017),
                  '#dfddcd'
                )
              }
            } else {
              quad(
                'solid',
                q(s, w - 0.26, 0.012),
                q(s, w - 0.376, 0.012),
                q(e, v - 0.376, 0.012),
                q(e, v - 0.26, 0.012),
                '#eae6d7'
              )
            }
            continue
          }
          const edge =
            turn && r === Math.sign(Math.sin(orient(turn + 10) - orient(turn - 10))) ? 0.99 : 0.43
          const u = r * (w - edge),
            v2 = r * (v - edge)
          quad(
            'solid',
            q(s, u, 0.012),
            q(s, u - 0.13 * r, 0.012),
            q(e, v2 - 0.13 * r, 0.012),
            q(e, v2, 0.012),
            '#ecebe3'
          )
          if (edge > 0.7) {
            const red = Math.floor(s / 2.25) % 2 === 0
            const curb = (dist: number, f: number, y: number) => {
              const half = dist === s ? w : v
              return q(dist, (half - f * 0.99) * r, y)
            }
            for (const [u0, u1, h0, h1, col] of [
              [0, 0.16, 0.023, 0.038, red ? '#792a27' : '#aca799'],
              [0.16, 0.68, 0.038, 0.047, red ? '#c83234' : '#ede9e1'],
              [0.68, 1, 0.047, 0.014, red ? '#a62725' : '#cecac2'],
            ] as const)
              quad('solid', curb(s, u0, h0), curb(s, u1, h1), curb(e, u1, h1), curb(e, u0, h0), col)
            const end = s + (e - s) * 0.032
            quad(
              'solid',
              curb(s, 0.15, 0.041),
              curb(s, 0.69, 0.05),
              curb(end, 0.69, 0.05),
              curb(end, 0.15, 0.041),
              '#746a60'
            )
            if (s > 2470 && s < 3210) {
              const aa = q(s, w * r, 0.037),
                ab = q(s, u, 0.042)
              const ba = q(e, v * r, 0.037),
                bb = q(e, v2, 0.042)
              const edge = (k: number) => aa.clone().lerp(ba, k)
              const inner = (k: number) => ab.clone().lerp(bb, k)
              for (const i of [0.02, 0.51])
                quad('solid', edge(i), inner(i), inner(i + 0.037), edge(i + 0.037), '#544b47')
            }
          }
        }
      }
      const m = (j + b) / 2,
        ad = matAt(m)
      for (const r of [-1, 1]) {
        let w = road.width(j),
          v = road.width(b)
        const hasPit = r === 1 && (m < 535 || m > 5750)
        if (hasPit) {
          w = Math.max(w, pitWidth(j))
          v = Math.max(v, pitWidth(b))
        }
        const byFort = r === 1 && m > 2660 && m < 2910
        if (byFort) {
          const limestone = m < 2740 || m > 2840
          for (let h = 0; h < 6; h++) {
            const a = j + ((b - j) * h) / 6,
              z = j + ((b - j) * (h + 1)) / 6
            const d = road.width(a),
              e = road.width(z)
            if (limestone) {
              wall(a, z, d, -0.1, 1.15, '#fff0de', 'stone', (z - a) / 5, 0.188, e)
              wall(a, z, d - 0.015, 1.04, 0.082, '#c6ae98', 'solid', 1, 1, e - 0.015)
              quad(
                'solid',
                q(a, d, 1.12),
                q(z, e, 1.12),
                q(z, e + 0.48, 1.12),
                q(a, d + 0.48, 1.12),
                '#d7c5ab'
              )
            } else {
              // Armco channels have bright upper lips and dark recessed ribs.
              for (let i = 0; i < 3; i++) {
                const y = 0.115 + i * 0.302
                for (const [y0, y1, x0, x1, col] of [
                  [0, 0.054, 0, 0.054, '#52595e'],
                  [0.054, 0.169, 0.054, 0.052, '#919899'],
                  [0.169, 0.254, 0.052, 0, '#c9cccb'],
                  [0.254, 0.302, 0, 0.014, '#687079'],
                ] as const)
                  quad(
                    'solid',
                    q(a, d + x0, y + y0),
                    q(z, e + x0, y + y0),
                    q(z, e + x1, y + y1),
                    q(a, d + x1, y + y1),
                    col
                  )
              }
              if (h % 2 === 0) {
                block(a, d + 0.115, -0.12, 0.13, 0.135, 1.12, '#777e7d')
                for (const y of [0.234, 0.536, 0.838]) {
                  block(a, d + 0.022, y - 0.058, 0.081, 0.05, 0.097, '#525759')
                  block(a, d - 0.012, y - 0.036, 0.055, 0.016, 0.059, '#c8c4b8')
                }
              }
              quad(
                'solid',
                q(a, d, 0.992),
                q(z, e, 0.992),
                q(z, e + 0.19, 0.992),
                q(a, d + 0.19, 0.992),
                '#c8ceca'
              )
            }
          }
          continue
        }
        const step = tight && !(m > 5440 || m < 210) ? 3 : 1
        for (let h = 0; h < step; h++) {
          const a = j + ((b - j) * h) / step,
            z = j + ((b - j) * (h + 1)) / step
          const l = r * T.MathUtils.lerp(w, v, h / step),
            k = r * T.MathUtils.lerp(w, v, (h + 1) / step)
          if (!(r === 1 && m < 260)) {
            wall(a, z, l, -0.26, 1.43, '#d4d4cc', 'solid', 1, 1, k)
            const historic = m > 2550 && m < 3030
            const panel = historic ? (m < 2728 ? 'ad5' : m < 2744 ? 'ad6' : m < 2860 ? 'ad7' : 'ad5') : ad
            wall(a, z, l - 0.028 * r, 0.1, 0.974, '#fff', panel, step === 1 ? 2 : 1, 1, k - 0.028 * r)
            const inside = (s: number, d: number, y: number, x = 0) => q(s, d + r * x, y)
            const post = (s: number, d: number) => {
              const at = (x: number, y: number) => inside(s, d, y, x)
              block(s, d + r * 0.143, 1.14, 0.236, 0.24, 0.14, '#797d7c')
              block(s, d + r * 0.139, 1.28, 0.085, 0.137, 2.45, '#515961')
              block(s, d + r * 0.062, 1.21, 0.14, 0.034, 2.51, '#919b9c')
              block(s, d + r * 0.23, 1.21, 0.132, 0.036, 2.49, '#737e82')
              if (!historic) {
                girder(at(0.14, 3.68), at(-0.4, 4.1), 0.064, '#606a70')
                girder(at(0.16, 3.28), at(-0.18, 3.93), 0.022, '#555e64')
              }
              for (const y of [1.29, 2.28, 3.66])
                block(s, d + r * 0.015, y, 0.177, 0.079, 0.064, '#4b5259')
            }
            const layout = districtData.fence.bays[r + ':' + Math.round(a * 100)]
            // Use lengths along the actual barrier so the diamonds, the cables
            // and their openings keep the same scale through the hairpins.
            for (const [from, to, lo, hi, sag, age] of layout) {
              const x0 = a + from,
                x1 = a + to
              const off = (x: number) => T.MathUtils.lerp(l, k, (x - a) / (z - a))
              const at = (x: number, h: number, d = 0) => inside(x, off(x), h, d)
              const leg = (x: number, d: number, y: number, w: number, h: number, col: string) =>
                block(x, off(x) + d * r, y, w, 0.089, h, col)
              const join = lo > 0 || layout.some((v) => v[2] && Math.abs(v[1] - from) < 0.001)
              if (!join) {
                post(x0, off(x0))
                // Segmented concrete coping, anchor plate and vertical expansion joint.
                wall(
                  x0,
                  x0 + 0.026,
                  off(x0) - r * 0.032,
                  0.021,
                  1.149,
                  '#242624',
                  'solid',
                  1,
                  1,
                  off(x0 + 0.026) - r * 0.032
                )
                quad(
                  'solid',
                  at(x0, 1.174),
                  at(x0 + 0.038, 1.174),
                  at(x0 + 0.038, 1.174, 0.38),
                  at(x0, 1.174, 0.38),
                  '#55585a'
                )
              }
              if (lo) {
                for (const x of [x0, x1]) {
                  leg(x, 0, lo - 0.068, 0.1, hi - lo + 0.163, '#302f2b')
                  leg(x, -0.047, lo - 0.016, 0.061, hi - lo + 0.039, '#e99916')
                }
                for (const h of [lo, hi]) {
                  girder(at(x0, h), at(x1, h), 0.056, '#353c41')
                  girder(at(x0, h, -0.044), at(x1, h, -0.044), 0.033, '#ffca2c')
                }
              }
              const tint = age > 0.965 ? '#f6f8fc' : age > 0.928 ? '#dde2e8' : '#c0c6c9'
              if (!lo) {
                const mid = (x0 + x1) * 0.5
                for (const [f, g, h1, h2] of [
                  [x0, mid, 0, sag],
                  [mid, x1, sag, 0],
                ]) {
                  quad(
                    'wire',
                    at(f, 1.17 - h1),
                    at(g, 1.17 - h2),
                    at(g, 3.72 - h2 * 0.5),
                    at(f, 3.72 - h1 * 0.5),
                    tint,
                    (g - f) * 0.5,
                    1
                  )
                  for (const height of [1.236, 2.226, 3.68]) {
                    const hf = height - h1,
                      hg = height - h2
                    quad(
                      'solid',
                      at(f, hf, -0.017),
                      at(g, hg, -0.017),
                      at(g, hg + 0.021, -0.017),
                      at(f, hf + 0.021, -0.017),
                      '#4b535b'
                    )
                  }
                }
              } else {
                for (const [bottom, top] of [
                  [1.17, lo],
                  [hi, 3.72],
                ])
                  quad(
                    'wire',
                    at(x0, bottom),
                    at(x1, bottom),
                    at(x1, top),
                    at(x0, top),
                    tint,
                    (x1 - x0) * 0.5,
                    (top - bottom) / 2.55
                  )
              }
            }
            quad(
              'solid',
              q(a, l, 1.17),
              q(z, k, 1.17),
              inside(z, k, 1.17, 0.37),
              inside(a, l, 1.17, 0.37),
              '#c4c1b8'
            )
            wall(a, z, l - r * 0.035, 1.067, 0.038, '#575857', 'solid', 1, 1, k - r * 0.035)
            wall(a, z, l - r * 0.012, 0.0, 0.075, '#54504a', 'solid', 1, 1, k - r * 0.012)
            if (!historic) {
              const a1 = inside(a, l, 4.088, -0.44),
                b1 = inside(z, k, 4.088, -0.44)
              quad('wire', q(a, l, 3.715), q(z, k, 3.715), b1, a1, '#fff', (z - a) * 0.5, 0.227)
              girder(a1, b1, 0.018, '#485257')
            }
          }
          if (hasPit && (m > 5890 || m < 395)) {
            wall(a, z, pitInner(a), -0.05, 1.2, '#eaeae4', 'solid', 1, 1, pitInner(z))
            wall(
              a,
              z,
              pitInner(a) - 0.035,
              0.11,
              0.944,
              '#fff',
              ad,
              step === 1 ? 2 : 1,
              1,
              pitInner(z) - 0.035
            )
            if (m < 260 || m > 5890)
              wall(a, z, pitInner(a), 1.15, 1.44, '#fff', 'wire', (z - a) * 0.5, 0.564, pitInner(z))
          }
        }
        const f = r * w
        const median = r === 1 && ((m >= 2110 && m <= 2535) || (m >= 4660 && m <= 5090))
        if (
          !median &&
          Math.floor((j + (r > 0 ? 16 : 0)) / 36) !== Math.floor((b + (r > 0 ? 16 : 0)) / 36) &&
          m > 650 &&
          m < 5710 &&
          !turn &&
          !(m > 2580 && m < 2950)
        ) {
          // Event fabric is carried by the municipal lighting columns.
          if (
            ((m > 730 && m < 1440) || (m > 3400 && m < 4045) || (m > 4600 && m < 5650)) &&
            Math.floor((j + (r > 0 ? 16 : 0)) / 36) % 3 !== 1
          ) {
            const d = f + r * 1.61
            for (const y of [4.45, 6.83]) block(j + 0.49, d, y, 1.16, 0.051, 0.051, '#59616a')
            wall(j + 0.098, j + 1.014, d, 4.48, 2.35, '#fbf7ed', 'pennant')
          }
          const lamp = (x: number, y: number) => q(j, f + r * x, y)
          const metal = m > 2180 && m < 4150 ? '#413c36' : '#60676b'
          block(j, f + r * 1.61, -0.31, 0.29, 0.28, 0.9, '#575759')
          block(j, f + r * 1.61, 0.53, 0.136, 0.14, 7.41, metal)
          for (const y of [0.63, 1.11, 7.55]) block(j, f + r * 1.61, y, 0.205, 0.215, 0.084, '#afa593')
          girder(lamp(1.61, 7.85), lamp(0.95, 8.63), 0.07, metal)
          girder(lamp(0.95, 8.63), lamp(-1.44, 8.89), 0.06, metal)
          girder(lamp(1.61, 7.57), lamp(-0.58, 8.8), 0.035, metal)
          block(j, f - r * 1.54, 8.71, 0.39, 1.07, 0.17, metal)
          block(j, f - r * 1.6, 8.65, 0.35, 0.86, 0.061, '#dedacc')
          if (m > 2100 && m < 4200) {
            girder(lamp(1.61, 6.09), lamp(2.94, 6.73), 0.048, metal)
            block(j, f + r * 2.83, 6.07, 0.3, 0.32, 0.61, '#e1d5b9')
            block(j, f + r * 2.83, 6.62, 0.46, 0.45, 0.16, metal)
          }
        }
      }
    }
  }
  sector = 0
  for (const i of [0, 1])
    for (let j = 0; j < 40; j++)
      flat(
        i * 0.36 - 0.36,
        i * 0.36,
        -7.2 + j * 0.36,
        -7.2 + (j + 1) * 0.36,
        0.021,
        (i + j) % 2 ? '#161926' : '#f4f4ef'
      )
  // Individual static helpers share the cell's material batches.
  texture('absheron', grandstandCrowd(), true)
  texture('fans', districtData.audience, true)
  function audience(start: number, end: number, d: number, h: number, row: number, tint: string) {
    const selection = Math.abs(Math.floor(start * 1.52) + row * 5)
    const u = (selection % 36) / 36,
      v = (selection % 6) / 6 + 0.001
    const width = (end - start) / 19.95
    wall(start, end, d, h, 2.34, tint, 'fans')
    const batch = cells.get('fans|' + sector)!
    batch.uv.splice(-8, 8, u, v, u + width, v, u + width, v + 0.1646, u, v + 0.1646)
  }
  texture('pitglazing', paddockGlass())
  texture('signals', signalRack())
  texture('pitboard', lettering('#AzerbaijanGP', '#f6f4ed', '#682842', 'bold 91px Barlow'))
  // Tangential and vertical braces. Two crossed strips stay readable
  // from both the tarmac and the overhead camera.
  function girder(u: Point, v: Point, r: number, ink: string) {
    const axis = v.clone().sub(u).normalize()
    const j = new V().crossVectors(axis, Math.abs(axis.y) < 0.97 ? up : new V(1, 0, 0)).normalize()
    const k = new V().crossVectors(axis, j)
    for (const o of [j, k]) {
      quad(
        'solid',
        u.clone().addScaledVector(o, r),
        v.clone().addScaledVector(o, r),
        v.clone().addScaledVector(o, -r),
        u.clone().addScaledVector(o, -r),
        ink
      )
    }
  }
  for (let j = -117; j < 230; j += 4) {
    block(j, 7.96, 1.17, 0.09, 0.115, 1.45, '#757e85')
  }
  flat(93, 93.28, -7.8, 7.8, 0.02, '#fff')
  for (let i = 0; i < 22; i++) {
    const s = 90 - i * 8,
      d = i % 2 ? 3.1 : -3.1
    for (const k of [-1, 1]) flat(s + 0.61, s + 2.76, d + 1.22 * k, d + 1.41 * k, 0.028, '#fffcf3')
    flat(s + 2.61, s + 2.78, d - 1.41, d + 1.41, 0.028, '#fff')
    flat(s - 0.18, s + 0.02, d - 1, d + 1, 0.028, '#f6c224')
  }
  for (let i = -730; i < 255; i += 9)
    for (const d of [-4.95, 0, 4.95]) if (i < -93 || i > 100) flat(i, i + 3, d, d + 0.11, 0.02, '#dadbce')
  // Traces of municipal road markings. Break them before junctions and
  // leave the narrow section against the fortress unmarked.
  for (const [start, end, lanes] of [
    [365, 583, 3],
    [714, 1450, 4],
    [1568, 1689, 3],
    [1797, 2016, 3],
    [2188, 2476, 2],
    [2955, 3247, 2],
    [3348, 3476, 2],
    [3584, 3705, 2],
    [3816, 4053, 3],
    [4170, 4496, 3],
    [4632, 4736, 3],
    [4783, 4961, 2],
    [5060, 5265, 4],
  ]) {
    for (let i = start; i < end; i += 9.7) {
      sector = Math.floor((i * chunks) / L)
      const w = road.width(i)
      for (let j = 1; j < lanes; j++) {
        const x = (j - lanes * 0.5) * Math.min(3.48, (w * 2 - 0.74) / lanes)
        const tone = lanes === 2 ? '#b3aea0' : Math.floor(i / 60 + j) % 4 ? '#dbd7c6' : '#c9c6bc'
        flat(i, i + 2.85, x - 0.062, x + 0.062, 0.014, tone)
        if (Math.floor(i / 41) % 4 === 1) flat(i + 2.89, i + 3.09, x - 0.05, x + 0.05, 0.013, '#a9a699')
      }
    }
  }
  // Cast-iron shoulder drainage grates, outside the paint line on long runs.
  for (const r of [-1, 1])
    for (let s = 17 + (r + 1) * 5; s < L - 1; s += 38.4) {
      if (turns.some((t) => Math.abs(t - s) < 43) || (r === 1 && (s < 545 || s > 5730))) continue
      const w = road.width(s)
      sector = Math.floor((s * chunks) / L)
      const slat = (u: number, v: number, x: number, y: number, h: number, ink: string) =>
        flat(s + u, s + v, r * (w - x), r * (w - y), h, ink)
      slat(0, 0.74, 0.061, 0.391, 0.013, '#686864')
      slat(0.036, 0.7, 0.089, 0.363, 0.016, '#272823')
      for (let n = 0; n < 10; n++)
        slat(0.052 + n * 0.065, 0.075 + n * 0.065, 0.086, 0.364, 0.019, '#575955')
      slat(0.023, 0.717, 0.216, 0.237, 0.02, '#787870')
    }
  sector = 0
  for (const t of [300, 642, 1514, 2070, 2529, 3752, 4114]) {
    for (const n of [50, 100, 150]) {
      const m = t - n,
        d = -road.width(m) + 0.53
      sector = Math.floor((m * chunks) / L)
      block(m + 0.059, d, 2.161, 0.093, 1.06, 0.79, '#555954')
      for (const y of [2.22, 2.841]) block(m + 0.134, d - 0.118, y, 0.08, 1.224, 0.047, '#818483')
      sign(m, 2.18, 1.02, 0.75, 'brake' + n, d)
    }
  }
  for (const s of [106, 608, 1270, 1850, 2520, 3050, 3540, 4020, 4644, 5250, 5795]) {
    sector = Math.floor((s * chunks) / L)
    const w = road.width(s)
    for (const r of [-1, 1]) block(s, r * (w + 0.29), 0, 0.79, 0.49, 7.9, '#585e67')
    block(s, 0, 5.56, 1.3, 2 * w + 1, 2.36, '#243647')
    sign(s - 0.68, 5.61, 2 * w + 0.88, 2.24, s === 106 ? 'ad4' : matAt(s))
    if (s !== 106) {
      sector = Math.floor((s * chunks) / L)
      for (const r of [-1, 1]) {
        const off = r * (w + 0.64)
        block(s, off, -0.3, 1.26, 0.84, 0.92, '#929292')
        for (const delta of [-0.63, 0.63]) {
          block(s + delta, off, 0, 0.108, 0.29, 7.94, '#7b848a')
          block(s + delta, 0, 5.49, 0.1, 2 * w + 1.49, 0.12, '#9aa09e')
          block(s + delta, 0, 7.92, 0.1, 2 * w + 1.49, 0.08, '#8d908e')
        }
        for (let n = 0; n < 6; n++) {
          const u = n % 2 ? 0.63 : -0.63
          girder(q(s + u, off, n * 1.03), q(s - u, off, (n + 1) * 1.03), 0.064, '#aeb4b4')
        }
      }
      for (let i = -w; i < w - 0.24; i += 1.13)
        girder(q(s - 0.62, i, 5.48), q(s + 0.62, i + 1.1, 5.48), 0.04, '#889395')
      for (const d of [-w * 0.72, 0, w * 0.72]) {
        block(s, d, 5.31, 0.34, 0.4, 0.23, '#333840')
        block(s - 0.18, d, 5.34, 0.07, 0.28, 0.125, '#11151b')
      }
      sign(s + 0.68, 5.62, 2 * w + 0.88, 2.22, matAt(s))
    }
    if (s === 106) {
      const edge = w + 0.36
      const face = (x: number, y: number, width: number, h: number, id: string) => {
        const a = q(x, -width / 2, y),
          b = q(x, width / 2, y)
        quad(id, a, b, plus(b, h), plus(a, h))
      }
      face(s + 0.67, 5.64, 2 * edge, 2.19, 'pitboard')
      for (const f of [-0.63, 0.63]) {
        block(s + f, 0, 5.51, 0.12, 2 * edge, 0.105, '#889096')
        block(s + f, 0, 7.86, 0.11, 2 * edge, 0.11, '#858f96')
      }
      // Gantry underside and hung lighting rack visible from the TV lens.
      for (let i = -8; i < 8; i++) {
        girder(q(s - 0.6, i, 5.52), q(s + 0.6, i + 1, 5.52), 0.047, '#7d868c')
        girder(q(s + 0.6, i, 5.52), q(s - 0.6, i + 1, 5.52), 0.047, '#5a6269')
      }
      for (const y of [4.46, 5.48]) block(s - 0.08, 0, y, 0.66, 3.12, 0.09, '#585e61')
      for (let i = -2; i <= 2; i++) {
        const d = i * 0.606
        block(s - 0.08, d, 4.49, 0.5, 0.576, 1.025, '#252b31')
        block(s - 0.08, d, 5.48, 0.26, 0.18, 0.23, '#71787c')
      }
      sign(s - 0.35, 4.52, 2.99, 0.99, 'signals')
      face(s + 0.18, 4.52, 2.99, 0.99, 'signals')
    }
  }
  // Garages and hospitality decks.
  // A single 356 m straight block crossed the inner curve of the facade
  // and hid the glazing. The building follows the survey in short bays.
  for (let k = -111; k <= 231; k += 18) {
    block(k, 28.2, -0.6, 18.05, 14.2, 13.22, '#b7b6ae')
    block(k, 26.74, 12.54, 18.05, 17.26, 0.31, '#dcddd7')
    block(k, 34.88, 12.82, 18.04, 0.19, 0.5, '#e8e7e2')
    block(k, 19.04, 12.82, 18.04, 0.19, 0.5, '#e8e7e2')
    wall(k - 9, k + 9, 20.83, 0.01, 4.72, '#675f58')
    flat(k - 9, k + 9, 18, 21.2, 0.019, '#888786')
  }
  const boxes = [
    'McLaren',
    'Mercedes',
    'Red Bull Racing',
    'Ferrari',
    'Williams',
    'Racing Bulls',
    'Aston Martin',
    'Haas F1 Team',
    'Audi',
    'Alpine',
    'Cadillac',
  ]
  // Azadliq Square. Service traffic behind the pit building, temporary
  // hospitality marquees and a clear central axis to Government House.
  const plaza = (
    s: number,
    d: number,
    h: number,
    length: number,
    width: number,
    height: number,
    color: string
  ) => box(district(s, d, h), coast, width, height, length, color)
  plaza(59, 80, -2.7, 362, 95, 2.47, '#c7bcad')
  for (const y of [42, 75]) {
    plaza(62, y, -0.31, 359, 8, 0.15, '#72767b')
    for (let s = -111; s < 242; s += 7) plaza(s, y, -0.171, 3, 0.14, 0.035, '#eee8de')
  }
  for (let s = -72; s < 251; s += 24) {
    const col = paints[boxes[Math.abs(s / 24) % boxes.length]][0]
    for (const offset of [-5.2, 5.2]) {
      const x = s + offset
      // Four-sided tent tops on lightweight shelters.
      plaza(x, 55, -0.26, 9.6, 12.5, 4, '#efeee8')
      plaza(x, 55, 0.84, 9.74, 12.68, 2.18, '#3f5562')
      plaza(x, 55, 3.18, 9.8, 12.8, 0.46, col)
      const a = district(x - 5, 48.4, 3.82),
        b = district(x + 5, 48.4, 3.82)
      const c = district(x + 5, 61.6, 3.82),
        e = district(x - 5, 61.6, 3.82)
      const tip = district(x, 55, 6.75)
      for (const [l, r] of [
        [a, b],
        [b, c],
        [c, e],
        [e, a],
      ])
        quad('solid', l, r, tip, tip, '#fafaf7')
    }
    // Parked service trucks and barriers.
    plaza(s, 66.5, -0.23, 13.1, 2.6, 3.54, '#d8d9d5')
    plaza(s, 66.5, 0.75, 13.16, 2.67, 1.96, col)
    plaza(s + 8.25, 66.5, 0, 2.8, 2.64, 2.77, '#e9eceb')
    plaza(s + 8.25, 66.5, 1.52, 2.87, 2.72, 0.95, '#3d4a54')
    for (const z of [-5, 4, 8]) plaza(s + z, 66.5, -0.14, 0.9, 2.83, 0.89, '#242b32')
    plaza(s, 79.8, -0.18, 21, 0.42, 0.71, '#e1ded8')
  }
  for (let j = -6; j <= 6; j++) {
    const x = 42 + j * 12
    plaza(x, 86, -0.24, 0.41, 12, 0.12, '#887663')
    if (j === 0) continue
    plaza(x, 81.6, -0.23, 1.4, 1.4, 0.49, '#787a7e')
    plaza(x, 81.6, 0, 0.13, 0.13, 10.5, '#d1d4d7')
    const a = district(x - 3.8, 81.6, 8.42),
      b = district(x, 81.6, 8.42)
    quad('flag', a, b, plus(b, 1.94), plus(a, 1.94))
  }
  const plantTree = streetTrees(dictionary, quad)
  for (const x of [-48, 134, 200, 236]) {
    plaza(x, 108, -0.35, 12, 54, 0.37, '#96a372')
    for (let i = 0; i < 6; i++) {
      const tree = district(x, 86 + 8.6 * i, 0)
      plantTree(tree, 10.8 + 1.1 * Math.sin(x + i * 2.4), coast + i * 2.36)
    }
  }
  // Promenade gardens between the back of Absheron and the Caspian quay.
  // These are park blocks aligned to the shore, independent of the racing line.
  const beds = generator(426)
  for (let n = 0; n < 24; n++) {
    sector = 53 + Math.floor(n / 6)
    const x = -653 + n * 44
    const base = district(x, -60, -2.05)
    if (!clear(base, 38)) continue
    box(base, coast, 49, 1.66, 44.1, '#bfb59d')
    for (const [d, w] of [
      [-47, 11.4],
      [-66, 16.9],
      [-79, 4.12],
    ]) {
      const garden = district(x, d, -0.42)
      box(garden, coast, w + 0.46, 0.19, 39.5, '#c6bba3')
      box(garden, coast, w, 0.25, 39.1, n % 3 === 1 ? '#7b9258' : '#798b57')
      for (let j = -1; j <= 1; j++) {
        const spot = district(x + j * 12 + beds() * 3, d + (beds() - 0.5) * w * 0.59, -0.22)
        if (d === -79 && j !== 0) continue
        plantTree(spot, 6.3 + beds() * 6.3, 6 * beds())
      }
      for (const end of [-1, 1])
        box(district(x, d + w * 0.46 * end, -0.22), coast, 0.59, 0.62, 36.9, '#506335')
    }
    for (const j of [-12, 10]) {
      const pole = district(x + j, -55.2, -0.4)
      box(pole, coast, 0.113, 4.89, 0.113, '#48494a')
      box(plus(pole, 4.83), coast, 0.43, 0.47, 0.43, '#eee3c8')
      box(plus(pole, 5.3), coast, 0.57, 0.13, 0.57, '#494644')
      const bench = district(x + j + 4, -57.11, -0.4)
      box(bench, coast, 0.64, 0.46, 2.34, '#835b3f')
      box(side(bench, -0.29, coast), coast, 0.12, 0.86, 2.34, '#966944')
    }
    if (n % 4 === 1) {
      const kiosk = district(x + 13, -87, -1.55)
      box(kiosk, coast, 5, 3.1, 9, '#695546')
      box(plus(kiosk, 1.07), coast, 5.13, 1.51, 9.08, '#475d64')
      box(plus(kiosk, 3.1), coast, 6.24, 0.26, 10.3, '#f5e8d5')
    }
  }
  sector = 0
  for (const [i, team] of boxes.entries()) {
    const p = paints[team]
    const s = [55, 73, 91, 109, 127, 145, 163, 182, 201, 220, 239][i]
    texture('garage' + i, lettering(p[3], 'white', '#0e1829'))
    for (let j = -1; j <= 1; j++) {
      const k = s + j * 6
      block(k, 20.52, 0.02, 5.8, 0.45, 4.59, '#1b2630')
      block(k, 19.6, 3.99, 5.91, 2.81, 0.23, '#a9aeb1')
      for (const n of [-1, 1]) {
        block(k + n * 2.82, 19.68, 0.01, 0.21, 2.74, 4.39, '#7c868d')
        block(k + n * 1.26, 19.61, 3.83, 1.76, 0.18, 0.09, '#e2eaea')
      }
      block(k, 18.65, 4.16, 5.92, 0.52, 0.53, p[0])
      for (const h of [1, 2.3, 3.7]) block(k, 20.22, h, 5.5, 0.075, 0.064, '#acadaf')
      for (const offset of [-1.92, 0, 1.92]) {
        block(k + offset, 19.94, 0.02, 1.58, 0.57, 1.72, '#37404a')
        for (const h of [0.39, 0.71, 1.03, 1.35]) block(k + offset, 19.64, h, 1.45, 0.06, 0.04, '#7f868e')
      }
      block(k, 18.64, 0.06, 5.24, 0.61, 1.55, '#282f36')
      for (const a of [-1.72, 0, 1.72]) {
        block(k + a, 18.3, 0.12, 0.055, 0.06, 1.4, '#616976')
        block(k + a + 0.67, 18.29, 1.24, 0.81, 0.04, 0.05, '#b7bdc1')
      }
      block(k, 18.39, 1.61, 5.24, 0.105, 0.073, p[1])
      for (const a of [-1, 1]) {
        block(k + a * 2.41, 18.32, 0, 0.145, 0.17, 4.26, p[1])
        block(k + a * 1.47, 18.31, 1.95, 1.19, 0.082, 0.67, '#214260')
        for (let line = 0; line < 4; line++)
          block(
            k + a * 1.47,
            18.24,
            2.04 + line * 0.145,
            0.36 + line * 0.16,
            0.04,
            0.044,
            line === 2 ? p[1] : '#cedee6'
          )
      }
      wall(k - 2.91, k + 2.91, 18.29, 3.26, 0.96, '#ffffff', 'garage' + i)
      flat(k - 2.9, k + 2.9, 16.92, 18.42, 0.023, p[0])
      if (j === 0)
        for (const a of [-1, 1]) flat(s + 3.66 * a, s + 3.66 * a + 0.12, 14, 18.3, 0.025, '#ddcb6e')
    }
    for (const y of [5.12, 9.12]) {
      wall(s - 9, s + 9, 18.53, y, 3.17, '#f0f1ee', 'pitglazing')
      wall(s - 9, s + 9, 17.1, y + 0.17, 0.67, '#758084')
      block(s, 17.14, y + 0.89, 18, 0.065, 0.06, '#d6dbdc')
      for (let k = -8; k <= 8; k += 2) block(s + k, 17.1, y, 0.046, 0.067, 0.9, '#a1a5a7')
    }
    block(s, 18.66, 8.25, 18, 0.33, 0.54, '#dddcd8')
    wall(s - 8.8, s + 8.8, 17.33, 5.18, 1.49, '#e1dfda', 'absheron')
    for (const k of [-6, 0, 6]) block(s + k, 18.16, 4.57, 0.24, 0.85, 7.96, '#d9dbd9')
    for (const h of [4.78, 8.73, 11.75]) block(s, 18.51, h, 18.5, 3.12, 0.49, '#f1eee2')
    wall(s - 9, s + 9, 16.94, 11.3, 1.14, '#ffffff', 'garage' + i, 2)
    block(s - 8.9, 18.28, 0, 0.52, 1, 12, '#eeeeee')
    block(s, 19.56, 12.2, 18.5, 12, 0.37, '#dddcd7')
    // Engineers' pit wall islands with individual displays and rack supports.
    block(s, 8.65, 1.21, 7, 1.13, 1.33, '#252e38')
    block(s, 8.65, 2.63, 7.3, 1.5, 0.13, p[0])
    for (let k = -3; k <= 3; k++) {
      block(s + k, 9.22, 1.59, 0.89, 0.09, 0.55, '#101c23')
      for (let m = 0; m < 3; m++)
        block(s + k - 0.12, 9.29, 1.72 + m * 0.11, 0.3 + m * 0.14, 0.02, 0.029, m === 1 ? p[1] : '#8ca6ab')
      if (k % 3 === 0) block(s + k, 9.19, 1.25, 0.07, 0.07, 1.45, '#7d8488')
    }
    wall(s - 3.45, s + 3.45, 8.01, 1.52, 0.88, '#fff', 'garage' + i)
  }
  for (let j = -108; j < 45; j += 9) {
    // Glass-fronted race control and hospitality along the pit entry.
    block(j, 19.93, 0.01, 9.08, 2.57, 4.52, '#c8ccca')
    wall(j - 4.13, j + 4.13, 18.59, 0.72, 3.14, '#ddd', 'pitglazing')
    for (const y of [4.64, 8.53]) {
      block(j, 19.16, y, 9.13, 4.46, 0.32, '#ebeae5')
      wall(j - 4.5, j + 4.5, 18.19, y + 0.29, 3.71, '#fff', 'pitglazing')
      wall(j - 4.5, j + 4.5, 17.12, y + 0.32, 0.91, '#6f8188')
      block(j, 17.09, y + 1.24, 9, 0.07, 0.07, '#c8ccca')
      for (let k = -4; k <= 4; k += 2) block(j + k, 17.09, y + 0.32, 0.07, 0.09, 0.93, '#c8ccca')
      if (j % 27 !== 0) wall(j - 4.33, j + 4.33, 17.54, y + 0.3, 1.45, '#ccc', 'absheron', 0.5)
    }
    block(j, 19.22, 12.32, 9.07, 5.4, 0.47, '#dfdfdc')
    block(j - 4.45, 18.45, 0.04, 0.32, 1.2, 12.64, '#dcdcd6')
    if (j % 27 === 0) wall(j - 4.5, j + 4.5, 16.86, 7.98, 1.11, '#fff', 'pitboard')
  }
  for (let j = -108; j < 225; j += 18) {
    for (let i = 0; i < 5; i++) block(j, 23 + i * 2.3, 12.91, 13, 0.14, 0.14, '#999b9d')
    block(j, 26, 12.92, 9, 3, 0.86, '#a3aaac')
    for (const k of [-1, 1]) block(j + 2.4 * k, 26, 13.79, 3.41, 2.44, 0.16, '#4c5360')
    block(j, 19.3, 13.01, 0.07, 0.07, 3, '#c3c7c8')
    wall(j - 2.54, j, 19.3, 14.71, 1.3, '#fff', 'flag')
  }
  const stand = (s: number, r: number, rows = 11) => {
    const d = road.width(s) + 3
    const x = 20
    sector = Math.floor((s * chunks) / L)
    for (const y of [2.31, 2.84]) block(s, r * (d - 0.6), y, 20, 0.074, 0.07, '#959fa6')
    for (let x = -9; x <= 9; x += 2) block(s + x, r * (d - 0.6), 1.9, 0.076, 0.074, 1, '#a3a8ab')
    for (let j = -10; j < 10; j += 5) {
      const y = rows * 0.58 + 5.48
      girder(
        q(s + j, r * (d + rows * 0.91), 1.9),
        q(s + j + 5, r * (d + rows * 0.91), y - 0.21),
        0.065,
        '#596570'
      )
      girder(
        q(s + j, r * (d + rows * 0.91), y - 0.21),
        q(s + j + 5, r * (d + rows * 0.91), 1.9),
        0.065,
        '#69717a'
      )
      girder(q(s + j, r * (d + rows * 0.91), y - 2.1), q(s + j, r * (d - 1), y - 0.18), 0.08, '#76797c')
    }
    for (let j = 0; j < rows; j++) {
      const b = (d + j * 0.92) * r,
        h = 1.82 + j * 0.58
      block(s, b, h - 0.6, x, 1, 0.65, '#838b92')
      audience(s - x / 2 + 0.85, s + x / 2 - 0.29, b, h, j, j < 2 ? '#fff' : '#e0dfd8')
      block(s - x / 2 + 0.33, b, h - 0.18, 0.72, 0.45, 0.31, '#afaea7')
    }
    block(s, r * d, 0, x, 0.92, 2.05, '#aab4bb')
    block(s, r * (d + rows * 0.93), -0.12, x, 0.75, rows * 0.58 + 2.4, '#788590')
    block(s - 9.63, r * (d + rows * 0.8), -0.1, 0.36, 0.36, rows * 0.58 + 6, '#e0e2e3')
    block(s, r * (d + rows * 0.44), rows * 0.58 + 5.48, x, rows * 1.1, 0.38, '#dddeda')
    block(s, r * (d - 0.79), rows * 0.58 + 4.32, x, 0.48, 1.14, '#243744')
    wall(s - 10, s + 10, r * (d - 1.05), rows * 0.58 + 4.38, 1.02, '#ffffff', 'ad2', 2)
    for (const k of [-1, 1])
      block(s + k * 9.43, r * (d + rows * 0.44), rows * 0.58 + 5.83, 0.33, rows * 1.13, 0.23, '#808486')
    block(s + 6, r * (d + 0.46), -0.1, 0.08, 0.08, rows * 0.58 + 6.9, '#d5d8da')
    wall(s + 3.4, s + 6, r * (d + 0.46), rows * 0.58 + 5.46, 1.28, '#fff', 'flag')
  }
  // Five sections facing the pits. The central C block is the largest.
  // The front rows see the sky and the back rows sit below the peaked canopy.
  const fansRng = generator(166)
  const sections = ['A', 'A', 'A', 'B', 'B', 'B', 'C', 'C', 'C', 'C', 'D', 'D', 'D', 'E', 'E', 'E']
  for (const [i, section] of sections.entries()) {
    const s = -112 + i * 20
    const breakBefore = section !== sections[i - 1]
    const gap = breakBefore ? 1.54 : 0.78
    const start = s - 10 + gap,
      end = s + 9.3
    for (let j = 0; j < 14; j++) {
      const d = -10.82 - j * 0.92,
        h = 1.87 + j * 0.58
      block(s, d, h - 0.57, 20, 0.96, 0.59, '#62686b')
      block(s - 9.94 + gap * 0.5, d, h - 0.26, gap, 0.45, 0.29, '#bab6aa')
      block(s - 9.94 + gap * 0.5, d + 0.47, h - 0.3, gap, 0.45, 0.29, '#c5c2b8')
      const shade =
        j < 4 ? '#fffcf7' : ['#d8dada', '#e7e5de', '#d8dada', '#cdd0cf'][Math.floor(fansRng() * 4)]
      audience(start, end, d, h, j, shade)
      if (j % 2 === 0) {
        block(start + 0.03, d, h, 0.059, 0.06, 0.97, '#a6a9a8')
        if (j < 12) girder(q(start, d, h + 0.95), q(start, d - 1.84, h + 2.11), 0.035, '#b1b3b0')
      }
    }
    block(s, -10.67, -0.1, 20, 0.43, 1.99, '#777e82')
    block(s, -10.4, 1.81, 20, 0.17, 0.12, '#454b50')
    for (const y of [2.26, 2.75]) block(s, -10.32, y, 20, 0.072, 0.063, '#a3a5a4')
    for (let k = -9; k < 10; k += 2) block(s + k, -10.32, 1.78, 0.064, 0.068, 1, '#acb0b0')
    if (i % 3 !== 1) {
      const f = s + 3 + fansRng() * 3
      wall(f - 1.18, f + 1.18, -10.23, 1.49, 1.23, '#efefef', 'flag')
    }
    if (breakBefore || i % 3 === 2)
      wall(start + 1.67, start + 7.84, -10.21, 1.26, 1.27, '#dfdfdf', 'pitboard')
    // Steel undercroft and cantilevered tent. All rails share solid material.
    for (let k = -10; k < 10; k += 5) {
      block(s + k, -23.47, -0.28, 0.24, 0.24, 13.17, '#858b8e')
      girder(q(s + k, -23.47, 0.03), q(s + k + 5, -23.47, 8.9), 0.067, '#6d767c')
      girder(q(s + k, -23.47, 8.9), q(s + k + 5, -23.47, 0.03), 0.067, '#777d80')
    }
    block(s, -23.47, 9.69, 20, 0.19, 0.21, '#6c7375')
    block(s, -23.47, 12.65, 20, 0.19, 0.21, '#818485')
    for (let k = -10; k < 10; k += 10) {
      const start = s + k
      const point = (n: number, d: number) =>
        q(start + n, d, (n === 5 ? 14.37 : 13.02) + (-d - 14) * 0.032)
      for (const n of [0, 5]) {
        quad(
          'solid',
          point(n, -13.47),
          point(n, -24.71),
          point(n + 5, -24.71),
          point(n + 5, -13.47),
          n === 0 ? '#dadcd8' : '#eeeee7'
        )
        for (const d of [-13.47, -24.71]) girder(point(n, d), point(n + 5, d), 0.067, '#d1d5d3')
      }
      for (const d of [-23.54, -17.52, -13.56])
        girder(point(5, d), q(start + 5, d, 12.66), 0.05, '#92999a')
      block(start + 5, -13.57, 12.52, 10.03, 0.19, 0.52, '#30485c')
      block(start + 5, -19.32, 12.63, 0.13, 11.69, 0.18, '#7c8587')
      block(start, -19.32, 12.68, 0.15, 11.69, 0.21, '#848e94')
      block(start, -13.86, 0.11, 0.12, 0.12, 12.79, '#a3adb1')
      for (let n = 0; n < 8; n++) {
        const h = n % 2 === 0 ? 12.69 : 12.1
        girder(
          q(start, -13.82 - n * 1.27, h),
          q(start, -13.82 - (n + 1) * 1.27, 24.79 - h),
          0.046,
          '#989fa1'
        )
      }
      block(start, -18.88, 12.05, 0.11, 10.46, 0.11, '#858e92')
      girder(q(start, -13.86, 9.95), q(start, -16.48, 12.2), 0.082, '#919c9f')
      wall(start, start + 10, -13.44, 12.53, 0.49, '#e9e7e3', 'ad2', 2)
    }
    if (breakBefore) {
      block(s - 9.5, -14.15, 12.99, 0.064, 0.075, 3.49, '#a9a9a3')
      wall(s - 9.5, s - 6.63, -14.15, 14.85, 1.46, '#fff', 'flag')
    }
  }
  for (const [s, r] of [
    [376, -1],
    [525, -1],
    [1420, -1],
    [1790, -1],
    [2430, -1],
    [3130, -1],
    [3935, 1],
    [4320, -1],
    [5440, -1],
  ])
    for (let j = -2; j <= 2; j++) stand(s + j * 20, r, 8)
  sector = 11
  for (let i = 0; i < 11; i++) {
    const x = 2717.5 + i * 1.07
    flat(x, x + 0.59, -3.1, 3.14, 0.018, '#63746c')
    flat(x, x + 0.54, -3.17, -2.92, 0.024, '#dddace')
    flat(x, x + 0.54, 2.92, 3.17, 0.024, '#dddace')
  }
  // Each merlon has a curved crown with slightly uneven limestone courses.
  function merlon(p: Point, a: number, half: number, depth: number) {
    const point = (u: number, x: number, base: boolean) =>
      plus(forward(side(p, x, a), u * half, a), base ? 0 : 0.53 + 0.66 * Math.sqrt(Math.max(0, 1 - u * u)))
    for (let i = 0; i < 8; i++) {
      const u0 = Math.cos((i * Math.PI) / 8),
        u1 = Math.cos(((i + 1) * Math.PI) / 8)
      for (const x of [-depth, depth])
        quad(
          'stone',
          point(u0, x, true),
          point(u1, x, true),
          point(u1, x, false),
          point(u0, x, false),
          '#fff4e8',
          0.037,
          0.227
        )
      quad(
        'stone',
        point(u0, -depth, false),
        point(u1, -depth, false),
        point(u1, depth, false),
        point(u0, depth, false),
        '#fffbef',
        0.039,
        0.16
      )
    }
    for (const u of [-1, 1])
      quad(
        'stone',
        point(u, -depth, true),
        point(u, depth, true),
        point(u, depth, false),
        point(u, -depth, false),
        '#f5e5d3',
        0.18,
        0.082
      )
  }
  const gate = 2724
  // A through arch with a deep vaulted reveal and separate voussoirs.
  const archPoint = (theta: number, r: number, x: number) => {
    const k = gate + r * Math.cos(theta)
    const p = q(k, road.width(k) + 1.33 + x)
    p.y = q(gate).y + 2.71 + r * 1.2 * Math.sin(theta)
    return p
  }
  for (let i = 0; i < 24; i++) {
    const a = (i * Math.PI) / 24,
      b = ((i + 1) * Math.PI) / 24
    for (const x of [0, 2.85]) {
      const top = (t: number) => {
        const k = gate + 2 * Math.cos(t)
        return q(k, road.width(k) + 1.33 + x, 9 + 1.05 * Math.sin(k / 40))
      }
      quad('stone', archPoint(a, 2, x), archPoint(b, 2, x), top(b), top(a), '#fff2df', 0.053, 0.76)
    }
    quad(
      'stone',
      archPoint(a, 2, 0),
      archPoint(b, 2, 0),
      archPoint(b, 2, 2.85),
      archPoint(a, 2, 2.85),
      '#826345',
      0.055,
      0.5
    )
    quad(
      'stone',
      archPoint(a, 1.93, -0.088),
      archPoint(b, 1.93, -0.088),
      archPoint(b, 2.34, -0.088),
      archPoint(a, 2.34, -0.088),
      i % 3 ? '#d9bf99' : '#ecd1ab',
      0.065,
      0.095
    )
  }
  for (const x of [-2, 2]) {
    const k = gate + x
    block(k, road.width(k) + 2.75, -0.58, 0.18, 3, 3.41, '#a4845e', 'stone', 0.044, 0.52)
    block(k, road.width(k) + 1.22, -0.58, 0.36, 0.33, 3.33, '#efd5b1', 'stone', 0.07, 0.55)
  }
  for (let j = -3; j <= 3; j++) {
    const s = gate + j * 0.71
    const x = road.width(s) + 1.32
    for (let k = 0; k < 5; k++)
      block(
        s,
        x - k * 0.052,
        6 + k * 0.224,
        0.27 + 0.033 * k,
        0.35 + 0.074 * k,
        0.215,
        '#dabf9b',
        'stone',
        0.065,
        0.05
      )
  }
  block(gate, road.width(gate) + 1.15, 7.12, 5.29, 0.95, 0.25, '#bda282', 'stone', 0.93, 0.05)
  block(gate, road.width(gate) + 1.07, 7.36, 5.48, 1.02, 0.13, '#ecd1a7')
  for (const [s, noEntry] of [
    [2718, true],
    [2720, false],
    [2730, true],
  ] as const) {
    const d = road.width(s) + 0.65
    block(s, d + 0.081, 0.1, 0.062, 0.065, 2.72, '#8f9598')
    // Keep the sign upright on the uphill road and use a circular cutout.
    const post = q(s, d, 2.65),
      angle = orient(s)
    const left = forward(post, -0.34, angle),
      right = forward(post, 0.34, angle)
    quad(noEntry ? 'noEntry' : 'noParking', left, right, plus(right, 0.68), plus(left, 0.68))
    if (!noEntry) {
      block(s, d, 2.345, 0.61, 0.04, 0.204, '#fffcf1')
      block(s, d - 0.028, 2.42, 0.454, 0.032, 0.038, '#202329')
      for (const k of [-1, 1])
        for (const y of [-1, 1])
          girder(
            q(s + k * 0.226, d - 0.034, 2.439),
            q(s + k * 0.137, d - 0.034, 2.439 + y * 0.059),
            0.014,
            '#151719'
          )
    }
  }
  // Marshal stations and camera cut-outs are fitted to the same bay edges.
  for (const [s, r] of districtData.fence.posts) {
    sector = Math.floor((s * chunks) / L)
    const d = r * (road.width(s) + 0.535)
    block(s + 0.93, d, 1.175, 0.083, 0.09, 2.52, '#7d888f')
    // Unlit flag light panel, hood, support and rear control unit.
    block(s + 0.99, d, 2.493, 0.196, 0.649, 0.56, '#424a53')
    block(s + 0.874, d, 2.521, 0.044, 0.587, 0.48, '#171a21')
    block(s + 0.872, d, 3.029, 0.469, 0.74, 0.045, '#41454a')
    block(s + 1.108, d, 2.666, 0.155, 0.511, 0.239, '#5c6565')
    for (const t of [-1, 1]) block(s + 0.897, d + 0.327 * t, 2.53, 0.27, 0.034, 0.511, '#202429')
    // Narrow fluorescent patch is a physical mark on the barrier.
    wall(
      s - 0.36,
      s + 0.36,
      r * (road.width(s - 0.36) - 0.058),
      0.96,
      0.143,
      '#ed9825',
      'solid',
      1,
      1,
      r * (road.width(s + 0.36) - 0.058)
    )
  }
  const team: [number, number, string][] = [
    [2716.5, 1, '#e66024'],
    [2725.1, 1, '#24558b'],
    [2728.6, 1, '#ea6928'],
  ]
  districtData.fence.posts.forEach(([s, r], i) => {
    team.push([s - 0.14, r, i % 4 === 0 ? '#256498' : '#f17124'])
    if (i % 3 === 1) team.push([s + 0.512, r, '#d95112'])
  })
  for (const [s, r, colour] of team) {
    sector = Math.floor((s * chunks) / L)
    const d = r * (road.width(s) + 0.62),
      a = orient(s),
      base = q(s, d, 0.036)
    const profile = (rings: [number, number, number][], ink: string) => {
      const at = (i: number, b: number) => {
        const [rx, rz, h] = rings[i]
        const t = (Math.PI * b) / 5
        return plus(forward(side(base, rx * Math.sin(t), a), rz * Math.cos(t), a), h)
      }
      for (let i = 1; i < rings.length; i++)
        for (let b = 0; b < 10; b++)
          quad('solid', at(i - 1, b), at(i - 1, b + 1), at(i, b + 1), at(i, b), ink)
    }
    profile(
      [
        [0.14, 0.2, 0.83],
        [0.15, 0.18, 1.12],
        [0.147, 0.236, 1.42],
        [0.11, 0.16, 1.48],
      ],
      colour
    )
    profile(
      [
        [0.15, 0.218, 1.25],
        [0.152, 0.22, 1.29],
      ],
      '#e4d1ad'
    )
    profile(
      [
        [0.07, 0.066, 1.45],
        [0.117, 0.094, 1.55],
        [0.112, 0.089, 1.655],
        [0.07, 0.061, 1.716],
      ],
      '#b77757'
    )
    profile(
      [
        [0.125, 0.105, 1.623],
        [0.12, 0.105, 1.705],
        [0.09, 0.085, 1.74],
        [0.001, 0.001, 1.756],
      ],
      '#192333'
    )
    for (const side of [-1, 1]) {
      girder(q(s + 0.215 * side, d, 1.45), q(s + 0.241 * side, d - r * 0.13, 1.14), 0.085, colour)
      girder(
        q(s + 0.241 * side, d - r * 0.13, 1.14),
        q(s + 0.127 * side, d - r * 0.36, 1.21),
        0.066,
        colour
      )
    }
    block(s, d - r * 0.13, 1.619, 0.18, 0.128, 0.021, '#161f26')
    block(s, d - r * 0.104, 1.585, 0.162, 0.035, 0.036, '#22232b')
  }
  sector = 11
  // The curtain wall follows the hill. Each course uses the same vertical
  // spacing all the way round the towers, with a flared foot and a projecting crown.
  for (let s = 2570; s < 3040; s += 2) {
    const d = road.width(s) + 1.33,
      e = road.width(s + 2) + 1.33
    const h = 9 + 1.05 * Math.sin(s / 40),
      z = 9 + 1.05 * Math.sin((s + 2) / 40)
    const band = (a: number, b: number, y: number, t: number, col: string, mat = 'stone') => {
      quad(
        mat,
        q(s, d + a, h + y),
        q(s + 2, e + a, z + y),
        q(s + 2, e + b, z + t),
        q(s, d + b, h + t),
        col,
        0.32,
        Math.abs(y - t) / 6
      )
    }
    if (s < gate - 2 || s >= gate + 2) {
      band(-0.43, 0, -11, -6.9, '#c5b6a9')
      band(0, 0, -6.9, 0, '#fff3e6')
      band(2.85, 2.85, -11, 0, '#d0c3b2')
    }
    band(-0.05, -0.18, -1.15, -1, '#b79d7b', 'solid')
    band(-0.18, -0.18, -1, -0.78, '#f5ebda')
    band(-0.08, -0.08, -0.78, 0, '#e0cdb3')
    band(-0.08, 2.85, 0, 0, '#beaa90', 'solid')
    merlon(q(s + 1, d + 0.53, h - 0.09), orient(s + 1), 0.625, 0.535)
    if (Math.abs(s - gate) > 3) {
      block(s + 0.96, d - 0.099, h - 1.27, 0.59, 0.085, 0.55, '#67513e')
      block(s + 0.96, d - 0.161, h - 1.23, 0.49, 0.06, 0.46, '#32261c')
      block(s + 0.96, d - 0.161, h - 1.28, 0.58, 0.085, 0.06, '#d7ba92')
    }
    if (s % 8 === 0 && Math.abs(s - gate) > 4) {
      const u = d - 0.11
      block(s + 1, u, h - 4, 0.49, 0.19, 1.58, '#a08d74')
      block(s + 1, u - 0.115, h - 3.9, 0.19, 0.071, 1.37, '#392d20')
      block(s + 1, u - 0.12, h - 4, 0.62, 0.27, 0.14, '#c9b494')
    }
  }
  for (const s of [2617, 2678, 2711, 2738, 2799, 2897, 2986]) {
    const p = q(s, road.width(s) + (s === 2799 ? 6.83 : 7.45), -1.76)
    const height = 14.58 + Math.sin(s / 65) * 0.82
    if (s === 2738 || s === 2799) {
      box(plus(p, height - 1.2), 0, 0.078, 5.63, 0.078, '#82786e')
      for (let j = 0; j < 14; j++) {
        const pt = (t: number, h: number) =>
          plus(
            forward(side(p, Math.sin(t * 0.67) * 0.17, 0.8), t * 0.18, 0.8),
            height + 4.17 + h - 0.028 * t
          )
        quad('flag', pt(j, -1.195), pt(j + 1, -1.195), pt(j + 1, 0), pt(j, 0), '#fff', 1 / 14, 1)
        const uv = cells.get('flag|' + sector)!.uv
        for (let ix = uv.length - 8; ix < uv.length; ix += 2) uv[ix] += j / 14
      }
    }
    const count = 48
    for (let j = 0; j < count; j++) {
      const a = (j * 2 * Math.PI) / count,
        b = ((j + 1) * 2 * Math.PI) / count
      const ring = (r: number, y: number, r2: number, h: number, col: string, mat = 'stone') =>
        quad(
          mat,
          plus(side(p, r, a), y),
          plus(side(p, r, b), y),
          plus(side(p, r2, b), h),
          plus(side(p, r2, a), h),
          col,
          0.13,
          Math.abs(h - y) / 6
        )
      ring(6.53, 0, 5.91, 4.6, '#c2b8aa')
      ring(5.91, 4.6, 5.91, height - 0.88, '#fcf6ec')
      ring(5.91, height - 0.88, 6.22, height - 0.46, '#ac9680', 'solid')
      ring(6.22, height - 0.46, 6.22, height, '#eee2ce')
      ring(6.22, height, 4.98, height, '#ccb797', 'solid')
      ring(4.98, height, 4.98, height - 1.2, '#a6957f')
      ring(4.98, height - 1.2, 0.001, height - 1.2, '#8d765a', 'solid')
      if (j % 3 === 0) {
        merlon(plus(side(p, 5.63, a), height - 0.026), a, 0.788, 0.563)
      }
      if (j % 4 === 0) {
        box(plus(side(p, 5.92, a), height - 4.85), a, 0.136, 1.87, 0.48, '#86735f')
        box(plus(side(p, 6.0, a), height - 4.69), a, 0.06, 1.55, 0.18, '#242120')
        box(plus(side(p, 6.0, a), height - 4.85), a, 0.26, 0.11, 0.59, '#c6b292')
      }
      if (j % 2 === 0) box(plus(side(p, 5.97, a), height - 1.45), a, 0.37, 0.82, 0.48, '#b7a486')
    }
  }
  // Hipped metal and tile roofs, chimney pots, flashings and service skylights.
  function roof(p: Point, a: number, w: number, l: number, shade: string) {
    const high = 1.54 + detail() * 1.84
    const corner = (x: number, z: number, h = 0) => plus(forward(side(p, x, a), z, a), h)
    const x = w * 0.51,
      z = l * 0.51
    const ridge = z * 0.53
    for (const k of [-1, 1]) {
      quad(
        'roof',
        corner(k * x, -z),
        corner(k * x, z),
        corner(0, ridge, high),
        corner(0, -ridge, high),
        shade,
        2,
        1
      )
      quad(
        'roof',
        corner(-x, k * z),
        corner(x, k * z),
        corner(0.001, k * ridge, high),
        corner(-0.001, k * ridge, high),
        shade,
        1,
        1
      )
      const base = corner(0.24 * w, k * l * 0.28, high * 0.47)
      box(base, a, 1, 1.87, 1.43, '#b49f84')
      box(plus(base, 1.85), a, 1.21, 0.15, 1.64, '#695348')
      box(plus(base, 2), a, 0.77, 0.05, 1.23, '#373534')
    }
    box(corner(0, 0, high - 0.03), a, 0.26, 0.14, ridge * 2 + 0.14, '#756559')
    for (const k of [-1, 0, 1]) {
      box(corner(-0.33 * w, l * 0.173 * k, high * 0.25), a, 2, 1, 1.72, '#bcaa92')
      box(corner(-0.33 * w, l * 0.173 * k, high * 0.25 + 1), a, 2.3, 0.18, 1.95, '#65574c')
      box(corner(-0.43 * w, l * 0.173 * k, high * 0.25 + 0.24), a, 0.06, 0.63, 1.19, '#2e414a')
    }
  }
  // Stone garden behind the fortress. Keep alleys between groups of roofs.
  for (let j = 0; j < 62; j++) {
    const s = 2565 + j * 7.5,
      a = orient(s)
    const p = q(s, 23 + rnd() * 18, -2.2)
    if (!clear(p, 20)) continue
    const h = 8 + rnd() * 9
    const bed = detail() > 0.4 ? '#767d56' : '#828258'
    box(p, a, 7.8 + detail() * 2.6, 2.06, 8.7, bed)
    plantTree(plus(p, 2.02), h - 1.15, a + detail() * Math.PI)
  }
  // Closely spaced apartment blocks on the outside of the castle climb.
  for (let j = 0; j < 5; j++) {
    const s = 2747 + j * 17
    const p = q(s, -15.9, -4.3),
      a = orient(s)
    if (!clear(p, 14.8)) continue
    const H = 20 + (j % 3) * 2.15
    const tint = ['#fff8ed', '#eed7c2', '#f6e6d0', '#fff4ea', '#e1dacb'][j]
    box(p, a, 16, H, 17.6, tint, 'face' + (j % 3), 1, 1)
    const face = side(p, 8.18, a)
    for (const y of [4.5, 8.3, 12.58, H - 1, H]) box(plus(face, y), a, 0.66, 0.28, 17.82, '#f2debf')
    for (const z of [-8.24, -5.81, 5.81, 8.24]) {
      box(forward(face, z, a), a, 0.47, H, 0.46, '#eddbbd')
      box(plus(forward(face, z, a), H - 0.68), a, 0.82, 0.54, 0.8, '#f9ebd7')
    }
    for (let i = 0; i < 3; i++) {
      const f = plus(forward(face, i === 1 ? 3.15 : -2.33, a), 8.16 + 4 * i)
      box(f, a, 2, 0.24, 4.29, '#d7b894')
      box(plus(side(f, 1, a), 1.32), a, 0.075, 0.063, 4.25, '#292524')
      for (let n = -8; n <= 8; n++)
        box(plus(side(forward(f, n * 0.249, a), 1, a), 0.24), a, 0.044, 1.11, 0.044, '#3f3535')
      const ac = plus(forward(face, 5.22, a), 6.13 + 4 * i)
      box(ac, a, 0.64, 0.65, 0.9, '#dccdba')
      for (let n = 0; n < 6; n++)
        box(plus(side(ac, 0.33, a), 0.08 + n * 0.085), a, 0.02, 0.035, 0.73, '#6b665d')
    }
    // Timber shutters, shop lintels and a restrained band of copper canopies
    // round the lower windows. Work in the building plane on the steep grade.
    const point = (x: number, z: number, t: number) => plus(side(forward(face, x, a), t, a), z)
    const canvasTone = ['#724d3a', '#6e4d36', '#425d53', '#7d4938', '#466157'][j]
    for (let bay = 0; bay < 6; bay++) {
      const x = ((bay - 2.5) * 17.6) / 6
      box(point(x, 4.79, 0.03), a, 0.29, 2.94, 2.05, '#806e5b')
      box(point(x, 4.93, 0.19), a, 0.076, 2.64, 1.84, '#282d2e')
      box(point(x, 7.54, 0.21), a, 0.09, 0.195, 2.24, '#dfc6a5')
      box(point(x, 6.94, 0.27), a, 0.06, 0.077, 1.89, '#957454')
      for (const offset of [-0.875, 0, 0.875])
        box(point(x + offset, 4.89, 0.25), a, 0.075, 2.63, 0.069, '#947958')
      if ((j + bay) % 4 !== 0) {
        quad(
          'solid',
          point(x - 1.18, 7.81, 0.09),
          point(x + 1.18, 7.81, 0.09),
          point(x + 1.18, 7.275, 1.03),
          point(x - 1.18, 7.275, 1.03),
          canvasTone
        )
        box(point(x, 7.132, 1.031), a, 0.052, 0.151, 2.364, canvasTone)
        box(point(x, 7.125, 1.062), a, 0.021, 0.035, 2.346, '#d7be99')
        for (const dx of [-1.06, 1.06])
          girder(point(x + dx, 6.75, 0.19), point(x + dx, 7.23, 0.976), 0.019, '#403633')
      }
      if (bay % 3 === 1) {
        const arm = point(x - 1.29, 7.349, 0.75)
        girder(point(x - 1.29, 7.349, 0.0), arm, 0.028, '#382d25')
        box(arm, a, 0.36, 0.13, 0.37, '#534532')
        box(plus(arm, -0.49), a, 0.25, 0.49, 0.26, '#e2c398')
        for (const dx of [-0.14, 0.14])
          for (const dz of [-0.14, 0.14])
            box(point(x - 1.29 + dx, 6.853, 0.75 + dz), a, 0.025, 0.505, 0.025, '#473826')
        box(plus(arm, -0.55), a, 0.31, 0.07, 0.31, '#3d3430')
      }
    }
    roof(plus(p, H + 0.1), a, 16, 17.7, '#907464')
  }
  const updateKit = services(scene, road, equipment)
  const updateDistrict = districtMeshes(
    scene,
    districtData,
    (id) => {
      sector = id
      return box
    },
    (x, y, z, height) => {
      sector = 2000 + Math.floor(x / 240) * 30 + Math.floor(z / 240)
      // Two intersecting crown cards for second-row trees.
      const p = new V(x, y + height * 0.21, z)
      for (const yaw of [x, x + Math.PI / 2]) {
        const a = side(p, -height * 0.49, yaw),
          b = side(p, height * 0.49, yaw)
        quad('foliage', a, b, plus(b, height * 0.9), plus(a, height * 0.9), '#b8c994')
      }
    }
  )
  for (let s = 0; s < L; s += 9) {
    sector = 37 + Math.floor(s / 650)
    for (const r of [-1, 1]) {
      if (
        (s > 2732 && s < 2831) ||
        s < 276 ||
        s > 5720 ||
        (s < 535 && r === 1) ||
        (s > 2530 && s < 2990 && r === 1) ||
        rnd() > 0.72
      )
        continue
      const p = q(s, r * (road.width(s) + 3 + rnd() * 5), -0.46)
      if (!clear(p, 9.8)) continue
      const a = rnd() * Math.PI,
        h = 6 + rnd() * 7
      plantTree(p, h * 1.15, a)
    }
  }
  landmarks.position.copy(q(0))
  landmarks.rotation.y = coast - Math.PI / 2
  landmarks.traverse((obj) => {
    if (obj instanceof T.Mesh) {
      obj.castShadow = true
      obj.receiveShadow = true
      obj.material.side = T.DoubleSide
    }
  })
  scene.add(landmarks)
  useSurfaces(dictionary)
  const meshes: T.Mesh[] = []
  for (const [k, b] of cells) {
    const [name, id] = k.split('|')
    const m = b.mesh(dictionary.get(name)!)
    m.castShadow = !['asphalt', 'wire', 'fans'].includes(name) && !name.startsWith('ad')
    m.receiveShadow = true
    m.userData.zone = +id
    scene.add(m)
    meshes.push(m)
  }
  return {
    update(eye: Point, map: boolean, focus = eye) {
      sky.position.copy(eye)
      updateDistrict(focus, map)
      updateKit(focus, map)
      for (const mesh of meshes) {
        const b = mesh.geometry.boundingSphere!
        mesh.visible = map
          ? mesh.userData.zone < 37
          : (focus === eye
              ? eye.distanceTo(b.center)
              : Math.min(eye.distanceTo(b.center), focus.distanceTo(b.center))) <
            b.radius +
              (mesh.userData.zone >= 1600
                ? 520
                : mesh.userData.zone >= 100
                  ? 185
                  : mesh.userData.zone >= 37
                    ? 385
                    : 755)
      }
    },
  }
}
