import { type Driver, type Race, timecode, lap, clamp } from './data'
import type { Sound } from './sound'
import { DEFAULT_VOLUME } from './receiver'
import { RadioGraphic, type VoiceTrack } from './radio-graphic'
import { teamBadge } from './badges'
import { icon } from './icons'
import type { CameraMode } from './scene'
import {
  closestTransmission,
  raceSeconds,
  destination,
  radioTime,
  schedule,
  tune,
  type RadioTiming,
  type RadioChannel,
} from './radio-channel'
import data from './radio-data.json'
import './radio.css'

type Clip = RadioTiming &
  VoiceTrack & {
    file: string
    title: string
    clock: string
    wave: number[]
  }
const clips = data.clips as Clip[]
const stamp = (t: number) => timecode(t).replace(/^00:/, '').replace(/^01:/, '1:')
const settingsKey = 'baku26.tr.v1'
const modes = { auto: '随镜头', off: '关' }
const languages = { zh: '中文', en: 'EN', off: '关' }
const seconds = (s: number) => '0:' + String(Math.max(0, Math.round(s))).padStart(2, '0')
const source = (clip: Clip) => data.source + encodeURIComponent(clip.file)
type Controls = {
  pause: () => void
  open: () => void
  message: (text: string) => void
  unmute: () => void
  watch: (driver: number, at: number, tv: boolean) => void
}

// A seek always takes precedence over the media clock. The short post-race clips
// never lengthen the timing session. Auditions own their own media clock.
export class TeamRadio {
  private mode: keyof typeof modes = 'auto'
  private language: keyof typeof languages = 'zh'
  private byN: Map<number, Driver>
  private channel: RadioChannel = 'tv'
  private camera: CameraMode = 'tv'
  private playlist: Clip[]
  private queued?: { clip: Clip; audio: HTMLAudioElement }
  private graphic: RadioGraphic
  private button = document.getElementById('radio')!
  private located?: Clip
  private blocked = false
  private archive?: HTMLElement
  private filter = 0
  private t = 0
  private pilot = 0
  private playing = false
  private rate = 1
  private forced?: Clip
  private current?: Clip
  private manual = false
  private position = 0
  private audio?: HTMLAudioElement
  private requested = false
  private linked = false
  private waitSeconds = 0
  private audible = false
  private failed = false
  private ended = false
  private cardClip?: Clip
  private expanded = false
  private lastPaint = ''
  private lastMarks = ''

  constructor(
    private race: Race,
    private sound: Sound,
    private control: Controls
  ) {
    this.byN = new Map(race.drivers.map((d) => [d.n, d]))
    this.playlist = schedule(clips, this.channel, race.duration)
    try {
      const saved = JSON.parse(localStorage.getItem(settingsKey) || '{}')
      // V8 stored all/follow without camera context. Only keep an explicit opt-out.
      if (saved.mode === 'off') this.mode = 'off'
      if (Object.hasOwn(languages, saved.language)) this.language = saved.language
    } catch {
      /* Preferences are optional. */
    }
    this.graphic = new RadioGraphic(this.button, () => {
      if (this.silent && this.current) {
        this.control.unmute()
        this.watch(this.current)
      } else if (this.audible && !this.failed) this.control.pause()
      else this.playOnScreen()
    })
  }

  get opened() {
    return !!this.archive
  }
  private driver(c: Clip) {
    return this.byN.get(c.n)!
  }
  private phase(c: Clip) {
    return c.at < 0 ? '赛前' : c.at >= this.race.duration ? '赛后' : '正赛'
  }
  private get channelName() {
    return this.channel === 'tv' ? '转播精选' : this.byN.get(this.channel)!.code + ' 车手频道'
  }
  private start(c: Clip) {
    return radioTime(c, this.channel)
  }
  private jump(c: Clip) {
    return destination(c, this.channel, this.driver(c).end)
  }

