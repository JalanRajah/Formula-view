// Adapted with permission from osadavc/vegas-gp-2026-replay (7da92b44).
import { asset, json, Trace, turns, type Race, type Road } from './data'
import { noise, type EngineSpec, type MotorBank } from './tables'

interface DriveInfo {
  hz: number
  tStart: number
  count: number
  cars: number[]
  perCar: Record<string, { ratio: number[]; changes: number[] }>
}

// [onboard bank, exterior power-unit family]. Upstream has no individual
// onboards for Williams, Cadillac, Racing Bulls or Aston Martin. The latter
// borrows Alpine's onboard only, retaining the Honda exterior approximation.
const mics: Record<string, [string, number]> = {
  'Red Bull Racing': ['redbull', 0],
  'Racing Bulls': ['redbull', 0],
  Mercedes: ['mercedes', 1],
  McLaren: ['mclaren', 1],
  Williams: ['mercedes', 1],
  Alpine: ['alpine', 1],
  Ferrari: ['ferrari', 2],
  Cadillac: ['ferrari', 2],
  'Haas F1 Team': ['haas', 2],
  Audi: ['audi', 3],
  'Aston Martin': ['alpine', 4],
}

// Match the walls, pit divider and 99 cm painted kerbs built in city.ts.
// Distances are signed left-positive for kerbs, unsigned for wall paths.
function trackAcoustics(road: Road) {
  const length = road.line.length
  const left = new Float32Array(length)
  const right = new Float32Array(length)
  const edge = new Float32Array(length)
  const pitOuter = new Float32Array(length)
  for (let s = 0; s < length; s++) {
    const w = road.width(s)
    right[s] = w
    const pit =
      s < 380
        ? 18
        : s < 530
          ? 18 - ((s - 380) * 11) / 150
          : s > 5750
            ? Math.min(18, 7.8 + (s - 5750) * 0.083)
            : w
    const divided = s < 395 || s > 5890
    left[s] = divided ? w : Math.max(w, pit)
    if (divided) pitOuter[s] = pit
  }
  // Use the same per-cell turn selection as the visual strips. The left
  // crossing at the castle gate is paint only and shouldn't trigger rumble.
  for (let cell = 0; cell < 24; cell++) {
    const end = Math.floor(((cell + 1) * length) / 24)
    for (let j = Math.floor((cell * length) / 24); j < end; j += 12) {
      const t = turns.find((turn) => Math.abs(j - turn) < 39)
      if (!t) continue
      const side = Math.sign(Math.sin(road.yaw(t + 10) - road.yaw(t - 10)))
      for (let s = j; s < Math.min(end, j + 12); s++) {
        if (side === 1 && s > 2704 && s < 2892) continue
        edge[s] = side * (road.width(s) - 0.99)
      }
    }
  }
  return { length, step: 1, edge, left, right, pitOuter }
}

const yieldTask = () => new Promise<void>((resolve) => setTimeout(resolve, 0))

// The worklet interpolates common-length Cartesian channels. Baku stores a
// variable-length track distance and lateral offset for each car instead.
// Reconstruct in scene units, including elevation and the finish roll-out.
// Allocate independent buffers so postMessage can transfer every channel
// without detaching anything used by the renderer or playback controls.
async function spatialChannels(race: Race, road: Road, buffer: ArrayBuffer) {
  const hz = race.hz,
    count = Math.ceil(race.duration * hz) + 2
  const X: Float32Array[] = [],
    Y: Float32Array[] = [],
    Z: Float32Array[] = []
  const YAW: Float32Array[] = [],
    SPEED: Uint16Array[] = []
  const distance: Float32Array[] = [],
    offset: Int16Array[] = []
  const end = race.drivers.map((d) => d.end + (d.dnf ? 0 : 1.6))
  for (const [k, driver] of race.drivers.entries()) {
    const trace = new Trace(driver, buffer, hz)
    const x = new Float32Array(count),
      y = new Float32Array(count),
      z = new Float32Array(count)
    const yaw = new Float32Array(count),
      speed = new Uint16Array(count)
    const dist = new Float32Array(count),
      side = new Int16Array(count)
    const last = Math.min(count - 1, Math.ceil(end[k] * hz))
    for (let i = 0; i <= last; i++) {
      const { s, d } = trace.motion(i / hz)
      const p = road.at(s, d, 0.026)
      x[i] = p.x
      y[i] = p.y
      z[i] = p.z
      dist[i] = s
      side[i] = Math.round(d * 100)
      speed[i] = trace.speed[Math.min(i, driver.size - 1)]
    }
    for (let i = 0; i <= last; i++) {
      const a = Math.max(i - 1, 0),
        b = Math.min(i + 1, last)
      const dx = x[b] - x[a],
        dz = z[b] - z[a]
      yaw[i] = dx * dx + dz * dz > 1 ? Math.atan2(dx, dz) : road.yaw(dist[i])
    }
    // Keep the last coordinates for the tail of the cubic interpolation.
    for (const arr of [x, y, z, dist, side, yaw]) arr.fill(arr[last], last + 1)
    X.push(x)
    Y.push(y)
    Z.push(z)
    YAW.push(yaw)
    SPEED.push(speed)
    distance.push(dist)
    offset.push(side)
    await yieldTask()
  }
  return {
    tStart: 0,
    hz,
    count,
    end,
    X,
    Y,
    Z,
    YAW,
    yawScale: 1,
    SPEED,
    speedHz: hz,
    speedScale: 1,
    distance,
    offset,
    offsetScale: 0.01,
  }
}

