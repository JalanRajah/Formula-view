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
    g.setIndex(this.ix)
    g.computeVertexNormals()
    g.computeBoundingSphere()
    return new T.Mesh(g, material)
  }
}
export function city(scene: T.Scene, road: Road, landmarks: T.Group) {
  const { dictionary, texture } = textures(),
    rnd = generator(92026)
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
  const blue = '#3189a0'
  const root = q(0)
  const district = (s: number, d: number, h: number) => plus(forward(side(root, d, coast), s, coast), h)
  sector = -2
  box(district(-920, -1700, -14), coast, 3600, 10, 7100, blue)
  box(district(-845, 735, -15), coast, 1670, 13, 5500, '#aca392')
  // A street network visible from the helicopter. The quays follow the main straight.
  for (let j = 0; j < 16; j++) {
    box(district(-874, j * 84 + 32, -2.51), coast, 9, 0.61, 3620, '#87837e')
  }
  for (let j = 0; j < 31; j++) {
    box(district(629 - j * 99, 641, -2.58), coast, 1430, 0.69, 7, '#86817a')
  }
  box(district(-799, -88, -3.2), coast, 11, 1.64, 3062, '#cfbc99')
  box(district(-788, -100, -3.2), coast, 13, 1.7, 3065, '#777676')
  for (let j = 0; j < 83; j++) {
    const p = district(654 - j * 34, -110, -3.7)
    box(p, coast, 5, 1.76, 27, '#d0c5b3')
  }
  box(district(-1930, -372, -17), coast, 700, 15, 1380, '#b2ac96')
  for (let i = 0; i < 170; i++) {
    const x = -2500 + rnd() * 3650,
      d = rnd() * 64 - 80
    box(district(x, d, -3), coast, rnd() * 18 + 5, 3, 15 + rnd() * 60, i % 3 ? '#92a46d' : '#b7b19c')
  }
  // Accurate 1 m road centre samples. The strips are in short culling cells.
  let ranges = [
    0, 216, 290, 640, 1500, 1715, 2050, 2480, 2690, 2900, 3200, 3530, 3770, 4120, 4600, 5010, 5250, 5570,
    5830, 6003,
  ]
  const matAt = (s: number) =>
    'ad' +
    ([0, 1, 3, 0, 2, 1, 0, 2, 3, 2, 0, 1, 3, 1, 3, 0, 2, 1, 0][ranges.findIndex((n) => n > s) - 1] ?? 0)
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
        cell.quad(a, bb, c, d, new T.Color('#ffffff'), 1, 1)
        cell.uv.splice(-8, 8, 0, s / 17, 1, s / 17, 1, e / 17, 0, e / 17)
        if (j < 535 || j > 5740) {
          quad(
            'solid',
            q(s, w - 0.3, -0.013),
            q(s, pitWidth(s), -0.013),
            q(e, pitWidth(e), -0.013),
            q(e, v - 0.3, -0.013),
            '#88888a'
          )
          for (const x of [9.6, 15.6]) if (s > 5795 || s < 260) flat(s, e, x, x + 0.12, 0.016, '#e9eced')
        }
        for (const r of [-1, 1]) {
          const h = r === 1 ? Math.max(w, pitWidth(s)) : w,
            h2 = r === 1 ? Math.max(v, pitWidth(e)) : v
          const out = r * h,
            out2 = r * h2
          quad(
            'solid',
            q(s, out, -0.19),
            q(s, r * 39, -0.37),
            q(e, r * 39, -0.37),
            q(e, out2, -0.19),
            '#b6ac96'
          )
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
          if (edge > 0.7)
            quad(
              'solid',
              q(s, w * r, 0.018),
              q(s, u, 0.018),
              q(e, v2, 0.018),
              q(e, v * r, 0.018),
              Math.floor(s / 2.25) % 2 ? '#f2f3ee' : '#da263c'
            )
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
        const step = tight && !(m > 5440 || m < 210) ? 3 : 1
        for (let h = 0; h < step; h++) {
          const a = j + ((b - j) * h) / step,
            z = j + ((b - j) * (h + 1)) / step
          const l = r * T.MathUtils.lerp(w, v, h / step),
            k = r * T.MathUtils.lerp(w, v, (h + 1) / step)
          if (!(r === 1 && m < 260)) {
            wall(a, z, l, -0.26, 1.43, '#d4d4cc', 'solid', 1, 1, k)
            wall(a, z, l - 0.028 * r, 0.1, 0.974, '#fff', ad, step === 1 ? 2 : 1, 1, k - 0.028 * r)
            wall(a, z, l, 1.16, 2.62, '#fff', 'wire', step === 1 ? 2 : 1, 1, k)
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
              wall(a, z, pitInner(a), 1.15, 1.44, '#fff', 'wire', step === 1 ? 2 : 1, 1, pitInner(z))
          }
        }
        const f = r * w
        block(j, f, 1, 0.08, 0.102, 2.93, '#56606a')
        const median = r === 1 && ((m >= 2110 && m <= 2535) || (m >= 4660 && m <= 5090))
        if (!median && j % 3 === 0 && m > 650 && m < 5710 && !turn && !(m > 2580 && m < 2950)) {
          block(j, f + r * 1.7, -0.5, 0.15, 0.16, 9, '#505862')
          block(j, f, 8.28, 0.13, 3.6, 0.17, '#69717a')
          block(j, f - r * 1.65, 8.12, 0.54, 0.96, 0.24, '#d0d2ce')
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
  for (const t of [300, 642, 1514, 2070, 2529, 3752, 4114]) {
    for (const n of [50, 100, 150]) sign(t - n, 2.18, 1.02, 0.75, 'brake' + n, -road.width(t - n) + 0.53)
  }
  for (const s of [106, 608, 1270, 1850, 2520, 3050, 3540, 4020, 4644, 5250, 5795]) {
    const w = road.width(s)
    for (const r of [-1, 1]) block(s, r * (w + 0.29), 0, 0.79, 0.49, 7.9, '#585e67')
    block(s, 0, 5.56, 1.3, 2 * w + 1, 2.36, '#243647')
    sign(s - 0.68, 5.61, 2 * w + 0.88, 2.24, s === 106 ? 'ad0' : matAt(s))
    if (s === 106)
      for (let j = -2; j <= 2; j++) {
        block(s - 0.35, j * 0.58, 4.46, 0.43, 0.51, 1.16, '#14181d')
        for (const h of [4.72, 5.18]) block(s - 0.62, j * 0.58, h, 0.18, 0.32, 0.34, '#59161b')
      }
  }
  // Garages and hospitality decks.
  block(58, 27, -0.32, 356, 16, 13, '#ced1ce')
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
  for (const x of [-48, 134, 200, 236]) {
    plaza(x, 108, -0.35, 12, 54, 0.37, '#96a372')
    for (let i = 0; i < 6; i++) {
      const tree = district(x, 86 + 8.6 * i, 0)
      box(tree, coast, 0.47, 6, 0.47, '#614d3d')
      for (const a of [0, 1.04, 2.09]) {
        const b = side(tree, 5, a),
          c = side(tree, -5, a)
        quad('foliage', plus(b, 2), plus(c, 2), plus(c, 13), plus(b, 13))
      }
    }
  }
  for (const [i, team] of boxes.entries()) {
    const p = paints[team]
    const s = [55, 73, 91, 109, 127, 145, 163, 182, 201, 220, 239][i]
    texture('garage' + i, lettering(p[3], 'white', '#0e1829'))
    for (let j = -1; j <= 1; j++) {
      const k = s + j * 6
      block(k, 18.9, 0.02, 5.8, 0.45, 4.59, '#182331')
      block(k, 18.65, 4.16, 5.92, 0.52, 0.53, p[0])
      for (const h of [1, 2.3, 3.7]) block(k, 18.57, h, 5.5, 0.075, 0.064, '#acadaf')
      block(k, 18.56, 0.64, 5.26, 0.28, 1.06, '#39404b')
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
      for (const a of [-1, 1]) flat(s + 3.66 * a, s + 3.66 * a + 0.12, 14, 18.3, 0.025, '#fce88a')
    }
    wall(s - 9, s + 9, 18.53, 5.44, 6.38, '#fff', 'face5', 2, 1)
    for (const h of [4.78, 8.73, 11.75]) block(s, 18.51, h, 18.5, 3.12, 0.49, '#f1eee2')
    wall(s - 9, s + 9, 16.94, 11.3, 1.14, '#ffffff', 'garage' + i, 2)
    block(s - 8.9, 18.28, 0, 0.52, 1, 12, '#eeeeee')
    block(s, 19.56, 12.2, 18.5, 12, 0.37, '#dddcd7')
    block(s, 8.65, 1.21, 7, 1.13, 1.5, '#213346')
    block(s, 8.65, 2.73, 7.3, 1.5, 0.12, p[0])
  }
  for (let j = -108; j < 45; j += 9) {
    block(j, 19.2, 0.1, 9.1, 1, 11.9, '#fff', 'face4', 1, 2)
    for (const h of [5.1, 10.7, 11.6]) block(j, 18.5, h, 9.1, 3, 0.41, '#eae8e1')
    block(j - 4.4, 18.49, 0.1, 0.28, 1.1, 11.8, '#e3ded4')
    if (j % 27 === 0) wall(j - 4.5, j + 4.5, 16.83, 10.98, 1.11, '#fff', 'ad0')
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
    for (let j = 0; j < rows; j++) {
      const b = (d + j * 0.92) * r,
        h = 1.82 + j * 0.58
      block(s, b, h - 0.6, x, 1, 0.65, '#838b92')
      wall(s - x / 2, s + x / 2, b, h, 1.65, '#ffffff', 'fans')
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
  for (let s = -112; s < 198; s += 20) stand(s, -1, 14)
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
  // Crenellated fortress, stone drums and slit windows follow the climb.
  for (let s = 2570; s < 3040; s += 5) {
    const d = road.width(s) + 2.72
    const h = 9 + Math.sin(s / 40) * 1.05
    block(s, d, -1.8, 5.59, 2.72, h + 1.8, '#fff', 'stone', 1, 2)
    for (let j = -2; j <= 2; j += 2) block(s + j, d - 0.66, h - 0.35, 1.17, 1.44, 1.43, '#cdb58f')
    if (s % 10 === 0) wall(s - 0.16, s + 0.16, d - 1.4, h - 3, 1.52, '#4a3f33')
  }
  for (const s of [2617, 2678, 2729, 2804, 2897, 2986]) {
    const p = q(s, road.width(s) + 8, -1.76)
    const radius = 6.12
    for (let j = 0; j < 24; j++) {
      const a = (j * Math.PI) / 12,
        b = ((j + 1) * Math.PI) / 12
      const v = side(p, radius, a),
        w = side(p, radius, b)
      quad('stone', v, w, plus(w, 15), plus(v, 15), '#e6d6bf', 0.41, 3)
      if (j % 2) box(plus(v, 14.92), a, 1.2, 1.36, 1.48, '#cfb58d')
    }
  }
  // Stone garden behind the fortress. Keep alleys between groups of roofs.
  for (let j = 0; j < 62; j++) {
    const s = 2565 + j * 7.5,
      a = orient(s)
    const p = q(s, 23 + rnd() * 18, -2.2)
    if (!clear(p, 20)) continue
    const h = 8 + rnd() * 9
    box(p, a, 14, 2.7, 12, '#879757')
    for (let k = 0; k < 3; k++) {
      const l = side(p, h * 0.4, a + 1.04 * k),
        r = side(p, -h * 0.4, a + 1.04 * k)
      quad('foliage', l, r, plus(r, h), plus(l, h))
    }
  }
  for (let s = 2550; s < 3200; s += 21) {
    const a = orient(s)
    for (let j = 0; j < 3; j++) {
      const p = q(s, 49 + j * 23, -6)
      if (!clear(p, 22)) continue
      const h = 16 + rnd() * 9
      box(p, a, 16, h, 19, '#f2e2c7', 'face2')
      box(plus(p, h), a, 16.6, 0.73, 19.6, '#cdaf8a')
      box(plus(p, h + 0.72), a, 13, 2, 15, j % 2 ? '#a7694f' : '#917357')
    }
  }
  // Facades with recessed storeys, balconies, cornices and rooftop services.
  for (let s = 0; s < L; s += 26) {
    sector = 24 + Math.floor(s / 560)
    for (const r of [-1, 1]) {
      if (
        s < 287 ||
        s > 5690 ||
        (s < 540 && r === 1) ||
        (s > 2530 && s < 3040 && r === 1) ||
        (r < 0 && s > 4110) ||
        (s > 5080 && r === 1 && s < 5300)
      )
        continue
      const old = s > 2190 && s < 4120
      const d = (old ? 21 : 33) + rnd() * 7
      const base = q(s, d * r, -3)
      if (!clear(base, old ? 17 : 23)) continue
      const a = orient(s)
      const h = old ? 16 + Math.floor(rnd() * 3) * 3.2 : 22 + Math.floor(rnd() * 6) * 4.18
      const kind = Math.floor(rnd() * (old ? 3 : 6)),
        w = old ? 18 : 25,
        l = 22 + rnd() * 4
      // On tight bends even a clear centre can put the balcony over the road.
      if (!clear(base, Math.hypot(w, l) / 2 + (old ? 7 : 8))) continue
      box(base, a, w, h, l, '#fff', 'face' + kind, 1, Math.max(1, h / 20))
      for (const j of [6, h - 0.83, h]) box(plus(base, j), a, w + 1.24, 0.43, l + 0.82, '#e0ceaf')
      if (kind <= 3) {
        for (let j = 9; j < h - 1; j += 4.25) {
          box(plus(side(base, -r * w * 0.5, a), j), a, 1.65, 0.28, l * 0.96, '#c6b8a0')
          for (let k = -1; k <= 1; k++)
            box(plus(forward(side(base, -r * (w / 2 + 0.78), a), k * 7, a), j), a, 0.1, 1, 4.6, '#6c6456')
        }
        for (const j of [-0.48, 0.48])
          box(forward(side(base, -r * w * 0.5, a), l * j, a), a, 0.97, h, 0.88, '#ebe1ce')
      }
      box(plus(base, h + 0.29), a, w * 0.75, 1.84, l * 0.71, '#adaaa3')
      box(plus(base, h + 2.11), a, w * 0.46, 1.18, l * 0.32, '#a59c8c')
    }
  }
  sector = -1
  // Distant blocks break up the roofline without adding meshes to close cameras.
  for (let j = 0; j < 840; j++) {
    const s = rnd() * 3100 - 2590,
      d = rnd() * 1220 - 50
    const p = district(s, d, -5)
    if ((s > -240 && s < 220 && d < 196) || !clear(p, 78)) continue
    const H = (s < -1400 ? 30 : 61) * rnd() + 14
    box(
      p,
      coast + rnd() * 0.17,
      28,
      H,
      27 + rnd() * 15,
      '#eee9df',
      'face' + Math.floor(rnd() * 6),
      2,
      Math.ceil(H / 19)
    )
    box(plus(p, H), coast, 23, 3, 26, '#cac5b9')
  }
  for (let s = 0; s < L; s += 9) {
    sector = 37 + Math.floor(s / 650)
    for (const r of [-1, 1]) {
      if (s < 276 || s > 5720 || (s < 535 && r === 1) || (s > 2530 && s < 2990 && r === 1) || rnd() > 0.72)
        continue
      const p = q(s, r * (road.width(s) + 3 + rnd() * 5), -0.46)
      if (!clear(p, 9.8)) continue
      const a = rnd() * Math.PI,
        h = 6 + rnd() * 7
      box(p, a, 0.46, h * 0.74, 0.49, '#5a4a37')
      for (let j = 0; j < 3; j++) {
        const angle = a + j * 1.047
        const l = side(p, h * 0.46, angle),
          b = side(p, -h * 0.46, angle)
        quad(
          'foliage',
          plus(l, h * 0.25),
          plus(b, h * 0.25),
          plus(b, h * 1.23),
          plus(l, h * 1.23),
          j === 0 ? '#d4dbb6' : '#fff'
        )
      }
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
    update(eye: Point, map: boolean) {
      sky.position.copy(eye)
      for (const mesh of meshes) {
        const b = mesh.geometry.boundingSphere!
        mesh.visible = map
          ? mesh.userData.zone < 37
          : eye.distanceTo(b.center) < b.radius + (mesh.userData.zone >= 37 ? 385 : 755)
      }
    },
  }
}
