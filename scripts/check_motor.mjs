// Deterministic, offline exercise of all featured drivers, every camera
// family, end-of-run cutoff and the independent engine and road feeds.
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { build } from 'esbuild'
import { createBaku } from '../public/audio/baku.worklet.js'
import { PerspectiveCamera } from 'three'
const compiled = await build({
  stdin: {
    contents:
      "export {loadMotorBank} from './src/motorData';export {Trace,Road,asset,json} from './src/data';export {Receiver} from './src/receiver'",
    resolveDir: process.cwd(),
    loader: 'ts',
  },
  write: false,
  platform: 'node',
  format: 'esm',
  bundle: true,
})
globalThis.window = {}
globalThis.fetch = async (file) => new Response(await readFile('public/' + file))
const { Road, Trace, asset, json, loadMotorBank, Receiver } = await import(
  'data:text/javascript;base64,' + Buffer.from(compiled.outputFiles[0].contents).toString('base64')
)
const rate = 48000,
  race = await json('data/race.json'),
  road = new Road(await json('data/track.json')),
  buffer = await asset('data/telemetry.bin')
const bank = await loadMotorBank(race, road, buffer, rate)
const out = [[new Float32Array(128), new Float32Array(128)]]
const cam = new PerspectiveCamera(),
  ear = new Receiver()
assert.equal(bank.end.length, 22)
function run(car, mode, t, mix, frames = 125) {
  const engine = createBaku(rate)
  engine.take(bank)
  engine.take({ kind: 'solo', car })
  engine.take({ kind: 'mix', crowd: 0, ...mix })
  const state = new Trace(race.drivers[car], buffer, race.hz).sample(t, road)
  cam.position.copy(state.pos).addScaledVector(state.forward, mode === 'tv' ? 12 : -2)
  cam.position.y += 1.6
  cam.lookAt(state.pos)
  cam.updateMatrixWorld()
  engine.take(ear.hear(state, car, cam, mode))
  engine.take({ kind: 'clock', t, at: 0, rate: 1, playing: true, jump: true })
  let sum = 0
  for (let i = 0; i < frames; i++) {
    engine.process([], out)
    if (i < frames / 2) continue
    for (const ch of out[0]) for (const sample of ch) sum += sample ** 2
  }
  const rms = Math.sqrt(sum / (frames * 128))
  assert(Number.isFinite(rms))
  return rms
}
const feed = { motor: 1, wind: 0, rivals: 0 }
const levels = race.drivers.map((driver, i) => run(i, 'tcam', Math.min(10, driver.end * 0.3), feed))
assert(levels.every((v) => v > 0.001))
console.log('22/22 audible isolated engines, minimum RMS', Math.min(...levels))
for (const mode of ['tcam', 'nose', 'rear', 'visor', 'cockpit', 'tv', 'orbit', 'chase', 'heli', 'map', 'long', 'drone'])
  assert(run(0, mode, 58, feed) > 0.0001, mode)
assert(run(0, 'tcam', 59, { ...feed, motor: 0, wind: 1 }) > 0.001)
assert.equal(run(0, 'tcam', 59, { ...feed, motor: 0 }, 230), 0)
for (const [i, d] of race.drivers.entries())
  if (d.dnf) assert.equal(run(i, 'tcam', d.end + 0.25, feed, 40), 0)
console.log('12/12 listening modes, wind only, zero faders and DNF cutoff passed')
