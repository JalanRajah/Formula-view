import * as T from 'three'
import { L, Road, clamp, mix, turns, wrap, type State, type Trace } from './data'

// The TV cut sheet is indexed by the followed car's unwrapped distance. In
// particular, the last leg goes *through* the timing line, well into the next
// lap. Every pose is a pure function of the recording, including after a seek.
export type Directed = 'tv' | 'drone' | 'heli' | 'long'
export type Lens = Exclude<Directed, 'tv'> | 'track'
export const lensTitle = { track: '长焦', long: '跟拍', drone: '无人机', heli: '航拍' }
type Leg = readonly [number, Lens, Lens, Lens]
const legs: readonly Leg[] = [
  // distance at the start, followed by three alternative edits
  [208, 'heli', 'drone', 'heli'], // slow pan through both of the opening corners
  [910, 'track', 'track', 'long'], // the long approach to T3
  [1435, 'drone', 'long', 'drone'],
  [1870, 'long', 'heli', 'long'],
  [2255, 'heli', 'drone', 'heli'],
  [2620, 'drone', 'long', 'drone'], // the entire gate and climb, T8 through T12
  [3015, 'long', 'heli', 'long'],
  [3600, 'drone', 'long', 'heli'], // downhill braking through T16
  [4210, 'heli', 'drone', 'long'],
  [4965, 'long', 'heli', 'drone'],
  [5520, 'track', 'track', 'track'], // start/finish, held across the lap boundary
]
export const directedMode = (mode: string): mode is Directed =>
  mode === 'tv' || mode === 'drone' || mode === 'long' || mode === 'heli'
const smooth = T.MathUtils.smoothstep
const vec = T.Vector3
const deg = T.MathUtils.radToDeg
const tau = Math.PI * 2
export interface Plan {
  lens: Lens
  cut: number
  section: number
  phase: number
  pit: boolean
  finish: boolean
}
export function programme(row: State, mode: Directed): Plan {
  const s = row.s
  const lap = Math.floor((s - legs[0][0]) / L)
  const local = s - lap * L
  let section = legs.length - 1
  while (section > 0 && local < legs[section][0]) section--
  const edit = ((lap % 3) + 3) % 3
  const from = legs[section][0],
    to = legs[section + 1]?.[0] ?? L + legs[0][0]
  const finish = section === legs.length - 1 && lap === 50
  // A straight occupied by a pit visit has its own moving camera, selected
  // for the whole shot (including the second SC procession). No cut on d=8.1.
  const pit = row.driver.pits.some(
    (p) => (section === legs.length - 1 && p.lap === lap + 1) || (section === 0 && p.lap === lap)
  )
  let lens = mode === 'tv' ? (legs[section][edit + 1] as Lens) : mode
  if (mode === 'tv' && pit) lens = section === 0 ? 'drone' : 'long'
  // A pit stop can join two adjacent tracking legs. Use one uninterrupted id.
  const joined = pit && section === legs.length - 1 && legs[section - 1][edit + 1] === lens
  const n = mode === 'tv' ? lap * legs.length + section - Number(joined) : 0
  return { lens, cut: n, section, phase: clamp((local - from) / (to - from), 0, 1), pit, finish }
}
export type View = {
  eye: T.Vector3
  aim: T.Vector3
  up: T.Vector3
  near: number
  fov: number
}
const fovFor = (eye: T.Vector3, aim: T.Vector3, half: number) =>
  clamp(2 * deg(Math.atan2(half, eye.distanceTo(aim))), 0.86, 65)
const vertical = () => new vec(0, 1, 0)

