"""Replay contact audit. Run python3 scripts/clearance.py after importing the fleet.

Node 22.7+ executes the shipped TypeScript pose sampler and Three geometry in
memory, without a browser or a bundle. Python aggregates the frame-level results.
"""
import json
import os
from pathlib import Path
import subprocess

ROOT = Path(__file__).resolve().parents[1]
PROOF = ROOT / "proof"
HZ = 60
# teams.json records length and radii. Width comes from the same 11 upstream
# public/models/cars/<team>.json manifests, release 7da92b44b1f327f29b22460ae425ff1f592a145b.
WIDTH = dict.fromkeys(
    "alpine astonmartin audi cadillac ferrari haas mclaren mercedes "
    "racingbulls redbull williams".split(), 1.896
)
ENGINE = r"""
import fs from 'node:fs'
import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
import { MeshoptDecoder } from 'three/addons/libs/meshopt_decoder.module.js'
import { Trace, Road, turns } from './src/data.ts'
import { armSolver, frontAngle } from './src/driver.ts'
const { hz, width } = JSON.parse(process.argv[2])
const from = (p) => JSON.parse(fs.readFileSync('public/' + p)),
  race = from('data/race.json')
const road = new Road(from('data/track.json')),
  manifests = from('models/cars/teams.json')
const buf = fs.readFileSync('public/data/telemetry.bin'),
  raw = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength)
globalThis.self = globalThis
globalThis.createImageBitmap = async () => ({})
globalThis.ProgressEvent = class {}
const gltf = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder)
const V = T.Vector3,
  M = T.Matrix4,
  X = new V(1, 0, 0),
  Y = new V(0, 1, 0)
const roots = {},
  dimensions = {}
for (const m of Object.values(manifests)) {
  if (roots[m.team]) continue
  const file = fs.readFileSync('public/models/cars/' + m.team + '_lod0.glb')
  const root = (
    await gltf.parseAsync(file.buffer.slice(file.byteOffset, file.byteOffset + file.byteLength), '')
  ).scene
  roots[m.team] = root
  const box = new T.Box3().setFromObject(root, true)
  const length = box.max.z - box.min.z,
    w = box.max.x - box.min.x
  if (!(Math.abs(length - m.length) < 0.003 && Math.abs(w - width[m.team]) < 0.03))
    throw Error(m.team + ' dimensions: ' + [length, w])
  dimensions[m.team] = {
    length: m.length,
    width: width[m.team],
    measured: w,
    tail: box.min.z,
    nose: box.max.z,
    height: box.max.y,
  }
}
// Recreate the segment vertices and pit-wall exceptions in src/city.ts.
// Index each full segment into a grid padded by the cars' horizontal bounding radius.
const barriers = [],
  grid = new Map()
function addBarrier(a, b, label, low, high) {
  const triangles = []
  function v(p, h) {
    return new V(p.x, p.y + h, p.z)
  }
  triangles.push(
    new T.Triangle(v(a, low), v(b, low), v(b, high)),
    new T.Triangle(v(b, high), v(a, high), v(a, low))
  )
  const id = barriers.length
  const barrier = { a, b, label, triangles, id, dx: b.x - a.x, dz: b.z - a.z }
  barriers.push(barrier)
  for (
    let i = Math.floor((Math.min(a.x, b.x) - 4) / 8);
    i <= Math.floor((Math.max(a.x, b.x) + 4) / 8);
    i++
  )
    for (
      let j = Math.floor((Math.min(a.z, b.z) - 4) / 8);
      j <= Math.floor((Math.max(a.z, b.z) + 4) / 8);
      j++
    ) {
      const k = i * 10000 + j
      if (!grid.has(k)) grid.set(k, [])
      grid.get(k).push(barrier)
    }
}
const pitWidth = (s) =>
  s < 380
    ? 18
    : s < 530
      ? 18 - ((s - 380) * 11) / 150
      : s > 5750
        ? Math.min(18, 7.8 + (s - 5750) * 0.083)
        : road.width(s)
for (let i = 0; i < 24; i++) {
  const end = Math.floor(((i + 1) * 6003) / 24)
  for (let j = Math.floor((i * 6003) / 24); j < end; j += 12) {
    const b = Math.min(end, j + 12),
      m = (b + j) / 2
    const step = (j < 530 || turns.some((t) => Math.abs(j - t) < 39)) && m <= 5440 && m >= 210 ? 3 : 1
    for (const r of [-1, 1]) {
      const pit = r === 1 && (m < 535 || m > 5750),
        w = (s) => (pit ? Math.max(road.width(s), pitWidth(s)) : road.width(s))
      for (let h = 0; h < step; h++) {
        const a = j + ((b - j) * h) / step,
          z = j + ((b - j) * (h + 1)) / step
        const wall = (d1, d2, name, base, top) =>
          addBarrier(road.at(a, d1), road.at(z, d2), name, base, top)
        if (!(r === 1 && m < 260)) {
          const p = T.MathUtils.lerp(w(j), w(b), h / step),
            q = T.MathUtils.lerp(w(j), w(b), (h + 1) / step)
          wall(r * p, r * q, 'outer', -0.26, 1.17)
          wall(r * (p - 0.028), r * (q - 0.028), 'panel', 0.1, 1.074)
        }
        if (pit && (m > 5890 || m < 395)) {
          wall(road.width(a), road.width(z), 'divider', -0.05, 1.15)
          wall(road.width(a) - 0.035, road.width(z) - 0.035, 'divider-panel', 0.11, 1.054)
        }
      }
    }
  }
}
const cars = race.drivers.map((d) => {
  const spec = manifests[d.n],
    dim = dimensions[spec.team],
    root = roots[spec.team].clone()
  const hinges = [],
    meshes = []
  root.traverse((o) => {
    const hinge = (axis, angle) => {
      const q = o.quaternion.clone(),
        rotation = new T.Quaternion()
      hinges.push((s) => o.quaternion.copy(q).multiply(rotation.setFromAxisAngle(axis, angle(s))))
    }
    if (o.name === 'driver_helmet') hinge(Y, (s) => s.steer * 0.82)
    if (o.name === 'steering_wheel')
      hinge(new V(0, 0, 1), (s) => -T.MathUtils.clamp(s.steer * 10.8, -2.85, 2.85))
    if (/^steer_F[LR]$/.test(o.name)) hinge(Y, (s) => frontAngle(s.steer,o.name==='steer_FL'))
    if (/^wheel_[FR][LR]$/.test(o.name)) hinge(X, (s) => o.name[6] === 'F' ? s.frontS / spec.rf : s.s / spec.rr)
    if (/^(fw|rw)_flap/.test(o.name) && 'closedDeg' in o.userData)
      hinge(X, (s) =>
        T.MathUtils.degToRad(
          T.MathUtils.lerp(
            +o.userData.closedDeg,
            Number(o.userData.openDeg ?? 0),
            s.flap
          )
        )
      )
    if (!o.isMesh) return
    const g = o.geometry
    if (!g.boundingBox) g.computeBoundingBox()
    meshes.push({ o, g, box: new T.Box3(), name: o.name + '/' + o.material.name })
  })
  for (const side of ['L','R']) {
    const move=armSolver(root,side)
    if(move) hinges.push(move)
  }
  return { n: d.n, d, spec, dim, trace: new Trace(d, raw, race.hz, race.sc), root, hinges, meshes }
})
function pose(c, t) {
  const s = (c.s = c.trace.sample(t, road)),
    p = s.pos,
    f = s.forward
  const h = Math.hypot(f.x, f.z)
  if (!s.visible) return false
  c.fx = f.x / h
  c.fz = f.z / h
  const shift = (c.dim.tail + c.dim.nose) * 0.5
  c.x = p.x + c.fx * shift
  c.z = p.z + c.fz * shift
  // Conservative planar OBB for broad phase only. Allow steering sweep,
  // slope and flap travel before testing individual triangles.
  c.halfZ = c.spec.length * 0.5 + 0.06 + Math.abs(f.y) * 1.3
  c.halfX = Math.max(c.dim.width, c.dim.measured) * 0.5 + 0.01 + Math.abs(s.steer) * 0.4
  return true
}
function overlap(a, b) {
  const gx = b.x - a.x,
    gz = b.z - a.z
  if (gx * gx + gz * gz > 49) return false
  const cos = Math.abs(a.fx * b.fx + a.fz * b.fz),
    sin = Math.abs(a.fx * b.fz - a.fz * b.fx)
  return (
    Math.abs(gx * a.fx + gz * a.fz) <= a.halfZ + cos * b.halfZ + sin * b.halfX &&
    Math.abs(gx * a.fz - gz * a.fx) <= a.halfX + cos * b.halfX + sin * b.halfZ &&
    Math.abs(gx * b.fx + gz * b.fz) <= b.halfZ + cos * a.halfZ + sin * a.halfX &&
    Math.abs(gx * b.fz - gz * b.fx) <= b.halfX + cos * a.halfX + sin * a.halfZ
  )
}
function closeTo(a, b) {
  const gx = b.a.x - a.x,
    gz = b.a.z - a.z
  const dot = gx * a.fx + gz * a.fz,
    cross = gx * a.fz - gz * a.fx
  const u = b.dx * a.fx + b.dz * a.fz,
    v = b.dx * a.fz - b.dz * a.fx
  return (
    Math.abs(2 * dot + u) <= 2 * a.halfZ + Math.abs(u) &&
    Math.abs(2 * cross + v) <= 2 * a.halfX + Math.abs(v) &&
    Math.abs(dot * v - cross * u) <= a.halfZ * Math.abs(v) + a.halfX * Math.abs(u)
  )
}
const alerts = [],
  stats = { frames: 0, samples: 0, pairs: 0, carBoxes: 0, wallBoxes: 0 }
for (let k = 0; k <= Math.floor(race.duration * hz); k++) {
  const t = k / hz,
    active = cars.filter((c) => pose(c, t))
  stats.frames++
  stats.samples += active.length
  stats.pairs += (active.length * (active.length - 1)) / 2
  for (let i = 0; i < active.length; i++) {
    const a = active[i]
    for (let j = 0; j < i; j++) {
      const b = active[j]
      if (!overlap(a, b)) continue
      stats.carBoxes++
      alerts.push([k, a.n, b.n])
    }
    for (const wall of grid.get(Math.floor(a.x / 8) * 10000 + Math.floor(a.z / 8)) ?? []) {
      if (!closeTo(a, wall)) continue
      stats.wallBoxes++
      alerts.push([k, a.n, -1 - wall.id])
    }
  }
}

// Local triangle hierarchies are shared between identical cars. Split along
// the longest axis, store conservative bounds, and compare in one car's frame.
const trees = new WeakMap()
function hierarchy(g) {
  if (trees.has(g)) return trees.get(g)
  const p = g.attributes.position,
    ix = g.index
  const read = (k) => new V().fromBufferAttribute(p, ix ? ix.getX(k) : k)
  const parts = []
  for (let i = 0; i < (ix ? ix.count : p.count); i += 3) {
    const t = new T.Triangle(read(i), read(i + 1), read(i + 2))
    if (t.getArea() > 1e-12) parts.push(t)
  }
  function build(tris) {
    const box = new T.Box3()
    for (const t of tris) box.expandByPoint(t.a).expandByPoint(t.b).expandByPoint(t.c)
    if (tris.length <= 10) return { box, tris }
    const size = box.getSize(new V()),
      center = box.getCenter(new V())
    const axis = size.x > size.y ? (size.x > size.z ? 'x' : 'z') : size.y > size.z ? 'y' : 'z'
    let l = [],
      r = []
    for (const t of tris) (t.a[axis] + t.b[axis] + t.c[axis] < 3 * center[axis] ? l : r).push(t)
    if (!l.length || !r.length) {
      const half = tris.length >> 1
      l = tris.slice(0, half)
      r = tris.slice(half)
    }
    return { box, left: build(l), right: build(r), span: size.lengthSq() }
  }
  const tree = build(parts)
  trees.set(g, tree)
  return tree
}
const ray = new T.Ray(),
  point = new V(),
  tmpA = new T.Triangle(),
  tmpB = new T.Triangle()
function edge(p, q, tri) {
  ray.origin.copy(p)
  ray.direction.subVectors(q, p)
  return (
    ray.intersectTriangle(tri.a, tri.b, tri.c, false, point) !== null &&
    point.distanceToSquared(p) <= ray.direction.lengthSq() + 1e-13
  )
}
function edges(a, b) {
  return edge(a.a, a.b, b) || edge(a.b, a.c, b) || edge(a.c, a.a, b)
}
function move(to, src, matrix) {
  to.a.copy(src.a).applyMatrix4(matrix)
  to.b.copy(src.b).applyMatrix4(matrix)
  to.c.copy(src.c).applyMatrix4(matrix)
}
const aBox = new T.Box3(),
  bBox = new T.Box3()
function intersect(a, am, b, bm) {
  if (!aBox.copy(a.box).applyMatrix4(am).intersectsBox(bBox.copy(b.box).applyMatrix4(bm))) return false
  if (a.tris && b.tris) {
    for (const ta of a.tris) {
      move(tmpA, ta, am)
      for (const tb of b.tris) {
        move(tmpB, tb, bm)
        if (edges(tmpA, tmpB) || edges(tmpB, tmpA)) return true
      }
    }
    return false
  }
  if (!a.tris && (b.tris || a.span > b.span))
    return intersect(a.left, am, b, bm) || intersect(a.right, am, b, bm)
  return intersect(a, am, b.left, bm) || intersect(a, am, b.right, bm)
}
function position(c, base) {
  for (const hinge of c.hinges) hinge(c.s)
  c.root.updateMatrixWorld(true)
  const frame = new M().lookAt(c.s.pos.clone().add(c.s.forward), c.s.pos, Y).setPosition(c.s.pos)
  if (!base) base = frame.clone().invert()
  frame.premultiply(base)
  for (const part of c.meshes) {
    part.matrix = new M().multiplyMatrices(frame, part.o.matrixWorld)
    part.box.copy(part.g.boundingBox).applyMatrix4(part.matrix)
  }
  return base
}
const byId = new Map(cars.map((c) => [c.n, c])),
  events = []
for (const [k, i, j] of alerts) {
  const time = k / hz,
    a = byId.get(i),
    b = byId.get(j),
    w = barriers[-1 - j]
  pose(a, time)
  const base = position(a)
  let pieces
  if (b) {
    pose(b, time)
    position(b, base)
    pieces = b.meshes
  } else {
    const box = new T.Box3().setFromPoints(w.triangles.flatMap((t) => [t.a, t.b, t.c]))
    pieces = [
      {
        matrix: base,
        box: box.clone().applyMatrix4(base),
        tree: { box, tris: w.triangles },
        name: w.label,
      },
    ]
  }
  const e = { time, i, j: b ? j : w.label, s: +(a.s.s % 6003).toFixed(2), d: +a.s.d.toFixed(3), hit: null }
  if (b) {
    e.along = +(((b.s.s - a.s.s + 6003 * 101.5) % 6003) - 3001.5).toFixed(3)
    e.lateral = +(b.s.d - a.s.d).toFixed(3)
  }
  meshes: for (const x of a.meshes)
    for (const y of pieces) {
      if (!x.box.intersectsBox(y.box)) continue
      if (intersect(hierarchy(x.g), x.matrix, y.tree ?? hierarchy(y.g), y.matrix)) {
        e.hit = [x.name, y.name]
        e.point = point
          .clone()
          .applyMatrix4(base.clone().invert())
          .toArray()
          .map((x) => +x.toFixed(3))
        break meshes
      }
    }
  events.push(e)
}
console.log(JSON.stringify({ hz, stats, dimensions, events }))
"""


