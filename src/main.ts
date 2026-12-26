import '@fontsource/barlow/latin-900-italic.css'
import '@fontsource/barlow/latin-900.css'
import '@fontsource/barlow/latin-700.css'
import '@fontsource/barlow/latin-500.css'
import '@fontsource/barlow-condensed/latin-700.css'
import '@fontsource/rajdhani/latin-700.css'
import './style.css'
import './broadcast.css'
import './analysis.css'
import { RacePanel, tabs } from './analysis'
import { outline } from './outline'
import { createTower, towerHTML } from './tower'
import { updateCard, cardHTML } from './focus'
import { transportHTML, initTransport } from './transport'
import {
  asset,
  json,
  Trace,
  Road,
  Race,
  State,
  timing,
  lap,
  speeds,
  keyEvents,
  area,
  clamp,
  last,
} from './data'
import { World, cameraNames, cameraList, CameraMode } from './scene'
import { icon, logo, flag, Glyph } from './icons'
import { Route } from './map'
import { Overview, type LabelMode } from './overview'
import { Sound } from './sound'
import { DEFAULT_VOLUME } from './receiver'
import { TeamRadio } from './radio'
import { mountTransportControls } from './transport-controls'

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
loading.innerHTML = `<svg id="loadingTrack" viewBox="0 0 430 310" aria-hidden="true">
 <polygon points="${outline}"/><polygon id="outline" points="${outline}" pathLength="100"/></svg>
 <div class="boot">${logo} FORMULA VIEW</div><div class="bar"><i id="bar"></i></div><span id="progress">巴库 · 正在读取正赛计时</span>`
const progress = (v: number, t: string) => {
  $('outline').style.strokeDashoffset = String(100 - v)
  $('bar').style.width = v + '%'
  $('progress').textContent = t + '  ·  ' + v + '%'
}
const pauseIcon = icon('Pause', 17),
  playIcon = icon('Play', 17)
