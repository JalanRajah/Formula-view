// Use the live camera formulae and the exact shipped race buffer without WebGL.
import { build } from 'esbuild'
import { readFileSync } from 'node:fs'
import assert from 'node:assert/strict'
import * as T from 'three'
const { outputFiles } = await build({
  stdin: {
    contents: "export * from './src/director'; export * from './src/data'; export * from './src/receiver'",
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  platform: 'node',
  format: 'esm',
  bundle: true,
  write: false,
})
const { programme, direct, Road, Trace, Receiver, L } = await import(
  'data:text/javascript;base64,' + Buffer.from(outputFiles[0].text).toString('base64')
)
const read = (file) => readFileSync('public/data/' + file)
const race = JSON.parse(read('race.json'))
const road = new Road(JSON.parse(read('track.json')))
const bin = read('telemetry.bin'),
  buf = bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength)
const drivers = race.drivers.map((d) => new Trace(d, buf, race.hz, race.sc))
const ver = drivers.find((tr) => tr.d.n === 3)
const median = (a) => a.sort((x, y) => x - y)[Math.floor(a.length / 2)]
const snap = (n) => +n.toFixed(3)
const length = [],
  byLens = { track: [], heli: [], drone: [], long: [] }
let total = 0,
  laps = 0,
  seams = 0
for (const tr of drivers) {
  const d = tr.d
  let last = null,
    start = 0
  for (let i = 0; i < tr.dist.length && i < tr.hz * d.end; i++) {
    const plan = programme({ s: tr.dist[i], driver: d }, 'tv')
    total++
    if (last && plan.cut !== last.cut) {
      assert.ok(last.cut < plan.cut && plan.cut <= last.cut + 2, d.code + ' cut order at ' + i)
      assert.notEqual(last.lens, plan.lens, 'unnecessary cut ' + i)
      const duration = i / tr.hz - start
      if (start > 0) {
        length.push(duration)
        byLens[last.lens].push(duration)
      }
      start = i / tr.hz
    }
    last = plan
  }
  laps += d.cross.length
  for (const t of d.cross.slice(0, -1)) {
    const a = programme(tr.sample(t - 0.2, road), 'tv'),
      b = programme(tr.sample(t + 0.2, road), 'tv')
    assert.equal(a.cut, b.cut, d.code + ' lap seam')
    seams++
  }
}
console.log(
  JSON.stringify({
    drivers: drivers.length,
    laps,
    total,
    seams,
    completeShots: length.length,
    minimum: snap(Math.min(...length)),
    median: snap(median(length)),
    lens: Object.fromEntries(
      Object.entries(byLens).map(([k, v]) => [k, { count: v.length, median: snap(median(v)) }])
    ),
  })
)
assert.ok(Math.min(...length) >= 5)
const camera = new T.PerspectiveCamera(45, 16 / 9, 0.07, 3650),
  mic = new Receiver()
function pose(tr, t, mode, field = []) {
  const state = tr.sample(t, road)
  const { plan, view } = direct(road, state, t, mode, 1, tr, field)
  const { eye, aim, up, near, fov } = view
  camera.position.copy(eye)
  camera.near = near
  camera.up.copy(up)
  camera.fov = fov
  camera.lookAt(aim)
  camera.updateProjectionMatrix()
  camera.updateMatrixWorld()
  camera.userData.cut = plan.cut
  camera.userData.lens = plan.lens
  const ear = mic.hear(state, 0, camera, mode).ear
  const centre = state.pos
    .clone()
    .add(new T.Vector3(0, 0.5, 0))
    .project(camera)
  return {
    t,
    eye,
    aim,
    up,
    fov,
    ear: ear.id,
    cut: plan.cut,
    lens: plan.lens,
    q: camera.quaternion.clone(),
    centre,
    s: state.s % L,
  }
}
const durations = []
for (const mode of ['tv', 'long', 'drone', 'heli']) {
  let samples = 0
  const maxima = {}
  function metric(key, val, sample) {
    assert.ok(Number.isFinite(val))
    if (!maxima[key] || val > maxima[key].v)
      maxima[key] = { v: snap(val), t: snap(sample.t), s: snap(sample.s), lens: sample.lens }
  }
  for (const [tr, begin, end] of [
    [drivers[0], 0, drivers[0].d.cross[2]],
    [ver, ver.d.cross[11] - 8, ver.d.cross[12] + 6],
    [drivers[0], 3365, 3412],
    [drivers[0], 4170, 4208],
    [ver, 5774, ver.d.end + 1.59],
  ]) {
    let prev
    for (let i = 0; i <= (end - begin) * 30; i++) {
      const t = begin + i / 30
      const field = mode === 'heli' || mode === 'tv' ? drivers.map((other) => other.sample(t, road)) : []
      const current = pose(tr, t, mode, field)
      if (prev && prev.cut === current.cut) {
        assert.equal(prev.ear, current.ear)
        metric('stepM', current.eye.distanceTo(prev.eye), current)
        metric('angleDeg', T.MathUtils.radToDeg(current.q.angleTo(prev.q)), current)
        metric('fovRatio', Math.abs(current.fov / prev.fov - 1), current)
      } else if (prev) {
        assert.equal(mode, 'tv')
        if (tr === ver && t > 1300 && t < 1422) durations.push([snap(t), current.lens, snap(current.s)])
      }
      metric('frameRadius', Math.max(Math.abs(current.centre.x), Math.abs(current.centre.y)), current)
      assert.ok(
        Math.abs(current.centre.z) < 1 &&
          Math.abs(current.centre.x) < 0.86 &&
          Math.abs(current.centre.y) < 0.86
      )
      if (i % 120 === 0) {
        pose(tr, t + 3.7, mode)
        const replayed = pose(tr, t, mode, field)
        assert.ok(
          current.eye.equals(replayed.eye) &&
            current.aim.equals(replayed.aim) &&
            current.fov === replayed.fov
        )
      }
      prev = current
      samples++
    }
  }
  // Conservative regression limits between adjacent frames of the SAME
  // shot at 30 Hz. A cut, teleport or one-frame roll cannot silently pass.
  assert.ok(maxima.stepM.v < 5, mode + ' camera translation')
  assert.ok(maxima.angleDeg.v < 5, mode + ' camera rotation')
  assert.ok(maxima.fovRatio.v < 0.06, mode + ' field of view')
  console.log(JSON.stringify({ mode, samples, maxima }))
}
const lap13 = durations.filter(([t]) => t > ver.d.cross[11] && t < ver.d.cross[12])
assert.equal(lap13.length, 11)
assert.deepEqual(
  lap13.slice(0, 4).map(([, lens]) => lens),
  ['heli', 'track', 'drone', 'long']
)
assert.ok(lap13[1][0] - lap13[0][0] > 14)
assert.ok(lap13[3][0] - lap13[2][0] > 11)
console.log('VER lap 13 cuts (race seconds, lens, metres)', JSON.stringify(durations))
