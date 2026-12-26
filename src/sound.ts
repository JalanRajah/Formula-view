import type { PerspectiveCamera } from 'three'
import { asset, json, clamp, State, Race, Road } from './data'
import { loadMotorBank } from './motorData'
import { DEFAULT_VOLUME, dspModule, kernel, limiter, masterGain, Receiver } from './receiver'

type Loop = { file: string; rights: string; gain?: number }
type AudioOverrides = { engine?: Loop & { baseRpm: number }; crowd?: Loop }
type Bank = Awaited<ReturnType<typeof loadMotorBank>>
type Send = (message: unknown) => void
// These buffers belong exclusively to the audio pipeline. Never detach the
// telemetry used by Trace, or the next video frame will lose every car.
function buffers(value: unknown, unique = new Set<ArrayBuffer>()) {
  if (ArrayBuffer.isView(value)) unique.add(value.buffer as ArrayBuffer)
  else if (value && typeof value === 'object') {
    for (const x of Object.values(value)) if (typeof x === 'object') buffers(x, unique)
  }
  return unique
}
export class Sound {
  ctx?: AudioContext
  private master?: GainNode
  private bank?: Promise<Bank | undefined>
  private send?: Send
  private playing = false
  private receiver = new Receiver()
  private last = 0
  private rate = 1
  private lastAt = -Infinity
  private lastVolume = -1
  private engineMix?: GainNode
  stands?: GainNode
  sampleRpm = 1
  voices: { sample: AudioBufferSourceNode; volume: GainNode; pan: StereoPannerNode }[] = []
  enabled = false
  volume = DEFAULT_VOLUME
  radio = 1
  private ducked = false
  duck(active: boolean) {
    if (this.ducked === active) return
    this.ducked = active
    this.level()
  }
  motor = 1
  wind = 1
  rivals = 1
  crowd = true
  onError?: () => void

  constructor(
    private race?: Race,
    private road?: Road,
    private telemetry?: ArrayBuffer
  ) {}
  prepare(hz = 48000) {
    if (!this.race || !this.road || !this.telemetry) return
    this.bank = loadMotorBank(this.race, this.road, this.telemetry, hz).catch((error) => {
      console.warn('Baku engine data', error)
      return undefined
    })
  }

  private async attach(ctx: AudioContext, out: GainNode) {
    if (!this.race) return
    if (!this.bank || ctx.sampleRate !== 48000) this.prepare(ctx.sampleRate)
    const bank = await this.bank
    this.bank = undefined
    if (!bank) throw Error('Could not load engine data')
    const bus = (this.engineMix = ctx.createGain())
    bus.connect(out)
    try {
      await dspModule((url) => ctx.audioWorklet.addModule(url))
      const node = new AudioWorkletNode(ctx, 'baku-motor', {
        numberOfInputs: 0,
        numberOfOutputs: 1,
        outputChannelCount: [2],
      })
      node.onprocessorerror = () => this.onError?.()
      node.port.postMessage(bank, Array.from(buffers(bank)))
      this.send = (m) => node.port.postMessage(m)
      node.connect(bus)
    } catch (err) {
      // Legacy browsers and non-secure LAN origins still use the exact same
      // bank, propagation model and 128-frame processing block.
      console.warn('AudioWorklet unavailable, using buffered rendering', err)
      const field = await kernel(ctx.sampleRate)
      field.take(bank)
      this.send = (m) => field.take(m, ctx.currentTime)
      const node = ctx.createScriptProcessor(2048, 0, 2)
      const channels = [new Float32Array(128), new Float32Array(128)]
      const out = [channels]
      node.onaudioprocess = ({ outputBuffer }) => {
        for (let j = 0; j < outputBuffer.length; j += 128) {
          field.process([], out)
          for (let k = 0; k < 2; k++) outputBuffer.getChannelData(k).set(channels[k], j)
        }
      }
      node.connect(bus)
    }
    this.lastAt = -Infinity
    this.updateMix()
  }

