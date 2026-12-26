// Stock audio for the public build. Generate combustion impulses at the
// observed crank speed, with tuned exhaust modes and road noise. No recordings.
const limit = (x, lo, hi) => Math.min(hi, Math.max(lo, x))
export function createBaku(rate) {
  const mix = { motor: 1, wind: 1, rivals: 1, crowd: 1 }
  let ear,
    running = false,
    clock = 0,
    speed = 1,
    solo,
    hz,
    track,
    cars = [],
    ends
  let air = 0,
    low = 0,
    seed = 2026,
    peak = 0,
    level = 0,
    jumps = 0
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0
    return seed / 2147483648 - 1
  }
  function take(msg) {
    switch (msg.kind) {
      case 'bank': {
        const b = msg.buffer
        hz = msg.hz
        track = msg.length
        ends = msg.end
        cars = msg.drivers.map(({ n, offset: o, size: k }) => ({
          s: new Float32Array(b, o, k),
          v: new Uint16Array(b, o + 6 * k, k),
          rpm: new Uint16Array(b, o + 8 * k, k),
          gear: new Uint8Array(b, o + 10 * k, k),
          throttle: new Uint8Array(b, o + 11 * k, k),
          phase: n / 101,
          prevGear: 0,
          cut: 0,
          u: 0,
          v1: 0,
          v2: 0,
          v3: 0,
          gain: 0,
          flavour: (n % 5) * 0.04 + 0.87,
          idx: 0,
          pan: 0,
          doppler: 1,
        }))
        break
      }
      case 'mix':
        Object.assign(mix, msg)
        break
      case 'ear':
        ear = msg.ear
        break
      case 'clock':
        if (msg.jump) {
          jumps++
          for (const c of cars) {
            c.gain = c.cut = c.prevGear = 0
          }
        }
        running = msg.playing
        speed = msg.rate
        clock = msg.t
        break
      case 'solo':
        solo = msg.car
        break
    }
  }
  function process(_inputs, outputs) {
    const [l, r] = outputs[0]
    l.fill(0)
    r.fill(0)
    if (!running || !ear || !cars.length) return true
    const at = clock * hz,
      focus = ear.feature,
      main = cars[focus]
    let ms = 0
    const pos = main.s[limit(Math.floor(at), 0, main.s.length - 1)]
    let wind = 0
    for (let i = 0; i < cars.length; i++) {
      if ((solo !== undefined && solo !== i) || clock >= ends[i]) continue
      const c = cars[i]
      const p = limit(at, 0, c.s.length - 1.001),
        k = Math.floor(p),
        frac = p - k
      const gap = ((((c.s[k] - pos) % track) + track * 1.5) % track) - track * 0.5
      if (i !== focus && Math.abs(gap) > 160 && c.gain < 0.0001) continue
      const rev = c.rpm[k] + (c.rpm[k + 1] - c.rpm[k]) * frac
      const throttle = c.throttle[k] / 100
      const approach = (main.v[limit(Math.floor(at), 0, main.v.length - 1)] - c.v[k]) / 3.6
      const ratio = i === focus ? 1 : limit(1 + (Math.sign(gap) * approach) / 350, 0.78, 1.25)
      const on = ear.inside,
        helicopter = ear.mic === 'heli' || ear.mic === 'map'
      const power =
        i === focus
          ? mix.motor * (on ? 1 : helicopter ? 0.39 : 0.82)
          : (mix.rivals * (on ? 0.22 : 0.65)) / (1 + Math.abs(gap) * 0.094)
      const gain = power * (0.13 + 0.29 * throttle)
      const pan = i === focus ? 0 : limit(gap / 38, -0.76, 0.76)
      if (i === focus) wind = 0.104 * mix.wind * Math.pow(c.v[k] / 325, 2)
      if (c.prevGear && c.prevGear < c.gear[k]) c.cut = 1
      c.prevGear = c.gear[k]
      const advance = (Math.max(1700, rev) * ratio) / (60 * rate)
      const high = on ? 0.24 : 0.43
      for (let j = 0; j < l.length; j++) {
        c.gain += (gain - c.gain) * 0.0012
        c.phase += advance
        if (c.phase >= 1) c.phase--
        // Three firings per rotation. Small differences between cylinders
        // and filtered turbulence break up the otherwise very regular pulse.
        const h = c.phase * 3,
          x = h - Math.floor(h)
        const excitation = (Math.exp(-x * 14) - 0.0714) * (1 + 0.16 * Math.sin(c.phase * 6.283185))
        const noise = random()
        c.u += 0.14 * (noise - c.u)
        const drive = excitation * (1 + 0.31 * c.u) + 0.032 * noise
        c.v1 += high * (drive - c.v1)
        c.v2 += 0.046 * c.flavour * (c.v1 - c.v2)
        c.v3 += 0.009 * (c.v2 - c.v3)
        const roar = 2.7 * (c.v1 - c.v2) + 5.6 * (c.v2 - c.v3)
        const sample = c.gain * (roar * (1 - 0.8 * c.cut) + c.cut * 0.29 * noise)
        c.cut = Math.max(0, c.cut - 1 / (0.084 * rate))
        l[j] += sample * (1 - pan)
        r[j] += sample * (1 + pan)
      }
    }
    peak = 0
    const crowd = mix.crowd * (ear.stand || 0) * 0.025
    for (let j = 0; j < l.length; j++) {
      air += 0.09 * (random() - air)
      low += 0.013 * (air - low)
      const ambience = wind * (air + low) + crowd * air
      l[j] = Math.tanh(l[j] + ambience)
      r[j] = Math.tanh(r[j] + ambience)
      peak = Math.max(peak, Math.abs(l[j]), Math.abs(r[j]))
      ms += l[j] ** 2 + r[j] ** 2
    }
    level = Math.sqrt(ms / (2 * l.length))
    clock += (speed * l.length) / rate
    return true
  }
  return { take, process, report: () => ({ t: clock, level, peak, ears: ear ? 1 : 0, agc: 1, jumps }) }
}
if (typeof registerProcessor === 'function') {
  registerProcessor(
    'baku-motor',
    class extends AudioWorkletProcessor {
      constructor() {
        super()
        this.field = createBaku(sampleRate)
        this.blocks = 0
        this.port.onmessage = (ev) => this.field.take(ev.data)
      }
      process(inputs, outputs) {
        const alive = this.field.process(inputs, outputs)
        if (++this.blocks % 32 === 0) this.port.postMessage(this.field.report())
        return alive
      }
    }
  )
}
