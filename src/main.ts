import '@fontsource/barlow/latin-900-italic.css'
import '@fontsource/barlow/latin-900.css'
import '@fontsource/barlow/latin-700.css'
import '@fontsource/barlow/latin-500.css'
import '@fontsource/barlow-condensed/latin-700.css'
import '@fontsource/rajdhani/latin-700.css'
import './style.css'
import {
  asset,
  json,
  Trace,
  Road,
  Race,
  Driver,
  State,
  timing,
  lap,
  speeds,
  keyEvents,
  area,
  timecode,
  laptime,
  compound,
  clamp,
  last,
} from './data'
import { World, cameraNames, cameraList, CameraMode } from './scene'
import { icon, logo, flag, Glyph } from './icons'
import { Route } from './map'
import { Sound } from './sound'

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T
const params = new URLSearchParams(location.search)
const button = (id: string, title: string, glyph: Glyph, text = '') =>
  '<button id="' +
  id +
  '" title="' +
  title +
  '" aria-label="' +
  title +
  '">' +
  icon(glyph) +
  text +
  '</button>'
const stage = $<HTMLCanvasElement>('stage'),
  app = $('app')
const loading = $('load')
loading.innerHTML =
  '<div class="boot">' +
  logo +
  ' FORMULA VIEW</div><div class="bar"><i id="bar"></i></div><span id="progress">正在读取正赛计时</span>'
const progress = (v: number, t: string) => {
  $('bar').style.width = v + '%'
  $('progress').textContent = t + '  ·  ' + v + '%'
}
const pauseIcon = icon('Pause', 17),
  playIcon = icon('Play', 17)
function gradient(hex: string) {
  return 'linear-gradient(110deg,' + hex + '45,transparent 65%)'
}
const keyRows = [
  ['Space', '播放 / 暂停'],
  ['←  →', '前后 5 秒'],
  ['Shift + ←  →', '前后 1 圈'],
  ['↑  ↓', '跟拍前后车'],
  ['1 – 9 / 0', '选择机位'],
  ['C', '切换机位'],
  ['- / +', '调整倍速'],
  [', / .', '前后事件'],
  ['J / D', '关键时刻 / 数据'],
  ['G', '放大赛道图'],
  ['N / O', '车手标签 / 画中画'],
  ['H', '隐藏界面'],
  ['M / F', '声音 / 全屏'],
  ['Esc', '返回'],
]
const descriptions = [
  '方向盘与实时仪表',
  '车手眼部高度',
  '车顶摄像头',
  '贴近路面',
  '观察后车',
  '车后跟拍',
  '沿赛道自动切换',
  '高空跟拍',
  '拖动旋转 · 滚轮缩放',
  '全场分布',
]
const num = (val: number | string | null | undefined) =>
  typeof val === 'number' ? '+' + val.toFixed(3) : val || '—'
