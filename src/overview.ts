import type { PerspectiveCamera } from 'three'
import { L, Road, type State, type Race } from './data'
import './overview.css'

type Point = { x: number; y: number }
type Bounds = { left: number; right: number; top: number; bottom: number }
export type LabelMode = 'follow' | 'all' | 'none'

// Reserve the actual occupied part of the HUD even at non-default browser zoom.
export function mapBounds(): Bounds {
  const w = innerWidth,
    h = innerHeight
  const rect = (id: string) => document.getElementById(id)!.getBoundingClientRect()
  const bar = rect('transport')
  if (!bar.width) return { left: 0, top: 0, right: w, bottom: h }
  if (w < 760) {
    const ranking = rect('ranking')
    const card = rect('card')
    const bottom = ranking.width ? ranking.top : card.width ? card.top : bar.top
    return { left: 3, top: Math.min(62, h * 0.16), right: w - 3, bottom: Math.max(bottom - 6, h * 0.5) }
  }
  return { left: rect('tower').right + 6, top: 10, right: w - 10, bottom: bar.top - 10 }
}

// Labels may move to one side of a close fight. The projected car position never moves.
const offsets = [
  [0, -24],
  [0, 24],
  [-42, 0],
  [42, 0],
  [-36, -24],
  [36, -24],
  [-36, 24],
  [36, 24],
  [0, -49],
  [0, 49],
  [-66, 0],
  [66, 0],
  [-62, -26],
  [62, -26],
  [-62, 26],
  [62, 26],
  [-48, -50],
  [48, -50],
  [-48, 50],
  [48, 50],
  [0, -74],
  [0, 74],
]
export function labelAnchor(
  p: Point,
  width: number,
  field: Bounds,
  points: Point[],
  busy: Bounds[],
  prior: number
) {
  const half = width / 2
  const fits = (index: number) => {
    const [dx, dy] = offsets[index]
    const x = p.x + dx,
      y = p.y + dy
    const box = { left: x - half, top: y - 10, right: x + half, bottom: y + 10 }
    if (
      box.left < field.left ||
      box.right > field.right ||
      box.top < field.top ||
      box.bottom > field.bottom
    )
      return
    if (
      busy.some(
        (b) =>
          box.left < b.right + 3 &&
          box.right > b.left - 3 &&
          box.top < b.bottom + 3 &&
          box.bottom > b.top - 3
      )
    )
      return
    if (points.some((q) => Math.abs(x - q.x) < half + 8 && Math.abs(y - q.y) < 19)) return
    busy.push(box)
    return { dx, dy, index }
  }
  if (prior >= 0 && prior < 8) {
    const keep = fits(prior)
    if (keep) return keep
  }
  for (let i = 0; i < offsets.length; i++) {
    const anchor = fits(i)
    if (anchor) return anchor
  }
}

export class Overview {
  private markers
  private path = document.createElementNS('http://www.w3.org/2000/svg', 'path')
  private frameKey = ''
  private inset = false
  private layer = document.createElement('div')
  constructor(
    private road: Road,
    race: Race,
    select: (i: number) => void
  ) {
    const layer = this.layer
    layer.id = 'overview'
    layer.hidden = true
    layer.setAttribute('aria-label', '赛道全景实时位置')
    const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg')
    svg.setAttribute('aria-hidden', 'true')
    svg.append(this.path)
    layer.append(svg)
    this.markers = new Map(
      race.drivers.map((d, i) => {
        const mark = document.createElement('button')
        mark.className = 'map-mark'
        mark.dataset.driver = String(d.n)
        mark.style.setProperty('--team', d.color)
        mark.translate = false
        mark.onclick = (e) => {
          e.stopPropagation()
          select(i)
        }
        mark.innerHTML = '<i></i><span class="map-name"><b></b>' + d.code + '</span>'
        layer.append(mark)
        return [
          d.n,
          {
            mark,
            line: mark.firstElementChild as HTMLElement,
            label: mark.lastElementChild as HTMLElement,
            place: mark.querySelector('b')!,
            prior: -1 as number,
          },
        ] as [
          number,
          {
            mark: HTMLButtonElement
            line: HTMLElement
            label: HTMLElement
            place: HTMLElement
            prior: number
          },
        ]
      })
    )
    document.getElementById('names')!.after(layer)
  }

