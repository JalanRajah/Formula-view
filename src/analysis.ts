import {
  clamp,
  compound,
  Driver,
  lap,
  last,
  laptime,
  Race,
  Road,
  State,
  timecode,
  Trace,
  turns,
} from './data'
import { icon } from './icons'
import { plot, Plot, Serie, wirePlot } from './plots'
import {
  begin,
  CELLS,
  channels,
  classification,
  gap,
  lapSeconds,
  ms,
  opponent,
  profile,
  progress,
  rank,
  stints,
} from './timing'

export const tabs = {
  events: '时刻',
  positions: '位置',
  compare: '对比',
  laps: '逐圈',
  tyres: '轮胎',
  track: '赛道',
  result: '成绩',
}
const filters = {
  highlights: '焦点',
  passes: '位置变化',
  pits: '维修区',
  control: '赛会',
  radio: '无线电',
}
const second = '#f7f8fc'
const hzColor = '#dfa659'
const tyreName: Record<string, string> = {
  SOFT: '软胎',
  MEDIUM: '中性胎',
  HARD: '硬胎',
  WET: '全雨胎',
  INTERMEDIATE: '半雨胎',
}
const f = (v: number | null) => (v == null ? '—' : v.toFixed(3))
const plus = (v: number) => (v > 0 ? '+' : '') + v.toFixed(3)
const name = (d: Driver) => d.name.split(' ').slice(1).join(' ')
const escape = (s: string) =>
  s.replaceAll('&', '&amp;').replaceAll('<', '&lt;').replaceAll('>', '&gt;').replaceAll('"', '&quot;')
const hex = (d: Driver) => (d.color === '#000000' ? '#aaa' : d.color)
const link = (href: string, text: string) =>
  '<a target="_blank" rel="noopener noreferrer" href="' + href + '">' + text + '</a>'
const fia = 'https://www.fia.com/sites/default/files/2026_15_aze_f1_r0_timing_'
const citations = `<footer class="sources">巴库 · 2026.09.26　${link('https://api.openf1.org/v1/sessions?session_key=11377', 'OpenF1 11377')}${link(fia + 'racelapchart_v01.pdf', 'FIA 排名')}${link(fia + 'racehistorychart_v01.pdf', '逐圈计时')}${link('https://www.formula1.com/en/results/2026/races/1295/azerbaijan/race-result', 'F1 成绩')}${link('https://f1cosmos.com/zh/dashboard/replay/11377', 'F1COSMOS')}</footer>`
type EventRow = [number, string, string, number]
type Action = {
  close: () => void
  seek: (n: number, t: number) => void
  select: (n: number) => void
  open: (key: string) => void
}
type Frame = { t: number; rows: State[] }
const pill = (k: string, title: string, on: boolean) =>
  `<button data-choice="${k}" aria-pressed="${on}">${title}</button>`
const chip = (d: Driver) => `<i class="chip" style="--ink:${hex(d)}"></i>`
const badge = (d: Driver) => chip(d) + d.code
const lapAxis: [number, string][] = [
  [0, '发车'],
  [10, '10'],
  [20, '20'],
  [30, '30'],
  [40, '40'],
  [51, '51 圈'],
]
const table = (labels: string[], body: string, css = '') =>
  `<div class="data-table ${css}"><table><thead><tr>${labels.map((k) => '<th>' + k + '</th>').join('')}</tr></thead><tbody>${body}</tbody></table></div>`
