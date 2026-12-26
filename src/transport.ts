import './transport.css'
import { lensTitle, type Lens } from './director'
import {
  createElement,
  Flag,
  OctagonX,
  TriangleAlert,
  Siren,
  Timer,
  Wrench,
  Video,
  Eye,
  Camera,
  Helicopter,
  Drone,
  Focus,
  Orbit,
  Map,
  Car,
  Gauge,
  ScanEye,
} from 'lucide'
import { icon } from './icons'
import { clamp, keyEvents, lap, last, timecode, type Race, type Driver, type State } from './data'
import { cameraNames, type CameraMode } from './scene'

const cameraIcons = {
  cockpit: Gauge,
  visor: ScanEye,
  tcam: Camera,
  nose: Car,
  rear: Eye,
  chase: Car,
  tv: Video,
  heli: Helicopter,
  drone: Drone,
  long: Focus,
  orbit: Orbit,
  map: Map,
}
const signals = {
  flag: Flag,
  out: OctagonX,
  incident: TriangleAlert,
  safety: Siren,
  fastest: Timer,
  pit: Wrench,
}
type Mark = { at: number; label: string; index?: number; sign?: keyof typeof signals }
const clock = (t: number) => timecode(t).replace(/^00:/, '').replace(/^01:/, '1:')

export function transportHTML(race: Race) {
  const control = (id: string, title: string, content = '') =>
    `<button type="button" id="${id}" title="${title}" aria-label="${title}">${content}</button>`
  // Russell held P1 on every timing lap, so the entire rail is Mercedes teal.
  const leader = race.drivers.find((d) => d.n === race.order[0][0])!
  return `<section id="transport" aria-label="回放控制">
    ${control('back', '上一关键时刻 ,', icon('SkipBack', 21))}
    ${control('play', '播放或暂停 Space', icon('Play', 21))}
    ${control('next', '下一关键时刻 .', icon('SkipForward', 21))}
    ${control('rate', '播放速度', '1×')}
    <div id="clock" title="总时长 ${timecode(race.duration)}"><b id="time"></b></div>
    <div id="scrub">
      <div id="rail" style="background:${leader.color}"><div id="elapsed"></div></div>
      <div id="trMarks" aria-hidden="true"></div><div id="lapScale"></div><div id="dot"></div>
      <input id="seek" aria-label="比赛时间轴，拖动时向上移可精细定位" type="range" step=".001" min="0" max="${race.duration}" value="0">
      <div id="momentMarks"></div><div id="tip" hidden></div>
    </div>
    ${control('mute', '切换声音 M', icon('VolumeX', 21))}
    ${control('camera', '切换机位 C', '<span id="cameraIcon"></span><span id="cameraName"></span>' + icon('ChevronUp', 14))}
    ${control('stats', '比赛数据 D', icon('ChartNoAxesColumn', 21) + '<span>比赛数据</span>')}
    ${control('settings', '画面与声音设置', icon('Settings2', 21))}
    ${control('info', '快捷键与来源 ?', icon('CircleHelp', 21))}
    ${control('hide', '隐藏界面 H', icon('EyeOff', 21))}
  </section>`
}

// Feature the selected driver's own pit entries. A transit has its own symbol
// and does not imply a tyre change. Other drivers' stops stay in the data panel.
function moments(events: ReturnType<typeof keyEvents>, driver: Driver, winner: Driver) {
  const marks: Mark[] = []
  events.forEach(([at, label], index) => {
    if (label === '拉塞尔进站' || label === '维修区车阵' || label === '最终成绩') return
    const mark: Mark = { at, label, index }
    if (at === 0) mark.sign = 'flag'
    if (label === '冲线决胜') {
      mark.sign = 'flag'
      mark.at = winner.end
      mark.label = '冠军冲线'
    }
    if (label.endsWith('退赛前')) mark.sign = 'out'
    if (label.includes('事故')) {
      mark.sign = 'incident'
      mark.label += '（时间近似）'
    }
    if (label === '全场最快圈') mark.sign = 'fastest'
    marks.push(mark)
  })
  for (const p of driver.pits) {
    const transit = p.stop == null && p.change == null
    marks.push({
      at: p.exit - p.duration,
      label: driver.code + (transit ? ' 通过维修区' : ' 进站'),
      sign: transit ? 'safety' : 'pit',
    })
  }
  return marks.sort((a, b) => a.at - b.at)
}

