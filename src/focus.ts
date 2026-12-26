import type { CameraMode } from './scene'
import { type State, clamp, compound, laptime, timecode, turns, wrap } from './data'
import { lapSeconds } from './timing'
import { teamBadge } from './badges'
import { gapConflicts } from './tower'
import './focus.css'

export const cardHTML = `
<section id="card" aria-label="跟拍车手和遥测" tabindex="0">
  <div id="turnHint" hidden>TURN <b id="turnNumber"></b></div>
  <div id="splits">
    <button id="followAhead" title="跟拍前车 ↑" aria-label="跟拍前车"><span translate="no"></span><b></b></button>
    <div>上一圈 <b id="previousLap"></b></div>
    <div>最快圈 <b id="bestLap"></b></div>
    <button id="followBehind" title="跟拍后车 ↓" aria-label="跟拍后车"><span translate="no"></span><b></b></button>
  </div>
  <div id="position"></div>
  <div id="pilot" translate="no">
    <div id="identity"><small></small><strong></strong><em></em></div>
    <b id="number"></b>
  </div>
  <div id="revs">
    <div id="lights"><i></i><span id="rpm"></span></div>
    <div class="sensor"><b id="speed"></b>km/h</div>
    <div class="sensor"><b id="gear"></b>挡位</div>
    <div class="pedals">
      <label>油门<span><i id="gas"></i></span></label>
      <label>刹车<span><i id="brake"></i></span></label>
    </div>
    <div class="rubber"><strong id="tyre"></strong><div><span id="compound"></span><small id="age"></small></div></div>
  </div>
  <div id="pitClock" title="按维修区计时线计算通行时间，停车起点参考低速遥测，缺少停车记录时显示横线" hidden><span id="pitAction"></span><b id="laneTime"></b><div>停车 <strong id="stopTime"></strong></div></div>
  <div id="flagTime" hidden><span id="finishState"></span><b id="finishTime"></b></div>
</section>`

const tyreNames: Record<string, string> = { S: '软胎', M: '中性胎', H: '硬胎', I: '半雨胎', W: '雨胎' }
const rpmFormat = new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 })
const $ = (id: string) => document.getElementById(id)!
function put(el: Element, value: string) {
  if (el.textContent !== value) el.textContent = value
}

function conceal(el: HTMLElement, hide: boolean) {
  if (el.hidden !== hide) el.hidden = hide
}

function bindCard(card: HTMLElement) {
  for (const id of ['followAhead', 'followBehind']) {
    const button = $(id)
    button.onclick = () => {
      const target = button.dataset.car
      if (target)
        document.querySelector<HTMLButtonElement>('#ranking .row[data-n="' + target + '"]')?.click()
    }
  }
  // A second tap closes the details without having to touch the track.
  card.addEventListener('pointerdown', (e) => {
    if (e.pointerType === 'mouse' || (e.target as Element).closest('button')) return
    e.preventDefault()
    if (card.contains(document.activeElement)) (document.activeElement as HTMLElement).blur()
    else card.focus({ preventScroll: true })
  })
}

function neighbour(id: string, car: State | undefined, gap: State['interval']) {
  const b = $(id) as HTMLButtonElement
  const target = car && !car.out ? car.driver : undefined
  const key = target ? String(target.n) : ''
  if (b.dataset.car !== key) {
    b.dataset.car = key
    b.disabled = !target
    put(b.firstElementChild!, target?.code ?? '')
  }
  put(b.lastElementChild!, target ? (typeof gap === 'number' ? '+' + gap.toFixed(3) : gap || '—') : '')
}

function splits(sorted: State[], index: number, active: State, final: boolean) {
  const { driver: d } = active
  const done = active.finished ? d.cross.length : active.lap - 1
  const splitKey = d.n + '-' + done
  const details = $('splits')
  if (details.dataset.lap !== splitKey) {
    details.dataset.lap = splitKey
    const last = lapSeconds(d, done)
    put($('previousLap'), last == null ? '—' : laptime(last) + (d.deleted.includes(done) ? '*' : ''))
    let best = Infinity
    for (let k = 1; k <= done; k++) if (!d.deleted.includes(k)) best = Math.min(best, lapSeconds(d, k)!)
    put($('bestLap'), Number.isFinite(best) ? laptime(best) : '—')
  }
  const conflicts = gapConflicts(sorted)
  const gap = (i: number) => {
    const front = sorted[i - 1],
      back = sorted[i]
    if (!front || !back || front.out || back.out) return null
    if (final) {
      const a = front.driver.gap,
        b = back.driver.gap
      return a != null && b != null ? b - a : null
    }
    if (front.finished && back.finished) return back.driver.end - front.driver.end
    if (front.pit || back.pit || conflicts.has(i) || conflicts.has(i - 1)) return null
    return back.interval
  }
  neighbour('followAhead', active.out ? undefined : sorted[index - 1], gap(index))
  neighbour('followBehind', active.out ? undefined : sorted[index + 1], gap(index + 1))
}

