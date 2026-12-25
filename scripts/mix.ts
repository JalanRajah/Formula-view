// Build-time only. Render the same six voice scene in the browser on a
// sample clock. No sound recordings, custom banks or external assets.
import { PerspectiveCamera } from 'three'
import { Road, Race, Trace, asset, json } from '../src/data'
import { Sound } from '../src/sound'
import { cameraList, World } from '../src/scene'
type Take = [string, number, number, number, number]
export async function render(takes: Take[], fps: number) {
  const hz = 48000
  const frames = takes.reduce((n, row) => n + Math.round(row[3] * fps), 0)
  const ctx = new OfflineAudioContext(2, Math.round((hz * frames) / fps), hz)
  const [race, line, buf] = await Promise.all([
    json<Race>('data/race.json'),
    json<number[][]>('data/track.json'),
    asset('data/telemetry.bin'),
  ])
  const traces = race.drivers.map((d) => new Trace(d, buf, race.hz))
  const road = new Road(line)
  // Use the camera director without creating a second WebGL renderer.
  const director: World = Object.assign(Object.create(World.prototype), {
    road,
    zoom: 1,
    look: 0,
    orbit: -0.76,
    tilt: 0.26,
    camera: new PerspectiveCamera(46, 16 / 9, 0.07, 3650),
  })
  const sound = new Sound()
  sound.start(ctx)
  sound.enabled = true
  let offset = 0
  for (const [key, number, start, length, speed] of takes) {
    const index = race.drivers.findIndex((d) => d.n === number)
    const mode = cameraList[(Number(key) + 9) % 10]
    const steps = Math.round(length * fps) * 3
    for (let i = 0; i < steps; i++) {
      const t = start + (i * speed) / (fps * 3)
      const cars = traces.map((tr) => tr.sample(t, road))
      director.pose(cars[index], t, mode, false)
      sound.play(cars, cars[index], director.camera, t, offset++ / (fps * 3))
    }
  }
  const mix = await ctx.startRendering()
  const pcm = new Int16Array(mix.length * 2)
  for (const ch of [0, 1]) {
    const a = mix.getChannelData(ch)
    for (let i = 0; i < a.length; i++) {
      const fade = Math.min(1, i / (hz * 0.04), (a.length - i) / (hz * 0.22))
      pcm[2 * i + ch] = Math.round(32767 * Math.max(-1, Math.min(1, a[i] * fade)))
    }
  }
  const bytes = new Uint8Array(pcm.buffer)
  let output = ''
  for (let i = 0; i < bytes.length; i += 16384)
    output += String.fromCharCode(...bytes.subarray(i, i + 16384))
  return btoa(output)
}
