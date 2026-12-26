import './tower.css'
import { compound, lap, last, type Race, type State } from './data'
import { lapSeconds } from './timing'
import { seriesMark, teamBadge } from './badges'
import { icon } from './icons'

const columns = ['To leader', 'Interval', 'Tyre age'] as const
type Column = (typeof columns)[number]

export const towerHTML = `
<section id="tower" lang="en" translate="no" aria-label="Race order">
  <header class="tw-head">
    <button id="home" title="Back to start" aria-label="Back to start">${seriesMark}</button>
    <button id="laphead" title="Toggle standings" aria-expanded="true" aria-controls="ranking">
      <span id="lap"></span><span id="condition" hidden></span>
    </button>
  </header>
  <div id="ranking">
    <button type="button" class="tw-battle" hidden title="Dismiss battle and show full standings"></button>
    <div class="tw-distance" hidden></div><div class="tw-distance" hidden></div>
    <div class="tw-shot" hidden>
      <button id="pip" hidden aria-label="Swap cameras" title="Swap cameras"></button>
      <button id="closePip" title="Hide onboard view (O)" aria-label="Hide onboard view">${icon('X', 16)}</button>
    </div>
  </div>
  <div id="foot">
    <button id="delta" title="Change timing column" aria-controls="ranking">${icon('ArrowUpDown', 14)}<span>To leader</span></button>
    <button id="compact" aria-expanded="true" aria-controls="ranking"><span>Top 10</span>${icon('ChevronUp', 14)}</button>
  </div>
</section>`

// A pair of interval messages can precede the matching position change. The two
// rows stay in timing order and both suppress the conflicting head-of-race gap.
export function gapConflicts(sorted: State[]) {
  const mask = new Set<number>()
  for (let i = 1; i < sorted.length; i++) {
    const a = sorted[i - 1],
      b = sorted[i]
    if (a.out || b.out || a.pit || b.pit || a.finished || b.finished) continue
    if (typeof a.gap === 'number' && typeof b.gap === 'number' && b.gap < a.gap) {
      mask.add(i - 1)
      mask.add(i)
    }
  }
  return mask
}

type Battle = { start: number; end: number; place: number; pair: number }
const pairKey = (first: number, second: number) => first * 100 + second

// Pre-index the measured intervals at 2 Hz. A new pair, a stale reading after
// a place change or the safety-car buffer all break a run. No past UI state is
// needed on a scrub or a backward jump. Baku's pole sitter led all 51 laps.
export function battlePlan(race: Race) {
  const leader = race.drivers[0],
    stop = Math.ceil(leader.end * 2)
  const samples = Array.from({ length: 9 }, () => new Uint16Array(stop))
  const order = new Uint8Array(10)
  const close = new Uint8Array(10)
  for (let tick = 120; tick < stop; tick++) {
    const t = tick / 2
    if (race.sc.some(([a, b]) => t >= a - 45 && t < b + 40)) continue
    order.fill(0)
    close.fill(0)
    for (const d of race.drivers) {
      const from = last(d.position, t),
        place = from?.[1] ?? d.grid
      if (place > 10 || place < 1 || t >= d.end) continue
      const rank = place - 1
      if (order[rank]) {
        order[rank] = 255
        continue
      }
      if (d.pits.some((p) => t >= p.exit - p.duration && t < p.exit)) continue
      order[rank] = d.n
      const reading = last(d.gaps, t)
      if (!reading || (from && reading[0] < from[0])) continue
      const interval = reading[2]
      if (typeof interval === 'number' && interval >= 0 && interval < 0.9) close[rank] = 1
    }
    for (let i = 0; i < 9; i++) {
      if (order[i] && order[i] !== 255 && order[i + 1] && order[i + 1] !== 255 && close[i + 1]) {
        samples[i][tick] = pairKey(order[i], order[i + 1])
      }
    }
  }
  const plan: Battle[] = []
  const reserved = new Uint8Array(stop)
  const late = leader.cross[leader.cross.length - 4]
  for (let place = 0; place < 8; place++) {
    const row = samples[place]
    for (let a = 0; a < stop;) {
      const pair = row[a]
      if (!pair || reserved[a]) {
        a++
        continue
      }
      let end = a + 1
      while (end < stop && row[end] === pair && !reserved[end]) end++
      // Ignore the first 5 seconds. Allow 20–40 seconds per graphic and leave
      // 30 seconds of normal order on each side for other positions.
      for (let from = a + 10; from + 40 <= end; from += 200) {
        const to = Math.min(from + 80, end)
        if (place === 0 && to / 2 <= late) continue
        plan.push({ start: from / 2, end: Math.min(to / 2, leader.end), place, pair })
        reserved.fill(1, Math.max(0, from - 60), to + 60)
      }
      a = end
    }
  }
  return plan.sort((a, b) => a.start - b.start)
}

