import { clamp, Driver, Race, Trace, lap } from './data'
export const ms = (v: number) => Math.round(v * 1000)
export const begin = (d: Driver, k: number) => (k === 1 ? 0 : d.cross[k - 2])
export function lapSeconds(d: Driver, k: number) {
  if (k < 1 || k > d.cross.length) return null
  return (ms(d.cross[k - 1]) - ms(begin(d, k))) / 1000
}
export function rank(r: Race, d: Driver, k: number) {
  return r.order[k]?.indexOf(d.n) + 1 || null
}
export function gap(r: Race, d: Driver, k: number) {
  if (k === 0) return 0
  const first = r.drivers.find((x) => x.n === r.order[k][0])!
  return k > d.cross.length ? null : (ms(d.cross[k - 1]) - ms(first.cross[k - 1])) / 1000
}
export function progress(d: Driver, t: number) {
  const k = lap(d, t)
  if (k > d.cross.length || t >= d.cross.at(-1)!) return d.cross.length
  return k - 1 + clamp((t - begin(d, k)) / (d.cross[k - 1] - begin(d, k)), 0, 1)
}
export const CELLS = 600
export const channels = ['speed', 'gas', 'brake', 'gear', 'rpm'] as const
export type Channel = (typeof channels)[number]
// Use the fitted, monotonically increasing cumulative distance. Never interpolate
// past a retired car's last complete lap or across the pit-lane wrap.
export function profile(tr: Trace, r: Race, k: number) {
  const d = tr.d,
    seconds = lapSeconds(d, k)
  if (seconds === null) return null
  const start = begin(d, k),
    end = d.cross[k - 1],
    dist = tr.dist
  const elapsed: number[] = [],
    points: Record<Channel, number[]> = { speed: [], gas: [], brake: [], gear: [], rpm: [] }
  const last = Math.min(d.size - 1, Math.ceil(end * r.hz))
  let i = Math.floor(start * r.hz)
  for (let j = 0; j <= CELLS; j++) {
    const s = (k - 1 + j / CELLS) * r.length
    while (i < last - 1 && dist[i + 1] < s) i++
    const u = clamp((s - dist[i]) / Math.max(0.000001, dist[i + 1] - dist[i]), 0, 1)
    const sec = j === 0 ? 0 : j === CELLS ? seconds : clamp((i + u) / r.hz - start, 0, seconds)
    elapsed.push(sec)
    const f = clamp((start + sec) * r.hz, 0, d.size - 1.001),
      idx = Math.floor(f)
    for (const key of channels) {
      const a = tr[key],
        v = a[idx] + (a[idx + 1] - a[idx]) * (f - idx)
      points[key].push(key === 'gear' ? a[idx] : key === 'brake' ? (v > 50 ? 100 : 0) : Math.round(v))
    }
  }
  return { d, k, seconds, start, end, elapsed, points }
}
export function stints(d: Driver) {
  // A timed transit can split one continuous tyre run. Never count a
  // pass-through as a tyre change if the compound and age are continuous.
  const all: Driver['stints'] = []
  for (const [a, b, c, age] of d.stints) {
    const prev = all.at(-1)
    const change = d.pits.some((p) => p.lap === a - 1 && (p.stop != null || p.change != null))
    if (prev && !change && prev[1] === a - 1 && prev[2] === c && age === prev[3] + a - prev[0]) prev[1] = b
    else all.push([a, b, c, age])
  }
  return all
}
export function opponent(r: Race, n: number, vs: number) {
  return (
    r.drivers.find((d) => d.n === vs && vs !== n) ?? r.drivers.find((d) => d.n === (n === 63 ? 3 : 63))!
  )
}
export function classification(r: Race, post: boolean) {
  return r.drivers
    .slice()
    .sort(
      (a, b) =>
        (post ? (a.rank ?? 99) - (b.rank ?? 99) : 0) ||
        b.cross.length - a.cross.length ||
        a.cross.at(-1)! - b.cross.at(-1)!
    )
}
