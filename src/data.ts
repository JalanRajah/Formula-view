import { Vector3, MathUtils } from 'three'
export interface Driver {
  n: number
  code: string
  name: string
  team: string
  color: string
  grid: number
  cross: number[]
  rank: number | null
  points: number
  dnf: boolean
  gap: number | null
  penalty: number
  end: number
  sectors: (number | null)[][]
  stints: [number, number, string, number][]
  pits: {
    lap: number
    exit: number
    duration: number
    stop: number | null
    change?: number
    box?: number
  }[]
  position: [number, number][]
  gaps: [number, number | string | null, number | string | null][]
  offset: number
  size: number
}
export interface Race {
  drivers: Driver[]
  length: number
  hz: number
  duration: number
  order: number[][]
  flags: [number, string][]
  sc: [number, number][]
  weather: number[][]
  overtakes: number[][]
}
declare global {
  interface Window {
    BAKU?: Record<string, string>
  }
}
export async function asset(file: string): Promise<ArrayBuffer> {
  const embedded = window.BAKU?.[file]
  if (embedded) {
    const gz = Uint8Array.from(atob(embedded), (ch) => ch.charCodeAt(0))
    const input = new Blob([gz]).stream().pipeThrough(new DecompressionStream('gzip'))
    return new Response(input).arrayBuffer()
  }
  const res = await fetch('./' + file)
  if (!res.ok) throw Error(file + ' ' + res.status)
  return res.arrayBuffer()
}
export async function json<T>(file: string): Promise<T> {
  return JSON.parse(new TextDecoder().decode(await asset(file)))
}
export const L = 6003,
  wrap = (s: number) => ((s % L) + L) % L,
  clamp = MathUtils.clamp,
  mix = MathUtils.lerp
export const turns = [
  300, 642, 1514, 1740, 2070, 2134, 2529, 2725, 2754, 2785, 2834, 2892, 3298, 3526, 3752, 4114, 4306, 4547,
  4702, 5018,
]
export const compound = (t: string) =>
  ({ S: '#ff394a', M: '#ffd337', H: '#f3f5fd', I: '#4ccc79', W: '#508dec' })[t[0]] || '#adabc1'
