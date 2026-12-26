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
  best: number
  deleted: number[]
  traps: (number | null)[]
  mini: string[][]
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
  messages: [number, number | null, string][]
  radio: [number, number, string][]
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
    const bytes = atob(embedded)
    const gz = new Uint8Array(bytes.length)
    for (let i = 0; i < bytes.length; i++) gz[i] = bytes.charCodeAt(i)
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
// FIA Baku 2026 circuit drawing, normal-grip activation lines. Fade in
// only after the rear axle has passed. No per-car wing sensor in the feed.
export function straightMode(s: number, speed: number, gas: number, brake: number, restricted: boolean) {
  if (restricted || brake || s < turns[1] + 110) return 0
  const m = wrap(s)
  const since =
    m < turns[0]
      ? m + L - turns[18] - 45
      : m > turns[18]
        ? m - turns[18] - 45
        : m < turns[2]
          ? m - turns[1] - 110
          : -1
  const end = m < turns[0] ? turns[0] : m < turns[2] ? turns[2] : turns[0] + L
  return (
    MathUtils.smoothstep(since, 3, 23) *
    MathUtils.smoothstep(end - m, 30, 55) *
    MathUtils.smoothstep(speed, 110, 136) *
    MathUtils.smoothstep(gas, 65, 95)
  )
}