// Spatial convolution keeps the path independent of the frame rate. The car
// can change speed partway through a shot without rotating a camera in place.
function path(road: Road, s: number, d: number, span: number) {
  const sum = road.at(s, d).multiplyScalar(6)
  for (const side of [-1, 1]) {
    sum.addScaledVector(road.at(s + span * 0.5 * side, d), 4)
    sum.add(road.at(s + span * side, d))
  }
  return sum.multiplyScalar(1 / 16)
}
function anchor(road: Road, row: State, plan: Plan, zoom: number): View {
  const backStraight = plan.section === 1
  const at = backStraight ? 1478 : plan.finish ? 204 : 273
  const x = backStraight ? -3.85 : plan.finish ? -2.85 : -1.88
  const eye = road.at(at, x, backStraight ? 3.87 : plan.finish ? 3.08 : 3.73)
  const aim = row.pos.clone().addScaledVector(row.forward, 0.41)
  aim.y += 0.67
  // Breathe out as the pack approaches, pulling focus from the field to
  // the selected car. Calculate optical zoom in metres at the subject.
  const distance = aim.distanceTo(eye)
  const half = (3.32 + 3.45 * smooth(distance, 48, 635)) * zoom
  return { eye, aim, up: vertical(), near: 0.54, fov: fovFor(eye, aim, half) }
}

// Start/finish lights and the cross-track advertising bridges. Both mobile
// lenses fly under these. Use a long approach ramp to avoid sudden dives.
const bridges = [106, 608, 1270, 1850, 2520, 3050, 3540, 4020, 4644, 5250, 5795]
function nearest(k: number, points: readonly number[]) {
  let m = L
  for (const p of points) {
    const delta = Math.abs(k - p)
    m = Math.min(m, delta, L - delta)
  }
  return m
}
function mobile(road: Road, row: State, t: number, drone: boolean, zoom: number, pitVisit: boolean): View {
  const { s, d } = row,
    k = wrap(s)
  // Filter road width over the run-in and run-out. In particular an abrupt
  // widening on the final straight must not accelerate the lens away.
  const fast = smooth(k, 4170, 4270) * (1 - smooth(k, 5180, 5290))
  const bend = (1 - 0.68 * fast) * (1 - smooth(nearest(k, turns), 14, 121))
  let narrow = 0
  for (let i = -5; i <= 5; i++) {
    narrow += ((6 - Math.abs(i)) * (1 - smooth(road.width(s + i * 15), 3.85, 6.95))) / 36
  }
  const pit = pitVisit ? smooth(d, 2.8, 10.1) * (1 - smooth(nearest(k, [0]), 465, 555)) : 0
  const phase = (s / L) * tau
  const sideSlide = Math.sin(phase * 4.0 + 1.36 + t * 0.046)
  const close = 1 - (1 - bend) * (1 - narrow) * (1 - pit)
  const delta = drone ? mix(28 + 3.1 * sideSlide, 12.4, close) : mix(36.5 + 4.3 * sideSlide, 13.85, close)
  const station = s + (drone ? -delta : delta)
  const edge = Math.max(0.22, road.width(station) - 2.05)
  const sway = drone ? Math.sin(phase * 3.0 + t * 0.108) : Math.sin(phase * 2.0 + t * 0.071 + 0.75)
  const lateral = clamp(edge * sway * (1 - 0.7 * close) + 0.12 * d, -edge, edge)
  const track = path(road, station, lateral, mix(7, 4, close))
  const eye = track.lerp(path(road, station, clamp(d, 7.1, 15.8), 3), pit)
  const clearance = nearest(wrap(station), bridges)
  const lift = smooth(clearance, 33, 145) * (1 - pit) * (1 - 0.68 * narrow)
  const height = drone ? 3.68 + lift * (5.95 + 1.36 * sideSlide) : 2.36 + 0.72 * sideSlide + 0.42 * bend
  eye.y += mix(height, drone ? 3.42 : 2.88, pit)
  const aim = row.pos.clone().addScaledVector(row.forward, drone ? 1.47 : 0.28)
  aim.y += drone ? 0.7 : 0.56
  const up = vertical()
  if (drone) {
    const heading = aim.clone().sub(eye).normalize()
    const turn = road.dir(s - 16).cross(road.dir(s + 16)).y
    up.applyAxisAngle(heading, -turn * 0.061 + 0.009 * sway)
  }
  const altitude = drone ? Math.max(0, height - 3) * 0.28 : 0
  const half =
    (drone ? 4.38 + altitude + 0.45 * sideSlide : 3.02 + 0.011 * delta + 0.37 * sideSlide) * zoom
  return { eye, aim, up, near: 0.19, fov: fovFor(eye, aim, half) }
}