function fastestChanges(race: Race) {
  const times: [number, number, number][] = []
  for (const d of race.drivers) {
    for (let i = 1; i < d.cross.length; i++) {
      const time = lapSeconds(d, i + 1)
      if (time != null && !d.deleted.includes(i + 1)) times.push([d.cross[i], d.n, time])
    }
  }
  let best = Infinity
  return times
    .sort((a, b) => a[0] - b[0])
    .filter((r) => {
      if (r[2] >= best) return false
      best = r[2]
      return true
    })
}

const gapText = (gap: State['gap'], digits = 1) =>
  typeof gap === 'number' ? '+' + gap.toFixed(digits) : gap || '—'
const setText = (el: Element, value: string) => {
  if (el.textContent !== value) el.textContent = value
}
const css = (el: HTMLElement, name: string, value: string) => {
  if (el.style.getPropertyValue(name) !== value) el.style.setProperty(name, value)
}
const conceal = (el: HTMLElement, hide: boolean) => {
  if (el.hidden !== hide) el.hidden = hide
}

function labelFor(
  r: State,
  i: number,
  column: Column,
  conflict: Set<number>,
  leaderEnd: number,
  final: boolean
) {
  const d = r.driver
  if (r.out) return 'OUT'
  if (final) return !i ? 'Leader' : gapText(d.gap, 3)
  if (r.finished)
    return !i ? 'Leader' : gapText((Math.round(d.end * 1000) - Math.round(leaderEnd * 1000)) / 1000, 3)
  if (r.pit) return 'PIT'
  if (column === 'Tyre age') return r.age + (r.age === 1 ? ' lap' : ' laps')
  if (!i) return column === 'Interval' ? '' : 'Leader'
  if (conflict.has(i) || (column === 'Interval' && conflict.has(i - 1))) return '—'
  return gapText(column === 'Interval' ? r.interval : r.gap)
}