// The aerial shot confirms both front tyres locked before T1 on lap 40.
// Integrate the estimated slip fraction over distance so seeking backwards
// and pausing give the same wheel phase as continuous playback.
export const piaLockStart = 39 * L + 218
export function frontMotion(n: number, s: number) {
  const x = n === 81 ? s - piaLockStart : -1
  const ramp = (v: number) => (v <= 0 ? 0 : v < 8 ? (v * v) / 16 : v - 4)
  return {
    frontS: x > 0 ? s - (ramp(x) - ramp(x - 36)) : s,
    slip: clamp(Math.min(x / 8, (44 - x) / 8), 0, 1),
  }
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
    public hz: number,
    public safety: Race['sc'] = []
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
    // Project the actual path (including its lateral offset) through the
    // wheelbase. A bounded time window avoids amplifying cm quantisation.
    const speed = mix(this.speed[i], this.speed[i + 1], f - i)
    // At walking speeds lateral cleanup of the pit queue isn't a heading.
    // Retain the short sample window and bias the car toward the lane.
    const moving = MathUtils.smoothstep(speed, 40, 85)
    const dt = mix(0.115, clamp(25.2 / Math.max(speed, 1), 0.12, 0.32), moving)
    const prev = at(-dt),
      next = at(dt)
    const tangent = road.dir(s)
    const forward = next.clone().sub(prev)
    if (forward.lengthSq() > 1)
      forward
        .normalize()
        .lerp(tangent, mix(0.22, 0.1, moving))
        .normalize()
    else forward.copy(tangent)
    // Signed curvature of the circumcircle through three successive
    // horizontal positions. Wheel angle is a reconstruction, not a feed.
    const ax = pos.x - prev.x,
      az = pos.z - prev.z,
      bx = next.x - pos.x,
      bz = next.z - pos.z
    const divisor = Math.hypot(ax, az) * Math.hypot(bx, bz) * Math.hypot(ax + bx, az + bz)
    const curvature = divisor > 2 ? (2 * (az * bx - ax * bz)) / divisor : 0
    const steer = clamp(Math.atan(3.395 * curvature), -0.31, 0.31)
    const velocityChange = (j: number) =>
      this.speed[Math.max(0, Math.min(this.speed.length - 1, j + 1))] - this.speed[Math.max(0, j - 1)]
    const acceleration = clamp(
      (mix(velocityChange(i), velocityChange(i + 1), f - i) * this.hz) / (2 * 3.6 * 9.81),
      -5,
      2
    )
    const n = lap(this.d, t)
    const onOldTyres = this.d.pits.some((p) => p.lap === n - 1 && p.change && t < p.change)
    const tyreLap = onOldTyres ? n - 1 : n
    const stint = this.d.stints.find(([a, b]) => tyreLap >= a && tyreLap <= b) || this.d.stints.at(-1)!
    const finished = time >= this.d.end
    const position = last(this.d.position, time)
    const measured = last(this.d.gaps, t)
    // OpenF1 position updates can precede intervals by several seconds.
    // Avoid showing a previous rival's split after an order change.
    const gap = measured && (!position || measured[0] >= position[0]) ? measured : undefined
    return {
      driver: this.d,
      ...frontMotion(this.d.n, s),
      flap: straightMode(
        s,
        speed,
        this.gas[i],
        this.brake[i],
        d > 8.1 || finished || this.safety.some(([a, b]) => a <= t && t < b)
      ),
      s,
      d,
      pos,
      forward,
      steer,
      acceleration,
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
        a.driver.cross.at(-1)! - b.driver.cross.at(-1)!
      )
    if (a.out !== b.out) return a.out ? 1 : -1
    if (a.out || (a.finished && b.finished))
      return (
        b.driver.cross.length - a.driver.cross.length || a.driver.cross.at(-1)! - b.driver.cross.at(-1)!
      )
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
  const driver = (n: number) => r.drivers.find((d) => d.n === n)!
  const change = (n: number, pos: number) => driver(n).position.findLast(([, k]) => k === pos)![0]
  const leader = driver(63),
    lapEnd = leader.cross
  const pit = leader.pits[0]
  const call = (text: string) => r.flags.find(([, s]) => s === text)![0]
  const events: [number, string, string, number][] = [
    [0, '正赛起步', '拉塞尔从杆位发车，维斯塔潘排在第八位。', 63],
    [change(81, 2), '皮亚斯特里升至第二', '首圈计时显示，皮亚斯特里已排在勒克莱尔之前。', 81],
    [change(3, 3), '维斯塔潘进入前三', '从第八位出发，第 7 圈结束时已升至第三。', 3],
    [r.sc[0][0], '第一次安全车', '赛会出动安全车，车阵重新靠拢。', 63],
    [pit.exit - pit.duration, '拉塞尔进站', '领跑者从中性胎换为软胎，出站后仍保持领先。', 63],
    [
      call('LAPPED CARS MAY NOW OVERTAKE THE SAFETY CAR: 77'),
      '博塔斯获准解套',
      '赛会允许 77 号车超过安全车。',
      77,
    ],
    [r.sc[0][1], '第一次安全车结束', '赛会发布赛道恢复畅通指令。', 81],
    [change(3, 2), '维斯塔潘升至第二', '计时记录显示他升至皮亚斯特里之前。', 3],
    [
      lapEnd[34] + 5,
      '1 号弯事故',
      '科拉平托从内侧晚刹，碰到加斯利左侧，加斯利随后撞到诺里斯。回放估算入弯线路，未模拟撞击。',
      1,
    ],
    [r.sc[1][0], '第二次安全车', '赛会再次出动安全车。', 3],
    [
      call('ALL CARS THROUGH THE PIT LANE'),
      '全场通过维修区',
      '赛会要求所有赛车改道，16 辆车有完整通行计时。',
      63,
    ],
    [leader.pits[1].exit - leader.pits[1].duration, '维修区车阵', '16 次通行中，仅劳森有停车计时。', 3],
    [call('ALL CARS USE START/FINISH STRAIGHT'), '恢复使用主直道', '赛会准许车阵重新使用起终点直道。', 63],
    [r.sc[1][1], '第二次安全车结束', '拉塞尔领跑，维斯塔潘紧随其后。', 3],
    [
      driver(81).cross[38],
      '皮亚斯特里锁死前轮',
      '第 40 圈，皮亚斯特里在 1 号弯防守时锁死两只前轮，哈贾尔抓住机会。锁死位置和持续时间为估算。',
      81,
    ],
    [change(6, 3), '哈贾尔重返第三', '第 40 圈结束时，两辆红牛分列第二、第三。', 6],
    [change(12, 5), '安东内利升至第五', '从第十六位发车，计时显示他已排在汉密尔顿之前。', 12],
    [lapEnd[45], '最后五圈', '第 46 圈末，拉塞尔领先维斯塔潘 0.523 秒。', 63],
    [lapEnd[leader.best - 1], '全场最快圈', '拉塞尔第 49 圈跑出 1:44.916。', 63],
    [lapEnd[49], '最后一圈', '第 50 圈末两车相差 0.906 秒。切换到维斯塔潘车载。', 3],
    [leader.end - 5, '冲线决胜', '拉塞尔率先冲线，维斯塔潘仅落后 0.196 秒。', 3],
    [change(41, 7), '林德布拉德升至第七', '最终比奥康早 0.030 秒完成正赛。', 41],
    [r.duration, '最终成绩', '博托莱托赛后加罚 10 秒，由第 13 位降至第 15 位。', 63],
  ]
  for (const d of r.drivers)
    if (d.dnf)
      events.push([
        d.end - 10,
        d.code + ' 退赛前',
        d.name + ' 完成 ' + d.cross.length + ' 圈。回看最后有效遥测前 10 秒。',
        d.n,
      ])
  return events.sort((a, b) => a[0] - b[0])
}
