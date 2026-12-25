import { Vector3, PerspectiveCamera } from 'three'
import { asset, json, clamp, State } from './data'
type Loop = { file: string; rights: string; gain?: number }
type AudioOverrides = { engine?: Loop & { baseRpm: number }; crowd?: Loop }
interface Engine {
  tone: OscillatorNode
  synthesized: GainNode
  sample?: AudioBufferSourceNode
  whine: OscillatorNode
  volume: GainNode
  pan: StereoPannerNode
  filter: BiquadFilterNode
}
// Default bank uses no recordings. Oscillator frequency follows engine revolutions, with three
// firing impulses per revolution plus lower orders, intake and a gearbox tone.
export class Sound {
  ctx?: AudioContext | OfflineAudioContext
  master?: GainNode
  noise?: GainNode
  stands?: GainNode
  sampleRpm = 1
  enabled = false
  volume = 0.46
  crowd = true
  voices: Engine[] = []
  // Start synthesized audio immediately. Cross-fade only once an optional
  // licensed local loop has been successfully decoded after the user gesture.
  private async loadLoops(ctx: AudioContext, out: GainNode) {
    const config = await json<AudioOverrides>('audio/overrides.json')
    const read = async (slot: Loop) => {
      const f = slot.file
      if (!slot.rights?.trim() || !/^[a-zA-Z0-9_./-]+$/.test(f) || f.includes('..') || f.startsWith('/'))
        throw Error('Invalid sound path or missing rights')
      return ctx.decodeAudioData(await asset('audio/' + f))
    }
    const loop = (buf: AudioBuffer, volume: number, to: AudioNode, phase = 0) => {
      const source = ctx.createBufferSource(),
        mix = ctx.createGain()
      source.buffer = buf
      source.loop = true
      mix.gain.value = 0
      source.connect(mix).connect(to)
      source.start(0, phase * buf.duration)
      mix.gain.setTargetAtTime(clamp(volume, 0, 2), ctx.currentTime, 0.12)
      return source
    }
    const { engine, crowd } = config
    if (engine) {
      if (!(engine.baseRpm > 0)) throw Error('Expected positive engine baseRpm')
      const buf = await read(engine)
      this.sampleRpm = engine.baseRpm
      this.voices.forEach((v, i) => {
        v.sample = loop(buf, engine.gain ?? 1, v.filter, i / this.voices.length)
        v.synthesized.gain.setTargetAtTime(0, ctx.currentTime, 0.12)
      })
    }
    if (crowd) {
      const buf = await read(crowd)
      this.stands = ctx.createGain()
      this.stands.gain.value = 0
      this.stands.connect(out)
      loop(buf, crowd.gain ?? 1, this.stands)
    }
  }
  start(offline?: OfflineAudioContext) {
    if (this.ctx) {
      if (this.ctx instanceof AudioContext) void this.ctx.resume()
      return
    }
    const ctx = (this.ctx = offline ?? new AudioContext())
    const comp = ctx.createDynamicsCompressor()
    comp.threshold.value = -14
    comp.ratio.value = 7
    comp.attack.value = 0.003
    comp.connect(ctx.destination)
    const out = (this.master = ctx.createGain())
    out.connect(comp)
    out.gain.value = 0
    for (let i = 0; i < 6; i++) {
      const tone = ctx.createOscillator(),
        whine = ctx.createOscillator()
      const orders = [
        0, 0.18, 0.22, 1, 0.17, 0.26, 0.68, 0.08, 0.07, 0.34, 0.04, 0.06, 0.22, 0.03, 0.02, 0.13, 0.01,
        0.02, 0.06,
      ]
      tone.setPeriodicWave(
        ctx.createPeriodicWave(new Float32Array(orders.length), Float32Array.from(orders))
      )
      whine.type = 'sine'
      const filter = ctx.createBiquadFilter()
      filter.type = 'lowpass'
      filter.Q.value = 0.45
      const over = ctx.createGain()
      over.gain.value = 0.068
      const volume = ctx.createGain(),
        pan = ctx.createStereoPanner()
      volume.gain.value = 0
      const synthesized = ctx.createGain()
      tone.connect(synthesized).connect(filter)
      whine.connect(over).connect(filter)
      filter.connect(volume).connect(pan).connect(out)
      tone.start()
      whine.start()
      this.voices.push({ tone, synthesized, whine, volume, pan, filter })
    }
    const wind = ctx.createBufferSource(),
      buf = ctx.createBuffer(1, ctx.sampleRate * 3, ctx.sampleRate)
    let n = 1295
    const data = buf.getChannelData(0)
    for (let i = 0; i < data.length; i++) {
      n = (n * 16807) % 2147483647
      data[i] = n / 1073741824 - 1
    }
    wind.buffer = buf
    wind.loop = true
    const filter = ctx.createBiquadFilter()
    filter.type = 'bandpass'
    filter.frequency.value = 620
    filter.Q.value = 0.55
    this.noise = ctx.createGain()
    wind.connect(filter).connect(this.noise).connect(out)
    wind.start()
    if (ctx instanceof AudioContext)
      void this.loadLoops(ctx, out).catch((err) => console.warn('Optional sound bank', err))
  }
  toggle() {
    this.enabled = !this.enabled
    if (this.enabled) this.start()
    else this.silence()
  }
  silence() {
    if (this.ctx) this.master!.gain.setTargetAtTime(0, this.ctx.currentTime, 0.033)
  }
  play(cars: State[], focus: State, cam: PerspectiveCamera, t: number, when?: number) {
    if (!this.enabled || !this.ctx) return
    const ctx = this.ctx,
      now = when ?? ctx.currentTime,
      pos = cam.position
    const right = new Vector3().setFromMatrixColumn(cam.matrixWorld, 0)
    const nearby = cars
      .filter((x) => x.visible && x !== focus)
      .sort((a, b) => a.pos.distanceTo(pos) - b.pos.distanceTo(pos))
    this.master!.gain.setTargetAtTime(this.volume, now, 0.064)
    const fans = this.crowd && focus.s % 6003 < 320 ? 0.06 : 0
    this.stands?.gain.setTargetAtTime(fans, now, 0.22)
    this.noise!.gain.setTargetAtTime(0.015 + focus.speed * 0.00031 + (this.stands ? 0 : fans), now, 0.22)
    this.voices.forEach((voice, i) => {
      const car = i === 0 ? focus : nearby[i - 1]
      if (!car) {
        voice.volume.gain.setTargetAtTime(0, now, 0.04)
        return
      }
      const dir = car.pos.clone().sub(pos),
        d = dir.length()
      dir.normalize()
      const relative = car.forward.clone().multiplyScalar(car.speed / 3.6)
      if (pos.distanceTo(focus.pos) < 12) relative.addScaledVector(focus.forward, -focus.speed / 3.6)
      const doppler = clamp(343 / (343 + relative.dot(dir)), 0.76, 1.3)
      const pitch = Math.max(36, car.rpm / 60) * doppler * (1 + 0.003 * Math.sin(t * 56 + i))
      const gain =
        (i === 0 ? 0.58 : 0.39) *
        (i === 0 ? 1 / (1 + d / 160) : 1 / (1 + d / 13)) *
        (0.33 + car.gas * 0.006)
      voice.tone.frequency.setTargetAtTime(pitch, now, 0.036)
      voice.sample?.playbackRate.setTargetAtTime(clamp((60 * pitch) / this.sampleRpm, 0.25, 3), now, 0.036)
      voice.whine.frequency.setTargetAtTime(450 + car.speed * 5.6 * doppler, now, 0.04)
      voice.pan.pan.setTargetAtTime(clamp(dir.dot(right) * (i === 0 ? 0.55 : 1), -1, 1), now, 0.046)
      voice.volume.gain.setTargetAtTime(gain, now, 0.057)
      voice.filter.frequency.setTargetAtTime(540 + (950 + car.gas * 31) / (1 + d / 58), now, 0.078)
    })
  }
}