const keyRows = [
  ['Space', '播放 / 暂停'],
  ['←  →', '前后 5 秒'],
  ['Shift + ←  →', '前后 1 圈'],
  ['↑  ↓', '跟拍前后车'],
  ['1 – 9 / 0', '选择机位'],
  ['U / L', '无人机 / 连续长镜头'],
  ['C', '切换机位'],
  ['- / +', '调整倍速'],
  [', / .', '前后事件'],
  ['J / D', '关键时刻 / 数据'],
  ['R', '无线电记录与时间定位'],
  ['[ / ]', '播放上一段 / 下一段 TR'],
  ['G', '显示或关闭赛道图'],
  ['N / O', '切换标签范围 / 车载小窗'],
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
  '长焦 · 跟拍 · 空中导播',
  '高空长焦 · 连续跟拍',
  '拖动旋转 · 滚轮缩放',
  '全场分布',
  '低空跟飞 · 不切镜',
  '前方跟拍 · 不切镜',
]
function audioSettings(sound: Sound, refresh: () => void) {
  const key = 'baku26.audio.v1'
  const levels = [
    ['volume', 'vol', '主音量', 100],
    ['motor', 'motor', '引擎', 150],
    ['wind', 'wind', '风噪', 150],
    ['rivals', 'rivals', '其他车辆', 150],
    ['radio', 'teamLevel', '车队无线电', 100],
  ] as const
  const defaults = {
    volume: sound.volume,
    motor: sound.motor,
    wind: sound.wind,
    rivals: sound.rivals,
    radio: sound.radio,
    crowd: sound.crowd,
  }
  // The preference survives pauses and seeks. AudioContext creation waits for a playback gesture.
  sound.enabled = true
  try {
    const saved = JSON.parse(localStorage.getItem(key) ?? 'null') as Record<string, unknown> | null
    for (const [name, , , max] of levels) {
      const value = saved?.[name]
      if (typeof value === 'number' && Number.isFinite(value)) sound[name] = clamp(value, 0, max / 100)
    }
    if (typeof saved?.crowd === 'boolean') sound.crowd = saved.crowd
    sound.enabled = saved?.muted !== true
  } catch {
    // Private browsing or a malformed previous value should not block playback.
  }
  function save() {
    const { volume, motor, wind, rivals, radio, crowd, enabled } = sound
    try {
      localStorage.setItem(
        key,
        JSON.stringify({ volume, motor, wind, rivals, radio, crowd, muted: !enabled })
      )
    } catch {
      // Changes still apply in this tab when storage is unavailable.
    }
  }
  const html =
    '<div class="mix-head"><h4>声音</h4><button id="resetMix">恢复默认</button></div>' +
    levels
      .map(
        ([, id, label, max]) =>
          `<div class="mix-row"><label for="${id}">${label}</label>` +
          `<input id="${id}" type="range" min="0" max="${max}"><output for="${id}" id="${id}Value"></output></div>`
      )
      .join('') +
    '<button id="crowd">赛道环境声' +
    icon('Check', 16) +
    '</button>'
  function bind() {
    const crowd = $('crowd')
    function sync() {
      for (const [name, id] of levels) {
        const slider = $<HTMLInputElement>(id)
        slider.value = String(Math.round(sound[name] * 100))
        slider.setAttribute('aria-valuetext', slider.value + '%')
        $(id + 'Value').textContent = slider.value + '%'
      }
      crowd.classList.toggle('chosen', sound.crowd)
      crowd.setAttribute('aria-pressed', String(sound.crowd))
    }
    function apply() {
      if (sound.ctx) sound.updateMix()
      refresh()
      sync()
      save()
    }
    for (const [name, id] of levels) {
      const slider = $<HTMLInputElement>(id)
      slider.oninput = () => {
        sound[name] = slider.valueAsNumber / 100
        apply()
      }
    }
    crowd.onclick = () => {
      sound.crowd = !sound.crowd
      apply()
    }
    $('resetMix').onclick = () => {
      Object.assign(sound, defaults)
      apply()
    }
    sync()
  }
  return { html, bind, save }
}
async function start() {
  await Promise.all([
    document.fonts.load('italic 900 80px Barlow'),
    document.fonts.load('900 80px Barlow'),
    document.fonts.load('800 72px Saira'),
  ])
  progress(12, '同步赛会记录')
  const [race, line, buffer] = await Promise.all([
    json<Race>('data/race.json'),
    json<number[][]>('data/track.json'),
    asset('data/telemetry.bin'),
  ])
  const road = new Road(line)
  const world = new World(road, race, stage)
  const traces = race.drivers.map((d) => new Trace(d, buffer, race.hz, race.sc))
  const sound = new Sound(race, road, buffer)
  sound.prepare()
  const mix = audioSettings(sound, () => radio.mix())
  const events = keyEvents(race)
  const leader = race.drivers[0]
  progress(32, '载入巴库城市赛道')
  await world.init(progress, traces)
  const total = race.duration
  app.innerHTML = `
 <section id="welcome">
 <header>${logo}<b>FORMULA VIEW</b><span>RACE REPLAY</span></header>
 <div id="hero"><div class="kicker">${flag} <b>2026</b><i></i> ROUND 15 <i></i> 26 SEP</div>
 <h1>AZERBAIJAN<br>GRAND PRIX</h1>
 <h2>阿塞拜疆大奖赛</h2>
 <div class="facts"><div>巴库城市赛道</div><div><b>51</b>圈</div><div><b>22</b>车手</div><div><b>6.003</b>km</div></div>
 <div class="actions"><button id="enter">${icon('Play', 17)} 观看正赛</button><button id="last">最后一圈 ${icon('ChevronsRight', 17)}</button><button id="explore">${icon('ChartNoAxesColumn', 17)} 比赛数据</button></div></div>
 <footer><span>BAKU CITY CIRCUIT</span><a href="https://www.openstreetmap.org/copyright" rel="noopener" target="_blank">© OpenStreetMap contributors</a><span>非官方回放　/　计时与遥测　FIA · OpenF1</span></footer></section>
 <section id="hud" hidden>
 <div id="mapCredit" hidden><a href="https://www.openstreetmap.org/copyright" rel="noopener" target="_blank">© OpenStreetMap contributors</a></div><div id="shade"></div><div id="names"></div>
 ${towerHTML}
 <div id="corner" hidden><button id="track" aria-label="关闭赛道图 G" class="large"><canvas id="route" width="540" height="384"></canvas><b id="area"></b></button></div>
 <div id="notice" role="status" hidden></div>
 <aside id="trHud" aria-label="车队无线电" hidden></aside>
 ${cardHTML}
 ${transportHTML(race)}
 <div id="menu" hidden></div>
 <section id="drawer" hidden></section>
 </section><button id="restore" hidden title="显示界面 H">${icon('Eye')}</button>`
  // Install the two V6 toolbars before binding replay events. Keep the clock and
  // the native range element, which already contain the race-specific marks.
  const disposeControls = mountTransportControls($('transport'))
  if (import.meta.hot) import.meta.hot.dispose(disposeControls)
  let id = Math.max(
    0,
    race.drivers.findIndex((d) => d.n === Number(params.get('driver')))
  )
  let t = clamp(Number(params.get('t')) || 0, 0, total),
    rate = 1
  let opening = !params.has('panel') && !params.has('t') && !params.has('camera') && !params.has('driver')
  let playing = false,
    dirty = true,
    mini = params.get('pip') !== '0',
    labels: LabelMode = 'follow',
    mapLabels: LabelMode = 'all',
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
    count = 0
  let noticeUntil = 0,
    tempText = ''
  const route = new Route(road, $<HTMLCanvasElement>('route'))
  let resume = false
  const updateTransport = initTransport(
    race,
    seekTo,
    event,
    (dragging: boolean, tuning) => {
      if (dragging) {
        resume = playing
        run(false)
      } else {
        if (resume && !tuning && t < total) run(true)
        resume = false
      }
    },
    (at, reach) => radio.markAt(at, reach)
  )
  const initial = params.get('camera') as CameraMode
  const onBoard = (mode: CameraMode) => ['cockpit', 'visor', 'tcam', 'nose', 'rear'].includes(mode)
  world.mode = cameraList.includes(initial) ? initial : 'tv'
  world.alternate = onBoard(world.mode) ? 'tv' : 'tcam'
  $('hud').classList.toggle('visor', world.mode === 'visor')
  if (params.get('quality') === 'low' || params.get('quality') === 'high')
    world.setQuality(params.get('quality')!)
  const find = (n: number) => race.drivers.findIndex((d) => d.n === n)
  const tower = createTower(race, select, () => {
    dirty = true
  })
  const overview = new Overview(road, race, select)
  const tags = race.drivers.map((d, i) => {
    const el = document.createElement('button')
    el.className = 'tag'
    el.translate = false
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
  sound.onError = () => showToast('引擎声加载失败，请刷新后重试')
  function select(i: number) {
    if (i < 0 || i >= 22) return
    id = i
    if (t >= traces[id].d.end) seekTo(traces[id].d.end - 14)
    dirty = true
    world.look = 0
    closeMenu()
    radio.update(t, playing, rate, race.drivers[id].n, world.mode)
    if (drawer) openDrawer(drawer)
  }
  function seekTo(v: number) {
    radio.reset()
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
    if (!on) {
      sound.silence()
      radio.pause()
    } else {
      if (sound.enabled) sound.start()
      radio.resume(t, rate, race.drivers[id].n, world.mode)
    }
  }
  function changeCamera(mode: CameraMode, swap = false) {
    world.alternate = swap ? world.mode : onBoard(mode) ? 'tv' : 'tcam'
    world.mode = mode
    radio.update(t, playing, rate, race.drivers[id].n, mode)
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
  }
  function event(i: number, leadIn = 0) {
    if (!events[i]) return
    const [at, name, desc, driver] = events[i]
    id = find(driver)
    seekTo(Math.max(0, at - leadIn))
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
    if (menu) $(menu).setAttribute('aria-expanded', 'false')
    $('menu').hidden = true
    menu = ''
  }
  function closeDrawer() {
    panel.clear()
    $('drawer').hidden = true
    drawer = ''
    $('hud').classList.remove('inspect')
    $('stats').setAttribute('aria-expanded', 'false')
    dirty = true
  }
  function openMenu(key: string) {
    if (menu === key) {
      closeMenu()
      return
    }
    closeDrawer()
    if (menu) closeMenu()
    menu = key
    $(key).setAttribute('aria-expanded', 'true')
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
            pick(
              m,
              (m === 'drone' ? 'U' : m === 'long' ? 'L' : (j + 1) % 10) + '　' + cameraNames[m],
              m === world.mode,
              descriptions[j]
            )
          )
          .join('') +
        '</div>'
    if (key === 'rate')
      el.innerHTML =
        '<h4>播放速度</h4>' +
        speeds.map((r) => pick(String(r), r + '×', r === rate, r === 8 ? '8× 及以上静音' : '')).join('')
    if (key === 'settings') {
      const control = (op: string, glyph: Glyph, text: string, value = '') =>
        '<button data-control="' +
        op +
        '">' +
        icon(glyph, 16) +
        '<span>' +
        text +
        '</span><b>' +
        value +
        '</b></button>'
      el.innerHTML =
        '<div class="switchboard">' +
        (innerWidth >= 760 && innerHeight >= 560
          ? control('pipToggle', 'PictureInPicture2', '车载小窗', mini ? '开' : '关')
          : '') +
        control('tagToggle', 'Tags', '车手标签', labelText()) +
        control('track', 'Map', '赛道图', large ? '开' : '关') +
        control(
          'full',
          document.fullscreenElement ? 'Minimize' : 'Maximize',
          document.fullscreenElement ? '退出全屏' : '全屏'
        ) +
        control('events', 'Flag', '关键时刻') +
        control('info', 'CircleHelp', '操作与来源') +
        control('hide', 'EyeOff', '隐藏界面') +
        '</div>' +
        '<h4>图像质量</h4><div class="qualities">' +
        ['auto', 'low', 'high']
          .map((v, i) => pick(v, ['自动', '节能', '高清'][i], v === world.quality))
          .join('') +
        '</div>' +
        mix.html
      el.querySelectorAll<HTMLElement>('[data-control]').forEach(
        (b) =>
          (b.onclick = () => {
            const op = b.dataset.control!
            closeMenu()
            actions[op]()
          })
      )
    }
    el.hidden = false
    el.scrollTop = 0
    const rect = $(key).getBoundingClientRect()
    el.style.right =
      Math.max(13, Math.min(innerWidth - rect.right, innerWidth - el.offsetWidth - 12)) + 'px'
    if (key === 'settings') mix.bind()
    el.querySelectorAll<HTMLElement>('[data-option]').forEach(
      (b) =>
        (b.onclick = () => {
          const key = b.dataset.option!
          if (menu === 'camera') changeCamera(key as CameraMode)
          if (menu === 'rate') rate = Number(key)
          if (menu === 'settings') world.setQuality(key)
          dirty = true
          closeMenu()
        })
    )
  }
  const radio = new TeamRadio(race, sound, {
    pause: () => run(false),
    watch: (n, at, tv) => {
      closeMenu()
      closeDrawer()
      run(false)
      id = find(n)
      world.look = 0
      rate = 1
      seekTo(at)
      if (tv && world.mode !== 'tv') changeCamera('tv')
      if (!tv && world.mode === 'tv') changeCamera('tcam')
      run(true)
    },
    open: () => openDrawer('radio'),
    message: showToast,
    unmute: () => {
      sound.enabled = true
      if (!sound.volume) sound.volume = DEFAULT_VOLUME
      if (!sound.radio) sound.radio = 1
      mix.save()
      sound.start()
      sound.updateMix()
      dirty = true
    },
  })
  const panel = new RacePanel(
    $('drawer'),
    race,
    road,
    traces,
    events,
    {
      close: closeDrawer,
      open: openDrawer,
      select: (n) => select(find(n)),
      seek: (n, at) => {
        closeDrawer()
        id = find(n)
        world.look = 0
        seekTo(at)
      },
    },
    radio
  )
  function openDrawer(key: string) {
    closeMenu()
    drawer = key
    const el = $('drawer')
    el.hidden = false
    $('hud').classList.add('inspect')
    $('stats').setAttribute('aria-expanded', String(key !== 'info'))
    dirty = true
    if (key !== 'info') {
      panel.show(key, t, race.drivers[id].n, rows)
      return
    }
    panel.clear()
    let body = ''
    body =
      '<h4>键盘快捷键</h4>' +
      keyRows.map(([a, b]) => '<div class="line"><b>' + a + '</b><span>' + b + '</span></div>').join('') +
      '<h4>关于回放</h4><p>非官方、非商业的三维重建。定位来自 OpenF1，横向走线、事故位置、建筑和车身细节为近似值。引擎声由车手遥测驱动，音效为重建，并非巴库原声直播。TR 随主机位切换。转播精选按同期文字直播与公开发布时间重建，其他机位只播跟拍车手公开的录音。字幕为听译。车手成绩以赛后分类为准。</p><p>队徽按 2026 车队名录绘制和调整，商标归各权利人。计时与遥测改编自 <a href="https://openf1.org/" target="_blank" rel="noopener">OpenF1</a>，按 <a href="https://creativecommons.org/licenses/by-nc-sa/4.0/" target="_blank" rel="noopener">CC BY-NC-SA 4.0</a> 共享。经 FIA 逐圈表与 F1 官方成绩核对。巴库街区、道路及海岸线数据 <a href="https://www.openstreetmap.org/copyright" rel="noopener" target="_blank">© OpenStreetMap contributors</a>（ODbL 1.0）。楼高、材质、树木及场边设备位置为近似重建。' +
      (document.documentElement.dataset.carReady
        ? '赛车、车手装备、部分队徽、场边设备生成脚本和渲染代码来自 osadavc 的 <a href="https://github.com/osadavc/vegas-gp-2026-replay" target="_blank" rel="noopener">Vegas Replay</a>，经项目方确认获准使用。涂装基于拉斯维加斯版本，哈斯 31 号车贴和头盔为近似重绘'
        : '本次载入独立制作的通用底盘，交互参考 <a href="https://github.com/osadavc/vegas-gp-2026-replay" target="_blank" rel="noopener">Vegas Replay</a>') +
      '。</p>'

    el.innerHTML =
      '<header><strong>操作与来源</strong>' +
      button('closeDrawer', '关闭', 'X') +
      '</header><div class="list">' +
      body +
      '</div>'
    $('closeDrawer').onclick = closeDrawer
  }
  function updateMap() {
    large = !large
    $('corner').hidden = !large
    dirty = true
  }
  function toggleHud() {
    hidden = !hidden
    $('hud').hidden = hidden
    $('restore').hidden = !hidden
    closeMenu()
    dirty = true
  }
  function full() {
    if (document.fullscreenElement) void document.exitFullscreen()
    else document.documentElement.requestFullscreen?.().catch(() => showToast('当前窗口不支持全屏'))
  }
  const labelText = () =>
    ({ follow: '跟拍', all: '全部', none: '关' })[world.mode === 'map' ? mapLabels : labels]
  let currentPlay: boolean | undefined, currentSound: boolean | undefined
  const pitDiversion = race.flags.find(([, m]) => m === 'ALL CARS THROUGH THE PIT LANE')![0]
  const straightOpen = race.flags.find(([, m]) => m === 'ALL CARS USE START/FINISH STRAIGHT')![0]
  function ui(reset: boolean) {
    if (drawer && drawer !== 'info') panel.update(t, rows)
    const driver = active.driver
    const sc = race.sc.some(([a, b]) => t >= a && t < b)
    const panorama = world.mode === 'map'
    const names = !panorama && t !== total && labels !== 'none'
    const taken: number[][] = []
    for (const [i, r] of rows.entries()) {
      const tag = tags[i]
      if (
        !names ||
        !r.visible ||
        (labels === 'follow' && i !== id) ||
        (i === id && !['tv', 'heli', 'drone', 'long', 'orbit', 'chase'].includes(world.mode))
      ) {
        tag.hidden = true
        continue
      }
      const tagText = i === id ? driver.name.split(' ').slice(1).join(' ').toUpperCase() : r.driver.code
      if (tag.textContent !== tagText) tag.textContent = tagText
      const p = r.pos.clone()
      p.y += 1.44
      const view = p.clone().applyMatrix4(world.camera.matrixWorldInverse)
      p.project(world.camera)
      const x = (p.x + 1) * innerWidth * 0.5,
        y = (1 - p.y) * innerHeight * 0.5
      const hide =
        view.z > -0.35 ||
        p.z > 1 ||
        x < 46 ||
        x > innerWidth - 46 ||
        y < 34 ||
        y > innerHeight - 110 ||
        (view.z < -165 && i !== id) ||
        (innerWidth >= 760 && x < 245 && y < innerHeight - 110)
      tag.hidden =
        hide || (i !== id && taken.some(([a, b]) => Math.abs(a - x) < 66 && Math.abs(b - y) < 24))
      if (tag.hidden) continue
      taken.push([x, y])
      tag.style.transform =
        'translate(' + Math.round(x) + 'px,' + Math.round(y - 13) + 'px) translate(-50%,-100%)'
    }
    updateCard(sorted, active, t, world.mode, t === total)
    if (large) {
      const weather = last(race.weather, t)
      $('area').innerHTML = area(active.s) + '<br>气温 ' + weather?.[1] + '°C　赛道 ' + weather?.[2] + '°C'
      route.draw(rows, active, true)
    }
    const message =
      t === total
        ? '最终成绩 · 背景定格于冠军冲线'
        : performance.now() < noticeUntil
          ? tempText
          : sc
            ? t >= pitDiversion && t < straightOpen
              ? '安全车　·　所有赛车通过维修区'
              : '安全车出动'
            : t >= leader.end
              ? '方格旗　·　RUS  1:38:02.143' + (t >= race.drivers[find(3)].end ? '　 VER  +0.196' : '')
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
    const insetMap = world.mini && world.alternate === 'map'
    $('mapCredit').hidden = !panorama || t === total
    overview.draw(
      t === total ? null : panorama ? world.camera : insetMap ? world.miniCam : null,
      sorted,
      active,
      mapLabels,
      insetMap,
      reset
    )
    updateTransport(t, active, world.mode, world.camera.userData.lens)
    if (currentPlay !== playing) {
      currentPlay = playing
      $('play').innerHTML = playing ? pauseIcon : playIcon
      $('play').setAttribute('aria-label', playing ? '暂停' : '播放')
    }
    $('rate').textContent = rate + '×'
    if (currentSound !== sound.enabled) {
      currentSound = sound.enabled
      $('mute').innerHTML = icon(sound.enabled ? 'Volume2' : 'VolumeX')
      $('mute').setAttribute('aria-pressed', String(!sound.enabled))
    }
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
    radio.update(t, playing, rate, active.driver.n, world.mode)
    const show = !opening && !hidden
    if (show) tower.update(sorted, active, t, rate, jump, mini && t !== total)
    world.mini =
      show &&
      mini &&
      t !== total &&
      !$('pip').hidden &&
      !$('pip').closest('[hidden]') &&
      innerWidth >= 760 &&
      innerHeight >= 560
    world.refreshPip = jump || !playing
    const reset = jump
    jump = false
    if (t === total) {
      // Classification stays at the end of the session. The background is the
      // verified checkered-flag photo finish rather than an empty finish line.
      const finish = traces.map((tr) => tr.sample(leader.end, road))
      world.draw(finish, 0, leader.end, false)
    } else world.draw(rows, id, t, opening)
    if (!opening && !hidden) ui(reset)
    if (playing) sound.play(rows, active, world.camera, t, undefined, world.mode, rate)
    else sound.silence()
    dirty = false
  }
  const actions: Record<string, () => void> = {
    enter: () => enter(),
    last: () => enter(true),
    explore: () => {
      opening = false
      $('welcome').hidden = true
      $('hud').hidden = false
      changeCamera('tv')
      seekTo(0)
      openDrawer('positions')
    },
    play: () => run(!playing),
    back: () => step(-1),
    next: () => step(1),
    mute: () => {
      sound.toggle()
      radio.mix()
      mix.save()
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
    radio: () => radio.playOnScreen(),
    radioList: () => (radio.opened ? closeDrawer() : openDrawer('radio')),
    events: () => (drawer === 'events' ? closeDrawer() : openDrawer('events')),
    stats: () => (drawer && drawer !== 'info' ? closeDrawer() : openDrawer('positions')),
    delta: () => {
      tower.toggleColumn()
      dirty = true
    },
    compact: () => {
      tower.toggleLimit()
      dirty = true
    },
    laphead: () => {
      tower.toggleShort()
      dirty = true
    },
    tagToggle: () => {
      if (world.mode === 'map')
        mapLabels = mapLabels === 'all' ? 'follow' : mapLabels === 'follow' ? 'none' : 'all'
      else labels = labels === 'follow' ? 'all' : labels === 'all' ? 'none' : 'follow'
      showToast('车手标签 · ' + labelText())
    },
    pipToggle: () => {
      if (innerWidth < 760 || innerHeight < 560) {
        showToast('请在较大的窗口中开启车载小窗')
        return
      }
      mini = !mini
      dirty = true
    },
    pip: () => changeCamera(world.alternate, true),
    closePip: () => {
      mini = false
      dirty = true
    },
    home: () => {
      run(false)
      closeMenu()
      closeDrawer()
      if (large) updateMap()
      opening = true
      t = 0
      id = 0
      $('welcome').hidden = false
      $('hud').hidden = true
      dirty = true
    },
  }
  Object.entries(actions).forEach(([key, action]) => {
    const el = $(key)
    if (el)
      el.onclick = (e) => {
        if (key === 'closePip') e.stopPropagation()
        action()
      }
  })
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
    if (
      e.altKey ||
      e.metaKey ||
      e.ctrlKey ||
      e.target instanceof HTMLSelectElement ||
      (e.target instanceof HTMLInputElement && e.target.type === 'text' && e.key !== 'Escape') ||
      (e.target instanceof HTMLElement &&
        e.target.closest('#trHud') &&
        ['Enter', ' '].includes(e.key)) ||
      (e.defaultPrevented && e.target !== document.getElementById('seek'))
    )
      return
    if (
      e.target instanceof HTMLInputElement &&
      e.target.id !== 'seek' &&
      e.target.type === 'range' &&
      e.key.startsWith('Arrow')
    )
      return
    const k = e.key.toLowerCase()
    if (opening) {
      if (e.target instanceof HTMLButtonElement) return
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
    if (
      e.target instanceof HTMLElement &&
      e.target.closest('#menu') &&
      (k.startsWith('arrow') || k === ' ')
    )
      return
    if (e.repeat && ['m', 'o', 'h', 'f', 'r'].includes(k)) return
    if (k === '[' || k === ']') {
      e.preventDefault()
      if (!e.repeat) radio.step(k === '[' ? -1 : 1)
      return
    }
    if (k === 'u' || k === 'l') {
      changeCamera(k === 'u' ? 'drone' : 'long')
      e.preventDefault()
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
    } else if (k === 'c')
      changeCamera(cameraList[(cameraList.indexOf(world.mode) + 1) % cameraList.length])
    else if (['+', '=', '-'].includes(k)) adjust(k === '-' ? -1 : 1)
    else {
      const action: Record<string, string> = {
        ' ': 'play',
        j: 'events',
        r: 'radioList',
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
    dirty = true
  }
  $('welcome').hidden = !opening
  $('hud').hidden = opening
  function loop(now: number) {
    if (playing) {
      const next = Math.min(total, radio.advance(t, Math.max(0, now - lastT) / 1000, rate))
      // During TR buffering the HUD and playhead do not need another draw
      // of the exact same scene. A user action still invalidates that frame.
      if (next !== t) dirty = true
      t = next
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
  const firstPanel = params.get('panel')
  if (firstPanel && (firstPanel === 'radio' || Object.hasOwn(tabs, firstPanel))) openDrawer(firstPanel)
  loading.remove()
  app.classList.add('ready')
  requestAnimationFrame(loop)
}
start().catch((err) => {
  loading.textContent = '无法载入回放。请检查 WebGL 2 与资源文件。 ' + String(err)
  console.error(err)
})