export function area(s: number) {
  const k = wrap(s)
  let i = turns.findIndex((v) => Math.abs(v - k) < 44)
  if (i >= 0) return 'TURN ' + String(i + 1).padStart(2, '0')
  return k < 296 || k > 5600
    ? 'PIT STRAIGHT'
    : k < 1550
      ? 'AZADLIQ'
      : k < 2510
        ? 'OLD CITY'
        : k < 3000
          ? 'CASTLE SECTION'
          : k < 3780
            ? 'ISTIGLALIYYAT'
            : k < 4280
              ? 'AZNEFT'
              : 'BOULEVARD'
}
function cubic(a: number, b: number, c: number, d: number, t: number) {
  return b + 0.5 * t * (c - a + t * (2 * a - 5 * b + 4 * c - d + t * (3 * (b - c) + d - a)))
}
export class Road {
  constructor(public line: number[][]) {}
  interp(s: number, axis: number) {
    const x = wrap(s),
      i = Math.floor(x)
    return cubic(
      this.line[(i + L - 1) % L][axis],
      this.line[i][axis],
      this.line[(i + 1) % L][axis],
      this.line[(i + 2) % L][axis],
      x - i
    )
  }
  center(s: number) {
    return new Vector3(this.interp(s, 0), this.interp(s, 2), -this.interp(s, 1))
  }
  width(s: number) {
    return this.interp(s, 3)
  }
  dir(s: number, span = 2.4) {
    return this.center(s + span)
      .sub(this.center(s - span))
      .normalize()
  }
  yaw(s: number) {
    const v = this.dir(s)
    return Math.atan2(v.x, v.z)
  }
  at(s: number, d = 0, h = 0) {
    const p = this.center(s),
      t = this.dir(s, 1)
    return p.set(p.x + d * t.z, p.y + h, p.z - d * t.x)
  }
}
export function last<T extends [number, ...unknown[]] | number[]>(a: T[], t: number) {
  let lo = 0,
    hi = a.length
  while (lo < hi) {
    const m = (lo + hi) >> 1
    if (a[m][0] <= t) lo = m + 1
    else hi = m
  }
  return a[lo - 1] as T | undefined
}
export function lap(d: Driver, t: number) {
  const i = d.cross.findIndex((x) => t < x)
  return i < 0 ? Math.min(51, d.cross.length + (d.dnf ? 1 : 0)) : i + 1
}
export class Trace {
  dist: Float32Array
  side: Int16Array
  speed: Uint16Array
  rpm: Uint16Array
  gear: Uint8Array
  gas: Uint8Array
  brake: Uint8Array
  constructor(
    public d: Driver,
    buf: ArrayBuffer,
    public hz: number
  ) {
    const { offset: o, size: n } = d
    this.dist = new Float32Array(buf, o, n)
    this.side = new Int16Array(buf, o + n * 4, n)
    this.speed = new Uint16Array(buf, o + n * 6, n)
    this.rpm = new Uint16Array(buf, o + n * 8, n)
    this.gear = new Uint8Array(buf, o + n * 10, n)
    this.gas = new Uint8Array(buf, o + n * 11, n)
    this.brake = new Uint8Array(buf, o + n * 12, n)
  }
  index(t: number) {
    return clamp(t * this.hz, 0, this.d.size - 1.001)
  }
  motion(t: number) {
    const f = this.index(Math.min(t, this.d.end)),
      i = Math.floor(f),
      u = f - i
    const read = (a: Float32Array | Int16Array) =>
      cubic(a[Math.max(i - 1, 0)], a[i], a[i + 1], a[Math.min(i + 2, a.length - 1)], u)
    const extra = t > this.d.end && !this.d.dnf ? (Math.min(2, t - this.d.end) * this.speed[i]) / 3.6 : 0
    // Short lateral fit for LAW alongside COL. The wide rear tyres of
    // the detailed cars just touched after cubic interpolation (no change to s).
    const clearance =
      this.d.n === 30 && Math.abs(t - 4065.04) < 2 ? 0.08 * Math.exp(-((t - 4065.04) ** 2) / 0.16) : 0
    return { s: read(this.dist) + extra, d: read(this.side) * 0.01 + clearance }
  }
  sample(time: number, road: Road) {
    const t = clamp(time, 0, this.d.end),
      f = this.index(t),
      i = Math.floor(f)
    const { s, d } = this.motion(time)
    const at = (offset: number) => {
      const q = this.motion(clamp(t + offset, 0, this.d.end))
      return road.at(q.s, q.d)
    }
    const pos = road.at(s, d, 0.026)
    const tangent = road.dir(s),
      v = at(0.115).sub(at(-0.115))
    const forward = v.lengthSq() > 1 ? v.normalize().lerp(tangent, 0.22).normalize() : tangent
    const speed = mix(this.speed[i], this.speed[i + 1], f - i)
    const a = road.dir(s - 3),
      b = road.dir(s + 3)
    const steer = clamp(Math.atan2(a.z * b.x - a.x * b.z, a.dot(b)) * 0.57, -0.5, 0.5)
    const n = lap(this.d, t)
    const onOldTyres = this.d.pits.some((p) => p.lap === n - 1 && p.change && t < p.change)
    const tyreLap = onOldTyres ? n - 1 : n
    const stint = this.d.stints.find(([a, b]) => tyreLap >= a && tyreLap <= b) || this.d.stints.at(-1)!
    const finished = time >= this.d.end
    const position = last(this.d.position, t)
    const measured = last(this.d.gaps, t)
    // OpenF1 position updates can precede intervals by several seconds.
    // Avoid showing a previous rival's split after an order change.
    const gap = measured && (!position || measured[0] >= position[0]) ? measured : undefined
    return {
      driver: this.d,
      s,
      d,
      pos,
      forward,
      steer,
      speed,
      rpm: mix(this.rpm[i], this.rpm[i + 1], f - i),
      gas: this.gas[i],
      brake: this.brake[i],
      gear: this.gear[i],
      compound: stint[2],
      age: stint[3] + tyreLap - stint[0] + 1,
      lap: n,
      pit: d > 8.1,
      finished,
      visible: time < this.d.end + (this.d.dnf ? 0 : 1.6),
      out: finished && this.d.dnf,
      rank: position?.[1] ?? this.d.grid,
      gap: gap?.[1],
      interval: gap?.[2],
    }
  }
}
export type State = ReturnType<Trace['sample']>
export function timing(rows: State[], t: number, r: Race) {
  const final = t >= r.duration - 0.001
  return rows.slice().sort((a, b) => {
    if (final)
      return (
        (a.driver.rank ?? 100) - (b.driver.rank ?? 100) ||
        b.driver.cross.length - a.driver.cross.length ||
        b.s - a.s
      )
    if (a.out !== b.out) return a.out ? 1 : -1
    if (a.out || (a.finished && b.finished))
      return b.driver.cross.length - a.driver.cross.length || a.driver.end - b.driver.end
    if (a.finished !== b.finished) return a.finished ? -1 : 1
    return a.rank - b.rank || b.s - a.s
  })
}
export function timecode(t: number, ms = false) {
  const x = Math.round(t * (ms ? 1000 : 1)) / (ms ? 1000 : 1)
  return (
    [Math.floor(x / 3600), Math.floor(x / 60) % 60, Math.floor(x) % 60]
      .map((v) => String(v).padStart(2, '0'))
      .join(':') + (ms ? '.' + ('00' + (Math.round(x * 1000) % 1000)).slice(-3) : '')
  )
}
export function laptime(t: number) {
  return Math.floor(t / 60) + ':' + (t % 60).toFixed(3).padStart(6, '0')
}
export const speeds = [0.25, 0.5, 1, 2, 4, 8, 16, 32, 64]
export function keyEvents(r: Race) {
  const events: [number, string, string, number][] = [
    [0, '正赛起步', '22 辆赛车 · 发车直道', 63],
    [6.3, '首弯争夺', '皮亚斯特里在首圈升至第二', 81],
    [r.drivers[0].cross[5] - 2, '追击领奖台', '第 7 圈结束时，维斯塔潘已升至第三', 3],
    [r.sc[0][0], '第一次安全车', '赛会宣布出动安全车', 63],
    [r.drivers[0].pits[0].exit - 19, '领跑者进站', '拉塞尔换上软胎', 63],
    [r.sc[0][1], '恢复比赛', '赛道开放', 81],
    [4059, '1 号弯事故', '赛会记录涉及 NOR、GAS 和 COL', 1],
    [r.sc[1][0], '第二次安全车', '赛会再次出动安全车', 3],
    [r.sc[1][0] + 3, '全场通过维修区', '赛会指令 · 第 36 圈', 63],
    [4178, '维修区车阵', '16 辆赛车经维修区通过', 3],
    [r.sc[1][1], '再度起跑', '距离终点还剩 13 圈', 3],
    [r.drivers[0].cross[45], '最后五圈', '巴库街道上的最后追逐', 63],
    [r.drivers[0].cross[49], '最后一圈', '切到维斯塔潘的车载视角', 3],
    [5876.5, '冲线决胜', '冠亚军相差 0.196 秒', 3],
    [r.duration, '最终成绩', '博托莱托赛后加罚 10 秒，列第 15', 63],
  ]
  for (const d of r.drivers)
    if (d.dnf)
      events.push([d.end - 10, d.code + ' 退赛前', d.name + ' · 完成 ' + d.cross.length + ' 圈', d.n])
  return events.sort((a, b) => a[0] - b[0])
}