  private clearQueue() {
    const next = this.queued
    if (!next) return
    this.queued = undefined
    next.audio.removeAttribute('src')
    next.audio.load()
  }

  // Only warm the next item on the active channel. Do not fetch a complete
  // playlist on page open, while scrubbing, or while audio is muted.
  private warm() {
    const next =
      this.playing && !this.manual && !this.fast && !this.silent && this.mode === 'auto'
        ? this.playlist.find((c) => this.start(c) > this.t && this.start(c) - this.t <= 8 * this.rate)
        : undefined
    if (this.queued?.clip === next) return
    this.clearQueue()
    if (!next) return
    const audio = new Audio()
    this.queued = { clip: next, audio }
    audio.preload = 'auto'
    audio.src = source(next)
  }
  private get silent() {
    return !this.sound.enabled || this.sound.volume <= 0 || this.sound.radio <= 0
  }
  private get fast() {
    return !this.manual && (this.rate > 2 || this.rate < 0.5)
  }

  private setAudible(on: boolean) {
    this.audible = on
    this.sound.duck(on && !this.silent)
  }

  private halt() {
    this.requested = false
    this.audio?.pause()
    this.setAudible(false)
  }

  private release() {
    this.graphic.clear()
    this.halt()
    const a = this.audio
    this.audio = undefined
    if (a) {
      a.removeAttribute('src')
      a.load()
    }
    this.current = undefined
    this.linked = false
    this.waitSeconds = 0
    this.position = 0
    this.manual = this.ended = this.failed = this.blocked = false
    this.lastPaint = ''
  }

  reset() {
    this.clearQueue()
    this.release()
    this.forced = undefined
  }

  pause() {
    this.playing = false
    this.clearQueue()
    this.halt()
    this.paint()
  }

  resume(t: number, rate: number, pilot: number, camera: CameraMode) {
    if (this.manual || this.failed) this.release()
    this.update(t, true, rate, pilot, camera)
    this.linked = !!this.current
    this.waitSeconds = 0
  }

  // An explicit radio jump or a resume within a clip is a request to hear
  // the clip in full. Do not discard its opening while a cold media request
  // or GPU stalls. Ordinary automatic playback stays on the race clock.
  advance(t: number, elapsed: number, rate: number) {
    const next = t + elapsed * rate
    if (!this.playing || this.manual || this.silent || rate !== this.rate || this.fast) return next
    const c = this.current
    if (!c) {
      // Preserve normal playback speed, except when a single long frame
      // would step over a scheduled transmission. A seek resets the player.
      if (elapsed > 0.5 && this.mode === 'auto') {
        const hit = this.playlist.find((clip) => this.start(clip) > t && this.start(clip) <= next)
        if (hit) return this.start(hit)
      }
      return next
    }
    if (this.failed || !this.audio) return next
    if (elapsed > 0.5) this.linked = true
    if (!this.linked) return next
    const at = this.start(c)
    if (this.ended) return Math.max(t, at + c.length + 0.001)
    if (!this.requested) return next
    const media = this.audio
    const position = at + media.currentTime
    if (this.audible && !media.seeking && media.readyState >= 2 && position > t) {
      this.waitSeconds = 0
      return Math.min(position, at + c.length)
    }
    // Count time when the browser can respond. A single dropped frame is
    // never sufficient to time out the network. Failed media leaves captions.
    this.waitSeconds += Math.min(0.25, elapsed)
    if (this.waitSeconds < 6) return t
    this.failed = true
    this.halt()
    this.paint()
    return next
  }

  mix() {
    this.volume()
    if (!this.manual) this.sync()
    this.warm()
    this.paint()
  }