// Reserve space for flags, incidents and the focused car before placing dots.
// Only shift the glyph, never its race time. Collisions remain reachable via J.
function arrange(marks: Mark[], width: number, total: number) {
  type Slot = { mark: Mark; x: number; anchor: number }
  let kept: Slot[] = []
  const precedence = (m: Mark) => (m.sign === 'flag' ? 0 : !m.sign ? 4 : m.sign === 'out' ? 3 : 1)
  for (const mark of marks.slice().sort((a, b) => precedence(a) - precedence(b))) {
    const anchor = (mark.at * width) / total
    const slot = { mark, x: anchor, anchor }
    if (!mark.sign) {
      if (kept.every((k) => Math.abs(k.x - anchor) >= (k.mark.sign ? 16 : 10))) kept.push(slot)
      continue
    }
    const trial = [...kept.map((k) => ({ ...k })), slot].sort((a, b) => a.anchor - b.anchor)
    // Make room left-to-right, then shift packed neighbours left only when
    // the last mark would be pushed outside the rail or away from its event.
    let left = 0
    for (const k of trial) {
      k.x = Math.max(k.anchor, left)
      left = k.x + 22
    }
    let right = width
    for (const k of trial.slice().reverse()) {
      k.x = Math.min(k.x, k.anchor + 10, right)
      right = k.x - 22
    }
    if (trial.every((k) => k.x >= 0 && k.x >= k.anchor - 10)) kept = trial
  }
  return kept.sort((a, b) => a.x - b.x)
}

