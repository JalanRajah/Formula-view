// Run with the same Node 22.7+ TypeScript support as clearance.py.
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { createHash } from 'node:crypto'
import { Vector3 } from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { Road, Trace, timing, straightMode } from '../src/data.ts'
import { armSolver, frontAngle } from '../src/driver.ts'
import { existsSync } from 'node:fs'

const read = (p) => readFileSync('public/' + p)
const race = JSON.parse(read('data/race.json'))
const track = new Road(JSON.parse(read('data/track.json')))
const raw = read('data/telemetry.bin')
const bytes = raw.buffer.slice(raw.byteOffset, raw.byteOffset + raw.byteLength)
const fleet = race.drivers.map((d) => new Trace(d, bytes, race.hz, race.sc))
const at = (n, t) => fleet.find((d) => d.d.n === n).sample(t, track)
// Compare all untouched channels with the previous timing release.
for (const d of race.drivers) raw.fill(0, d.offset + d.size * 4, d.offset + d.size * 6)
assert.equal(
  createHash('sha256').update(raw).digest('hex'),
  'c6de76709fb9e9c45c322fc5c40840ffe4fd507fe806b6fec49f402b440cbfc1'
)
const t = 2820
const field = timing(
  fleet.map((tr) => tr.sample(t, track)),
  t,
  race
).filter((x) => x.visible)
assert.equal(field.length, 20)
assert.deepEqual(
  field.slice(0, 4).map((r) => r.driver.code),
  ['RUS', 'PIA', 'VER', 'HAD']
)
assert.ok(at(3, 2820).d < -1 && at(3, 2822.88).d > 2 && at(3, 2825.2).d < 0)
assert.ok(at(3, 2822.88).steer > 0.04 && at(3, 2849.8).steer < -0.04)
assert.ok(at(63, 5845.4).gear === 6 && at(63, 5850.1).gear === 1 && at(63, 5852.8).gas === 100)
assert.ok(at(43, 4060.3).d > at(10, 4060.3).d + 2)
const pia = at(81, 4622),
  had = at(6, 4622)
assert.ok(pia.d > had.d + 3 && pia.slip === 1 && had.slip === 0 && pia.brake && had.brake)
assert.equal(pia.frontS, at(81, 4622.3).frontS)
assert.ok(at(81, 4624.8).d < -3 && at(6, 4624.8).d > 0 && at(81, 4624.8).slip === 0)
assert.ok(at(6, 4625.2).s > at(81, 4625.2).s)
for (const s of [100, 710, 750, 14000, 3480, 4746, 6003 + 275])
  assert.equal(straightMode(s, 300, 100, 0, false), 0)
for (const s of [800, 1250, 4880, 5900, 6019]) {
  assert.equal(straightMode(s, 300, 100, 0, false), 1)
  assert.equal(straightMode(s, 300, 100, 0, true), 0)
  assert.equal(straightMode(s, 300, 100, 1, false), 0)
}
const rus = at(63, 5881.55),
  ver = at(3, 5881.55)
assert.ok(rus.d - ver.d > 2 && Math.abs(rus.s - ver.s - 19) < 1)
assert.ok(frontAngle(0.15, true) > frontAngle(0.15, false))
assert.ok(frontAngle(-0.15, true) > frontAngle(-0.15, false))
if (!existsSync('public/models/cars/teams.json')) {
  assert.ok(read('models/field.glb').toString('utf8', 0, 4) === 'glTF')
  assert.ok(read('models/formula.glb').toString('utf8', 0, 4) === 'glTF')
  console.log(
    'Verified trajectories, telemetry, steering, overview and stock model files. Joint tests require the optional car pack.'
  )
  process.exit(0)
}
const { mergeCar } = await import('../src/merge.ts')
// The rig test needs joint transforms and the merged geometry only.
globalThis.self = globalThis
globalThis.createImageBitmap = async () => ({})
globalThis.ProgressEvent = class {}
const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const teams = new Set(Object.values(JSON.parse(read('models/cars/teams.json'))).map((row) => row.team))
let tested = 0
for (const team of teams) {
  const glb = read('models/cars/' + team + '_lod0.glb')
  const scene = mergeCar(
    (await loader.parseAsync(glb.buffer.slice(glb.byteOffset, glb.byteOffset + glb.byteLength), '')).scene
  )
  const wheel = scene.getObjectByName('steering_wheel'),
    rest = wheel.quaternion.clone()
  for (const side of ['L', 'R']) {
    const solver = armSolver(scene, side)
    assert.ok(solver, team + ' arm ' + side)
    const upper = scene.getObjectByName('upperarm_' + side)
    const lower = scene.getObjectByName('forearm_' + side)
    const grip = scene.getObjectByName('grip_' + side)
    for (let i = -25; i <= 25; i++) {
      wheel.quaternion.copy(rest)
      wheel.rotateZ((i * 2.85) / 25)
      solver()
      const end = (bone) => bone.localToWorld(new Vector3(0, 0, bone.userData.length))
      assert.ok(end(upper).distanceTo(lower.getWorldPosition(new Vector3())) < 0.001)
      assert.ok(end(lower).distanceTo(grip.getWorldPosition(new Vector3())) < 0.001)
      tested++
    }
  }
}
console.log(
  'Verified reference telemetry, overview, trajectory, steering, and',
  tested,
  'arm poses across',
  teams.size,
  'teams.'
)