const classify = (d: Driver) => (d.dnf ? 'DNF' : d.rank === 1 ? '1:38:02.143' : num(d.gap))
const seconds = (a: number) => Math.round(a * 1000) / 1000
function chart(d: Driver) {
  const durations = d.cross.map((v, i) => seconds(v - (d.cross[i - 1] || 0)))
  const best = Math.min(...durations)
  return durations
    .map(
      (v, i) =>
        '<button data-time="' +
        (d.cross[i - 1] || 0) +
        '" class="line"><b>L' +
        (i + 1) +
        '</b><span class="lapbar"><i style="width:' +
        Math.min(100, v / 1.9) +
        '%;background:' +
        (v === best ? '#b589ff' : d.color) +
        '"></i></span><span>' +
        laptime(v) +
        '</span></button>'
    )
    .join('')
}
async function start() {
  await Promise.all([
    document.fonts.load('italic 900 80px Barlow'),
    document.fonts.load('900 80px Barlow'),
  ])
  progress(12, '同步赛会记录')
  const [race, line, buffer] = await Promise.all([
    json<Race>('data/race.json'),
    json<number[][]>('data/track.json'),
    asset('data/telemetry.bin'),
  ])
  const road = new Road(line)
  const world = new World(road, race, stage)
  const traces = race.drivers.map((d) => new Trace(d, buffer, race.hz))
  const sound = new Sound()
  const events = keyEvents(race)
  const leader = race.drivers[0]
  progress(32, '载入巴库城市赛道')
  await world.init(progress)
  const total = race.duration
  const pos = (t: number) => clamp((100 * t) / total, 0, 100) + '%'
  const markers = events
    .map(
      ([t, label], i) =>
        '<button class="tick" data-event="' +
        i +
        '" title="' +
        label +
        '" aria-label="' +
        label +
        '" style="left:' +
        pos(t) +
        '"></button>'
    )
    .join('')
  const intervals = race.sc
    .map(([a, b]) => '<span class="sc" style="left:' + pos(a) + ';width:' + pos(b - a) + '"></span>')
    .join('')
  const scale = leader.cross
    .map(
      (t, i) => '<em style="left:' + pos(t) + '">' + ((i + 1) % 5 === 0 || i === 0 ? i + 1 : '') + '</em>'
    )
    .join('')
  app.innerHTML = `
 <section id="welcome">
 <header>${logo}<b>FORMULA <i>VIEW</i></b></header>
 <div id="hero"><div class="kicker">${flag} 2026 &nbsp; / &nbsp; ROUND 15</div>
 <h1>BAKU<span>26</span></h1><h2>阿塞拜疆大奖赛</h2>
 <div class="en">AZERBAIJAN GRAND PRIX</div>
 <p>巴库城市赛道 &nbsp; · &nbsp; 2026 年 9 月 26 日</p>
 <div class="facts"><div><b>51</b> 圈</div><div><b>22</b> 车手</div><div><b>6.003</b> 公里</div></div>
 <div class="actions"><button id="enter">${icon('Play', 17)}观看正赛</button><button id="last">最后一圈 ${icon('ChevronsRight', 17)}</button></div></div>
 <footer><span>3D RACE REPLAY</span><span>非官方回放 &nbsp; · &nbsp; 数据来自 OpenF1 及 FIA</span></footer></section>
 <section id="hud" hidden>
 <div id="shade"></div><div id="names"></div>
 <div id="tower">
 <button id="home" title="回到封面">${flag}<strong>BAKU <i>26</i></strong>${icon('RotateCcw', 13)}</button>
 <button id="laphead"><span id="lap"></span><span id="condition">正赛</span>${icon('ChevronUp', 14)}</button>
 <div id="ranking"></div>
 <div id="foot"><button id="delta" title="切换间隔">${icon('ArrowUpDown', 12)} <span>距头车</span></button><button id="compact">前 10</button></div></div>
 <div id="corner">
 <div class="tools">${button('pipToggle', '车载画中画 O', 'PictureInPicture2')}${button('tagToggle', '车手标签 N', 'Tags')}${button('info', '快捷键与来源 ?', 'CircleHelp')}${button('settings', '音量与画质', 'Settings2')}${button('full', '全屏 F', 'Maximize')}</div>
 <button id="track" aria-label="赛道图 G"><canvas id="route" width="540" height="384"></canvas><b id="area"></b></button>
 </div>
 <div id="pip" hidden></div>
 <div id="notice" hidden></div>
 <div id="card">
 <div id="position"></div>
 <div id="pilot"><div id="identity"></div><span id="number"></span></div>
 <div id="revs"><div id="lights"></div><div><section><b id="speed"></b> <small>KM/H</small></section><section><b id="gear"></b> <small>GEAR</small></section></div></div>
 <div class="pedals"><label>油门 <span><i id="gas"></i></span></label><label>刹车 <span><i id="brake"></i></span></label><b id="rpm"></b></div>
 <div class="rubber"><strong id="tyre"></strong><small id="age"></small></div>
 </div>
 <section id="transport">
 <div id="scrub"><div id="rail"><div id="elapsed"></div>${intervals}${scale}<div id="dot"></div></div>
 <input type="range" min="0" max="${total}" step=".001" aria-label="比赛时间轴" id="seek">${markers}<div id="tip" hidden></div></div>
 <div class="controls">
 ${button('back', '上一关键时刻 ,', 'SkipBack')}<button id="play" title="播放或暂停 Space" aria-label="播放或暂停"></button>${button('next', '下一关键时刻 .', 'SkipForward')}
 <div id="clock"><b id="time"></b><span> / ${timecode(total)}</span></div>
 <button id="rate" title="播放速度"></button>
 <div class="spacer"></div>
 ${button('mute', '切换声音 M', 'VolumeX')}${button('camera', '切换机位 C', 'Video', '<span id="cameraName"></span>' + icon('ChevronUp', 12))}
 ${button('events', '关键时刻 J', 'Flag', '<span>关键时刻</span>')}${button('stats', '比赛数据 D', 'ChartNoAxesColumn', '<span>比赛数据</span>')}${button('hide', '隐藏界面 H', 'EyeOff')}
 </div></section>
 <div id="menu" hidden></div>
 <section id="drawer" hidden></section>
 </section><button id="restore" hidden title="显示界面 H">${icon('Eye')}</button>`
  let id = Math.max(
    0,
    race.drivers.findIndex((d) => d.n === Number(params.get('driver')))
  )
  let t = clamp(Number(params.get('t')) || 0, 0, total),
    rate = 1
  let opening = !params.has('t') && !params.has('camera') && !params.has('driver')
  let playing = false,
    dirty = true,
    mini = false,
    labels = true,
    limit = 22,
    short = false,
    byInterval = false,
    hidden = false
  let rows: State[] = [],
    sorted: State[] = [],
    active: State,
    menu = '',
    drawer = '',
    large = false
  world.invalidate = () => {
    dirty = true
  }
  let jump = true
  let lastT = 0,
    fpsStart = performance.now(),
    count = 0,
    focusTag = -1
  let noticeUntil = 0,
    tempText = '',
    sideCompare = 3
  const route = new Route(road, $<HTMLCanvasElement>('route'))
  const seek = $<HTMLInputElement>('seek')
  const initial = params.get('camera') as CameraMode
  if (cameraList.includes(initial)) world.mode = initial
  if (params.get('quality') === 'low' || params.get('quality') === 'high')
    world.setQuality(params.get('quality')!)
  const find = (n: number) => race.drivers.findIndex((d) => d.n === n)
  const towers = race.drivers.map((d, i) => {
    const el = document.createElement('button')
    el.className = 'row'
    el.dataset.n = '' + d.n
    el.title = d.name + ' · ' + d.team
    el.innerHTML =
      '<span class="pos"></span><i style="background:' +
      d.color +
      '"></i><b>' +
      d.code +
      '</b><span class="gap"></span><strong></strong>'
    el.onclick = () => select(i)
    $('ranking').append(el)
    return el
  })
  const tags = race.drivers.map((d, i) => {
    const el = document.createElement('button')
    el.className = 'tag'
    el.textContent = d.code
    el.style.setProperty('--team', d.color)
    el.onclick = () => select(i)
    $('names').append(el)
    return el
  })
  function compute() {
    rows = traces.map((tr) => tr.sample(t, road))
    sorted = timing(rows, t, race)
    active = rows[id]
  }
  function showToast(text: string) {
    tempText = text
    noticeUntil = performance.now() + 2650
    dirty = true
  }
  function select(i: number) {
    if (i < 0 || i >= 22) return
    id = i
    if (t >= traces[id].d.end) seekTo(traces[id].d.end - 14)
    dirty = true
    world.look = 0
    closeMenu()
    if (drawer) openDrawer(drawer)
  }
  function seekTo(v: number) {
    jump = true
    t = clamp(v, 0, total)
    dirty = true
    noticeUntil = 0
    if (t >= total) {
      run(false)
      id = 0
      changeCamera('tv')
      if (drawer !== 'result') openDrawer('result')
    }
    if (drawer === 'result' && t < total) closeDrawer()
  }
  function run(on: boolean) {
    if (on && t >= total) {
      t = 0
      closeDrawer()
    }
    playing = on
    dirty = true
    lastT = performance.now()
    if (!on) sound.silence()
  }
  function changeCamera(mode: CameraMode) {
    world.mode = mode
    world.zoom = 1
    world.look = 0
    dirty = true
    closeMenu()
    $('hud').classList.toggle('visor', mode === 'visor')
    stage.classList.remove('switch')
    void stage.offsetWidth
    stage.classList.add('switch')
  }
  function enter(finalLap = false) {
    opening = false
    rate = 1
    id = finalLap ? find(3) : 0
    $('welcome').hidden = true
    $('hud').hidden = false
    changeCamera(finalLap ? 'tcam' : 'tv')
    seekTo(finalLap ? leader.cross[49] : 0)
    run(true)
    if (!sound.ctx) sound.toggle()
  }
  function event(i: number) {
    if (!events[i]) return
    const [at, name, desc, driver] = events[i]
    id = find(driver)
    seekTo(at)
    closeMenu()
    closeDrawer()
    if (at === total) openDrawer('result')
    else {
      if (name === '最后一圈') changeCamera('tcam')
      if (name === '冲线决胜') changeCamera('tv')
      showToast(name + ' · ' + desc)
    }
  }
  function step(dir: number) {
    const idx =
      dir > 0 ? events.findIndex((e) => e[0] > t + 0.55) : events.findLastIndex((e) => e[0] < t - 0.55)
    if (idx === -1) seekTo(dir > 0 ? total : 0)
    else event(idx)
  }
  function adjust(next: number) {
    rate = speeds[clamp(speeds.indexOf(rate) + next, 0, speeds.length - 1)]
    dirty = true
  }
  function closeMenu() {
    $('menu').hidden = true
    menu = ''
  }
  function closeDrawer() {
    $('drawer').hidden = true
    drawer = ''
    $('hud').classList.remove('inspect')
  }
  function openMenu(key: string) {
    if (menu === key) {
      closeMenu()
      return
    }
    closeDrawer()
    menu = key
    const el = $('menu')
    const pick = (key: string, label: string, selected: boolean, subtitle = '') =>
      '<button data-option="' +
      key +
      '" class="' +
      (selected ? 'chosen' : '') +
      '"><div>' +
      label +
      (subtitle ? '<small>' + subtitle + '</small>' : '') +
      '</div>' +
      (selected ? icon('Check', 16) : '') +
      '</button>'
    el.className = key
    if (key === 'camera')
      el.innerHTML =
        '<h4>摄像机</h4><div class="options">' +
        cameraList
          .map((m, j) =>
            pick(m, ((j + 1) % 10) + '　' + cameraNames[m], m === world.mode, descriptions[j])
          )
          .join('') +
        '</div>'
    if (key === 'rate')
      el.innerHTML = '<h4>播放速度</h4>' + speeds.map((r) => pick(String(r), r + '×', r === rate)).join('')
    if (key === 'settings')
      el.innerHTML =
        '<h4>图像质量</h4>' +
        ['auto', 'low', 'high']
          .map((v, i) => pick(v, ['自动', '节能', '高清'][i], v === world.quality))
          .join('') +
        '<h4>音量</h4><input aria-label="音量" type="range" id="vol" max="100" value="' +
        Math.round(sound.volume * 100) +
        '">' +
        pick('crowd', '赛道环境声', sound.crowd)
    el.hidden = false
    const rect = $(key).getBoundingClientRect()
    el.style.right =
      Math.max(13, Math.min(innerWidth - rect.right, innerWidth - el.offsetWidth - 12)) + 'px'
    if (key === 'settings')
      $<HTMLInputElement>('vol').oninput = (e) => {
        sound.volume = Number((e.target as HTMLInputElement).value) / 100
        if (!sound.ctx) sound.toggle()
        dirty = true
      }
    el.querySelectorAll<HTMLElement>('[data-option]').forEach(
      (b) =>
        (b.onclick = () => {
          const key = b.dataset.option!
          if (menu === 'camera') changeCamera(key as CameraMode)
          if (menu === 'rate') rate = Number(key)
          if (menu === 'settings') {
            if (key === 'crowd') sound.crowd = !sound.crowd
            else world.setQuality(key)
          }
          dirty = true
          closeMenu()
        })
    )
  }
  const tabs: Record<string, string> = {
    events: '关键时刻',
    laps: '逐圈',
    pits: '进站',
    compare: '对比',
    control: '赛会',
    result: '成绩',
  }
  function openDrawer(key: string) {
    closeMenu()
    drawer = key
    const el = $('drawer')
    el.hidden = false
    $('hud').classList.add('inspect')
    const d = race.drivers[id],
      other = race.drivers[find(sideCompare)]
    let title = key === 'info' ? '操作与来源' : '比赛数据'
    let body = ''
    if (key === 'events')
      body = events
        .map(
          ([at, name, desc], i) =>
            '<button data-event="' +
            i +
            '" class="event"><time>' +
            timecode(at) +
            '</time><span><b>' +
            name +
            '</b><small>' +
            desc +
            '</small></span>' +
            icon('ChevronRight', 14) +
            '</button>'
        )
        .join('')
    if (key === 'laps') body = '<h4>' + d.name + '　·　点击圈速跳转</h4>' + chart(d)
    if (key === 'pits')
      body =
        '<p>维修区耗时包含通过时间。第 36 圈在安全车指令下通过，只有 LAW 有记录的停车时间。</p>' +
        race.drivers
          .flatMap((d) => d.pits.map((p) => ({ ...p, d })))
          .sort((a, b) => a.exit - b.exit)
          .map(
            (p) =>
              '<button class="line" data-driver="' +
              p.d.n +
              '" data-time="' +
              (p.exit - p.duration - 3) +
              '"><b>L' +
              p.lap +
              '　' +
              p.d.code +
              '</b><span>' +
              p.duration.toFixed(3) +
              ' s</span><span>' +
              (p.stop ? '停车 ' + p.stop + ' s' : p.lap === 36 ? '通过' : '停车未计时') +
              '</span></button>'
          )
          .join('')
    if (key === 'compare')
      body =
        '<h4>圈速比较　' +
        d.code +
        '　·　<select id="compareSelect" aria-label="对比车手">' +
        race.drivers
          .map(
            (a) =>
              '<option value="' +
              a.n +
              '" ' +
              (a.n === sideCompare ? 'selected' : '') +
              '>' +
              a.name +
              '</option>'
          )
          .join('') +
        '</select></h4>' +
        d.cross
          .map((x, i) => {
            const a = x - (d.cross[i - 1] || 0),
              b = other.cross[i] - (other.cross[i - 1] || 0)
            return (
              '<button class="line" data-time="' +
              (d.cross[i - 1] || 0) +
              '"><b>L' +
              (i + 1) +
              '</b><span>' +
              laptime(a) +
              '</span><span>' +
              (b ? laptime(b) : '—') +
              '</span><b style="color:' +
              (a < b ? '#4ae1bd' : '#ff7783') +
              '">' +
              (b ? (a - b).toFixed(3) : '—') +
              '</b></button>'
            )
          })
          .join('')
    if (key === 'control')
      body =
        '<p>OpenF1 赛会消息 · 英文原文，时间自比赛起算</p>' +
        race.flags
          .filter(([s]) => s < total || s > 6400)
          .map(
            ([at, text]) =>
              '<button class="event" data-time="' +
              at +
              '"><time>' +
              (at > total ? '赛后' : timecode(at)) +
              '</time><span>' +
              text +
              '</span></button>'
          )
          .join('')
    if (key === 'result')
      body =
        '<p>赛后最终分类　·　BOR 黄旗下超车加罚 10 秒，由第 13 位降至第 15 位。COL 因引发碰撞被罚 10 秒，未完赛。</p>' +
        race.drivers
          .slice()
          .sort(
            (a, b) => (a.rank ?? 99) - (b.rank ?? 99) || b.cross.length - a.cross.length || b.end - a.end
          )
          .map(
            (d) =>
              '<button class="line result" data-driver="' +
              d.n +
              '"><b>' +
              (d.rank || 'NC') +
              '</b><span style="border-left:3px solid ' +
              d.color +
              '">' +
              d.name +
              '</span><small>' +
              d.cross.length +
              ' 圈</small><b>' +
              classify(d) +
              '</b></button>'
          )
          .join('')
    if (key === 'info')
      body =
        '<h4>键盘快捷键</h4>' +
        keyRows
          .map(([a, b]) => '<div class="line"><b>' + a + '</b><span>' + b + '</span></div>')
          .join('') +
        '<h4>关于回放</h4><p>非官方、非商业的三维重建。定位来自 OpenF1，横向走线、事故位置、建筑和车身细节为近似值。声音根据转速实时合成。车手成绩以赛后分类为准。</p><p>计时与遥测改编自 <a href="https://openf1.org/" target="_blank" rel="noopener">OpenF1</a>，按 <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noopener">CC BY-NC-SA 4.0</a> 共享。经 FIA 逐圈表与 F1 官方成绩核对。巴库环境独立重建。' +
        (document.documentElement.dataset.carReady
          ? '赛车、车手装备与部分渲染代码来自 osadavc 的 <a href="https://github.com/osadavc/vegas-gp-2026-replay" target="_blank" rel="noopener">Vegas Replay</a>，经项目方确认获准使用。涂装基于拉斯维加斯版本，哈斯 31 号车贴和头盔为近似重绘'
          : '本次载入独立制作的通用底盘，交互参考 <a href="https://github.com/osadavc/vegas-gp-2026-replay" target="_blank" rel="noopener">Vegas Replay</a>') +
        '。</p>'
    el.innerHTML =
      '<header><strong>' +
      title +
      '</strong>' +
      button('closeDrawer', '关闭', 'X') +
      '</header>' +
      (key === 'info'
        ? ''
        : '<nav>' +
          Object.keys(tabs)
            .map(
              (k) =>
                '<button class="' +
                (k === key ? 'chosen' : '') +
                '" data-tab="' +
                k +
                '">' +
                tabs[k] +
                '</button>'
            )
            .join('') +
          '</nav>') +
      '<div class="list">' +
      body +
      '</div>'
    $('closeDrawer').onclick = closeDrawer
    el.querySelectorAll<HTMLElement>('[data-tab]').forEach(
      (b) => (b.onclick = () => openDrawer(b.dataset.tab!))
    )
    el.querySelectorAll<HTMLElement>('[data-time],[data-driver]').forEach(
      (b) =>
        (b.onclick = () => {
          closeDrawer()
          if (b.dataset.driver) select(find(Number(b.dataset.driver)))
          if (b.dataset.time) seekTo(Number(b.dataset.time))
        })
    )
    if (key === 'compare')
      $<HTMLSelectElement>('compareSelect').onchange = (e) => {
        sideCompare = Number((e.target as HTMLSelectElement).value)
        openDrawer('compare')
      }
  }
  function updateMap() {
    large = !large
    $('track').classList.toggle('large', large)
    dirty = true
  }
  function toggleHud() {
    hidden = !hidden
    $('hud').hidden = hidden
    $('restore').hidden = !hidden
    world.mini = mini && !hidden
    dirty = true
  }
  function full() {
    if (document.fullscreenElement) void document.exitFullscreen()
    else document.documentElement.requestFullscreen?.().catch(() => showToast('当前窗口不支持全屏'))
  }
  // Ranking and telemetry text change much less often than projected labels.
  // Avoid rebuilding DOM subtrees or icon SVGs on every animation frame.
  const put = (el: Element, s: string) => {
    if (el.textContent !== s) el.textContent = s
  }
  let currentPlay: boolean | undefined, currentSound: boolean | undefined
  const pitDiversion = race.flags.find(([, m]) => m === 'ALL CARS THROUGH THE PIT LANE')![0]
  const straightOpen = race.flags.find(([, m]) => m === 'ALL CARS USE START/FINISH STRAIGHT')![0]
  function ui() {
    const driver = active.driver,
      place = sorted.indexOf(active) + 1
    const sc = race.sc.some(([a, b]) => t >= a && t < b)
    const final = t >= total
    const allLap = lap(leader, t)
    $('condition').textContent = sc ? '安全车' : t >= leader.end ? '方格旗' : '正赛'
    $('condition').className = sc ? 'yellow' : ''
    $('lap').innerHTML = 'LAP <b>' + allLap + '</b><small> / 51</small>'
    $('ranking').style.setProperty('--rows', String(limit))
    $('ranking').classList.toggle('jump', jump || rate >= 8)
    jump = false
    for (const [i, r] of sorted.entries()) {
      const d = r.driver,
        el = towers[d.grid - 1]
      el.style.transform = 'translateY(' + i * 100 + '%)'
      el.hidden = short || i >= limit
      el.className = 'row' + (d.n === driver.n ? ' selected' : '') + (r.out ? ' out' : '')
      put(el.children[0], final && d.rank === null ? '–' : String(i + 1))
      put(
        el.children[3],
        r.out
          ? 'OUT'
          : final
            ? i
              ? num(d.gap)
              : 'P1'
            : r.finished
              ? 'FIN'
              : r.pit
                ? 'PIT'
                : i
                  ? num(byInterval ? r.interval : r.gap)
                  : 'LEADER'
      )
      const tyre = el.children[4] as HTMLElement
      put(tyre, r.compound[0])
      tyre.style.color = compound(r.compound)
    }
    const names = t !== total && (labels || world.mode === 'map')
    const taken: number[][] = []
    for (const [i, r] of rows.entries()) {
      const tag = tags[i]
      const p = r.pos.clone()
      p.y += 1.44
      const view = p.clone().applyMatrix4(world.camera.matrixWorldInverse)
      p.project(world.camera)
      const x = (p.x + 1) * innerWidth * 0.5,
        y = (1 - p.y) * innerHeight * 0.5
      const hide =
        !names ||
        !r.visible ||
        (x > innerWidth - 235 && y < 234) ||
        (x < innerWidth * 0.145 + 18 && y < innerHeight - 110) ||
        view.z > -0.35 ||
        p.z > 1 ||
        x < 30 ||
        x > innerWidth - 30 ||
        y < 28 ||
        y > innerHeight - 85 ||
        (world.mode !== 'map' && (view.z < -145 || (i === id && !['tv', 'heli'].includes(world.mode))))
      tag.hidden = hide || taken.some(([a, b]) => Math.abs(a - x) < 52 && Math.abs(b - y) < 23)
      if (tag.hidden) continue
      taken.push([x, y])
      tag.style.transform = 'translate(' + Math.round(x - 23) + 'px,' + Math.round(y - 28) + 'px)'
    }
    if (focusTag !== driver.n) {
      focusTag = driver.n
      const parts = driver.name.split(' ')
      $('identity').innerHTML =
        '<small>' +
        parts.shift() +
        '</small><strong>' +
        parts.join(' ').toUpperCase() +
        '</strong><em>' +
        driver.team.toUpperCase() +
        '</em>'
      $('pilot').style.backgroundImage = gradient(driver.color)
      $('number').textContent = String(driver.n)
      $('card').style.setProperty('--accent', driver.color)
    }
    $('position').textContent = final && driver.rank === null ? 'NC' : 'P' + place
    $('speed').textContent = active.out ? '—' : String(Math.round(active.speed))
    $('gear').textContent = String(active.gear || 'N')
    $('rpm').textContent = Math.round(active.rpm).toLocaleString('en-US') + ' RPM'
    $('lights').style.setProperty('--power', clamp(active.rpm / 127, 0, 100) + '%')
    $('gas').style.width = active.gas + '%'
    $('brake').style.width = active.brake + '%'
    $('tyre').style.color = compound(active.compound)
    $('tyre').textContent = active.compound[0]
    $('age').textContent = active.age + ' 圈'
    const weather = last(race.weather, t)
    $('area').innerHTML =
      area(active.s) + (large ? '<br>气温 ' + weather?.[1] + '°C　赛道 ' + weather?.[2] + '°C' : '')
    route.draw(rows, active, large)
    const message =
      t === total
        ? '最终成绩 · 背景定格于冠军冲线'
        : performance.now() < noticeUntil
          ? tempText
          : sc
            ? 'SAFETY CAR　·　' + (t >= pitDiversion && t < straightOpen ? '全场通过维修区' : '安全车出动')
            : t >= leader.end
              ? '方格旗　·　RUS  1:38:02.143　 VER  +0.196'
              : active.pit
                ? 'PIT LANE　·　' + driver.code + ' 进入维修区'
                : active.out
                  ? driver.code + '　退赛'
                  : t < 4
                    ? 'LIGHTS OUT　·　巴库正赛起步'
                    : ''
    $('notice').hidden = !message
    $('notice').textContent = message
    $('notice').className = sc ? 'scNote' : ''
    seek.value = String(t)
    $('elapsed').style.width = pos(t)
    $('dot').style.left = pos(t)
    $('time').textContent = timecode(t)
    if (currentPlay !== playing) {
      currentPlay = playing
      $('play').innerHTML = playing ? pauseIcon : playIcon
    }
    $('rate').textContent = rate + '×'
    $('cameraName').textContent = cameraNames[world.mode]
    if (currentSound !== sound.enabled) {
      currentSound = sound.enabled
      $('mute').innerHTML = icon(sound.enabled ? 'Volume2' : 'VolumeX')
    }
    $('pipToggle').classList.toggle('on', mini)
    $('tagToggle').classList.toggle('on', labels)
  }
  function render() {
    compute()
    if (!opening && !active.visible && t < leader.end) {
      id = 0
      showToast(active.driver.code + ' 退赛 · 跟拍 RUS')
      active = rows[id]
    }
    if (!opening && !active.visible && t >= leader.end) {
      const next = sorted.find((r) => !r.finished)
      if (next && t < total) {
        id = next.driver.grid - 1
        active = rows[id]
      }
    }
    if (t === total) {
      // Classification stays at the end of the session. The background is the
      // verified checkered-flag photo finish rather than an empty finish line.
      const finish = traces.map((tr) => tr.sample(leader.end, road))
      world.draw(finish, 0, leader.end, false)
    } else world.draw(rows, id, t, opening)
    if (!opening && !hidden) ui()
    if (playing) sound.play(rows, active, world.camera, t)
    else sound.silence()
    dirty = false
  }
  const actions: Record<string, () => void> = {
    enter: () => enter(),
    last: () => enter(true),
    play: () => run(!playing),
    back: () => step(-1),
    next: () => step(1),
    mute: () => {
      sound.toggle()
      dirty = true
    },
    hide: toggleHud,
    restore: toggleHud,
    track: updateMap,
    full,
    rate: () => openMenu('rate'),
    camera: () => openMenu('camera'),
    settings: () => openMenu('settings'),
    info: () => (drawer === 'info' ? closeDrawer() : openDrawer('info')),
    events: () => (drawer === 'events' ? closeDrawer() : openDrawer('events')),
    stats: () => (drawer ? closeDrawer() : openDrawer('laps')),
    delta: () => {
      byInterval = !byInterval
      $('delta').lastElementChild!.textContent = byInterval ? '距前车' : '距头车'
      dirty = true
    },
    compact: () => {
      limit = limit === 22 ? 10 : 22
      $('compact').textContent = limit === 22 ? '前 10' : '全部 22'
      dirty = true
    },
    laphead: () => {
      short = !short
      $('tower').classList.toggle('short', short)
      dirty = true
    },
    tagToggle: () => {
      labels = !labels
      dirty = true
    },
    pipToggle: () => {
      mini = !mini
      world.mini = mini
      $('pip').hidden = !mini
      dirty = true
    },
    home: () => {
      run(false)
      closeMenu()
      closeDrawer()
      opening = true
      t = 0
      id = 0
      $('welcome').hidden = false
      $('hud').hidden = true
      dirty = true
    },
  }
  Object.entries(actions).forEach(([id, action]) => ($(id).onclick = action))
  document.addEventListener('click', (e) => {
    const target = e.target as Element
    const action = target.closest<HTMLElement>('[data-event]')
    if (action) {
      event(Number(action.dataset.event))
      return
    }
    if (menu && !target.closest('#menu,#settings,#camera,#rate')) closeMenu()
    if (target === stage && drawer) closeDrawer()
  })
  let resume = false
  seek.onpointerdown = () => {
    resume = playing
    run(false)
  }
  seek.onpointerup = () => {
    if (resume && t < total) run(true)
    resume = false
  }
  seek.oninput = () => seekTo(Number(seek.value))
  seek.onchange = () => {
    if (resume && t < total) run(true)
    resume = false
  }
  seek.onpointermove = (e) => {
    const r = seek.getBoundingClientRect(),
      f = clamp((e.clientX - r.left) / r.width, 0, 1)
    $('tip').hidden = false
    $('tip').textContent = 'L' + lap(leader, f * total) + '　' + timecode(f * total, true)
    $('tip').style.left = clamp(e.clientX - r.left, 65, r.width - 65) + 'px'
  }
  seek.onpointerleave = () => ($('tip').hidden = true)
  let drag = false
  stage.onpointerdown = (e) => {
    if (opening) return
    drag = true
    stage.setPointerCapture(e.pointerId)
  }
  stage.onpointermove = (e) => {
    if (!drag) return
    if (['tcam', 'visor', 'cockpit', 'nose', 'rear'].includes(world.mode))
      world.look = clamp(world.look + e.movementX * 0.008, -1.32, 1.32)
    else {
      if (world.mode !== 'orbit') changeCamera('orbit')
      world.orbit += e.movementX * 0.01
      world.tilt = clamp(world.tilt + e.movementY * 0.009, 0.045, 1.49)
    }
    dirty = true
  }
  stage.onlostpointercapture = () => {
    drag = false
    world.look = 0
    dirty = true
  }
  stage.onwheel = (e) => {
    if (opening) return
    world.zoom = clamp(world.zoom + e.deltaY * 0.0016, 0.64, 1.85)
    dirty = true
  }
  addEventListener('keydown', (e) => {
    if (e.altKey || e.metaKey || e.ctrlKey || e.target instanceof HTMLSelectElement) return
    const k = e.key.toLowerCase()
    if (opening) {
      if (k === ' ' || k === 'enter') {
        e.preventDefault()
        enter()
      }
      return
    }
    if (k === 'escape') {
      closeMenu()
      closeDrawer()
      if (large) updateMap()
      if (hidden) toggleHud()
      return
    }
    if (/^[0-9]$/.test(k)) {
      changeCamera(cameraList[(Number(k) + 9) % 10])
      return
    }
    if (k === 'arrowleft' || k === 'arrowright') {
      const dir = k === 'arrowleft' ? -1 : 1
      seekTo(e.shiftKey ? (leader.cross[lap(leader, t) - 2 + dir] ?? (dir < 0 ? 0 : total)) : t + dir * 5)
    } else if (k === 'arrowup' || k === 'arrowdown') {
      const chosen = sorted[sorted.indexOf(active) + (k === 'arrowup' ? -1 : 1)]
      if (chosen) select(chosen.driver.grid - 1)
    } else if (k === 'c') changeCamera(cameraList[(cameraList.indexOf(world.mode) + 1) % 10])
    else if (['+', '=', '-'].includes(k)) adjust(k === '-' ? -1 : 1)
    else {
      const action: Record<string, string> = {
        ' ': 'play',
        j: 'events',
        d: 'stats',
        g: 'track',
        o: 'pipToggle',
        n: 'tagToggle',
        f: 'full',
        m: 'mute',
        h: 'hide',
        ',': 'back',
        '.': 'next',
        '?': 'info',
      }
      if (!action[k]) return
      actions[action[k]]()
    }
    e.preventDefault()
  })
  addEventListener('resize', () => {
    world.resize()
    dirty = true
  })
  document.onvisibilitychange = () => {
    if (document.hidden) run(false)
  }
  document.onfullscreenchange = () => {
    $('full').innerHTML = icon(document.fullscreenElement ? 'Minimize' : 'Maximize')
  }
  $('welcome').hidden = !opening
  $('hud').hidden = opening
  function loop(now: number) {
    if (playing) {
      t = Math.min(total, t + (Math.max(0, now - lastT) / 1000) * rate)
      dirty = true
      count++
      if (t === total) {
        seekTo(total)
      }
      if (now - fpsStart > 3200) {
        if (
          count >= 5 &&
          world.quality === 'auto' &&
          (count * 1000) / (now - fpsStart) < 24 &&
          world.scale > 0.72
        ) {
          world.scale = Math.max(0.72, world.scale * 0.84)
          world.resize()
        }
        count = 0
        fpsStart = now
      }
    } else {
      fpsStart = now
      count = 0
    }
    lastT = now
    if (noticeUntil && now > noticeUntil) {
      noticeUntil = 0
      dirty = true
    }
    if (dirty) render()
    requestAnimationFrame(loop)
  }
  progress(97, '准备发车')
  render()
  loading.remove()
  app.classList.add('ready')
  requestAnimationFrame(loop)
}
start().catch((err) => {
  loading.textContent = '无法载入回放。请检查 WebGL 2 与资源文件。 ' + String(err)
  console.error(err)
})