type RadioMark = { at: number; label: string; play: () => void }
export function initTransport(
  race: Race,
  go: (t: number) => void,
  onEvent: (index: number, leadIn: number) => void,
  onDrag?: (dragging: boolean, tuning?: boolean) => void,
  radioAt?: (t: number, tolerance: number) => RadioMark | undefined
) {
  const el = (id: string) => document.getElementById(id)!
  const scrub = el('scrub'),
    seek = el('seek') as HTMLInputElement,
    tip = el('tip'),
    marks = el('momentMarks')
  const elapsed = el('elapsed'),
    dot = el('dot'),
    time = el('time')
  const total = race.duration,
    leader = race.drivers.find((d) => d.n === race.order[0][0])!
  const events = keyEvents(race)
  const pos = (v: number) => (v * 100) / total + '%'
  let focus: Driver | undefined,
    camera: CameraMode | undefined,
    realized: Lens | undefined,
    width = 0
  function populate() {
    if (!width || !focus) return
    const bands = race.sc.map(
      ([a, b]) =>
        `<span class="cautionBand" style="left:${pos(a)};width:${pos(b - a)}">${((b - a) * width) / total < 38 ? 'SC' : '安全车'}</span>`
    )
    const every = width < 530 ? 10 : 5
    leader.cross.forEach((_, i) => {
      const at = i === 0 ? 0 : leader.cross[i - 1]
      const margin = (14 * total) / width
      if ((i !== 0 && (i + 1) % every) || race.sc.some(([a, b]) => at > a - margin && at < b + margin))
        return
      bands.push(
        `<span class="lapNumber" style="left:${pos(at)}">${i === 0 ? (width < 400 ? '1' : '第 1 圈') : i + 1}</span>`
      )
    })
    el('lapScale').innerHTML = bands.join('')
    const signposts = arrange(moments(events, focus, leader), width, total)
    const buttons = signposts.map(({ mark, x }) => {
      const button = document.createElement('button')
      button.type = 'button'
      button.className = 'moment ' + (mark.sign || 'minor')
      button.setAttribute('aria-label', clock(mark.at) + ' ' + mark.label)
      button.style.left = x + 'px'
      if (mark.sign) button.append(createElement(signals[mark.sign]))
      button.onclick = () => {
        tip.hidden = true
        // Retirement and finish cues already have ten and five seconds of pre-roll.
        if (mark.index === undefined) go(Math.max(0, mark.at - 4))
        else onEvent(mark.index, mark.sign === 'out' || mark.sign === 'flag' ? 0 : 4)
      }
      button.onpointerenter = button.onfocus = () => preview(mark.at, mark.label, x)
      button.onpointerleave = button.onblur = () => {
        if (!drag) tip.hidden = true
      }
      return button
    })
    marks.replaceChildren(...buttons)
  }
  new ResizeObserver(([entry]) => {
    if (width !== entry.contentRect.width) {
      width = entry.contentRect.width
      populate()
    }
  }).observe(scrub)

  function preview(t: number, title = '', x = (t * width) / total) {
    const safety = race.sc.some(([a, b]) => t >= a && t < b)
    let label = title || (safety ? '安全车' : '')
    if (!label && focus) {
      const place = last(focus.position, t)?.[1] ?? focus.grid
      const status = t >= focus.end ? (focus.dnf ? '退赛' : '完赛') : 'P' + place
      label = focus.code + '　' + status
    }
    tip.hidden = false
    tip.style.left = clamp(x, Math.min(108, width / 2), Math.max(width - 108, width / 2)) + 'px'
    tip.textContent = '第 ' + lap(leader, t) + ' 圈　' + timecode(t, true) + '\n' + label
  }
  // Only a click directly on a radio tick tunes to a clip. A drag, a click
  // elsewhere or keyboard input retains the full-resolution race clock.
  let drag: { id: number; x: number; y: number; t: number; radio?: RadioMark } | null = null
  const hitRadio = (e: PointerEvent, rect: DOMRect, t: number) => {
    const y = e.clientY - rect.top
    if (y < 21 || y > 33 || !rect.width) return
    return radioAt?.(t, Math.min(18, (4 * total) / rect.width))
  }
  const at = (x: number, rect: DOMRect) => clamp(((x - rect.left) * total) / rect.width, 0, total)
  seek.onpointerdown = (e) => {
    if (e.button !== 0 || drag) return
    e.preventDefault()
    seek.setPointerCapture(e.pointerId)
    onDrag?.(true)
    const rect = seek.getBoundingClientRect()
    const t = at(e.clientX, rect)
    const radio = hitRadio(e, rect, t)
    drag = { id: e.pointerId, x: e.clientX, y: e.clientY, t, radio }
    if (!radio) go(t)
    preview(radio?.at ?? t, radio?.label)
  }
  seek.onpointermove = (e) => {
    const rect = seek.getBoundingClientRect()
    if (!drag) {
      if (e.pointerType === 'mouse') {
        const t = at(e.clientX, rect)
        const mark = hitRadio(e, rect, t)
        seek.style.cursor = mark ? 'pointer' : ''
        preview(mark?.at ?? t, mark?.label)
      }
      return
    }
    if (e.pointerId !== drag.id) return
    if (drag.radio) {
      if (Math.hypot(e.clientX - drag.x, e.clientY - drag.y) < 3) return
      drag.radio = undefined
      seek.style.cursor = ''
    } else if (e.clientX === drag.x) return
    // Moving away from the rail scales each horizontal step relative to the
    // last sample, allowing frame-level seeks even on a phone.
    const away = Math.max(0, rect.top - e.clientY - 20, e.clientY - rect.bottom - 20)
    const factor = (1 + away / 36) ** 2
    const dt = ((e.clientX - drag.x) * total) / rect.width / factor
    drag.t = away ? clamp(drag.t + dt, 0, total) : at(e.clientX, rect)
    drag.x = e.clientX
    go(drag.t)
    preview(drag.t, away ? '精细定位　1 / ' + Math.round(factor) : '')
  }
  seek.onpointerleave = () => {
    if (!drag) tip.hidden = true
  }
  const release = (e?: PointerEvent) => {
    if (!drag || (e && drag.id !== e.pointerId)) return
    const selected = e?.type === 'pointerup' ? drag.radio : undefined
    drag = null
    tip.hidden = true
    seek.style.cursor = ''
    onDrag?.(false, !!selected)
    selected?.play()
  }
  seek.onpointerup = seek.onpointercancel = seek.onlostpointercapture = release
  window.addEventListener('blur', () => release())
  seek.oninput = () => go(seek.valueAsNumber)
  // Preserve the global Shift+arrow lap shortcuts and vertical driver keys;
  // Home, End and page steps are handled directly by the native range input.
  seek.onkeydown = (e) => {
    if (e.key.startsWith('Arrow')) e.preventDefault()
  }

  return (t: number, active: State, mode?: CameraMode, lens?: Lens) => {
    if (active.driver !== focus) {
      focus = active.driver
      populate()
    }
    if (mode && (mode !== camera || realized !== lens)) {
      realized = lens
      camera = mode
      el('cameraIcon').replaceChildren(createElement(cameraIcons[mode]))
      el('cameraName').textContent = cameraNames[mode]
      const extra = mode === 'tv' && lens && lensTitle[lens] ? lensTitle[lens] : ''
      el('cameraName').dataset.lens = extra
      el('camera').setAttribute(
        'aria-label',
        '切换机位 C，当前' + cameraNames[mode] + (extra ? ' · ' + extra : '')
      )
      el('camera').title = extra ? '自动转播 · ' + extra : '切换机位 C'
    }
    const stamp = clock(t)
    if (time.textContent !== stamp) {
      time.textContent = stamp
      seek.setAttribute('aria-valuetext', '第 ' + lap(leader, t) + ' 圈，' + stamp)
    }
    seek.value = String(t)
    elapsed.style.left = dot.style.left = pos(t)
  }
}