const jump = (n: number, t: number) => `data-car="${n}" data-jump="${t}"`
function fastestSector(d: Driver, j: number) {
  const values = d.sectors
    .map((x, i) => (d.deleted.includes(i + 1) ? null : x[j]))
    .filter((v): v is number => v != null)
  return values.length ? Math.min(...values) : null
}
export class RacePanel {
  private key = ''
  private filter = 'highlights'
  private vs: number
  private selected = 0
  private pinned = 0
  private fastest = false
  private post = true
  private rows: State[] = []
  private t = 0
  private tickers: ((s: Frame) => void)[] = []
  private charts: [Plot, (t: number) => number | null][] = []
  private nLap = 0
  private cursorKey = ''
  private leader: Driver
  private byN: Map<number, Driver>
  private bands: number[][]
  private a!: Driver
  private b!: Driver
  constructor(
    private root: HTMLElement,
    private race: Race,
    private road: Road,
    private traces: Trace[],
    private events: EventRow[],
    private action: Action
  ) {
    this.byN = new Map(race.drivers.map((d) => [d.n, d]))
    this.leader = race.drivers.find((d) => d.rank === 1)!
    this.bands = race.sc.map((b) => b.map((t) => progress(this.leader, t)))
    this.vs = Number(new URLSearchParams(location.search).get('vs')) || 3
  }
  private driver = (n: number) => this.byN.get(n)!
  private getTrace = (d: Driver) => this.traces[d.grid - 1]
  private listed(d: Driver, k: number) {
    return k >= 1 && k <= d.cross.length
  }
  private frameLap() {
    return clamp(lap(this.a, this.t), 1, this.race.order.length - 1)
  }
  private seek(d: Driver, k: number) {
    if (k === 0 || this.listed(d, k)) this.action.seek(d.n, k === 0 ? 0 : begin(d, k))
  }
  private graph(c: Plot, current = (t: number): number | null => progress(this.leader, t)) {
    this.charts.push([c, current])
    return plot(c)
  }
  private choices() {
    const select = (d: Driver, slot: string, role: string) =>
      `<label style="--ink:${slot === 'main' ? hex(d) : second}"><select id="${slot === 'main' ? 'focusSelect' : 'compareSelect'}" data-select="${slot}" aria-label="${role}">${this.race.drivers.map((v) => `<option value="${v.n}" ${v === d ? 'selected' : ''}>${v.n}　${name(v)}</option>`).join('')}</select>${icon('ChevronDown', 15)}</label>`
    return `<div class="pair">${select(this.a, 'main', '主车手')}<button data-action="swap" aria-label="交换两位车手" title="交换两位车手">VS</button>${select(this.b, 'rival', '对比车手')}</div>`
  }
  private moments() {
    const { filter, race: r } = this
    const nav = Object.entries(filters)
      .map(
        ([k, v]) =>
          `<button data-tab="${k}" data-filter="${k}" aria-pressed="${filter === k}">${v}</button>`
      )
      .join('')
    let note = '',
      body = ''
    const item = (
      at: number,
      ds: Driver[],
      title: string,
      desc: string,
      attrs: string,
      lapLabel?: string
    ) => {
      const after = at > r.duration
      const tick = after
        ? '赛后'
        : timecode(at).slice(0, 2) === '00'
          ? timecode(at).slice(3)
          : timecode(at).replace(/^0/, '')
      const label = lapLabel ?? (after ? '' : 'L' + lap(this.leader, at))
      return `<div class="moment" data-at="${at}"><button ${attrs} type="button"><time title="${timecode(at, true)}">${tick}</time><span class="marks">${ds.map(chip).join('') || '<i class="chip"></i>'}</span><span class="m-copy"><b>${title}</b>${desc ? '<small>' + desc + '</small>' : ''}</span><em>${label}</em></button></div>`
    }
    if (filter === 'highlights') {
      note = '比赛关键时刻 · 点击条目切换车手并定位回放'
      body = this.events
        .map(([at, title, desc, n], i) =>
          item(
            at,
            [this.driver(n)],
            title,
            desc,
            'data-event="' + i + '"',
            at === r.duration
              ? '赛后'
              : at === this.leader.cross[this.leader.best - 1]
                ? 'L' + this.leader.best
                : undefined
          )
        )
        .join('')
    }
    if (filter === 'passes') {
      note =
        'OpenF1 记录的 ' +
        r.overtakes.length +
        ' 次位置变化，包含进站、退赛与计时修正。不能直接计为赛道超车。'
      body = r.overtakes
        .map(([at, a, b, pos]) => {
          const x = this.driver(a),
            y = this.driver(b)
          const context = r.sc.some(([start, end]) => at >= start && at < end) ? '安全车期间 · ' : ''
          return item(
            at,
            [x, y],
            name(x) + ' 升至第 ' + pos + ' 位',
            context + x.code + ' 排在 ' + y.code + ' 之前',
            jump(a, Math.max(0, at - 3))
          )
        })
        .join('')
    }
    if (filter === 'pits') {
      note = 'FIA 记录 36 次维修区通行。第 36 圈全场改道，16 辆有完整通行计时，仅 LAW 有停车计时。'
      body = this.pitRows()
    }
    if (filter === 'control') {
      note = 'OpenF1 赛会原文 · 包括赛道分段旗语和赛后决定'
      body = r.messages
        .map(([at, k, msg]) => {
          const driver = this.byN.get(Number(msg.match(/CAR (\d+) /)?.[1]))
          const data =
            at > r.duration ? 'data-go="result"' : jump(driver && driver.end > at ? driver.n : 63, at)
          return item(
            at,
            driver ? [driver] : [],
            escape(msg),
            '',
            data,
            at > r.duration ? '' : k ? 'L' + k : ''
          )
        })
        .join('')
    }
    if (filter === 'radio') {
      note = 'OpenF1 无线电索引 · 左侧跳转到消息发布时间，右侧在新窗口访问 F1 原音。原音需要联网。'
      body = r.radio
        .map(([at, n, file]) => {
          const d = this.driver(n),
            src =
              'https://livetiming.formula1.com/static/2026/2026-09-26_Azerbaijan_Grand_Prix/2026-09-26_Race/TeamRadio/' +
              encodeURIComponent(file)
          return (
            '<div class="radio-line">' +
            item(
              at,
              [d],
              d.name,
              d.team,
              at < d.end ? jump(n, at) : at > r.duration ? 'data-go="result"' : jump(63, at)
            ) +
            link(src, '原音 ↗') +
            '</div>'
          )
        })
        .join('')
    }
    return `<div class="subnav">${nav}</div><p class="intro">${note}</p>${body}`
  }
  private pitRows() {
    const pits = this.race.drivers
      .flatMap((d) => d.pits.map((p) => ({ d, p })))
      .sort((a, b) => a.p.exit - a.p.duration - (b.p.exit - b.p.duration))
    return table(
      ['圈', '车手', '进入维修区', '通行时间', '停车时间'],
      pits
        .map(({ d, p }) => {
          const at = Math.max(0, p.exit - p.duration)
          const stop = p.stop != null ? p.stop.toFixed(1) + ' s' : p.lap === 36 ? '仅通过' : '未记录'
          return `<tr ${jump(d.n, at)}><td>L${p.lap}</td><td><button>${badge(d)}</button></td><td>${timecode(at)}</td><td>${p.duration.toFixed(3)} s</td><td>${stop}</td></tr>`
        })
        .join('')
    )
  }
  private positions() {
    const { a, b, race: r } = this
    const field = (place: boolean) => {
      const all = [...r.drivers.filter((d) => d !== a && d !== b), b, a]
      return all.map((d) => ({
        driver: d,
        name: d.code,
        color: d === b ? second : hex(d),
        active: d === a || d === b,
        values: r.order.map((_, k) => (place ? rank(r, d, k) : gap(r, d, k))),
      }))
    }
    const base = {
      max: 51,
      bands: this.bands,
      field: true,
      horizontal: lapAxis,
      label: (k: number) => (k ? '第 ' + k + ' 圈末' : '发车顺位'),
      pick: (k: number, s: Serie) => {
        const d = s.driver!
        this.action.seek(d.n, k === 0 ? 0 : Math.max(0, d.cross[k - 1] - 0.15))
      },
    }
    return (
      this.choices() +
      this.graph({
        ...base,
        key: 'place',
        title: '逐圈排名',
        note: '发车位与每圈计时线顺序。金色区域为安全车时段，点击曲线回看过线。',
        lines: field(true),
        top: 1,
        bottom: 22,
        ticks: [1, 5, 10, 15, 20, 22],
        endLabels: true,
        height: 315,
        format: (v) => 'P' + v,
      }) +
      this.graph({
        ...base,
        key: 'gap',
        title: '距领跑者',
        note: '同圈累计过线时间差，单位为秒。超过 60 秒的差距可在表格中查看。',
        lines: field(false),
        top: 0,
        bottom: 60,
        ticks: [0, 15, 30, 45, 60],
        height: 176,
        format: (v) => (v ? '+' + f(v) + ' s' : '领跑'),
        axis: (v) => (v ? '+' + v + 's' : '0'),
      })
    )
  }
  private compare() {
    const { a, b, race: r } = this
    const live = this.frameLap(),
      k = this.pinned || live
    this.nLap = live
    const one = profile(this.getTrace(a), r, this.fastest ? a.best : k),
      two = profile(this.getTrace(b), r, this.fastest ? b.best : k)
    const step = `<div class="lap-step"><button aria-label="上一圈" data-action="prev" ${k <= 1 ? 'disabled' : ''}>‹</button><b>第 ${k} 圈</b><button aria-label="下一圈" data-action="next" ${k >= 51 ? 'disabled' : ''}>›</button></div>`
    const start = `<div class="pick-row">${this.choices()}${this.fastest ? '' : step}</div><div class="subnav">${pill('live', '当前圈', !this.fastest && !this.pinned)}${pill('best', '各自最快圈', this.fastest)}${!this.fastest && this.pinned ? pill('fixed', '锁定第 ' + k + ' 圈', true) : ''}</div>`
    const card = (d: Driver, p: typeof one, q: typeof one, color: string) => {
      const splits = p ? d.sectors[p.k - 1] : []
      const lead = p && q ? ms(q.seconds) - ms(p.seconds) : 0
      return `<div class="lap-card" style="--ink:${color}"><div class="driver-heading">${chip(d)}${name(d)}<small>L${p?.k ?? k}</small></div>
    ${
      p
        ? `<strong>${laptime(p.seconds)}</strong><small class="${lead > 0 ? 'quick' : ''}">${lead > 0 ? '快 ' + (lead / 1000).toFixed(3) + ' s' : lead === 0 && q ? '同圈速' : ''}</small>
    <div class="sectors">${splits
      .map((v, i) => {
        const other = q ? q.d.sectors[q.k - 1][i] : null
        return (
          '<div><small>S' +
          (i + 1) +
          '</small><b class="' +
          (v != null && other != null && ms(v) < ms(other) ? 'quick' : '') +
          '">' +
          f(v) +
          '</b></div>'
        )
      })
      .join('')}</div>
    <div class="minis" title="OpenF1 迷你计时段。绿色表示个人最佳，紫色表示当时全场最快，黄色表示未改善，灰色表示无有效状态。">${d.mini[p.k - 1].map((sec) => '<div>' + [...sec].map((status) => '<i class="seg' + status + '"></i>').join('') + '</div>').join('')}</div>
    ${d.deleted.includes(p.k) ? '<small>已删除圈速 · 保留实际用时</small>' : ''}`
        : '<p>未完成本圈<br>共完成 ' + d.cross.length + ' 圈</p>'
    }</div>`
    }
    let html =
      start + '<div class="lap-cards">' + card(a, one, two, hex(a)) + card(b, two, one, second) + '</div>'
    if (!one || !two)
      return (
        html +
        '<p>该圈缺少完整的双方计时。可查看双方最后一个共同完成的圈。</p><button class="plain" data-choice="common">第 ' +
        Math.min(a.cross.length, b.cross.length) +
        ' 圈</button>'
      )
    if (one.k === two.k) {
      const at = one.k
      const diff = ms(one.end) - ms(two.end)
      const order = (d: Driver) =>
        '<span>' +
        d.code +
        '　P' +
        rank(r, d, at) +
        '　' +
        (gap(r, d, at) === 0 ? '领跑' : plus(gap(r, d, at)!) + ' s') +
        '</span>'
      html +=
        '<div class="at-line"><b>L' +
        at +
        ' 圈末</b>' +
        order(a) +
        order(b) +
        '<strong>相差 ' +
        f(Math.abs(diff) / 1000) +
        ' s</strong></div>'
    }
    if (one.k === 1 || two.k === 1)
      html += '<p>首圈以 FIA 过线时间为准。OpenF1 分段的计时起点不同，分段相加可能与首圈时间不一致。</p>'
    if ([one, two].some((p) => p.d.sectors[p.k - 1].includes(null)))
      html += '<p>计时源缺失的分段用横线表示。</p>'
    const chartX = (t: number) =>
      t < one.start || t > one.end
        ? null
        : clamp((this.getTrace(a).motion(t).s / r.length - one.k + 1) * CELLS, 0, CELLS)
    const base = {
      max: CELLS,
      horizontal: Array.from(
        { length: 7 },
        (_, i) => [i * 100, i === 6 ? '6.003 km' : i === 0 ? '0' : String(i)] as [number, string]
      ),
      label: (i: number) => {
        const s = (i / CELLS) * r.length,
          corner = turns.findIndex((v) => Math.abs(v - s) <= 22)
        return (s / 1000).toFixed(3) + ' km' + (corner < 0 ? '' : ' · T' + (corner + 1))
      },
      pick: (i: number) => this.action.seek(a.n, one.start + one.elapsed[i]),
    }
    const delta = one.elapsed.map((e, i) => e - two.elapsed[i])
    const bound = Math.max(0.2, Math.ceil(Math.max(...delta.map(Math.abs)) * 10) / 10)
    html += this.graph(
      {
        ...base,
        key: 'delta',
        title: '圈内时间差',
        note:
          '同一里程下，零轴下方为 ' +
          a.code +
          ' 更快，上方为 ' +
          b.code +
          ' 更快。圈内经插值估算，终点按 FIA 计时。',
        height: 108,
        lines: [{ values: delta, name: a.code + ' − ' + b.code, color: hex(a), active: true }],
        top: bound,
        bottom: -bound,
        ticks: [bound, 0, -bound],
        axis: (v) => (v > 0 ? '+' : '') + v,
        format: (v) =>
          Math.abs(v) < 0.0005 ? '持平' : (v < 0 ? a.code : b.code) + ' 快 ' + f(Math.abs(v)) + ' s',
        fill: true,
      },
      chartX
    )
    const metrics: Record<(typeof channels)[number], [string, string, number, number[], string]> = {
      speed: [
        '速度',
        '从起终点线计算里程。点击曲线，以 ' + a.code + ' 的视角回到该位置。',
        360,
        [0, 100, 200, 300],
        ' km/h',
      ],
      gas: ['油门', '油门踏板开度', 100, [0, 50, 100], '%'],
      brake: ['制动', '数据只区分开和关，不代表制动力。', 100, [0, 100], ''],
      gear: ['挡位', '', 8, [0, 2, 4, 6, 8], ' 挡'],
      rpm: ['转速', '', 14000, [0, 4000, 8000, 12000], ' rpm'],
    }
    for (const id of channels) {
      const [title, note, top, ticks, unit] = metrics[id]
      html += this.graph(
        {
          ...base,
          key: id,
          title,
          note,
          height: id === 'speed' ? 174 : id === 'brake' ? 54 : 108,
          lines: [
            { values: one.points[id], name: a.code, color: hex(a), active: true },
            { values: two.points[id], name: b.code, color: second, active: true },
          ],
          top,
          bottom: 0,
          ticks,
          axis: (v) => (id === 'brake' ? (v ? '开' : '关') : String(v)),
          format: (v) => (id === 'brake' ? (v ? '制动' : '松开') : v + unit),
        },
        chartX
      )
    }
    return html
  }
  private laps() {
    const { a, b, race: r } = this
    const lines = [a, b].map((d, i) => ({
      name: d.code,
      driver: d,
      values: r.order.map((_, k) => lapSeconds(d, k)),
      active: true,
      color: i ? second : hex(d),
    }))
    const low = Math.floor(Math.min(...[a, b].map((d) => lapSeconds(d, d.best)!))) - 1
    const ticks = [low, low + 3, low + 6, low + 9, low + 12]
    const minSplit = [0, 1, 2].map((j) => fastestSector(a, j))
    const bestTrap = Math.max(...a.traps.map((v) => v ?? 0))
    return (
      this.choices() +
      this.graph({
        key: 'laps',
        title: '逐圈用时',
        note: '紫色数字表示个人最佳。安全车和进站慢圈超出图表时，可查下表。',
        lines,
        top: low + 12,
        bottom: low,
        max: 51,
        bands: this.bands,
        horizontal: lapAxis,
        ticks,
        height: 164,
        format: laptime,
        axis: (v) => laptime(v).split('.')[0],
        label: (i) => '第 ' + i + ' 圈',
        pick: (k, s) => this.seek(s.driver!, k),
      }) +
      '<h3>' +
      name(a) +
      ' · 分段用时</h3><p>点击一圈从该圈起点回看。星号为赛会删除圈速。首圈分段与 FIA 圈时的起点不同，缺失数据以横线表示。</p>' +
      table(
        ['圈', '排名', '圈时', 'S1', 'S2', 'S3', '测速 km/h'],
        a.cross
          .map((_, i) => {
            const k = i + 1
            return `<tr ${jump(a.n, begin(a, k))} data-lap="${k}"><td><button>${k}</button></td><td>${rank(r, a, k)}</td><td class="${k === a.best ? 'best' : ''}">${laptime(lapSeconds(a, k)!)}${a.deleted.includes(k) ? '*' : ''}</td>${a.sectors[i].map((v, j) => '<td class="' + (v != null && v === minSplit[j] && !a.deleted.includes(k) ? 'best' : '') + '">' + f(v) + '</td>').join('')}<td class="${a.traps[i] === bestTrap ? 'best' : ''}">${a.traps[i] ?? '—'}</td></tr>`
          })
          .join(''),
        'lap-book'
      ) +
      '<h3>个人最快圈</h3>' +
      table(
        ['车手', '圈', '圈时', 'S1', 'S2', 'S3'],
        r.drivers
          .slice()
          .sort((x, y) => lapSeconds(x, x.best)! - lapSeconds(y, y.best)!)
          .map(
            (d) =>
              `<tr ${jump(d.n, begin(d, d.best))}><td><button>${badge(d)}</button></td><td>${d.best}</td><td>${laptime(lapSeconds(d, d.best)!)}</td>${d.sectors[d.best - 1].map((v) => '<td>' + f(v) + '</td>').join('')}</tr>`
          )
          .join('')
      )
    )
  }
  private tyres() {
    const all = classification(this.race, true)
    return (
      '<h3>轮胎策略</h3><div class="legend"><span style="--ink:#ff5361">软胎</span><span style="--ink:#ffce40">中性胎</span></div><p>点击色条回看该段起点。第 36 圈通过维修区且胎龄连续的记录已合并。</p><div class="tyres-grid">' +
      '<div><b></b><div class="ruler">' +
      [1, 10, 20, 30, 40, 51].map((v) => '<span>' + v + '</span>').join('') +
      '</div></div>' +
      all
        .map(
          (d) =>
            '<div><b>' +
            badge(d) +
            '</b><div class="stints">' +
            stints(d)
              .map(([a, b, c, age]) => {
                const hint =
                  d.code +
                  ' · ' +
                  tyreName[c] +
                  ' · 第 ' +
                  a +
                  ' 至 ' +
                  b +
                  ' 圈 · ' +
                  (age ? '初始胎龄 ' + age + ' 圈' : '新胎')
                return `<button ${jump(d.n, begin(d, a))} title="${hint}" aria-label="${hint}" style="width:${((b - a + 1) * 100) / 51}%;--ink:${compound(c)}">${b - a + 1}</button>`
              })
              .join('') +
            '<i class="tyre-hair"></i></div></div>'
        )
        .join('') +
      '</div><h3>维修区计时</h3><p>通行时间取自 ' +
      link(fia + 'racepitstopsummary_v01.pdf', 'FIA 汇总表') +
      '，停车时间来自 OpenF1，未记录不代表没有停车。</p>' +
      this.pitRows()
    )
  }
  private track() {
    const { road, race: r } = this
    const at = (s: number) => {
      const p = road.center(s)
      return [Math.round(((p.x + 1770) / 2240) * 500 + 14), Math.round(((p.z + 420) / 2240) * 500 + 12)]
    }
    const path = Array.from({ length: Math.ceil(r.length / 6) }, (_, i) => at(i * 6).join(',')).join(' ')
    const offsets = [
      [17, 10],
      [-6, -14],
      [3, -18],
      [18, 7],
      [-12, -8],
      [20, -3],
      [-16, -4],
      [17, 0],
      [12, -13],
      [1, -22],
      [-9, 19],
      [-8, -13],
      [18, 11],
      [-16, 3],
      [15, -4],
      [-9, 17],
      [18, 8],
      [-19, 0],
      [17, 13],
      [14, 18],
    ]
    const [startX, startY] = at(0)
    const temps = r.weather.filter(([t]) => t >= 0 && t <= r.duration)
    const series = [1, 2].map((i) => ({
      name: i === 1 ? '气温' : '路面温度',
      color: i === 1 ? second : hzColor,
      active: true,
      values: temps.map((m) => m[i]),
    }))
    const area = `<svg class="circuit" viewBox="-10 -12 554 391" aria-label="实时赛道图"><polygon stroke-linejoin="round" points="${path}" stroke="#11131a" stroke-width="13" fill="none"/><polygon stroke-linejoin="round" points="${path}" stroke="#9299aa" stroke-width="5" fill="none"/><path d="M${startX - 5} ${startY - 12}l10 24" stroke="#ef3427" stroke-width="4"/><text x="${startX + 8}" y="${startY + 26}">S/F</text>${turns
      .map((v, i) => {
        const [x, y] = at(v)
        return (
          '<text x="' + (x + offsets[i][0]) + '" y="' + (y + offsets[i][1]) + '">' + (i + 1) + '</text>'
        )
      })
      .join(
        ''
      )}${r.drivers.map((d) => '<g data-map="' + d.n + '" tabindex="0" role="button" aria-label="跟拍 ' + d.code + '"><circle r="6.6" fill="' + hex(d) + '"/><text x="0" y="-12">' + d.code + '</text><title>' + d.name + '</title></g>').join('')}</svg>`
    return (
      '<h3>巴库城市赛道</h3><p>6.003 公里　·　20 个弯角　·　点击车标切换跟拍</p>' +
      area +
      '<div id="conditions"></div>' +
      this.graph(
        {
          key: 'weather',
          title: '赛道温度与气温',
          note: '每分钟附近的气象站实测值，横轴为正赛分钟数。',
          lines: series,
          max: temps.length - 1,
          top: 50,
          bottom: 20,
          ticks: [20, 30, 40, 50],
          height: 130,
          horizontal: temps.flatMap(([t], i) =>
            i % 20 === 0 ? [[i, String(Math.round(t / 60))] as [number, string]] : []
          ),
          label: (i) => timecode(temps[i][0]),
          format: (v) => v + ' °C',
          pick: (i) => this.action.seek(this.leader.n, temps[i][0]),
        },
        (t) => clamp((t - temps[0][0]) / (temps.at(-1)![0] - temps[0][0]), 0, 1) * (temps.length - 1)
      )
    )
  }
  private results() {
    const { race: r, post } = this
    const rows = classification(r, post)
    return (
      '<div class="subnav">' +
      pill('post', '赛后分类', post) +
      pill('road', '过线顺序', !post) +
      '</div><p>' +
      (post
        ? '博托莱托因黄旗下超车罚时 10 秒，从第 13 位降至第 15 位。科拉平托被罚 10 秒，未分类。'
        : '按实际完成圈数及其最后过线时间排序，未加赛后罚时。退赛用 DNF 标示。') +
      '</p>' +
      table(
        ['名次', '车手', '发车', '圈数', post ? '成绩' : '过线差距', post ? '积分' : '罚时'],
        rows
          .map((d, i) => {
            const result = d.dnf
              ? 'DNF'
              : !i
                ? timecode(d.end, true).replace(/^0/, '')
                : plus(post ? d.gap! : (ms(d.end) - ms(this.leader.end)) / 1000)
            return `<tr class="result" ${jump(d.n, Math.max(0, d.end - 10))}><td>${post ? (d.rank ?? 'NC') : d.dnf ? '—' : i + 1}</td><td><button>${chip(d)}${d.n}　${name(d)}</button></td><td>${d.grid}</td><td>${d.cross.length}</td><td>${result}</td><td>${post ? d.points : d.penalty ? '+' + d.penalty + ' s' : '—'}</td></tr>`
          })
          .join('')
      ) +
      '<p>点击车手回看冲线或最后有效遥测前 10 秒。博塔斯完成 49 圈后退赛，仍列第 16 位。</p>'
    )
  }
  show(key: string, t: number, n: number, rows: State[]) {
    if (this.key !== key) {
      if (key === 'events') this.filter = 'highlights'
      this.pinned = 0
      this.fastest = false
      if (key === 'result') this.post = true
    }
    this.t = t
    this.rows = rows
    this.selected = n
    this.key = key
    this.render()
  }
  clear() {
    this.key = ''
    this.tickers = []
    this.charts = []
    this.root.replaceChildren()
    this.root.onclick = null
    this.root.onchange = null
    this.root.onkeydown = null
    this.root.classList.remove('analytics')
  }
  private render(keepScroll = false) {
    const { root, key } = this
    this.tickers = []
    this.charts = []
    this.a = this.driver(this.selected)
    this.b = opponent(this.race, this.a.n, this.vs)
    this.vs = this.b.n
    const scroll = keepScroll ? (root.querySelector('.list')?.scrollTop ?? 0) : 0
    root.classList.add('analytics')
    const html =
      key === 'events'
        ? this.moments()
        : key === 'positions'
          ? this.positions()
          : key === 'compare'
            ? this.compare()
            : key === 'laps'
              ? this.laps()
              : key === 'tyres'
                ? this.tyres()
                : key === 'track'
                  ? this.track()
                  : this.results()
    root.innerHTML = `<header><nav role="tablist" aria-label="比赛数据">${Object.entries(tabs)
      .map(
        ([id, label]) =>
          `<button role="tab" data-tab="${id}" aria-selected="${id === key}" aria-controls="race-data">${label}</button>`
      )
      .join(
        ''
      )}</nav><button id="closeDrawer" aria-label="关闭比赛数据">${icon('X', 19)}</button></header><div class="list" id="race-data" role="tabpanel">${html}${citations}</div>`
    const main = root.querySelector<HTMLElement>('.list')!
    root
      .querySelector<HTMLElement>('nav [aria-selected="true"]')
      ?.scrollIntoView({ block: 'nearest', inline: 'nearest' })
    this.cursorKey = ''
    for (const [c, fn] of this.charts) {
      const update = wirePlot(main, c)
      this.tickers.push(({ t }) => update(fn(t)))
    }
    if (key === 'tyres') {
      const needles = root.querySelectorAll<HTMLElement>('.tyre-hair')
      this.tickers.push(({ t }) => {
        const left = (progress(this.leader, t) * 100) / 51 + '%'
        needles.forEach((x) => (x.style.left = left))
      })
    }
    if (key === 'track') {
      const nodes = Array.from(root.querySelectorAll<SVGElement>('[data-map]'))
      const status = root.querySelector('#conditions')!
      const focus = nodes.find((node) => Number(node.dataset.map) === this.selected)
      if (focus) focus.parentElement!.append(focus)
      this.tickers.push(({ t, rows }) => {
        for (const [i, row] of rows.entries()) {
          const node = nodes[i]
          node.style.display = row.visible ? '' : 'none'
          node.classList.toggle('featured', row.driver.n === this.selected)
          node.setAttribute(
            'transform',
            'translate(' +
              (((row.pos.x + 1770) / 2240) * 500 + 14) +
              ' ' +
              (((row.pos.z + 420) / 2240) * 500 + 12) +
              ')'
          )
        }
        const weather = last(this.race.weather, t)
        if (weather)
          status.textContent =
            '气温 ' +
            weather[1] +
            '°C　路面 ' +
            weather[2] +
            '°C　风速 ' +
            weather[3] +
            ' m/s　' +
            (weather[4] ? '降雨' : '无降雨')
      })
    }
    if (key === 'events' || key === 'laps') {
      const cells = Array.from(
        main.querySelectorAll<HTMLElement>(key === 'laps' ? '[data-lap]' : '[data-at]')
      )
      this.tickers.push(({ t }) => {
        const current =
          key === 'laps' ? lap(this.a, t) : cells.findLastIndex((b) => Number(b.dataset.at) <= t)
        if (this.cursorKey === String(current)) return
        this.cursorKey = String(current)
        cells.forEach((node, i) =>
          node.classList.toggle(
            'at-time',
            key === 'laps' ? Number(node.dataset.lap) === current : i === current
          )
        )
      })
    }
    root.onclick = (e) => {
      const el = (e.target as Element).closest<HTMLElement>('button,[data-map],[data-jump]')
      if (!el) return
      const d = el.dataset
      const target = el.closest<HTMLElement>('[data-jump]')
      if (target) {
        this.action.seek(Number(target.dataset.car), Number(target.dataset.jump))
        return
      }
      if (el.id === 'closeDrawer') this.action.close()
      else if (d.filter) {
        this.filter = d.filter
        this.render()
      } else if (d.tab || d.go) this.action.open((d.tab ?? d.go)!)
      else if (d.map) this.action.select(Number(d.map))
      else if (d.action === 'swap') {
        this.vs = this.a.n
        this.action.select(this.b.n)
      } else if (d.action === 'prev' || d.action === 'next') {
        this.pinned = clamp((this.pinned || this.frameLap()) + (d.action === 'prev' ? -1 : 1), 1, 51)
        this.render(true)
      } else if (d.choice) {
        if (d.choice === 'road' || d.choice === 'post') this.post = d.choice === 'post'
        else if (d.choice === 'common') {
          this.pinned = Math.min(this.a.cross.length, this.b.cross.length)
          this.fastest = false
        } else if (d.choice !== 'fixed') {
          this.fastest = d.choice === 'best'
          this.pinned = 0
        }
        this.render(true)
      }
    }
    root.onchange = (e) => {
      const select = e.target as HTMLSelectElement
      const value = Number(select.value)
      if (select.dataset.select === 'main') {
        if (value === this.vs) this.vs = this.a.n
        this.action.select(value)
      } else if (select.dataset.select === 'rival') {
        if (value === this.a.n) {
          this.vs = this.a.n
          this.action.select(this.b.n)
        } else {
          this.vs = value
          this.render(true)
        }
      }
    }
    root.onkeydown = (e) => {
      const target = e.target as HTMLElement
      if (target.dataset.map && e.key === 'Enter') {
        this.action.select(Number(target.dataset.map))
        e.preventDefault()
        e.stopPropagation()
        return
      }
      if (target.closest('nav') && (e.key === 'ArrowRight' || e.key === 'ArrowLeft')) {
        const ids = Object.keys(tabs),
          id = ids[(ids.indexOf(key) + (e.key === 'ArrowRight' ? 1 : -1) + ids.length) % ids.length]
        e.preventDefault()
        e.stopPropagation()
        this.action.open(id)
        root.querySelector<HTMLElement>('nav [aria-selected="true"]')?.focus()
      }
      if (target.closest('button') && (e.key === ' ' || e.key === 'Enter')) e.stopPropagation()
    }
    this.update(this.t, this.rows)
    main.scrollTop = scroll
    if (key === 'events' && !keepScroll && this.filter === 'highlights') {
      const item = main.querySelector<HTMLElement>('.at-time')
      if (item && item.offsetTop > main.clientHeight * 0.7)
        main.scrollTop = item.offsetTop - main.clientHeight * 0.45
    }
  }
  update(t: number, rows: State[]) {
    this.t = t
    this.rows = rows
    if (this.key === 'compare' && !this.pinned && !this.fastest && this.frameLap() !== this.nLap) {
      this.render(true)
      return
    }
    for (const tick of this.tickers) tick({ t, rows })
  }
}