// Inertial helicopter tracking. Smooth the flight path over several seconds
// of the recorded run, while the long lens can pan faster to keep the cars
// in frame. Its compass heading is independent of the driver's steering.
function aerial(
  road: Road,
  row: State,
  t: number,
  trace: Trace | undefined,
  zoom: number,
  field: readonly State[]
): View {
  const { s, pos } = row
  const centre = new vec()
  let weight = 0
  for (let i = -6; i <= 6; i++) {
    const offset = i * 0.39
    const q = trace?.motion(t + offset)
    const p = q ? road.at(q.s, q.d) : road.at(s + (offset * row.speed) / 3.6, row.d)
    const w = 7 - Math.abs(i)
    centre.addScaledVector(p, w)
    weight += w
  }
  centre.multiplyScalar(1 / weight)
  const cycle = (tau * s) / L
  const heading = 0.43 + 0.29 * Math.sin(cycle - 0.52) + 0.15 * Math.sin(0.051 * t)
  const offshore = new vec(Math.sin(heading), 0, Math.cos(heading))
  const shift = centre.sub(pos)
  shift.y = 0
  const radius = shift.length()
  if (radius > 0.01) shift.multiplyScalar((16 * Math.tanh(radius / 16)) / radius)
  // At the exit of T4 the south cornice rises 28 m just behind the catch
  // fence. Bring the helicopter over the road on a 165 m easing ramp,
  // preserving the compass heading, field of view and continuous take.
  const overRoofs = 1 - smooth(Math.abs(wrap(s) - 1835), 68, 233)
  const eye = pos
    .clone()
    .addScaledVector(shift, 1 - 0.52 * overRoofs)
    .addScaledVector(offshore, (39 + 5 * Math.sin(0.04 * t)) * (1 - 0.48 * overRoofs))
  eye.y += 132 + 12 * Math.sin(cycle * 2) + 5 * Math.cos(0.064 * t)
  // Weight the field gradually so another car entering the shot cannot
  // cause a snap. A lone car gets a tighter lens than a safety-car train.
  const group = new vec()
  let sum = 0
  for (const other of field) {
    if (other.driver === row.driver || !other.visible) continue
    const dx = other.pos.clone().sub(pos)
    const gap = Math.abs(wrap(other.s - s + L / 2) - L / 2)
    const w =
      (1 - smooth(dx.length(), 8, 61)) * (1 - smooth(gap, 44, 74)) * smooth(other.driver.end - t, 0, 1.2)
    group.addScaledVector(dx, w)
    sum += w
  }
  group.multiplyScalar(0.64 / (1 + sum)).clampLength(0, 6.6)
  const aim = pos.clone().add(group)
  aim.y += 0.47
  const half = (15.75 + 6.2 * (1 - 1 / (1 + sum)) + 1.12 * Math.sin(t * 0.12)) * zoom
  return { eye, aim, up: offshore.negate(), near: 1.4, fov: fovFor(eye, aim, half) }
}
export function direct(
  road: Road,
  row: State,
  t: number,
  mode: Directed,
  zoom: number,
  trace?: Trace,
  field: readonly State[] = []
) {
  const plan = programme(row, mode)
  const view =
    plan.lens === 'track'
      ? anchor(road, row, plan, zoom)
      : plan.lens === 'heli'
        ? aerial(road, row, t, trace, zoom, field)
        : mobile(road, row, t, plan.lens === 'drone', zoom, plan.pit)
  return { plan, view }
}