  // Optional project-owner replacements. There is no oscillator or constant
  // gear whine under either the motor bank or a custom engine sample.
  private async loadLoops(ctx: AudioContext, out: GainNode) {
    const config = await json<AudioOverrides>('audio/overrides.json')
    const read = async (slot: Loop) => {
      const f = slot.file
      if (!slot.rights?.trim() || !/^[a-zA-Z0-9_./-]+$/.test(f) || f.includes('..') || f.startsWith('/'))
        throw Error('Invalid sound path or missing rights')
      return ctx.decodeAudioData(await asset('audio/' + f))
    }
    function loop(buf: AudioBuffer, gain: number, to: AudioNode, phase = 0) {
      const source = ctx.createBufferSource(),
        mix = ctx.createGain()
      source.buffer = buf
      source.loop = true
      mix.gain.value = clamp(gain, 0, 2)
      source.connect(mix).connect(to)
      source.start(0, phase * buf.duration)
      return source
    }
    const { engine, crowd } = config
    if (engine) {
      if (!(engine.baseRpm > 0)) throw Error('Expected positive baseRpm')
      const buf = await read(engine)
      this.sampleRpm = engine.baseRpm
      for (let i = 0; i < 6; i++) {
        const volume = ctx.createGain(),
          pan = ctx.createStereoPanner()
        volume.gain.value = 0
        volume.connect(pan).connect(out)
        this.voices.push({ sample: loop(buf, engine.gain ?? 1, volume, i / 6), volume, pan })
      }
    }
    if (crowd) {
      const buf = await read(crowd)
      this.stands = ctx.createGain()
      this.stands.gain.value = 0
      this.stands.connect(out)
      loop(buf, crowd.gain ?? 1, this.stands)
    }
    this.updateMix()
  }
  start() {
    if (this.ctx) {
      if (this.ctx.state !== 'running') void this.ctx.resume()
      return
    }
    let ctx: AudioContext
    try {
      ctx = new AudioContext({ sampleRate: 48000 })
    } catch {
      ctx = new AudioContext()
    }
    this.ctx = ctx
    if (ctx.state !== 'running') void ctx.resume()
    const out = (this.master = ctx.createGain())
    out.gain.value = 0
    out.connect(limiter(ctx))
    void this.attach(ctx, out).catch((e) => {
      console.warn('Baku engines', e)
      this.onError?.()
    })
    void this.loadLoops(ctx, out).catch((e) => console.warn('Optional sound bank', e))
  }
  private level() {
    if (!this.ctx || !this.master) return
    const v =
      this.playing && this.enabled && this.rate <= 4
        ? masterGain(this.volume) * (this.ducked ? 0.09 : 1)
        : 0
    if (v !== this.lastVolume) {
      this.master.gain.setTargetAtTime(v, this.ctx.currentTime, v ? (this.ducked ? 0.022 : 0.065) : 0.019)
      this.lastVolume = v
    }
  }
  updateMix() {
    this.level()
    this.send?.({
      kind: 'mix',
      motor: this.motor,
      wind: this.wind,
      rivals: this.rivals,
      crowd: this.crowd && !this.stands ? 1 : 0,
    })
    if (this.ctx && this.engineMix)
      this.engineMix.gain.setTargetAtTime(this.voices.length ? 0 : 1, this.ctx.currentTime, 0.056)
  }
  toggle() {
    this.enabled = !this.enabled
    if (this.enabled) this.start()
    else this.silence()
  }
  silence() {
    if (!this.playing) return
    this.playing = false
    this.level()
    this.send?.({
      kind: 'clock',
      at: this.ctx!.currentTime,
      t: this.last,
      playing: false,
      rate: this.rate,
      jump: false,
    })
    this.lastAt = -Infinity
  }
  play(
    cars: State[],
    focus: State,
    cam: PerspectiveCamera,
    t: number,
    when?: number,
    mode = 'tcam',
    rate = 1
  ) {
    if (!this.enabled || !this.ctx) return
    const ctx = this.ctx,
      now = when ?? ctx.currentTime
    const seek =
      !Number.isFinite(this.lastAt) ||
      Math.abs(t - this.last - (now - this.lastAt) * this.rate) > 0.34 * Math.max(1, this.rate)
    const resync = seek || rate !== this.rate || now - this.lastAt >= 0.08
    this.playing = true
    this.rate = rate
    this.level()
    if (this.send) {
      const msg = this.receiver.hear(focus, cars.indexOf(focus), cam, mode)
      this.send(msg)
      if (resync) {
        this.last = t
        this.lastAt = now
        this.send({
          kind: 'clock',
          at: now,
          t: t + Math.min(0.2, ctx.outputLatency || 0) * rate,
          playing: true,
          rate,
          jump: seek,
        })
      }
    }
    if (this.stands)
      this.stands.gain.setTargetAtTime(this.crowd && focus.s % 6003 < 320 ? 0.06 : 0, now, 0.22)
    if (!this.voices.length) return
    const pos = cam.position,
      m = cam.matrixWorld.elements
    const nearby = cars
      .filter((x) => x.visible && x !== focus)
      .sort((a, b) => a.pos.distanceTo(pos) - b.pos.distanceTo(pos))
    this.voices.forEach((voice, i) => {
      const car = i === 0 ? focus : nearby[i - 1]
      if (!car || !car.visible) {
        voice.volume.gain.setTargetAtTime(0, now, 0.04)
        return
      }
      const dir = car.pos.clone().sub(pos),
        d = dir.length()
      dir.normalize()
      const v = car.forward.clone().multiplyScalar(car.speed / 3.6)
      if (pos.distanceTo(focus.pos) < 12) v.addScaledVector(focus.forward, -focus.speed / 3.6)
      const doppler = clamp(343 / (343 + v.dot(dir)), 0.76, 1.3)
      const gain =
        (i === 0 ? (0.58 * this.motor) / (1 + d / 160) : (0.39 * this.rivals) / (1 + d / 13)) *
        (0.33 + car.gas * 0.006)
      voice.sample.playbackRate.setTargetAtTime(
        clamp((car.rpm * doppler) / this.sampleRpm, 0.25, 3),
        now,
        0.036
      )
      voice.pan.pan.setTargetAtTime(clamp(dir.x * m[0] + dir.y * m[1] + dir.z * m[2], -1, 1), now, 0.046)
      voice.volume.gain.setTargetAtTime(gain, now, 0.057)
    })
  }
}