  // The HTML media clock runs even if a WebGL draw blocks the UI thread.
  // Never gate the recording on rendered frames or on the presence of a caption.
  // The default master level reaches unity, the cross-origin element's ceiling.
  private volume() {
    const a = this.audio
    if (!a) return
    const level = Math.min(1, this.sound.volume / DEFAULT_VOLUME) * this.sound.radio
    if (a.muted !== this.silent) a.muted = this.silent
    if (a.volume !== level) a.volume = level
    this.sound.duck(this.audible && !this.silent)
  }

  private startAudio() {
    if (this.requested || this.ended || this.failed || !this.current) return
    // The official host supports media playback but not cross-origin Web Audio.
    // A standalone media element can play the stream without a proxy or PCM access.
    const warm =
      this.queued?.clip === this.current && !this.queued.audio.error ? this.queued.audio : undefined
    if (warm) this.queued = undefined
    const a = this.audio ?? warm ?? new Audio()
    const same = () => a === this.audio
    const fail = (reason?: unknown) => {
      if (!same() || !this.requested) return
      this.blocked = reason instanceof DOMException && reason.name === 'NotAllowedError'
      this.failed = true
      this.halt()
      this.paint()
    }
    if (!this.audio) {
      this.audio = a
      if (!warm) a.preload = 'none'
      a.preservesPitch = true
      a.onloadedmetadata = () => {
        if (same() && this.position > 0.04) a.currentTime = this.position
      }
      a.onplaying = () => {
        if (!same() || !this.requested) return
        this.setAudible(true)
        this.paint()
      }
      a.onwaiting = () => {
        if (same()) {
          this.setAudible(false)
          this.paint()
        }
      }
      a.ontimeupdate = () => {
        if (!same() || !this.requested) return
        if (this.manual || (this.linked && this.audible && this.playing)) this.position = a.currentTime
        this.paint()
      }
      a.onended = () => {
        if (!same()) return
        this.ended = true
        if (this.manual) this.position = this.current!.length
        this.halt()
        this.paint()
      }
      a.onerror = fail
      if (!warm) a.src = source(this.current)
    }
    this.volume()
    a.playbackRate = this.manual ? 1 : this.rate
    if (a.readyState >= 1 && Math.abs(a.currentTime - this.position) > 0.08) a.currentTime = this.position
    this.requested = true
    void a.play().catch((e) => {
      if (e.name !== 'AbortError') fail(e)
    })
  }

  update(t: number, playing: boolean, rate: number, pilot: number, camera: CameraMode) {
    const channel = tune(camera, pilot)
    const switched = channel !== this.channel
    const newView = camera !== this.camera || pilot !== this.pilot
    this.t = t
    this.rate = rate
    this.pilot = pilot
    this.camera = camera
    this.playing = playing
    if (switched || (newView && this.manual)) this.reset()
    if (switched) {
      this.channel = channel
      this.playlist = schedule(clips, channel, this.race.duration)
      this.lastPaint = ''
    }
    if (!this.manual) this.sync()
    this.warm()
    if (switched && this.archive) this.list()
    else if (this.current || this.archive) this.paint()
    const marks = this.mode + ':' + channel
    if (marks !== this.lastMarks) {
      this.lastMarks = marks
      this.button.title = '在比赛画面播放 TR · ' + this.channelName + ' · R 打开通话记录'
      this.button.dataset.channel = String(channel)
      document.getElementById('trMarks')!.innerHTML =
        this.mode === 'off'
          ? ''
          : this.playlist
              .map(
                (c) =>
                  `<i style="left:${(100 * this.start(c)) / this.race.duration}%;background:${this.driver(c).color}"></i>`
              )
              .join('')
    }
  }

  // Navigation uses the same playlist and time origin as automatic playback.
  // A TV jump keeps the director's current focus while another car speaks.
  private nextClip() {
    return this.playlist.find((c) => this.start(c) > this.t)
  }