export function createTower(race: Race, onSelect: (i: number) => void, onChange: () => void = () => {}) {
  const tower = document.getElementById('tower')!
  const get = <E extends HTMLElement = HTMLElement>(s: string) => tower.querySelector<E>(s)!
  const ranking = get('#ranking'),
    lapLabel = get('#lap'),
    condition = get('#condition')
  const lapButton = get('#laphead'),
    delta = get<HTMLButtonElement>('#delta'),
    compact = get('#compact')
  const shot = get('.tw-shot'),
    pip = get('#pip')
  const battleLabel = get('.tw-battle')
  const distances = Array.from(tower.querySelectorAll<HTMLElement>('.tw-distance'))
  const timer = icon('Timer', 14)
  const drivers = new Map(
    race.drivers.map((d, i) => {
      const el = document.createElement('button')
      el.className = 'row'
      el.dataset.n = String(d.n)
      el.style.setProperty('--team', d.color)
      el.innerHTML = `<span class="pos"></span><span class="tw-team">${teamBadge(d.team, 0)}</span><b class="tw-driver"></b><span class="gap"></span><strong class="tw-tyre"></strong><span class="tw-fast" title="Fastest lap" hidden>${timer}</span>`
      el.onclick = () => onSelect(i)
      ranking.append(el)
      const [position, team, name, gap, tyre, fastest] = Array.from(el.children) as HTMLElement[]
      return [
        d.n,
        {
          el,
          position,
          team,
          name,
          gap,
          tyre,
          fastest,
          surname: d.name.split(' ').slice(1).join(' ').toUpperCase(),
        },
      ] as const
    })
  )
  const races = battlePlan(race),
    fastest = fastestChanges(race),
    leader = race.drivers[0]
  let column = 0,
    limited = false,
    collapsed = false,
    previousLap = -1,
    previousFocus = -1
  let prevLayout = '',
    dismissed: Battle | undefined,
    currentBattle: Battle | undefined
  const phone = matchMedia('(max-width: 759px)')
  const low = matchMedia('(max-height: 559px)')
  battleLabel.onclick = () => {
    dismissed = currentBattle
    onChange()
  }
  function update(sorted: State[], active: State, t: number, rate: number, jump: boolean, mini: boolean) {
    const mobile = phone.matches,
      small = low.matches
    const sc = race.sc.some(([from, to]) => from <= t && t < to)
    const final = t >= race.duration - 0.001,
      complete = t >= leader.end
    const currentLap = lap(leader, t)
    if (currentLap !== previousLap) {
      lapLabel.innerHTML = `LAP <b>${currentLap}</b><small>/${leader.cross.length}</small>`
      previousLap = currentLap
    }
    setText(condition, final ? 'RESULT' : sc ? 'SAFETY CAR' : complete ? 'CHEQUERED FLAG' : 'RACE')
    conceal(condition, !sc && !complete)
    tower.classList.toggle('tw-sc', sc)
    tower.classList.toggle('tw-flag', sc || complete)
    tower.classList.toggle('short', collapsed)
    lapButton.setAttribute('aria-expanded', String(!collapsed))
    if (delta.disabled !== complete) delta.disabled = complete
    setText(delta.lastElementChild!, complete ? 'Final gap' : columns[column])
    const automatic = !mobile && innerHeight < 670
    const topTen = !mobile && (automatic ? !limited : limited)
    compact.setAttribute('aria-expanded', String(!topTen))
    setText(compact.firstElementChild!, topTen ? 'All ' + sorted.length : 'Top 10')
    const showPip =
      mini &&
      !mobile &&
      !small &&
      !collapsed &&
      !active.out &&
      active.visible &&
      !final &&
      !(automatic && !topTen)
    tower.classList.toggle('tw-pip', showPip)
    conceal(shot, !showPip)
    conceal(pip, !showPip)
    if (collapsed) return
    // The mobile strip has no column controls. Retain its existing timing view.
    const view = mobile || complete ? 'To leader' : columns[column]
    const timing = view === 'To leader' || view === 'Interval'
    const bad = gapConflicts(sorted)
    if (jump) dismissed = undefined
    currentBattle =
      mobile || sc || complete || !timing
        ? undefined
        : races.find((e) => t >= e.start && t < e.end && e.end - e.start >= 8 * Math.max(1, rate))
    const start = currentBattle?.place ?? -1
    const valid = (i: number) => {
      const a = sorted[i],
        b = sorted[i + 1]
      return (
        a &&
        b &&
        !a.pit &&
        !b.pit &&
        !a.out &&
        !b.out &&
        !bad.has(i) &&
        !bad.has(i + 1) &&
        typeof b.interval === 'number' &&
        b.interval >= 0 &&
        b.interval < 0.9
      )
    }
    const duel =
      currentBattle &&
      currentBattle !== dismissed &&
      valid(start) &&
      currentBattle.pair === pairKey(sorted[start].driver.n, sorted[start + 1].driver.n)
    const gapCount = duel ? (valid(start + 1) ? 2 : 1) : 0
    const count = topTen ? 10 : sorted.length
    const slots = gapCount ? 1 + 1.5 * gapCount : 0
    const shown = sorted.slice(0, count - (topTen ? 0 : Math.ceil(slots)))
    if (!shown.includes(active)) {
      if (topTen) shown.push(active)
      else shown[shown.length - 1] = active
    }
    const focus = shown.indexOf(active)
    const layout = [mobile, showPip, focus, duel ? start : -1, gapCount, sc, count].join(',')
    ranking.classList.toggle('jump', jump || layout !== prevLayout || rate >= 8)
    prevLayout = layout
    const rows = Math.max(count, shown.length + slots)
    css(tower, '--tw-rows', String(rows))
    css(ranking, '--tw-used', String(shown.length + slots))
    const move = (el: HTMLElement, row: number, after: boolean) => {
      const value = 'translateY(calc(var(--tw-row) * ' + row + (after ? ' + var(--tw-shot)' : '') + '))'
      if (el.style.transform !== value) el.style.transform = value
    }
    conceal(battleLabel, !gapCount)
    if (gapCount) setText(battleLabel, 'BATTLE FOR ' + (start + 1) + (['ST', 'ND', 'RD'][start] ?? 'TH'))
    for (const [k, item] of distances.entries()) {
      conceal(item, k >= gapCount)
      if (k >= gapCount) continue
      const after = start + k
      setText(item, gapText(sorted[after + 1].interval, 2))
      move(item, 2 + after + 1.5 * k, after >= focus)
    }
    const best = final ? null : last(fastest, t)?.[1]
    for (const [index, r] of sorted.entries()) {
      const d = r.driver,
        slot = shown.indexOf(r),
        row = drivers.get(d.n)!
      const { el, position, name, gap, tyre, fastest: badge, surname } = row
      conceal(el, slot < 0)
      if (slot < 0) continue
      const focused = r === active,
        battle = gapCount > 0 && slot >= start && slot <= start + gapCount
      const bright = focused || battle
      if (el.classList.contains('tw-bright') !== bright)
        row.team.innerHTML = teamBadge(d.team, bright ? 1 : 0)
      const text = labelFor(r, index, view, bad, leader.end, final)
      const full = sc && view === 'To leader' && !r.pit && !r.out && !mobile
      const klass =
        'row' +
        (focused ? ' selected' : '') +
        (bright ? ' tw-bright' : '') +
        (focused && text.length >= 6 && surname.length > 9 ? ' tw-long' : '') +
        (full ? ' tw-full' : '') +
        (r.out ? ' out' : '') +
        (!index ? ' tw-lead' : '')
      if (el.className !== klass) el.className = klass
      if (el.getAttribute('aria-pressed') !== String(focused))
        el.setAttribute('aria-pressed', String(focused))
      const line = slot + (gapCount ? 1 + Math.min(gapCount, Math.max(0, slot - start)) * 1.5 : 0)
      if (mobile) el.style.order = String(index)
      else {
        move(el, line, slot > focus)
        if (focused && showPip) move(shot, line + 1, false)
      }
      const pos = final && d.rank === null ? '–' : String(index + 1)
      setText(position, r.out && !final ? '' : pos)
      setText(name, !mobile && (bright || full) ? surname : d.code)
      const hideGap = battle || full || (focused && !index && view === 'To leader' && !r.pit && !r.out)
      setText(gap, hideGap ? '' : text)
      setText(tyre, r.compound[0])
      const colour =
        r.compound[0] === 'S' ? '#ff4d57' : r.compound[0] === 'M' ? '#ffcf3f' : compound(r.compound)
      css(tyre, '--tw-tire-color', colour)
      conceal(badge, best !== d.n || r.out)
      const detail = timing && text === '—' ? 'Gap pending' : text
      const title = [pos, d.name, d.team, detail, r.out ? '' : r.compound].filter(Boolean).join(' · ')
      if (el.title !== title) {
        el.title = title
        el.setAttribute('aria-label', title)
      }
    }
    if (mobile && active.driver.n !== previousFocus) {
      const node = drivers.get(active.driver.n)!.el
      ranking.scrollLeft = node.offsetLeft - (ranking.clientWidth - node.offsetWidth) / 2
    }
    previousFocus = mobile ? active.driver.n : -1
  }
  return {
    update,
    toggleColumn() {
      column = (column + 1) % columns.length
    },
    toggleLimit() {
      limited = !limited
    },
    toggleShort() {
      collapsed = !collapsed
    },
  }
}
