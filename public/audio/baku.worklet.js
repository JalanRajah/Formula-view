// Adapted from osadavc/vegas-gp-2026-replay src/audio/vegas.worklet.js, revision 7da92b4.
// Private use by permission. The live player and sample-clock video export share this module.
export function createBaku(sampleRate, port = { postMessage() {} }) {
  /* The race as sound, on the audio thread. It holds the whole race data and runs on the audio clock, so a slow picture never makes the sound stutter.
   Every car: a phase-locked bank of crank-angle textures, the rush of air and tyres, written into its own line of air.
   Every ear reads those lines at the distance the sound had to travel: the falling pitch of a passing car, its delay and the ground reflection come out by themselves. */
  const OUT = 0.24,
    C = 343,
    RING = 1 << 17,
    MASK = RING - 1,
    HEAD = 0.0875,
    TAU = Math.PI * 2,
    REF = 12
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v)
  let seed = 22222
  const rnd = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0
    return seed / 4294967296
  }
  const sample = (data, offset, x, y, t) => {
    const a = data[offset + x]
    return a + (data[offset + y] - a) * t
  }
  // Read a sorted list of [start, end, strength] triples. Only sparks have
  // more than a handful of entries per car, so cache that cursor across blocks.
  function strength(events, t, i = 0) {
    let level = 0
    for (; i < events.length && events[i] <= t; i += 3) {
      if (events[i + 1] >= t) level = Math.max(level, events[i + 2])
    }
    return level
  }
  class EngineField {
    constructor() {
      this.port = port
      this.target = { motor: 1, wind: 1, rivals: 1, crowd: 1 }
      this.motorLevel = this.airLevel = this.rivalsLevel = 1
      this.crowdLevel = 0
      this.d = null
      this.t = 0
      this.rate = 1
      this.playing = false
      this.level = 0
      this.jump = null
      this.ears = []
      this.pos = 0
      this.agc = 1
      this.power = 0.02
      this.count = 0
      this.early = new Float32Array(8192)
      this.leftTap = Math.round(0.0197 * sampleRate)
      this.rightTap = Math.round(0.0313 * sampleRate)
      this.verb = [2311, 2903, 3697, 4337, 5101, 6007].map((n) => ({
        b: new Float32Array(Math.round((n * sampleRate) / 48000)),
        i: 0,
        lp: 0,
      }))
    }
    take(m, currentTime = 0) {
      if (m.kind === 'mix') {
        this.target = m
        // At startup or in silence there is nothing to crossfade from. In
        // particular, don't seed reflections from faders saved at zero.
        if (!this.level) {
          this.motorLevel = m.motor
          this.airLevel = m.wind
          this.rivalsLevel = m.rivals
        }
        return
      }
      if (m.kind === 'race') {
        this.d = m
        this.cars = m.X.map((_, i) => ({
          i,
          phase: rnd() * m.bank.size * m.bank.cycles,
          rpm: 0,
          inc: 0,
          load: 0,
          drive: 0,
          cut: 0,
          blip: 0,
          fast: 0,
          gi: 0,
          gear: 0,
          amp: 0,
          rush: 0,
          scrape: 0,
          slide: 0,
          grain: 0,
          kerb: 0,
          jitter: 0,
          on: false,
          exh: new Float32Array(RING),
          air: new Float32Array(RING),
          n1: (rnd() * RING) | 0,
          n2: (rnd() * RING) | 0,
          x: 0,
          y: 0,
          z: 0,
          yaw: 0,
          v: 0,
          ei: 0,
        }))
      } else if (m.kind === 'clock') {
        const fromFastForward = this.rate > 4 && m.rate <= 4
        this.playing = m.playing
        this.rate = m.rate
        const now = m.t + (m.playing ? Math.max(0, currentTime - m.at) * m.rate : 0),
          err = now - this.t
        if (
          fromFastForward ||
          m.jump ||
          !this.synced ||
          this.jump !== null ||
          Math.abs(err) > 0.36 * Math.max(1, m.rate)
        ) {
          this.jump = now
          this.jumps = (this.jumps ?? 0) + 1
          this.correction = 0
        } else {
          // A discontinuous move of even a few centimetres in one audio block
          // pitch-bends every passing car. Slew the clock instead.
          this.correction = clamp(err * 2, -0.05 * m.rate, 0.05 * m.rate)
        }
        this.synced = true
      } else if (m.kind === 'ear') {
        const next = m.ear
        const current = this.ears.find((q) => q.id === next.id && !q.leaving)
        if (current) {
          const fade = current.fade
          Object.assign(current, next)
          current.fade = fade
          return
        }
        if (this.jump !== null || !this.playing || !this.level) this.ears.length = 0
        const fade = this.ears.length ? (next.fade ?? 0.18) : 0.045
        for (const q of this.ears) {
          q.leaving = true
          q.fade = fade
        }
        this.ears.push({
          ...next,
          gain: 0,
          leaving: false,
          cars: [],
          fade,
          sx: next.x,
          sy: next.y,
          sz: next.z,
          sfx: next.fx,
          sfz: next.fz,
          wL: 0,
          wR: 0,
        })
        if (this.ears.length > 3) this.ears.shift()
      } else if (m.kind === 'solo') this.solo = m.car // tests: one car only
    }
    static cubic(a, i, u) {
      const n = a.length - 1,
        p1 = a[i],
        e0 = (i > 0 ? a[i - 1] : p1) - p1,
        e2 = a[Math.min(n, i + 1)] - p1,
        e3 = a[Math.min(n, i + 2)] - p1,
        m1 = (e2 - e0) * 0.5,
        m2 = e3 * 0.5
      return p1 + u * (m1 + u * (3 * e2 - 2 * m1 - m2 + u * (m1 + m2 - 2 * e2)))
    }
    /** Where a car is and what its engine does at race time t. */
    read(c, t, first) {
      const d = this.d,
        f = clamp((t - d.tStart) * d.hz, 0, d.count - 1.001),
        i = f | 0,
        u = f - i,
        k = c.i
      c.x = EngineField.cubic(d.X[k], i, u)
      c.y = EngineField.cubic(d.Y[k], i, u)
      c.z = EngineField.cubic(d.Z[k], i, u)
      let a = d.YAW[k][i] * d.yawScale,
        b = d.YAW[k][Math.min(d.count - 1, i + 1)] * d.yawScale
      b -= TAU * Math.round((b - a) / TAU)
      c.yaw = a + (b - a) * u
      const g = clamp((t - d.tStart) * d.speedHz, 0, d.SPEED[k].length - 1.001),
        j = g | 0
      c.v = (d.SPEED[k][j] + (d.SPEED[k][j + 1] - d.SPEED[k][j]) * (g - j)) * d.speedScale
      // The central difference straddles the sample so a +/-pi wrap doesn't
      // sound like a lock-up. Estimate cornering load in g from speed and yaw.
      const yaw = d.YAW[k],
        turn = (yaw[i + 1] - yaw[Math.max(0, i - 1)]) * d.yawScale
      c.corner = (Math.abs(turn - TAU * Math.round(turn / TAU)) * d.hz * c.v) / (2 * 3.6 * 9.81)
      c.edge = 0
      if (d.track) {
        const { edge, length, step, left, right } = d.track,
          dist = sample(d.distance[k], 0, i, i + 1, u),
          s = (((dist % length) + length) % length) / step,
          j = Math.min(s | 0, edge.length - 1),
          next = (j + 1) % edge.length,
          side = edge[j],
          offset = sample(d.offset[k], 0, i, i + 1, u) * d.offsetScale
        c.wallL = Math.max(1, sample(left, 0, j, next, s - j) - offset)
        c.wallR = Math.max(1, sample(right, 0, j, next, s - j) + offset)
        const pit = d.track.pitOuter?.[j]
        if (pit && offset > left[j]) {
          c.wallL = Math.max(1, pit - offset)
          c.wallR = Math.max(1, offset - left[j])
        }
        if (side && c.v > 20) {
          // Only the outside part of a slick brushes the flat painted strip.
          const gap = Math.abs(side) - Math.sign(side) * offset
          c.edge = clamp((1.02 - gap) / 0.45, 0, 1) * clamp((gap + 0.3) / 0.6, 0, 1)
        }
      }
      const T = d.changeT[k],
        G = d.changeG[k]
      if (first) {
        let lo = 0,
          hi = T.length
        while (lo < hi) {
          const m = (lo + hi) >> 1
          if (T[m] <= t) lo = m + 1
          else hi = m
        }
        c.gi = lo
        c.gear = lo ? G[lo - 1] : 1
        c.ei = 0
      }
      let shift = 0
      while (c.gi < T.length && T[c.gi] <= t) {
        shift = Math.sign(G[c.gi] - c.gear)
        c.gear = G[c.gi++]
      }
      const e = clamp((t - d.driveStart) * d.driveHz, 0, d.wheel[k].length - 1.001),
        q = e | 0,
        w = e - q,
        W = d.wheel[k]
      c.want = Math.min(13200, (W[q] + (W[q + 1] - W[q]) * w) * 0.01 * d.ratio[k][c.gear])
      c.pedal = (d.throttle[k][q] + (d.throttle[k][q + 1] - d.throttle[k][q]) * w) * 0.01
      c.brake = d.brake[k][q] * 0.01
      if (first) {
        c.rpm = c.want
        c.load = c.pedal
      }
      return shift
    }
    /** Interpolate adjacent RPMs and load at the SAME crank angle. One long
     * circular texture per operating point, with the throttle and revs changing
     * continuously even through a shift. Never restart a loop to change gear. */
    motor(c, out, n, base, nodes) {
      const { bank, pcm } = this.d,
        stride = bank.size * bank.cycles,
        mask = stride - 1
      let k = 0
      while (k < nodes.length - 2 && c.rpm > nodes[k + 1]) k++
      const lo = nodes[k],
        span = nodes[k + 1] - lo
      const a = base + k * stride,
        b = a + nodes.length * stride
      let p = c.start,
        inc = c.inc0,
        load = c.load0,
        u = clamp((c.rpm0 - lo) / span, 0, 1)
      const du = (clamp((c.rpm - lo) / span, 0, 1) - u) / n
      const dl = (c.drive - load) / n,
        di = (c.inc - inc) / n
      for (let i = 0; i < n; i++) {
        const j = p | 0,
          t = p - j,
          x = j & mask,
          y = (j + 1) & mask
        const off = sample(pcm, a, x, y, t) * (1 - u) + sample(pcm, a + stride, x, y, t) * u
        const on = sample(pcm, b, x, y, t) * (1 - u) + sample(pcm, b + stride, x, y, t) * u
        out[i] = (off + (on - off) * load) * (1 + 0.37 * (u * (1 - u) + load * (1 - load)))
        p += inc
        inc += di
        u += du
        load += dl
      }
    }

    /** One block of a car's exhaust, intake and tyre noise, before propagation. */
    play(c, n, first) {
      const d = this.d,
        dt = n / sampleRate,
        shift = this.read(c, this.t, first)
      if (first) {
        c.blip = c.cut = c.scrape = c.slide = c.grain = c.kerb = c.fast = 0
        c.drive = c.load
      }
      if (shift > 0) {
        // Under full load the ignition cut is much more audible. Coasting
        // up a gear should barely interrupt the exhaust.
        c.cut = 0.35 + 0.65 * c.load
        c.fast = 0.08
      }
      if (shift < 0) {
        c.blip = clamp(0.48 + (c.want - c.rpm) / 3900, 0.45, 1)
        c.fast = 0.115
      }
      c.rpm0 = c.rpm
      const tau = c.fast > 0 ? (c.blip > 0.1 ? 0.016 : 0.009) : 0.024
      c.rpm += (c.want - c.rpm) * (1 - Math.exp(-dt / tau))
      c.load += (c.pedal - c.load) * (1 - Math.exp(-dt / 0.034))
      c.load0 = c.drive
      // On the grid the driver holds high revs with very little pedal travel.
      const revs = clamp((c.rpm - 5000) / 6000, 0, 1)
      const standing = clamp(1 - c.v / 85, 0, 1) * revs
      c.drive = clamp(Math.max(c.load, standing, 0.94 * c.blip) * (1 - 0.92 * c.cut), 0, 1)
      c.fast -= dt
      c.cut *= Math.exp(-dt / 0.041)
      c.blip *= Math.exp(-dt / 0.074)

      // Tiny uncorrelated speed variations stop the stationary field beating in
      // unison. The telemetry already supplies the larger fluctuations.
      c.jitter += (rnd() - 0.5 - c.jitter) * (1 - Math.exp(-dt / 0.018))
      c.start = c.phase
      c.inc0 = c.inc
      c.inc = ((c.rpm * d.bank.size) / (120 * sampleRate)) * (1 + (0.015 + 0.02 * (1 - revs)) * c.jitter)
      if (first) c.inc0 = c.inc
      c.phase = (c.start + n * c.inc0 + 0.5 * (n - 1) * (c.inc - c.inc0)) % (d.bank.cycles * d.bank.size)
      const rpm = c.rpm,
        run = clamp((rpm - 900) / 2200, 0, 1)
      c.run = run
      const amp =
        run *
        (0.28 + (0.72 * rpm) / 11500) *
        (0.46 + 0.54 * c.drive) *
        (1 - 0.26 * c.cut) *
        (1 + 0.18 * c.blip)
      const speed = Math.min(1.2, c.v / 300),
        rush = 0.42 * speed ** 2.3
      const E = d.sparks[c.i]
      while (c.ei < E.length && E[c.ei + 1] < this.t) c.ei += 3
      // Play the existing tyre, road and metal beds independently. Give the
      // paint, grit and individual floor strikes different attack and decay.
      const sc0 = c.scrape,
        sl0 = c.slide,
        gr0 = c.grain,
        ke0 = c.kerb
      const roll = clamp(c.v / 65, 0, 1),
        scrape = strength(E, this.t, c.ei) * (0.11 + 0.87 * Math.min(1, Math.abs(c.jitter) * 6)),
        scrub = 0.085 * clamp((c.corner - 1.45) / 2.3, 0, 1) + 0.042 * c.brake * speed,
        slide = roll * Math.max(scrub, strength(d.slides[c.i], this.t) * 0.92),
        gritOnRoad = strength(d.dust[c.i], this.t) * speed
      c.scrape += (scrape - sc0) * (1 - Math.exp(-dt / 0.009))
      c.slide += (slide - sl0) * (1 - Math.exp(-dt / 0.054))
      c.grain += (gritOnRoad - gr0) * (1 - Math.exp(-dt / 0.04))
      c.kerb += (c.edge * roll - ke0) * (1 - Math.exp(-dt / 0.028))
      const X = c.exh,
        A = c.air,
        p = this.pos
      if (c.on) {
        const { exhaust, rush: tyre, scrape: metal } = d.noise,
          mask = exhaust.length - 1
        const motor = this.scratch
        this.motor(c, motor, n, d.exterior[c.i], d.bank.outside)
        const grit = 0.8 + 1.55 * c.cut + 1.56 * c.blip + 0.45 * (1 - c.load)
        const grit0 = c.grit ?? grit
        c.grit = grit
        for (let i = 0; i < n; i++) {
          const f = i / n,
            j = p + i,
            x = j & MASK
          const noise = (j + c.n1) & mask
          const combustion =
            motor[i] + (grit0 + (grit - grit0) * f) * exhaust[noise] + 0.055 * d.noise.rumble[noise]
          X[x] = (c.amp + (amp - c.amp) * f) * combustion
          const road = (j + c.n2) & mask
          A[x] =
            (c.rush + (rush - c.rush) * f) * (tyre[road] + 0.16 * d.noise.rumble[road]) +
            (sc0 + (c.scrape - sc0) * f) * metal[noise] +
            (sl0 + (c.slide - sl0) * f) * d.noise.slide[road] +
            (gr0 + (c.grain - gr0) * f) * tyre[noise] +
            (ke0 + (c.kerb - ke0) * f) * (0.14 * d.noise.rumble[road] + 0.06 * tyre[road])
        }
      } else {
        for (let i = 0; i < n; i++) X[(p + i) & MASK] = A[(p + i) & MASK] = 0
      }
      c.amp = amp
      c.rush = rush
    }
    /** What one ear hears of one car. */
    hear(e, c, n, L, R, W, g0, g1, first) {
      let q = e.cars[c.i]
      const fresh = !q || first
      q ??= e.cars[c.i] = {
        d: 0,
        gx: 0,
        ga: 0,
        gd: 0,
        it: 0,
        aL: 1,
        aR: 1,
        lp: 0,
        lp2: 0,
        bass: 0,
        zL: 0,
        zR: 0,
        yL: 0,
        yR: 0,
        line: new Float32Array(128),
        li: 0,
      }
      // Solve the travel time against the emitter's earlier position. At
      // 300 km/h a car moves almost a quarter of the separation in one delay.
      // Scale propagation at fast-forward speeds to keep the Doppler plausible.
      const sr = sampleRate,
        d = this.d,
        idx = c.i
      const soundSpeed = C * Math.max(this.rate, 1)
      let dx = c.x - e.sx,
        dy = c.y + 0.5 - e.sy,
        dz = c.z - e.sz
      let r = Math.max(1.5, Math.hypot(dx, dy, dz))
      const range = c.i === e.feature ? 880 : e.radius
      const trim = clamp((range - r) / (0.38 * range), 0, 1)
      if (r > range + 3) {
        q.d = 0
        return
      }
      if (e.car !== c.i) {
        let delay = !fresh && q.d ? q.d / sr : r / soundSpeed
        const tx = d.X[idx],
          ty = d.Y[idx],
          tz = d.Z[idx]
        for (let step = 0; step < 3; step++) {
          const h = clamp((this.t - delay * this.rate - d.tStart) * d.hz, 0, d.count - 1.001)
          const j = h | 0,
            u = h - j
          dx = EngineField.cubic(tx, j, u) - e.sx
          dy = EngineField.cubic(ty, j, u) + 0.5 - e.sy
          dz = EngineField.cubic(tz, j, u) - e.sz
          r = Math.max(1.5, Math.hypot(dx, dy, dz))
          delay = r / soundSpeed
        }
      }
      const front = clamp(-(Math.sin(c.yaw) * dx + Math.cos(c.yaw) * dz) / r, -1, 1)
      const near = REF / Math.sqrt(6 * 6 + r * r)
      const hush = (e.others ?? 1) * trim
      // Let the exhaust open up as the car goes away. The front tyres and
      // displaced air arrive first, with the brightest rush just abeam.
      const featured = c.i === e.feature
      const gx = (featured ? this.motorLevel : this.rivalsLevel) * near * (0.98 - 0.52 * front) * hush
      const ga =
        (featured ? this.airLevel : this.rivalsLevel) *
        near *
        Math.min(1, 28 / (r + 8)) *
        (0.82 + 0.34 * front) *
        hush *
        (e.inside ? 0.5 : 1)
      const travel = Math.min(RING - 700, (r * sr) / soundSpeed + 4)
      const D0 = fresh || !q.d ? travel : q.d
      const D1 = D0 + clamp(travel - D0, -0.47 * n, 0.47 * n)
      const h = Math.max(0.3, Math.abs(e.high ?? 1.6)),
        flat = Math.hypot(dx, dz)
      const G1 = ((Math.hypot(flat, h + 0.5) - Math.hypot(flat, h - 0.5)) / C) * sr
      const gG = 0.22
      const rx = -e.sfz,
        rz = e.sfx,
        side = clamp((dx * rx + dz * rz) / r, -1, 1),
        ahead = (dx * e.sfx + dz * e.sfz) / r // right of the head, ahead of the head
      const ang = Math.asin(side),
        itd = clamp((HEAD / C) * (ang + side) * sr * 0.5, -31, 31),
        thR = Math.acos(side),
        thL = Math.PI - thR,
        al = (t) => 1.05 + 0.95 * Math.cos((t / 2.618) * Math.PI),
        aR = al(thR),
        aL = al(thL)
      // The trackside mic rejects wind and low road vibration. Keep the
      // midrange of a departing exhaust above the rush of displaced air.
      const fc = clamp(360000 / (r + 42), 700, 10000) * (ahead < 0 ? 1 + 0.35 * ahead : 1),
        hp = 1 - Math.exp((-TAU * 165) / sr),
        k = 1 - Math.exp((-TAU * fc) / sr),
        beta = (2 * C) / HEAD,
        kk = 2 * sr,
        b0 = kk / (kk + beta),
        b1 = beta / (kk + beta),
        pa = (kk - beta) / (kk + beta)
      const X = c.exh,
        A = c.air,
        p0 = this.pos,
        f0x = fresh ? gx : q.gx,
        f0a = fresh ? ga : q.ga,
        i0 = fresh ? itd : q.it,
        l0 = fresh ? aL : q.aL,
        r0 = fresh ? aR : q.aR,
        gd0 = fresh ? G1 : q.gd,
        wet = 0.128 + 0.14 * Math.min(1, r / 100),
        ln = q.line
      let { lp, lp2, bass, zL, zR, yL, yR, li } = q
      for (let i = 0; i < n; i++) {
        const f = (i + 1) / n,
          d = D0 + (D1 - D0) * f,
          p = p0 + i - d,
          j = Math.floor(p),
          y = p - j,
          a = f0x + (gx - f0x) * f,
          b = f0a + (ga - f0a) * f
        const rd = (B) => {
          const s0 = B[(j - 1) & MASK],
            s1 = B[j & MASK],
            s2 = B[(j + 1) & MASK],
            s3 = B[(j + 2) & MASK]
          return (
            s1 + 0.5 * y * (s2 - s0 + y * (2 * s0 - 5 * s1 + 4 * s2 - s3 + y * (3 * (s1 - s2) + s3 - s0)))
          )
        }
        const p2 = p - (gd0 + (G1 - gd0) * f),
          j2 = Math.floor(p2),
          y2 = p2 - j2,
          x0 = X[j2 & MASK],
          a0 = A[j2 & MASK],
          xg = x0 + (X[(j2 + 1) & MASK] - x0) * y2,
          ag = a0 + (A[(j2 + 1) & MASK] - a0) * y2
        const s = a * (rd(X) + gG * xg) + b * (rd(A) + gG * ag)
        bass += (s - bass) * hp
        lp += (s - 0.93 * bass - lp) * k
        lp2 += (lp - lp2) * Math.min(1, k * 1.6)
        const g = g0 + (g1 - g0) * f,
          v = lp2 * g
        W[i] += v * wet
        ln[li] = v
        const it = i0 + (itd - i0) * f,
          dl = 32 + it,
          dr = 32 - it,
          tap = (q_) => {
            const m = li - q_ + 256,
              o = Math.floor(m),
              w = m - o
            return ln[o & 127] * (1 - w) + ln[(o + 1) & 127] * w
          },
          xL = tap(dl),
          xR = tap(dr)
        li = (li + 1) & 127
        const AL = l0 + (aL - l0) * f,
          AR = r0 + (aR - r0) * f
        yL = (AL * b0 + b1) * xL + (b1 - AL * b0) * zL + pa * yL
        zL = xL
        yR = (AR * b0 + b1) * xR + (b1 - AR * b0) * zR + pa * yR
        zR = xR
        L[i] += yL
        R[i] += yR
      }
      q.d = D1
      q.gx = gx
      q.ga = ga
      q.gd = G1
      q.it = itd
      q.aL = aL
      q.aR = aR
      q.lp = lp
      q.bass = bass
      q.lp2 = lp2
      q.zL = zL
      q.zR = zR
      q.yL = yL
      q.yR = yR
      q.li = li
    }
    /** Body-mounted microphone. The wind follows road speed through gear
     * changes, and the transmission continues to turn with the wheels. */
    ride(e, c, n, L, R, W, g0, g1) {
      const d = this.d,
        m = this.scratch,
        { windLow, windHigh, scrape, exhaust } = d.noise
      this.motor(c, m, n, d.onboard[c.i], d.bank.inside)
      const visor = e.muffle,
        nose = e.mic === 'nose',
        rear = e.mic === 'rear'
      const mask = windLow.length - 1,
        speed = clamp(c.v / 330, 0, 1.15)
      const amp =
        c.run *
        (0.57 + (0.43 * c.rpm) / 11500) *
        (0.76 + 0.24 * c.drive) *
        (1 - 0.24 * c.cut) *
        (1 + 0.13 * c.blip)
      const wind =
        this.airLevel *
        0.74 *
        (0.12 * c.run + 1.06 * speed ** 1.5) *
        (nose ? 1.3 : rear ? 0.58 : visor ? 0.68 : 0.91)
      const a0 = e.amp ?? amp,
        w0 = e.wind ?? wind
      const k = 1 - Math.exp((-TAU * (visor ? 2350 : nose ? 9600 : e.car < 0 ? 2700 : 15800)) / sampleRate)
      const grit = (0.18 + 1.18 * c.cut + 0.85 * c.blip + 0.34 * (1 - c.drive)) * c.run
      const grit0 = e.grit ?? grit
      e.grit = grit
      // Read the car's own exhaust back from each wall. Limit delay changes
      // across sudden gaps in the barrier so they don't bend the engine note.
      const scale = (2 * sampleRate) / C
      const leftWall = (rear ? c.wallR : c.wallL) ?? 12
      const rightWall = (rear ? c.wallL : c.wallR) ?? 12
      let dl = e.delayL ?? leftWall * scale,
        dr = e.delayR ?? rightWall * scale
      const dlStep = clamp((leftWall * scale - dl) / n, -0.055, 0.055)
      const drStep = clamp((rightWall * scale - dr) / n, -0.055, 0.055)
      const send = this.motorLevel * (visor ? 0.42 : rear ? 1.12 : nose ? 0.56 : 0.86)
      const reflectL = send / (4.5 + dl / scale),
        reflectR = send / (4.5 + dr / scale)
      const trans = c.v / sampleRate
      let phase = e.trans ?? 0
      for (let i = 0; i < n; i++) {
        const f = i / n,
          a = a0 + (amp - a0) * f,
          w = w0 + (wind - w0) * f
        const j = this.pos + i + c.n1,
          x = j & mask,
          y = (j + 60013) & mask
        const left = windLow[x] * (1 - speed) + windHigh[x] * speed
        const right = windLow[y] * (1 - speed) + windHigh[y] * speed
        const gears =
          0.028 * Math.sin(phase * 47) + 0.019 * Math.sin(phase * 98) + 0.014 * Math.sin(phase * 134)
        phase += (TAU * trans) / 20
        if (phase > TAU) phase -= TAU
        const road = (this.pos + i + c.n2) & mask
        const rumble =
          d.noise.rumble[road] *
          (0.04 * c.run +
            0.35 * speed * speed +
            0.12 * c.brake * speed +
            0.42 * c.kerb +
            0.19 * c.cut +
            0.12 * c.blip)
        const surface =
          c.scrape * scrape[x] * 0.64 +
          c.slide * d.noise.slide[road] * (nose ? 0.84 : 0.57) +
          (0.48 * c.grain + 0.075 * c.kerb) * d.noise.rush[x]
        // Keep the transmission below the combustion transients, even at a sustained high speed.
        const motor = a * m[i] + (grit0 + (grit - grit0) * f) * exhaust[x] + 0.27 * speed * gears
        const core = this.motorLevel * motor + this.airLevel * (rumble + surface)
        const stereo = w * 0.36 * (left - right)
        const mono = core + w * 0.67 * (left + right)
        const gain = (g0 + (g1 - g0) * f) * (visor ? 0.9 : 0.78)
        const pl = this.pos + i - dl,
          pr = this.pos + i - dr
        const il = Math.floor(pl),
          ir = Math.floor(pr)
        const wallL = reflectL * sample(c.exh, 0, il & MASK, (il + 1) & MASK, pl - il)
        const wallR = reflectR * sample(c.exh, 0, ir & MASK, (ir + 1) & MASK, pr - ir)
        dl += dlStep
        dr += drStep
        e.wL += (mono + stereo + wallL + 0.24 * wallR - e.wL) * k
        e.wR += (mono - stereo + wallR + 0.24 * wallL - e.wR) * k
        L[i] += e.wL * gain
        R[i] += e.wR * gain
        W[i] += mono * gain * 0.056
      }
      e.wind = wind
      e.delayL = dl
      e.delayR = dr
      e.amp = amp
      e.trans = phase
    }
    process(_, outputs) {
      const L = outputs[0][0],
        R = outputs[0][1],
        n = L.length,
        d = this.d
      L.fill(0)
      R?.fill(0)
      if (!d || !R) return true
      const blend = 1 - Math.exp(-n / (sampleRate * 0.032))
      this.motorLevel += (this.target.motor - this.motorLevel) * blend
      this.airLevel += (this.target.wind - this.airLevel) * blend
      this.rivalsLevel += (this.target.rivals - this.rivalsLevel) * blend
      if (this.w?.length !== n) {
        this.w = new Float32Array(n)
        this.scratch = new Float32Array(n)
      }
      const W = this.w
      W.fill(0)
      let first = !this.started
      // Jump in silence, reset propagation and reflections, then fade in.
      if (this.jump !== null && this.level < 0.006) {
        this.t = this.jump
        this.jump = null
        first = true
        this.started = false
        for (const c of this.cars) {
          c.exh.fill(0)
          c.air.fill(0)
          c.amp = c.rush = 0
          c.grit = undefined
        }
        this.ears = this.ears.filter((e) => !e.leaving)
        for (const e of this.ears) {
          e.cars.length = 0
          e.sx = e.x
          e.sy = e.y
          e.sz = e.z
          e.ox = e.oy = e.oz = e.amp = e.wind = e.mix = e.grit = undefined
          e.delayL = e.delayR = undefined
          e.sfx = e.fx
          e.sfz = e.fz
          e.wL = e.wR = 0
        }
        this.crowdLevel = 0
        this.early.fill(0)
        for (const v of this.verb) {
          v.b.fill(0)
          v.lp = 0
        }
        this.power = 0.18
        this.agc = 0.7
      }
      const wanted =
          this.playing && this.jump === null ? (this.rate > 4 ? 0 : this.rate > 2 ? 0.5 : 1) : 0,
        was = this.level
      this.level += (wanted - this.level) * (wanted < was ? 0.3 : 0.05)
      if (wanted === 0 && this.level < 0.004) this.level = 0
      if (this.playing && this.jump === null)
        this.t += ((this.rate + (this.correction || 0)) * n) / sampleRate
      if (this.level > 0 || was > 0) {
        this.started = true
        // Ears move smoothly; one that is fixed to a car rides with it exactly, or its pitch would tremble.
        for (const e of this.ears) {
          const goal = e.leaving ? 0 : 1,
            step = n / sampleRate / e.fade
          e.g0 = e.gain
          e.gain = clamp(e.gain + Math.sign(goal - e.gain) * step, 0, 1)
        }
        if (this.ears.length > 1)
          this.ears = this.ears.filter((e) => !(e.leaving && e.gain === 0 && e.g0 === 0))
        // Keep every crank and gearbox running. Cull inaudible propagation paths
        // with a smooth distance taper. Reserve enough ring history for approach.
        for (const e of this.ears) {
          if (first || !e.distances || (this.count & 7) === 0) {
            const near = (e.distances ??= new Float32Array(this.cars.length))
            for (const c of this.cars)
              near[c.i] = this.t < d.end[c.i] ? Math.hypot(c.x - e.sx, c.z - e.sz) : 1e6
            near.sort()
            const target = e.inside ? clamp(near[5], 34, 115) : clamp(near[9], 74, 405)
            e.radius = first || !e.radius ? target : e.radius + (target - e.radius) * 0.26
          }
        }
        for (const c of this.cars) {
          let r = 1e9
          for (const e of this.ears)
            r = c.i === e.feature ? 0 : Math.min(r, Math.hypot(c.x - e.sx, c.z - e.sz) / e.radius)
          const on =
            this.t < d.end[c.i] && (r < 1.46 || first) && (this.solo === undefined || this.solo === c.i)
          if (!on && c.on)
            for (const e of this.ears) {
              if (e.cars[c.i]) e.cars[c.i].d = 0
            }
          c.on = on
          this.play(c, n, first)
        }
        for (const e of this.ears) {
          const s = 1 - Math.exp(-n / sampleRate / 0.05),
            c = e.car >= 0 ? this.cars[e.car] : null
          if (c) {
            e.ox = (e.ox ?? e.x) + (e.x - (e.ox ?? e.x)) * s
            e.oy = (e.oy ?? e.y) + (e.y - (e.oy ?? e.y)) * s
            e.oz = (e.oz ?? e.z) + (e.z - (e.oz ?? e.z)) * s
            e.sx = c.x + e.ox
            e.sy = c.y + e.oy
            e.sz = c.z + e.oz
          } else {
            e.sx += (e.x - e.sx) * s
            e.sy += (e.y - e.sy) * s
            e.sz += (e.z - e.sz) * s
          }
          const turn = Math.atan2(e.sfx * e.fz - e.sfz * e.fx, e.sfx * e.fx + e.sfz * e.fz) * s
          const sin = Math.sin(turn),
            cos = Math.cos(turn),
            x = e.sfx
          e.sfx = x * cos - e.sfz * sin
          e.sfz = x * sin + e.sfz * cos
          const trim = e.chase ? 0.58 : e.car < 0 ? 1.14 : 1
          const g0 = trim * Math.sin((e.g0 * Math.PI) / 2),
            g1 = trim * Math.sin((e.gain * Math.PI) / 2)
          // TV mixes a quiet continuous feed from the featured car into the
          // trackside pair. Trim it right down as that car reaches the camera.
          if (
            e.focus >= 0 &&
            this.t < d.end[e.focus] &&
            (this.solo === undefined || e.focus === this.solo)
          ) {
            const focus = this.cars[e.focus]
            const distance = Math.hypot(focus.x - e.sx, focus.z - e.sz)
            const mix = e.chase
              ? 0.91 * clamp((30 - distance) / 20, 0, 1)
              : 0.125 * clamp((distance - 12) / 54, 0.12, 1)
            this.ride(e, focus, n, L, R, W, g0 * (e.mix ?? mix), g1 * mix)
            e.mix = mix
          }
          for (const k of this.cars) {
            if (this.solo !== undefined && this.solo !== k.i) continue
            if (e.inside && e.car === k.i && k.on) this.ride(e, k, n, L, R, W, g0, g1)
            else if (k.on) this.hear(e, k, n, L, R, W, g0, g1, first)
          }
        }
      }
      if (!this.level && !was) {
        if (this.playing) this.started = false
        if (++this.count % 48 === 0)
          this.port.postMessage({
            t: this.t,
            level: 0,
            peak: 0,
            ears: this.ears.length,
            agc: this.agc,
            jumps: this.jumps ?? 0,
          })
        return true
      }
      this.pos = (this.pos + n) & 0x3fffffff
      // Walls, stands and hotels throw a little back.
      const V = this.verb
      for (let i = 0; i < n; i++) {
        // Two early, asymmetric street reflections ahead of the diffuse tail.
        const j = this.pos - n + i
        this.early[j & 8191] = W[i]
        L[i] += 0.79 * this.early[(j - this.leftTap) & 8191]
        R[i] += 0.73 * this.early[(j - this.rightTap) & 8191]
        let sum = 0
        for (const v of V) sum += v.b[v.i]
        sum *= 0.333
        let l = 0,
          r = 0
        for (let q = 0; q < 6; q++) {
          const v = V[q],
            o = v.b[v.i]
          v.lp += (o - sum - v.lp) * 0.34
          v.b[v.i] = W[i] + v.lp * 0.775
          if (++v.i === v.b.length) v.i = 0
          if (q & 1) l += o
          else r += o
        }
        L[i] += l * 0.5
        R[i] += r * 0.5
      }
      // A broad, diffuse, synthesized stand bed. No canned race reactions.
      const ear = this.ears.at(-1)
      const collected = this.target.crowd * (ear?.stand || 0)
      const a0 = this.crowdLevel
      this.crowdLevel += (collected - a0) * (1 - Math.exp(-n / (sampleRate * 0.16)))
      if (this.crowdLevel > 0.0001) {
        const bed = d.noise.slide,
          mask = bed.length - 1
        for (let i = 0; i < n; i++) {
          const j = this.pos + i
          const v = 0.011 * (a0 + ((this.crowdLevel - a0) * i) / n)
          L[i] += v * (bed[j & mask] + 0.4 * bed[(j + 3034) & mask])
          R[i] += v * (bed[(j + 76388) & mask] + 0.4 * bed[(j + 3034) & mask])
        }
      }
      // The hand on the fader: half of the level differences are evened out, slowly, as a broadcast mixer does.
      let p = 0
      for (let i = 0; i < n; i++) p += L[i] * L[i] + R[i] * R[i]
      p /= 2 * n
      this.power += (p - this.power) * (p > this.power ? 0.025 : 0.008)
      const g = this.even === false ? 1 : clamp(Math.pow(0.08 / (this.power + 0.0002), 0.398), 0.14, 4.6),
        h0 = this.agc
      this.agc = g
      for (let i = 0; i < n; i++) {
        const f = i / n,
          m = OUT * (h0 + (g - h0) * f) * (was + (this.level - was) * f)
        L[i] *= m
        R[i] *= m
      }
      if (++this.count % 48 === 0) {
        let peak = 0
        for (let i = 0; i < n; i++) peak = Math.max(peak, Math.abs(L[i]), Math.abs(R[i]))
        this.port.postMessage({
          t: this.t,
          level: Math.sqrt(p),
          peak,
          ears: this.ears.length,
          agc: g,
          jumps: this.jumps ?? 0,
        })
      }
      return true
    }
  }
  return new EngineField()
}
if (typeof registerProcessor === 'function') {
  class BakuProcessor extends AudioWorkletProcessor {
    constructor() {
      super()
      this.field = createBaku(sampleRate, this.port)
      this.port.onmessage = (e) => this.field.take(e.data, currentTime)
    }
    process(input, output) {
      return this.field.process(input, output)
    }
  }
  registerProcessor('baku-motor', BakuProcessor)
}