  markAt(t: number, tolerance: number) {
    if (this.mode === 'off') return
    let mark: Clip | undefined
    for (const c of this.playlist) {
      const gap = Math.abs(t - this.start(c))
      if (gap <= tolerance) {
        tolerance = gap
        mark = c
      }
    }
    if (!mark) return
    const c = mark
    return {
      at: this.start(c),
      label: '▶ TR · ' + this.driver(c).code + ' · ' + c.title,
      play: () => this.watch(c),
    }
  }

  step(dir: -1 | 1) {
    const previous = this.playlist.findLast((c) => this.start(c) < this.t && c !== this.current)
    const c = dir < 0 ? previous : this.nextClip()
    if (c) this.watch(c)
    else
      this.control.message(
        !this.playlist.length
          ? '当前车手没有公开的正赛通话'
          : dir < 0
            ? '已是第一段通话'
            : '已是最后一段通话'
      )
  }

  playOnScreen() {
    const live = this.manual ? undefined : this.current
    const c = live ?? this.nextClip() ?? this.playlist.at(-1)
    if (!c) {
      this.control.open()
      return
    }
    const restart = !live || this.failed || this.silent || this.ended || this.fast
    this.watch(c, restart ? undefined : this.t)
    // The new graphic has no focus target until the first words are heard.
    if (document.activeElement === this.button) this.button.blur()
  }

  private locate() {
    const el = this.archive
    if (!el) return
    const input = el.querySelector<HTMLInputElement>('#trTime')!
    const go = el.querySelector<HTMLButtonElement>('#trFind')!
    const typed = input.value.trim()
    const t = typed ? raceSeconds(typed, this.race.duration) : this.t
    const target =
      t === undefined
        ? undefined
        : typed
          ? closestTransmission(this.playlist, this.channel, t)
          : (!this.manual && this.current) || this.nextClip() || this.playlist.at(-1)
    this.located = target
    input.setAttribute('aria-invalid', String(t === undefined))
    go.disabled = !target
    if (!target) {
      go.textContent = this.playlist.length ? '请输入有效时间' : '暂无通话'
      go.removeAttribute('title')
      return
    }
    const at = this.start(target)
    go.title = this.driver(target).code + ' · ' + timecode(at, true) + ' · ' + target.title
    go.innerHTML = icon('Play', 12) + (typed ? '最近 ' : '播放 ') + stamp(at)
    go.onclick = () => this.watch(target)
  }

  private sync() {
    const clip = this.playlist.find((c) => {
      const offset = this.t - this.start(c)
      return offset >= 0 && offset < c.length && (this.mode === 'auto' || c === this.forced)
    })
    if (this.forced !== clip) this.forced = undefined
    if (this.current !== clip) {
      this.release()
      this.current = clip
    }
    if (!clip) return
    this.position = this.t - this.start(clip)
    if (!this.playing || this.fast || this.silent) {
      if (this.requested) this.halt()
      return
    }
    this.startAudio()
    const a = this.audio
    if (a && this.requested) {
      if (a.playbackRate !== this.rate) a.playbackRate = this.rate
      if (
        !this.linked &&
        a.readyState >= 1 &&
        !a.seeking &&
        Math.abs(a.currentTime - this.position) > 0.42
      ) {
        a.currentTime = this.position
      }
    }
  }

  private audition(c: Clip, seek?: number) {
    if (c === this.current && this.manual && !this.failed && !this.ended) {
      if (seek !== undefined) {
        this.position = seek
        if (this.audio) this.audio.currentTime = seek
      } else if (this.requested) this.halt()
      else this.startAudio()
    } else {
      this.control.pause()
      this.reset()
      this.current = c
      this.position = seek ?? 0
      this.manual = true
      this.startAudio()
    }
    this.paint()
  }

  private watch(c: Clip, resumeAt?: number) {
    if (this.phase(c) !== '正赛') return
    // A late message can be released long after the driver has stopped.
    const { tv, at } = this.jump(c)
    const focus = tv && this.driver(c).end > at ? this.byN.get(this.pilot) : this.driver(c)
    const n =
      focus && (resumeAt ?? at) < focus.end ? focus.n : this.race.drivers.find((d) => d.rank === 1)!.n
    this.control.watch(n, resumeAt ?? at, tv)
    this.forced = c
    this.sync()
    this.linked = this.current === c
    this.waitSeconds = 0
    this.paint()
  }