export async function loadMotorBank(race: Race, road: Road, buffer: ArrayBuffer, rate: number) {
  const [drive, driveBytes, bank, motors, spec] = await Promise.all([
    json<DriveInfo>('audio/drive.json'),
    asset('audio/drive.bin'),
    json<MotorBank>('audio/motors.json'),
    asset('audio/motors.bin'),
    json<EngineSpec>('audio/engine.json'),
  ])
  const stride = bank.size * bank.cycles
  const firstExterior = bank.teams.length * bank.inside.length * 2
  const input = new Int16Array(motors)
  const pcm = new Float32Array(input.length)
  for (let i = 0; i < pcm.length; i++) pcm[i] = input[i] / 4096
  const onboard = race.drivers.map(
    ({ team }) => bank.teams.indexOf(mics[team]?.[0]) * bank.inside.length * 2 * stride
  )
  const exterior = race.drivers.map(
    ({ team }) => (firstExterior + mics[team]?.[1] * bank.outside.length * 2) * stride
  )
  if (
    stride <= 0 ||
    (stride & (stride - 1)) !== 0 ||
    pcm.length !== (firstExterior + 2 * bank.exteriors * bank.outside.length) * stride ||
    onboard.some((i) => i < 0) ||
    exterior.some((i) => !Number.isFinite(i) || i >= pcm.length)
  )
    throw new Error('Incompatible motor bank')

  const nCars = drive.cars.length,
    n = drive.count
  const at = race.drivers.map((d) => drive.cars.indexOf(d.n))
  if (
    at.includes(-1) ||
    driveBytes.byteLength !== 4 * nCars * n ||
    drive.tStart + (n - 1) / drive.hz < race.duration
  )
    throw new Error('Incompatible telemetry for sound')
  const wheel = at.map((k) => new Uint16Array(driveBytes, k * n * 2, n).slice())
  const throttle = at.map((k) => new Uint8Array(driveBytes, (2 * nCars + k) * n, n).slice())
  const brake = at.map((k) => new Uint8Array(driveBytes, (3 * nCars + k) * n, n).slice())
  const per = race.drivers.map((d) => drive.perCar[d.n])
  const changeT = per.map((p) =>
    Float64Array.from({ length: p.changes.length / 2 }, (_, i) => p.changes[i * 2])
  )
  const changeG = per.map((p) =>
    Uint8Array.from({ length: p.changes.length / 2 }, (_, i) => p.changes[i * 2 + 1])
  )
  // No Baku source identifies individual spark, dust or lock-up timestamps.
  const noEvents = () => race.drivers.map((): number[] => [])
  return {
    kind: 'race' as const,
    ...(await spatialChannels(race, road, buffer)),
    driveStart: drive.tStart,
    driveHz: drive.hz,
    wheel,
    throttle,
    brake,
    ratio: per.map((p) => p.ratio),
    changeT,
    changeG,
    bank,
    pcm,
    onboard,
    exterior,
    sparks: noEvents(),
    slides: noEvents(),
    dust: noEvents(),
    track: trackAcoustics(road),
    noise: await raceNoise(spec, rate),
  }
}

async function raceNoise(spec: EngineSpec, rate: number) {
  // Yield between FFTs so loading a bank does not stall the scene.
  const bed = async (...args: Parameters<typeof noise>) => {
    await yieldTask()
    return noise(...args)
  }
  const spread = (f: (hz: number) => number) => spec.bands.map(f)
  return {
    exhaust: await bed(spec.bands, spec.exhaustNoise, rate, 11),
    rush: await bed(
      spec.bands,
      spec.rush.map((v, i) => v + Math.min(8, Math.max(0, 5 * Math.log2(spec.bands[i] / 1500)))),
      rate,
      12,
      true
    ),
    scrape: await bed(
      spec.bands,
      spread((f) => (f < 700 ? -30 : -6 * Math.abs(Math.log2(f / 3200)))),
      rate,
      13,
      true
    ),
    slide: await bed(
      spec.bands,
      spread((f) => Math.max(-22 * Math.abs(Math.log2(f / 525)), -7 - 12 * Math.abs(Math.log2(f / 1920)))),
      rate,
      17,
      true
    ),
    rumble: await bed(
      spec.bands,
      spread((f) => -12 * Math.abs(Math.log2(f / 53))),
      rate,
      16,
      true
    ),
    windLow: await bed(spec.bands, spec.wind[0], rate, 14),
    windHigh: await bed(spec.bands, spec.wind[4], rate, 15),
  }
}
