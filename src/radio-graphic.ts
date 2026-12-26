import type { Driver } from './data'
import { teamBadge } from './badges'

export type Cue = [number, 'D' | 'P' | 'R', string, string]
export type VoiceTrack = {
  cues: Cue[]
  speech: [number, number][]
  pulse: string
}

// A separate graphic, never a second player. Use the decoded media clock for
// the bars. A seek or a late frame goes straight to the right 40 ms sample.
export class RadioGraphic {
  private panel = document.getElementById('trHud')!
  private track?: VoiceTrack
  private wave?: SVGPathElement
  private step = -1
  private line = ''

  constructor(
    private control: HTMLElement,
    onClick: () => void
  ) {
    this.panel.onclick = onClick
  }

  clear() {
    if (!this.track) return
    this.panel.hidden = true
    this.control.classList.remove('tr-onair')
    this.panel.replaceChildren()
    this.track = this.wave = undefined
    this.step = -1
    this.line = ''
  }

  private open(track: VoiceTrack, d: Driver) {
    this.track = track
    const surname = d.name.slice(d.name.indexOf(' ') + 1).toUpperCase()
    this.panel.style.setProperty('--ink', d.color)
    this.panel.innerHTML = `<button type="button">
      <span class="tr-tab" aria-hidden="true">Lenovo</span>
      <span class="tr-id">
        <strong>${surname}</strong>
        <span class="tr-brand">${teamBadge(d.team, 2)}<span>RADIO</span></span>
        <svg class="tr-meter" viewBox="0 0 172 25" preserveAspectRatio="none" aria-hidden="true"><path/></svg>
      </span>
      <span class="tr-quote" aria-live="polite" aria-atomic="true"></span>
    </button>`
    this.wave = this.panel.querySelector('.tr-meter path')!
    this.panel.hidden = false
    this.control.classList.add('tr-onair')
  }

  paint(
    track: VoiceTrack,
    d: Driver,
    pos: number,
    cue: Cue,
    language: 'zh' | 'en' | 'off',
    playing: boolean,
    action: string
  ) {
    if (track !== this.track) {
      this.clear()
      this.open(track, d)
    }
    const button = this.panel.querySelector('button')!
    const key = [cue[0], language, playing, action].join('/')
    if (this.line !== key) {
      this.line = key
      const text = language === 'off' ? '' : cue[language === 'en' ? 3 : 2]
      const speaker = cue[1] === 'D' ? d.code : cue[1] === 'P' ? '工程师' : '车队'
      const quote = button.querySelector<HTMLElement>('.tr-quote')!
      quote.lang = language === 'en' ? 'en' : 'zh-CN'
      quote.hidden = !text
      quote.textContent = text ? '“' + text + '”' : ''
      button.dataset.speaker = speaker
      button.dataset.role = cue[1]
      button.dataset.playing = String(playing)
      button.title = action + ' · R 打开通话记录'
      button.setAttribute('aria-label', [d.name, speaker, text, action].join(' · '))
    }
    const sample = Math.floor(pos * 25)
    if (sample === this.step) return
    this.step = sample
    const { pulse } = track
    let path = ''
    for (let i = 0; i < 43; i++) {
      const p = sample - 42 + i
      const level = p >= 0 && p < pulse.length ? pulse.charCodeAt(p) - 48 : 0
      path += 'M' + (i * 4 + 2) + ' 25v-' + (2 + Math.round(level / 3))
    }
    this.wave!.setAttribute('d', path)
  }
}
