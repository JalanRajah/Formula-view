import { clamp, Driver } from './data'
export type Serie = {
  values: (number | null)[]
  name: string
  color: string
  driver?: Driver
  active?: boolean
}
export type Plot = {
  key: string
  title: string
  note: string
  max: number
  bottom: number
  top: number
  horizontal: [number, string][]
  ticks: number[]
  lines: Serie[]
  height: number
  bands?: number[][]
  endLabels?: boolean
  fill?: boolean
  field?: boolean
  label: (i: number) => string
  format: (v: number) => string
  axis?: (v: number) => string
  pick: (i: number, line: Serie) => void
}
const W = 624,
  X = 47,
  Y = 14
const round = (v: number) => Number(v.toFixed(2))
const right = (c: Plot) => W - (c.endLabels ? 52 : 17)
const horizontal = (c: Plot, i: number) => X + (right(c) - X) * clamp(i / c.max, 0, 1)
const vert = (c: Plot, v: number) => Y + c.height * (1 - (v - c.bottom) / (c.top - c.bottom))
const linePath = (c: Plot, s: Serie) => {
  let path = '',
    move = true
  for (let k = 0; k < s.values.length; k++) {
    const v = s.values[k]
    if (v === null) {
      move = true
      continue
    }
    path += (move ? 'M' : 'L') + round(horizontal(c, k)) + ' ' + round(vert(c, v))
    move = false
  }
  return path
}
export function plot(c: Plot) {
  const x = (v: number) => round(horizontal(c, v)),
    y = (v: number) => round(vert(c, v)),
    R = right(c),
    H = c.height
  const area = 'clip-' + c.key
  const lines = c.lines
    .map((s, i) => {
      const p = linePath(c, s),
        v = s.values.at(-1)
      const shade = c.fill
        ? '<path d="' + p + ' L' + R + ' ' + y(0) + 'H' + X + 'Z" fill="' + s.color + '" opacity=".10"/>'
        : ''
      const label =
        c.endLabels && v != null
          ? '<text x="' +
            (R + 9) +
            '" y="' +
            (y(v) + 4) +
            '" class="endlabel" fill="' +
            (s.active ? '#fff' : '#a0a7b8') +
            '">' +
            s.name +
            '</text>'
          : ''
      return (
        '<g class="series ' +
        (s.active ? 'primary' : 'secondary') +
        '" data-series="' +
        i +
        '"><g clip-path="url(#' +
        area +
        ')">' +
        shade +
        '<path d="' +
        p +
        '" stroke="' +
        s.color +
        '" fill="none" stroke-width="' +
        (s.active ? 2.65 : 1.45) +
        '"/></g>' +
        label +
        '</g>'
      )
    })
    .join('')
  return `<section class="figure" data-figure="${c.key}"><h3>${c.title}<button title="切换图表或数据表" aria-label="${c.title}数据表" data-grid="${c.key}"><svg viewBox="0 0 20 20" width="19" height="19" fill="none" stroke="currentColor" stroke-width="1.55"><rect x="2.5" y="2.5" width="15" height="15" rx="1.5"/><path d="M3 8h14M3 13h14M8 3v14"/></svg></button></h3>
 <p>${c.note}</p>
 ${c.lines.length > 1 ? '<div class="legend">' + (c.field ? c.lines.filter((s) => s.active).reverse() : c.lines.filter((s) => s.active)).map((s) => '<span style="--ink:' + s.color + '">' + s.name + '</span>').join('') + '</div>' : ''}
 <div class="plot" data-chart="${c.key}" tabindex="0" role="group" aria-label="${c.title}，方向键查看，回车跳转">
 <svg viewBox="0 0 ${W} ${H + Y + 30}" aria-hidden="true">
 <defs><clipPath id="${area}"><rect x="${X - 2}" y="${Y - 2}" width="${R - X + 4}" height="${H + 4}"/></clipPath></defs>
 ${(c.bands || []).map(([a, b]) => '<rect fill="#ffce48" opacity=".12" x="' + x(a) + '" y="' + Y + '" width="' + (x(b) - x(a)) + '" height="' + H + '"/>').join('')}
 ${c.ticks.map((t) => '<path d="M' + X + ' ' + y(t) + 'H' + R + '" class="rule ' + (t === 0 ? 'zero' : '') + '"/><text text-anchor="end" x="' + (X - 9) + '" y="' + (y(t) + 4) + '">' + (c.axis?.(t) ?? t) + '</text>').join('')}
 ${c.horizontal.map(([i, label]) => '<text x="' + x(i) + '" y="' + (Y + H + 21) + '" text-anchor="' + (i === 0 ? 'start' : i === c.max ? 'end' : 'middle') + '">' + label + '</text>').join('')}
 ${lines}
 <path class="livehair" d="M0 ${Y - 3}V${Y + H + 3}"/>
 <path class="crosshair" d="M0 ${Y}V${Y + H}"/></svg><aside hidden></aside></div><div class="numbers" hidden></div></section>`
}
function closest(c: Plot, i: number, py?: number) {
  const avail = c.lines.filter((s) => s.values[i] != null)
  if (py === undefined) return avail.find((s) => s.active) ?? avail[0]
  return avail.sort(
    (a, b) => Math.abs(vert(c, a.values[i]!) - py) - Math.abs(vert(c, b.values[i]!) - py)
  )[0]
}
export function wirePlot(body: HTMLElement, c: Plot) {
  const box = body.querySelector<HTMLElement>('[data-chart="' + c.key + '"]')!
  const tip = box.querySelector('aside')!,
    hair = box.querySelector<SVGPathElement>('.crosshair')!
  const live = box.querySelector<SVGPathElement>('.livehair')!
  const grid = box.nextElementSibling as HTMLElement
  const toggle = box.closest('section')!.querySelector('button')!
  let index = 0,
    at = 0
  const set = (i: number, py?: number) => {
    index = clamp(Math.round(i), 0, c.max)
    const x = horizontal(c, index)
    hair.setAttribute('transform', 'translate(' + x + ' 0)')
    hair.style.visibility = 'visible'
    const close = closest(c, index, py)
    const lines = c.field && close ? [close, ...c.lines.filter((s) => s.active && s !== close)] : c.lines
    tip.innerHTML =
      '<b>' +
      c.label(index) +
      '</b>' +
      lines
        .filter((s) => s.values[index] != null)
        .map(
          (s) =>
            '<div><i style="background:' +
            s.color +
            '"></i>' +
            s.name +
            '<strong>' +
            c.format(s.values[index]!) +
            '</strong></div>'
        )
        .join('')
    tip.hidden = false
    const width = box.clientWidth
    tip.style.left =
      clamp(
        (x / W) * width + (x > W / 2 ? -tip.offsetWidth - 10 : 10),
        0,
        Math.max(0, width - tip.offsetWidth)
      ) + 'px'
    if (c.field)
      box
        .querySelectorAll('.series')
        .forEach((el, j) => el.classList.toggle('picked', c.lines[j] === close))
  }
  function pointer(ev: MouseEvent) {
    const rect = box.getBoundingClientRect()
    const x = ((ev.clientX - rect.left) / rect.width) * W
    at = ((ev.clientY - rect.top) / rect.height) * (c.height + Y + 30)
    set(((x - X) / (right(c) - X)) * c.max, at)
  }
  const hide = () => {
    tip.hidden = true
    hair.style.visibility = 'hidden'
    box.querySelector('.picked')?.classList.remove('picked')
  }
  box.onpointermove = pointer
  box.onpointerleave = hide
  box.onblur = hide
  box.onclick = (e) => {
    pointer(e)
    const line = closest(c, index, at)
    if (line) c.pick(index, line)
  }
  box.onkeydown = (e) => {
    if (e.key === 'Enter') {
      const s = closest(c, index)
      if (s) c.pick(index, s)
    } else if (e.key === 'ArrowRight' || e.key === 'ArrowLeft')
      set(index + (e.key === 'ArrowRight' ? 1 : -1))
    else return
    e.stopPropagation()
    e.preventDefault()
  }
  toggle.onclick = () => {
    grid.hidden = !grid.hidden
    box.hidden = !grid.hidden
    toggle.setAttribute('aria-pressed', String(!grid.hidden))
    if (!grid.hidden) hide()
    if (grid.hidden || grid.childElementCount) return
    const order = c.lines.map((_, i) => i)
    if (c.field) order.unshift(...order.splice(-2).reverse())
    grid.innerHTML =
      '<table><thead><tr><th>' +
      (c.field || c.key === 'laps' ? '圈' : c.key === 'weather' ? '比赛时间' : '里程') +
      '</th>' +
      order.map((j) => '<th>' + c.lines[j].name + '</th>').join('') +
      '</tr></thead><tbody>' +
      Array.from(
        { length: c.max + 1 },
        (_, i) =>
          '<tr><th>' +
          c.label(i) +
          '</th>' +
          order
            .map(
              (k) =>
                '<td>' +
                (c.lines[k].values[i] != null
                  ? '<button data-x="' +
                    i +
                    '" data-line="' +
                    k +
                    '">' +
                    c.format(c.lines[k].values[i]!) +
                    '</button>'
                  : '—') +
                '</td>'
            )
            .join('') +
          '</tr>'
      ).join('') +
      '</tbody></table>'
    grid.onclick = (e) => {
      const b = (e.target as Element).closest<HTMLElement>('[data-x]')
      if (b) c.pick(Number(b.dataset.x), c.lines[Number(b.dataset.line)])
    }
  }
  return (v: number | null) => {
    live.style.visibility = v == null ? 'hidden' : 'visible'
    if (v != null) live.setAttribute('transform', 'translate(' + round(horizontal(c, v)) + ' 0)')
  }
}