function clocks(active: State, t: number, final: boolean) {
  const d = active.driver
  // Official pit times describe the exit loop. Lateral interpolation alone
  // cannot tell us when the lane clock starts or whether the car stopped.
  const pit = d.pits.find((p) => t >= p.exit - p.duration && t < p.exit + 5)
  conceal($('revs'), !!pit || active.finished)
  conceal($('pitClock'), !pit || active.finished)
  conceal($('flagTime'), !active.finished)
  if (active.finished) {
    put($('finishState'), active.out ? '退赛' : final ? '完赛成绩' : '冲线时间')
    put(
      $('finishTime'),
      active.out
        ? d.cross.length + ' 圈'
        : timecode(d.end + (final ? d.penalty : 0), true).replace(/^0/, '')
    )
  } else if (pit) {
    put($('pitAction'), pit.change == null && pit.stop == null ? '通过维修区' : '进站计时')
    put($('laneTime'), clamp(t - pit.exit + pit.duration, 0, pit.duration).toFixed(1) + ' s')
    // The fitted change time is the midpoint of the measured stationary
    // samples. Centre the recorded stop on it; never invent a missing time.
    const start = pit.change != null && pit.stop != null ? pit.change - pit.stop / 2 : pit.exit
    put(
      $('stopTime'),
      pit.stop != null && t >= start ? Math.min(t - start, pit.stop).toFixed(1) + ' s' : '—'
    )
  }
}

export function updateCard(
  sorted: State[],
  active: State,
  t: number,
  worldMode: CameraMode,
  final: boolean
) {
  const card = $('card')
  const { driver: d } = active
  const index = sorted.indexOf(active)
  if (!card.dataset.car) bindCard(card)
  if (card.dataset.car !== String(d.n)) {
    card.dataset.car = String(d.n)
    card.style.setProperty('--accent', d.color)
    const name = d.name.split(' ')
    const identity = $('identity')
    put(identity.children[0], name.shift()!)
    put(identity.children[1], name.join(' ').toUpperCase())
    identity.children[2].textContent = d.team
    identity.children[2].insertAdjacentHTML('beforeend', teamBadge(d.team, 2))
    put($('number'), String(d.n))
  }
  put($('position'), active.out ? 'OUT' : final && d.rank === null ? 'NC' : String(index + 1))
  $('position').classList.toggle('p1', index === 0 && !active.out)
  $('position').classList.toggle('retired', active.out)
  const distance = wrap(active.s)
  const turn =
    t > 0 && !active.finished && active.speed > 5 && ['tv', 'heli', 'drone', 'long'].includes(worldMode)
      ? turns.findIndex((v) => distance > v - 70 && distance < v + 35) + 1
      : 0
  conceal($('turnHint'), !turn)
  if (turn) put($('turnNumber'), String(turn))
  splits(sorted, index, active, final)
  clocks(active, t, final)
  put($('speed'), String(Math.round(active.speed)))
  put($('gear'), String(active.gear || 'N'))
  const rpm = rpmFormat.format(Math.round(active.rpm)) + ' RPM'
  put($('rpm'), rpm)
  const lights = $('lights')
  if (lights.title !== rpm) lights.title = rpm
  lights.style.setProperty('--power', String(clamp(active.rpm / 15000, 0, 1)))
  $('gas').style.width = active.gas + '%'
  $('brake').style.width = active.brake + '%'
  const tyre = $('tyre')
  const letter = active.compound[0]
  if (tyre.textContent !== letter) {
    put(tyre, letter)
    tyre.style.borderColor = compound(active.compound)
    put($('compound'), tyreNames[letter] ?? active.compound)
  }
  put($('age'), active.age + ' 圈')
}