  attach(el: HTMLElement) {
    this.archive = el

    this.filter = 0
    const group = (id: string, label: string, opts: Record<string, string>) =>
      `<div role="group" aria-label="${label}"><span>${label}</span>${Object.entries(opts)
        .map(([key, text]) => `<button data-${id}="${key}">${text}</button>`)
        .join('')}</div>`
    const options = this.race.drivers
      .map((d) => {
        const count = clips.filter((c) => c.n === d.n).length
        return count ? `<option value="${d.n}">${d.code} · ${d.name} (${count})</option>` : ''
      })
      .join('')
    el.innerHTML = `<div class="tr-settings">${group('mode', '自动播放', modes)}${group('lang', '字幕', languages)}</div>
      <div class="tr-source"></div>
      <div class="tr-seek">
        <div><button data-back title="上一段 TR  [">${icon('SkipBack', 13)} 上一段</button>
        <button data-forward title="下一段 TR  ]">下一段 ${icon('SkipForward', 13)}</button></div>
        <div><label for="trTime">比赛时间</label>
        <input id="trTime" type="text" aria-label="按比赛时间定位当前频道的 TR" placeholder="分:秒" maxlength="12" autocomplete="off" spellcheck="false">
        <button id="trFind"></button></div>
      </div><div class="tr-player"></div>
      <div class="tr-bar"><strong>通话记录 <span id="trTotal"></span></strong>
        <select id="trPilot" aria-label="按车手筛选通话"><option value="0">全部车手</option>${options}</select>
      </div><div class="tr-list"></div>
      <p class="tr-credit">转播精选根据同期文字直播与 OpenF1 发布时刻重建，实际播出时间可能有差异。其他机位按录音文件时间播放跟拍车手的公开片段。原声由 F1 在线提供，字幕为听译。</p>`
    el.onclick = (e) => {
      const b = (e.target as Element).closest('button')
      if (!b) return
      const d = b.dataset
      if (d.mode || d.lang) {
        if (d.mode) {
          this.mode = d.mode as keyof typeof modes
          this.forced = undefined
        }
        if (d.lang) this.language = d.lang as keyof typeof languages
        try {
          localStorage.setItem(settingsKey, JSON.stringify({ mode: this.mode, language: this.language }))
        } catch {}
        this.prefs()
        this.update(this.t, this.playing, this.rate, this.pilot, this.camera)
      } else if (d.back !== undefined) this.step(-1)
      else if (d.forward !== undefined) this.step(1)
      else if (d.transcript !== undefined) {
        this.expanded = !this.expanded
        this.lastPaint = ''
        this.paint()
      } else if (d.cue !== undefined && this.cardClip) {
        this.audition(this.cardClip, Number(d.cue))
        if (!this.requested && !this.failed) this.startAudio()
      } else if (d.listen !== undefined) this.audition(clips[Number(d.listen)])
      else if (d.watch !== undefined) this.watch(clips[Number(d.watch)])
      else if (d.main !== undefined) this.watch(clips[Number(d.main)])
    }
    const input = el.querySelector<HTMLInputElement>('#trTime')!
    input.oninput = () => this.locate()
    input.onkeydown = (e) => {
      if (e.key === 'Enter') {
        e.preventDefault()
        el.querySelector<HTMLButtonElement>('#trFind')!.click()
      }
    }
    el.querySelector<HTMLSelectElement>('#trPilot')!.onchange = (e) => {
      this.filter = Number((e.target as HTMLSelectElement).value)
      if (this.manual && this.filter && this.current?.n !== this.filter) {
        this.release()
        this.sync()
      }
      this.list()
    }
    this.prefs()
    this.list()
  }

