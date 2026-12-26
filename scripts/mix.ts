// Render the same phase-locked crank textures and spatial propagation as
// the live replay. The sample clock is independent of capture throughput.
import { PerspectiveCamera } from 'three'
import { Road, Race, Trace, asset, json } from '../src/data'
import { loadMotorBank } from '../src/motorData'
import { kernel, limiter, Receiver, masterGain, DEFAULT_VOLUME } from '../src/receiver'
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
    traces,
    zoom: 1,
    look: 0,
    orbit: -0.76,
    tilt: 0.26,
    camera: new PerspectiveCamera(46, 16 / 9, 0.07, 3650),
  })
  const bank = await loadMotorBank(race, road, buf, hz)
  const dest = ctx.createBuffer(2, ctx.length, hz)
  let offset = 0
  const channels = [new Float32Array(128), new Float32Array(128)]
  const outputs = [channels]
  const field = await kernel(hz)
  for (const [key, number, start, length, speed] of takes) {
    const index = race.drivers.findIndex((d) => d.n === number)
    const mode =
      String(key).toLowerCase() === 'u'
        ? 'drone'
        : String(key).toLowerCase() === 'l'
          ? 'long'
          : cameraList[(Number(key) + 9) % 10]
    const count = Math.round((Math.round(length * fps) * hz) / fps)
    const warm = Math.floor((Math.min(1.55, start / speed) * hz) / 128) * 128
    const ear = new Receiver()
    field.take(bank)
    // Prime the exhaust delay lines before cutting to an already-moving car.
    // Run a short silent discontinuity between non-contiguous clips.
    field.take({
      kind: 'clock',
      at: 0,
      t: start - (warm * speed) / hz,
      rate: speed,
      playing: false,
      jump: true,
    })
    for (let i = 0; i < 32; i++) field.process([], outputs)
    for (let j = -warm; j < count; j += 128) {
      if (((j + warm) / 128) % 6 === 0) {
        const t = start + (j * speed) / hz
        const focus = traces[index].sample(t, road)
        director.pose(focus, t, mode, false)
        field.take(ear.hear(focus, index, director.camera, mode))
        field.take({ kind: 'clock', at: 0, t, rate: speed, playing: true, jump: j === -warm })
      }
      field.process([], outputs)
      if (j < 0) continue
      for (let c = 0; c < 2; c++) {
        const a = dest.getChannelData(c)
        for (let k = 0; k < Math.min(128, count - j); k++) {
          const fade = Math.min(1, (j + k) / (hz * 0.016), (count - j - k) / (hz * 0.021))
          a[offset + j + k] = channels[c][k] * fade
        }
      }
    }
    offset += count
  }
  const input = ctx.createBufferSource(),
    level = ctx.createGain()
  input.buffer = dest
  level.gain.value = masterGain(DEFAULT_VOLUME)
  input.connect(level).connect(limiter(ctx))
  input.start()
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
