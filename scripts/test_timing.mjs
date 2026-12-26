// Exercise exactly the TypeScript used by the player, with the released binary data.
import { build } from 'esbuild'
import { readFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'

const { outputFiles } = await build({
  stdin: {
    contents:
      "export * from './src/timing'; export * from './src/data';export {gapConflicts,battlePlan} from './src/tower';export {teamBadge} from './src/badges'",
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  loader: { '.css': 'empty' },
  // Headless tests only use the tower's pure timing functions.
  plugins: [
    {
      name: 'skip-dom-icons',
      setup(ctx) {
        ctx.onLoad({ filter: /src\/icons\.ts$/ }, () => ({ contents: 'export const icon = () => ""' }))
      },
    },
  ],
  platform: 'node',
  format: 'esm',
  bundle: true,
  write: false,
})
const {
  gapConflicts,
  battlePlan,
  teamBadge,
  Trace,
  ms,
  rank,
  opponent,
  stints,
  profile,
  gap,
  classification,
  lapSeconds,
  channels,
  keyEvents,
  Road,
  timing,
} = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'))
const r = JSON.parse(readFileSync('public/data/race.json', 'utf8'))
const road = new Road(JSON.parse(readFileSync('public/data/track.json', 'utf8')))
const buf = readFileSync('public/data/telemetry.bin')
const raw = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.length)
const drivers = r.drivers
const by = (n) => drivers.find((d) => d.n === n)
assert.deepEqual([r.session, r.meeting, r.circuit], [11377, 1295, 144])
const traces = drivers.map((d) => new Trace(d, raw, r.hz))
let count = 0
const events = keyEvents(r)
assert.equal(events.length, 30)
const lock = events.find(([, label]) => label === '皮亚斯特里锁死前轮')
assert.equal(lock[0], by(81).cross[38])
assert.equal(lock[3], 81)
for (const [t, , label, n] of events) assert.ok(by(n) && t >= 0 && t <= r.duration, label)
for (const tr of traces) {
  const d = tr.d
  assert.notEqual(opponent(r, d.n, d.n).n, d.n)
  assert.equal(rank(r, d, 0), d.grid)
  assert.equal(d.mini.length, d.cross.length)
  assert.equal(d.traps.length, d.cross.length)
  assert.equal(
    stints(d).reduce((len, [a, b]) => len + b - a + 1, 0),
    d.cross.length
  )
  assert.equal(profile(tr, r, d.cross.length + 1), null)
  let best = Infinity
  for (let k = 1; k <= d.cross.length; k++) {
    const p = profile(tr, r, k)
    const label = d.code + ' L' + k
    assert.equal(p.elapsed[0], 0, label)
    assert.equal(ms(p.elapsed.at(-1)), ms(d.cross[k - 1]) - ms(d.cross[k - 2] || 0), label)
    assert.ok(
      p.elapsed.every((v, i, a) => Number.isFinite(v) && (!i || v >= a[i - 1])),
      label
    )
    assert.ok(
      channels.every((c) => p.points[c].length === 601 && p.points[c].every(Number.isFinite)),
      label
    )
    assert.equal(rank(r, d, k), r.order[k].indexOf(d.n) + 1)
    assert.equal(ms(gap(r, d, k)), ms(d.cross[k - 1]) - ms(by(63).cross[k - 1]))
    if (!d.deleted.includes(k)) best = Math.min(best, lapSeconds(d, k))
    count++
  }
  assert.equal(lapSeconds(d, d.best), best)
}
assert.equal(count, 976)
assert.equal(stints(by(63)).length, 2)
assert.equal(by(3).pits[0].duration, 20.802)
assert.equal(by(5).pits[1].duration, 15.275)
assert.equal(lapSeconds(by(3), 46), 105.271)
assert.equal(lapSeconds(by(12), 46), 105.551)
assert.deepEqual(by(3).sectors[45], [37.411, 43.154, 24.706])
assert.deepEqual(by(12).sectors[45], [37.551, 42.992, 25.008])
assert.deepEqual(
  [3, 12].map((n) => gap(r, by(n), 46)),
  [0.523, 11.199]
)
assert.deepEqual(
  [3, 12].map((n) => rank(r, by(n), 46)),
  [2, 5]
)
assert.deepEqual(by(87).sectors[27][0], null)
assert.deepEqual(by(43).sectors[35][0], null)
assert.deepEqual(
  classification(r, false)
    .slice(0, 15)
    .map((d) => d.n),
  r.order[51]
)
const official = [63, 3, 6, 16, 12, 44, 41, 31, 87, 55, 27, 30, 81, 11, 5, 77, 43, 10, 1, 23, 14, 18]
assert.deepEqual(
  classification(r, true).map((d) => d.n),
  official
)
assert.deepEqual(
  timing(
    traces.map((tr) => tr.sample(5280, road)),
    5280,
    r
  )
    .slice(-6)
    .map((s) => s.driver.n),
  official.slice(-6)
)
assert.deepEqual(
  timing(
    traces.map((tr) => tr.sample(r.duration, road)),
    r.duration,
    r
  ).map((s) => s.driver.n),
  official
)
console.log(
  'Verified ' +
    count +
    ' laps across 22 drivers, all distance profiles, positions, best laps, pit precision, incidents, flag order and final standings.'
)

// The replay and the tower must derive the same status after a backwards seek.
const atTime = (t) =>
  timing(
    traces.map((tr) => tr.sample(t, road)),
    t,
    r
  )
const plan = battlePlan(r)
assert.ok(plan.length > 0)
for (const { start, end } of plan) {
  assert.ok(start >= 60 && start < end && end <= drivers[0].end)
  for (const [a, b] of r.sc) assert.ok(start >= b + 40 || end <= a - 45)
}
for (const [t, iv] of [
  [5879, 0.4],
  [5701, 0.62],
]) {
  const duel = plan.find((slot) => slot.start <= t && slot.end > t)
  assert.equal(duel?.place, 0)
  const [a, b] = atTime(t)
  assert.equal(duel.pair, a.driver.n * 100 + b.driver.n)
  assert.equal(b.interval, iv)
}
assert.deepEqual(
  atTime(13.43)
    .slice(1, 3)
    .map((x) => x.driver.code),
  ['PIA', 'LEC']
)
assert.equal(gapConflicts(atTime(13.43)).has(1), false)
assert.ok([1, 2, 3, 4].every((i) => gapConflicts(atTime(11.46)).has(i)))
for (const mode of [0, 1, 2]) {
  const marks = drivers.map((d) => teamBadge(d.team, mode))
  assert.ok(marks.every((mark) => mark.includes('<svg') && mark.includes('data-team-mark=')))
  assert.equal(new Set(marks).size, 11)
  assert.notEqual(teamBadge(by(3).team, mode), teamBadge(by(30).team, mode))
}
console.log('Checked ' + plan.length + ' battle windows, opening overlaps and 33 team badge states.')