  detach() {
    if (!this.archive) return
    this.archive = undefined
    this.expanded = false
    this.cardClip = undefined
    this.located = undefined
    if (this.manual) {
      this.release()
      this.sync()
      this.paint()
    }
  }

  private prefs() {
    this.archive!.querySelectorAll<HTMLElement>('[data-mode],[data-lang]').forEach((b) => {
      b.setAttribute(
        'aria-pressed',
        String(b.dataset.mode === this.mode || b.dataset.lang === this.language)
      )
    })
  }

  private list() {
    const el = this.archive!
    const note = el.querySelector<HTMLElement>('.tr-source')!
    note.innerHTML = `<strong>${icon('Radio', 15)} ${this.channelName}</strong><span>${this.playlist.length} 段 · ${this.channel === 'tv' ? '按直播记录重建' : '按录音时间'}</span>`
    el.querySelector<HTMLElement>('.tr-seek')!.hidden = this.playlist.length === 0
    this.locate()
    const subset = clips.filter((c) => !this.filter || this.filter === c.n)
    el.querySelector('#trTotal')!.textContent = String(subset.length)
    let phase = ''
    el.querySelector('.tr-list')!.innerHTML = subset
      .map((c) => {
        const d = this.driver(c),
          id = clips.indexOf(c),
          group = this.phase(c)
        const divider =
          group === phase
            ? ''
            : `<div class="tr-section">${group} <small>${subset.filter((k) => this.phase(k) === group).length}</small></div>`
        phase = group
        const race = group === '正赛'
        const slot = this.jump(c)
        const jump = race
          ? `<button data-listen="${id}" title="单独收听 · 暂停比赛">${icon('Headphones', 14)} 单听</button>`
          : `<span class="tr-local">当地时间</span>`
        return `${divider}<div class="tr-item" style="--ink:${d.color}" data-clip="${id}">
        <button class="tr-row" ${race ? 'data-watch' : 'data-listen'}="${id}" title="${race ? '在比赛画面播放 · ' + (slot.tv ? '转播' : '跟拍') + ' ' + timecode(slot.at, true) : '单独收听'} · ${d.name} · 巴库 ${c.clock}">
        <span class="tr-icon">${icon('Play', 13)}</span><time>${race ? timecode(slot.at) : c.clock}</time>
        <b>${d.code}</b><span class="tr-topic">${c.title}</span><small>${seconds(c.length)}</small></button>${jump}</div>`
      })
      .join('')
    this.lastPaint = ''
    this.cardClip = undefined
    this.paint()
  }