def run():
    env = dict(os.environ, OPENBLAS_NUM_THREADS="1", MKL_NUM_THREADS="1", OMP_NUM_THREADS="1")
    args = json.dumps(dict(hz=HZ, width=WIDTH))
    p = subprocess.run(
        ["node", "--no-warnings", "--experimental-transform-types", "--input-type=module", "-", args],
        cwd=ROOT, env=env, input=ENGINE, text=True, check=True, stdout=subprocess.PIPE,
    )
    return json.loads(p.stdout)


def report(result):
    stats, events = result["stats"], result["events"]
    hits = [e for e in events if e["hit"]]
    car_hits = sum(isinstance(e["j"], int) for e in hits)
    assert stats["carBoxes"] + stats["wallBoxes"] == len(events)
    assert len(result["dimensions"]) == 11
    PROOF.mkdir(exist_ok=True)
    (PROOF / "clearance.json").write_text(json.dumps(result, indent=1) + "\n")
    summary = f"""# 巴库 2026 赛车间距复测

导入车队模型并安装 npm 依赖后，在项目根目录运行 `python3 scripts/clearance.py`。需 Node 22.7 或更高版本。逐帧预警及首次交点见 [clearance.json](clearance.json)。出现三角面相交时脚本仍会保存报告，并返回非零退出码。

按 {result['hz']} Hz 对 22 名车手进行全程采样，共检查 {stats['frames']:,} 个时刻、{stats['samples']:,} 个可见赛车样本和 {stats['pairs']:,} 组同时可见的车对。重复出现的同一车对按每个采样时刻单独统计。

| 检查对象 | 加宽包围框预警 | 复核后三角面相交 |
| --- | ---: | ---: |
| 赛车与赛车 | {stats['carBoxes']} | {car_hits} |
| 赛车与护墙或广告面 | {stats['wallBoxes']} | {len(hits) - car_hits} |

## 检查方法

- 直接运行 `src/data.ts` 的 Trace.sample 和 Road，读取当前竞赛数据、三次插值、朝向、坡度和退赛可见条件。预警采用带余量的有向包围框，包括前后悬偏置、转向和俯仰余量。
- 对每次预警，解码两车各自的 LOD0 三角网格，按车姿、前轮转向、车轮自转和翼片角度变换后，利用包围盒树检查两组网格中一方的三角形边是否穿过另一方的三角面，并交换双方复核。窄车鼻、前翼、后轮、底板、扩散器均沿用网格本身。车长、轮胎半径来自 teams.json，宽度来自上游对应车队清单。初筛取清单与静态网格两者中较大的宽度。
- 按 src/city.ts 分段复现赛道外墙、维修区隔墙和两类广告面，并在世界坐标中检索相邻墙段。高处铁丝网、立杆、车库、周边建筑及维修人员未纳入。
- 结论针对当前渲染轨迹和详细车模的采样时刻。没有连续时间扫掠，也没有覆盖简化模型、完全共面的贴合、纯包含情形或物理形变。结果不能用来判断真实比赛中的车手接触。

## 尺寸记录

单位为米。前端和尾端的位置取自车模局部坐标系的 Z 轴，以车模原点为零。

| 车队 | 清单车长 | 清单宽度 | 静态网格宽度 | 尾端 Z | 前端 Z |
| --- | ---: | ---: | ---: | ---: | ---: |
"""
    for name, dim in sorted(result["dimensions"].items()):
        fields = ("length", "width", "measured", "tail", "nose")
        summary += f"| {name} | " + " | ".join(f"{dim[k]:.3f}" for k in fields) + " |\n"
    summary += "\n## 近距预警范围\n\n| 车号 | 对方或墙面 | 首次时间（秒） | 末次时间（秒） | 预警数 | 相交数 |\n| --- | --- | ---: | ---: | ---: | ---: |\n"
    groups = {}
    for e in events:
        groups.setdefault((e["i"], e["j"]), []).append(e)
    for (i, j), rows in groups.items():
        count = sum(bool(e["hit"]) for e in rows)
        summary += f"| {i} | {j} | {rows[0]['time']:.3f} | {rows[-1]['time']:.3f} | {len(rows)} | {count} |\n"
    if hits:
        summary += "\n## 相交实例\n\n"
        for e in hits[:20]:
            summary += f"- {e['time']:.3f} 秒，{e['i']} 与 {e['j']}，{' 和 '.join(e['hit'])}。\n"
    (PROOF / "clearance.md").write_text(summary, encoding="utf-8")
    print(stats, "mesh intersections", len(hits))
    return len(hits)


if __name__ == "__main__":
    raise SystemExit(int(report(run()) > 0))
