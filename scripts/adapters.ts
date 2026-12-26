// Integration probe with the self-authored chassis and a generated test impulse.
// The Python harness only supplies fixtures in the isolated test page.
import { Mesh, PerspectiveCamera } from 'three'
import { Race, Trace, Road, asset, json } from '../src/data'
import { Car, model } from '../src/cars'
import { replacements } from '../src/overrides'
import { Sound } from '../src/sound'

export async function check() {
  const race = await json<Race>('data/race.json')
  const [base, low, custom, line, buf] = await Promise.all([
    model('formula'),
    model('field'),
    replacements(race.drivers),
    json<number[][]>('data/track.json'),
    asset('data/telemetry.bin'),
  ])
  const road = new Road(line)
  const rus = race.drivers[0]
  const car = new Car(rus, base, low, custom[0])
  const trace = new Trace(rus, buf, race.hz)
  const cam = new PerspectiveCamera()
  const update = (t: number) => {
    const state = trace.sample(t, road)
    cam.position.copy(state.pos)
    cam.updateMatrixWorld()
    car.update(state, cam.position, true, 'chase', t)
    return state
  }
  const first = update(0)
  const roll = car.wheels[0].rotation.x
  const turns = Array.from({ length: 100 }, (_, i) => 6 + i / 20)
  const selected = update(
    turns.sort((a, b) => Math.abs(trace.sample(b, road).steer) - Math.abs(trace.sample(a, road).steer))[0]
  )
  const parts = [car.cam, car.helmet, car.steering, car.flap].filter(Boolean)
  if (!custom[0] || custom.slice(1).some(Boolean) || car.detail !== custom[0])
    throw Error('override selection')
  if (car.wheels.length !== 4 || car.rotors.length !== 2 || parts.length !== 4) throw Error('pivots')
  if (!car.wheels.every((w) => Math.abs(w.rotation.x - roll) > 10)) throw Error('wheel rotation')
  if (!car.rotors.every((w) => Math.abs(w.rotation.y) > 0.03) || Math.abs(car.steering!.rotation.z) < 0.05)
    throw Error('steering')
  let painted = 0
  car.detail.traverse((o) => {
    if (o instanceof Mesh && o.material.name === 'M_Livery' && o.material.map?.image.width === 2) painted++
  })
  if (!painted) throw Error('texture substitution')
  const sound = new Sound()
  sound.toggle()
  for (let i = 0; i < 250 && !sound.stands; i++) await new Promise((r) => setTimeout(r, 10))
  if (!sound.stands || !sound.voices.every((v) => v.sample?.loop)) throw Error('missing loops')
  const clock = sound.ctx! as AudioContext
  await clock.resume()
  const pitch = async (s: typeof first) => {
    sound.play([s], s, cam, 0)
    await new Promise((r) => setTimeout(r, 250))
    return sound.voices[0].sample!.playbackRate.value
  }
  const a = await pitch(first),
    b = await pitch(selected)
  if (Math.abs(b - a) < 0.01) throw Error('sample rate control')
  await clock.close()
  return {
    wheels: car.wheels.length,
    angle: selected.steer,
    steering: car.steering!.rotation.z,
    painted,
    sampleRates: [a, b],
  }
}