  private card(c: Clip) {
    const d = this.driver(c),
      id = clips.indexOf(c),
      race = this.phase(c) === '正赛'
    const slot = this.jump(c)
    const where = !race ? this.phase(c) : slot.stopped ? '退赛后' : 'LAP ' + lap(d, slot.at)
    const mask = 'trWaveDeck'
    const bars = c.wave
      .map((v, i) => `<rect x="${i * 4}" y="${50 - v / 2}" width="2.5" height="${v}"/>`)
      .join('')
    const wave = `<div class="tr-wave"><svg viewBox="0 0 256 100" preserveAspectRatio="none" aria-hidden="true">
      <defs><clipPath id="${mask}">${bars}</clipPath></defs><g clip-path="url(#${mask})"><rect width="256" height="100" fill="#ffffff40"/><rect class="tr-fill" width="256" height="100" fill="currentColor"/></g></svg>
      <input aria-label="拖动收听原声" type="range" min="0" max="${c.length}" step="0.01" value="0"></div>`
    const driver = `<div class="tr-driver">${teamBadge(d.team)}<strong>${d.name.slice(d.name.indexOf(' ') + 1)}</strong><span>${d.n}</span> <i>${where}</i></div>`
    const status = `<div class="tr-meta">${icon('Radio', 16)} TEAM RADIO <span class="tr-state"></span></div>`
    const caption = `<div class="tr-caption" aria-live="polite"><b></b><span></span></div>`
    const player = this.archive!.querySelector<HTMLElement>('.tr-player')!
    player.classList.remove('tr-empty')
    player.style.setProperty('--ink', d.color)
    player.innerHTML = `${status}${driver}<div class="tr-wave-row"><button data-primary><span class="tr-icon"></span></button>
      ${wave}<time></time></div>${caption}
      <div class="tr-foot"><span>巴库 ${c.clock}</span>
      ${race ? `<button data-main="${id}" title="${timecode(slot.at, true)} · ${slot.tv ? '转播' : '跟拍'}">${icon('Video', 14)} ${stamp(slot.at)} · 画面播放</button><button data-listen="${id}" title="暂停比赛，单独收听">单听</button>` : ''}
      <button data-transcript aria-controls="trLines">听译稿 ${icon('ChevronDown', 13)}</button>
      <a href="${source(c)}" target="_blank" rel="noopener noreferrer">F1 原声 ↗</a>
      ${c.coverage ? `<a class="tr-proof" href="${c.coverage}" target="_blank" rel="noopener noreferrer">直播记录 ↗</a>` : ''}</div>
      <div id="trLines" hidden></div>`
    player.querySelector<HTMLButtonElement>('[data-primary]')!.onclick = () => {
      if (!race || this.manual) this.audition(c)
      else this.watch(c)
    }
    const slider = player.querySelector<HTMLInputElement>('input')!
    slider.oninput = () => this.audition(c, slider.valueAsNumber)
  }

  private onAir(clip: Clip | undefined, pos: number) {
    const captionsOnly = this.silent || this.failed || this.fast
    if (
      !clip ||
      !this.playing ||
      this.ended ||
      (captionsOnly ? this.language === 'off' : !this.audible || this.audio?.seeking) ||
      !clip.speech.some(([start, end]) => start <= pos && pos < end)
    )
      return this.graphic.clear()
    const cue = clip.cues.findLast(([start]) => start <= pos)
    if (!cue) return this.graphic.clear()
    const action = this.blocked
      ? '点击播放原声'
      : this.failed
        ? '原声未能加载 · 点击重试'
        : this.silent
          ? '已静音 · 开启声音并重播'
          : this.fast
            ? '此倍速仅字幕 · 点此 1× 播放'
            : '暂停比赛'
    this.graphic.paint(clip, this.driver(clip), pos, cue, this.language, !captionsOnly, action)
  }