  draw(
    camera: PerspectiveCamera | null,
    sorted: State[],
    active: State,
    labels: LabelMode,
    inset: boolean,
    reset: boolean
  ) {
    const layer = this.layer
    if (!camera) {
      if (!layer.hidden) this.frameKey = ''
      layer.hidden = true
      return
    }
    if (inset !== this.inset) {
      this.inset = inset
      // Sibling of the swap button so no interactive elements are nested.
      if (inset) document.getElementById('pip')!.before(layer)
      else document.getElementById('names')!.after(layer)
      layer.classList.toggle('map-inset', inset)
    }
    layer.hidden = false
    const width = inset ? layer.clientWidth : innerWidth,
      height = inset ? layer.clientHeight : innerHeight
    const field = inset ? { left: 0, top: 0, right: width, bottom: height } : mapBounds()
    const key = [inset, width, height, field.left, field.top, field.bottom, labels].join('/')
    const project = (pos: State['pos']) => {
      const v = pos.clone().project(camera)
      return { x: ((1 + v.x) * width) / 2, y: ((1 - v.y) * height) / 2 }
    }
    if (this.frameKey !== key) {
      this.frameKey = key
      reset = true
      let route = ''
      for (let s = 0; s < L; s += 8) {
        const { x, y } = project(this.road.center(s))
        route += (s ? 'L' : 'M') + x.toFixed(1) + ' ' + y.toFixed(1)
      }
      this.path.setAttribute('d', route + 'Z')
    }
    const blocked: Bounds[] = []
    if (!inset)
      for (const id of ['card', 'notice']) {
        const r = document.getElementById(id)!.getBoundingClientRect()
        if (r.width) blocked.push(r)
      }
    const cars = sorted.map((r, i) => ({ r, rank: i + 1 })).filter(({ r }) => r.visible && !r.out)
    cars.sort((a, b) => Number(b.r === active) - Number(a.r === active))
    const points = cars.map(({ r }) => project(r.pos))
    for (const r of sorted) this.markers.get(r.driver.n)!.mark.hidden = !r.visible || r.out
    for (const [i, { r, rank }] of cars.entries()) {
      const item = this.markers.get(r.driver.n)!
      const { mark, label, line, place } = item
      const point = points[i]
      const chosen = r === active
      mark.style.transform = 'translate(' + point.x.toFixed(2) + 'px,' + point.y.toFixed(2) + 'px)'
      mark.classList.toggle('selected', chosen)
      mark.classList.toggle('pit', r.pit)
      mark.tabIndex = inset ? -1 : 0
      const title = 'P' + rank + ' · ' + r.driver.name + (r.pit ? ' · 维修区' : '')
      if (mark.title !== title) {
        mark.title = title
        mark.setAttribute('aria-label', title)
      }
      const full = chosen || width >= 1000
      const text = full ? String(rank) : ''
      if (place.textContent !== text) place.textContent = text
      const w = full ? 62 : 40
      const show = !inset && (labels === 'all' || (chosen && labels === 'follow'))
      const pos = show ? labelAnchor(point, w, field, points, blocked, reset ? -1 : item.prior) : undefined
      item.prior = pos?.index ?? -1
      label.hidden = line.hidden = !pos
      if (!pos) continue
      label.style.width = w + 'px'
      label.style.transform = 'translate(' + pos.dx + 'px,' + pos.dy + 'px) translate(-50%,-50%)'
      line.style.width = Math.hypot(pos.dx, pos.dy) + 'px'
      line.style.transform = 'rotate(' + Math.atan2(pos.dy, pos.dx) + 'rad)'
    }
  }
}