  private paint() {
    const live = this.manual ? undefined : this.current
    const offset = this.audible && this.audio ? this.audio.currentTime : this.position
    this.onAir(live, offset)
    if (!this.archive) return
    if (
      this.archive &&
      !this.archive.querySelector<HTMLInputElement>('#trTime')!.value &&
      this.located !== (live || this.nextClip() || this.playlist.at(-1))
    )
      this.locate()
    let selected = this.current
    if (this.archive && !selected) {
      const pool = this.filter ? clips.filter((c) => c.n === this.filter) : this.playlist
      selected = pool.find((c) => this.jump(c).at >= this.t) ?? pool.at(-1)
    }
    if (!selected) {
      const player = this.archive?.querySelector<HTMLElement>('.tr-player')
      if (player && !player.classList.contains('tr-empty')) {
        player.classList.add('tr-empty')
        player.style.setProperty('--ink', this.byN.get(this.pilot)?.color ?? '#fff')
        player.textContent = '这位车手没有公开的正赛录音。可在下方单听其他车手，或切换至转播。'
        this.cardClip = undefined
      }
      return
    }
    const c = selected
    if (this.archive && this.cardClip !== c) {
      this.cardClip = c
      this.card(c)
      this.locate()
    }
    const pos = this.current ? offset : 0
    const cue = c.cues.findLast((q) => q[0] <= pos)
    const speaker =
      !cue || cue[1] === 'R'
        ? ''
        : cue[1] === 'D'
          ? this.driver(c).code
          : this.language === 'en'
            ? 'PIT'
            : '工程师'
    const words =
      this.language === 'off'
        ? ''
        : cue
          ? cue[this.language === 'en' ? 3 : 2]
          : this.language === 'en'
            ? '…'
            : c.title
    const status = !this.current
      ? !this.filter && this.mode === 'auto' && this.playlist.includes(c) && this.start(c) >= this.t
        ? '下一段'
        : '可单听'
      : this.blocked
        ? '点击播放原声'
        : this.failed
          ? '原声未能加载 · 点击重试'
          : this.fast
            ? '此倍速仅字幕'
            : this.silent
              ? '已静音'
              : this.ended
                ? '已播完'
                : this.audible
                  ? this.manual
                    ? '单独收听'
                    : '同步播放'
                  : this.requested
                    ? '连接原声中'
                    : '已暂停'
    const progress = String(clamp(pos / c.length, 0, 1))
    const signature = [c.file, status, words, speaker, this.manual, this.requested, this.language].join(
      '|'
    )
    const change = signature !== this.lastPaint
    this.lastPaint = signature
    const pause = this.manual && this.requested
    const deck = this.archive.querySelector<HTMLElement>('.tr-player')!
    deck.querySelector<SVGRectElement>('.tr-fill')!.style.transform = 'scaleX(' + progress + ')'
    if (change) {
      deck.querySelector('.tr-state')!.textContent = status
      deck.querySelector('.tr-caption b')!.textContent = speaker
      deck.querySelector('.tr-caption span')!.textContent = words
      deck.querySelector<HTMLElement>('.tr-caption')!.hidden = this.language === 'off'
    }
    const elapsed = seconds(pos) + ' / ' + seconds(c.length)
    const time = deck.querySelector('time')!
    if (time.textContent !== elapsed) time.textContent = elapsed
    deck.querySelector('input')!.value = String(pos)
    if (!change) return
    const primary = deck.querySelector<HTMLButtonElement>('[data-primary]')!
    const linked = !this.manual && this.phase(c) === '正赛'
    primary.setAttribute(
      'aria-label',
      (primary.title = linked ? '在比赛画面播放' : pause ? '暂停单听' : '单独收听')
    )
    deck.querySelector('.tr-icon')!.innerHTML = icon(pause ? 'Pause' : 'Play', 15)
    const lines = deck.querySelector<HTMLElement>('#trLines')!
    lines.hidden = !this.expanded
    deck.querySelector('[data-transcript]')!.setAttribute('aria-expanded', String(this.expanded))
    if (this.expanded) {
      const label = c.file + this.language
      if (lines.dataset.text !== label) {
        lines.dataset.text = label
        lines.innerHTML = c.cues
          .map(([at, role, zh, en]) => {
            const label =
              role === 'D'
                ? this.driver(c).code
                : role === 'R'
                  ? 'TR'
                  : this.language === 'en'
                    ? 'PIT'
                    : '工程师'
            return `<button data-cue="${at}" title="从这里收听"><span>${seconds(at)}</span><b>${label}</b><span>${this.language === 'en' ? en : zh}</span></button>`
          })
          .join('')
      }
      lines
        .querySelectorAll('button')
        .forEach((line) => line.classList.toggle('speaking', Number(line.dataset.cue) === cue?.[0]))
    }
    const idx = String(clips.indexOf(c))
    this.archive!.querySelectorAll<HTMLElement>('.tr-item').forEach((row) => {
      const match = row.dataset.clip === idx
      if (match || row.classList.contains('tr-selected')) {
        row.classList.toggle('tr-selected', match)
        row.querySelector('.tr-icon')!.innerHTML = icon(match && pause ? 'Pause' : 'Play', 13)
      }
    })
  }
}
