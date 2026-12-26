import { flushSync } from 'react-dom'
import { createRoot } from 'react-dom/client'
import {
  GlassButtonGroup,
  GlassButtonGroupItem,
  GlassButtonGroupSeparator,
} from './components/liquid-glass/glass-button-group'
import { icon, type Glyph } from './icons'
import './transport-controls.css'

// Use the same SVGs as the replay. The player supplies the changing play, sound,
// rate and camera content directly through its existing DOM handles.
function Mark({ name }: { name: Glyph }) {
  return (
    <span
      className="replay-mark"
      aria-hidden="true"
      dangerouslySetInnerHTML={{ __html: icon(name, 19) }}
    />
  )
}

const lens = { size: 'lg', material: 'clear', surface: 'liquid', tint: 0.04 } as const

function Playback() {
  return (
    <GlassButtonGroup {...lens} aria-label="播放控制" className="replay-playback">
      <GlassButtonGroupItem id="back" aria-label="上一关键时刻" title="上一关键时刻 ,">
        <Mark name="SkipBack" />
      </GlassButtonGroupItem>
      <GlassButtonGroupItem id="play" aria-label="播放" title="播放或暂停 Space" />
      <GlassButtonGroupItem id="next" aria-label="下一关键时刻" title="下一关键时刻 .">
        <Mark name="SkipForward" />
      </GlassButtonGroupItem>
      <GlassButtonGroupSeparator />
      <GlassButtonGroupItem
        id="rate"
        title="播放速度"
        aria-controls="menu"
        aria-expanded="false"
        aria-label="播放速度"
      />
    </GlassButtonGroup>
  )
}

function ViewControls() {
  return (
    <GlassButtonGroup aria-label="转播功能" className="replay-tools">
      <GlassButtonGroup {...lens} aria-label="声音">
        <GlassButtonGroupItem id="mute" aria-label="切换声音" title="切换声音 M" />
      </GlassButtonGroup>
      <GlassButtonGroup {...lens} aria-label="观看方式">
        <GlassButtonGroupItem id="camera" aria-label="切换机位" aria-controls="menu" aria-expanded="false">
          <span id="cameraIcon" aria-hidden="true" />
          <span id="cameraName" />
          <Mark name="ChevronUp" />
        </GlassButtonGroupItem>
        <GlassButtonGroupItem
          id="radio"
          aria-label="在比赛画面播放车队无线电 TR"
          title="在比赛画面播放 TR · R 打开记录"
          aria-controls="trHud"
        >
          <Mark name="Radio" />
        </GlassButtonGroupItem>
        <GlassButtonGroupSeparator />
        <GlassButtonGroupItem
          id="stats"
          aria-controls="drawer"
          aria-expanded="false"
          title="比赛数据 D"
          className="word-action"
          reveal="比赛数据"
        >
          <Mark name="ChartNoAxesColumn" />
        </GlassButtonGroupItem>
      </GlassButtonGroup>
      <GlassButtonGroup {...lens} aria-label="界面与设置">
        <GlassButtonGroupItem
          id="settings"
          aria-controls="menu"
          aria-expanded="false"
          className="word-action"
          reveal="设置"
        >
          <Mark name="Settings2" />
        </GlassButtonGroupItem>
        <GlassButtonGroupItem id="info" aria-controls="drawer" className="word-action" reveal="帮助">
          <Mark name="CircleHelp" />
        </GlassButtonGroupItem>
        <GlassButtonGroupItem id="hide" className="word-action" reveal="隐藏">
          <Mark name="EyeOff" />
        </GlassButtonGroupItem>
      </GlassButtonGroup>
    </GlassButtonGroup>
  )
}

// Mount once after the HUD markup, before the timeline and button bindings.
// Keep the original slider and clock nodes, including all race event markers.
export function mountTransportControls(transport: HTMLElement) {
  const clock = transport.querySelector<HTMLElement>('#clock')!
  const scrub = transport.querySelector<HTMLElement>('#scrub')!
  const playback = document.createElement('div')
  const timeline = document.createElement('div')
  const tools = document.createElement('div')
  playback.className = 'replay-controls'
  tools.className = 'replay-controls'
  timeline.className = 'replay-timeline'
  timeline.append(clock, scrub)
  transport.replaceChildren(playback, timeline, tools)
  transport.classList.add('with-glass')
  const left = createRoot(playback)
  const right = createRoot(tools)
  flushSync(() => {
    left.render(<Playback />)
    right.render(<ViewControls />)
  })
  // Arrow keys move within the focused toolbar. Keep the global seek and play
  // shortcuts active everywhere else, including the independent time slider.
  function toolbarKey(event: KeyboardEvent) {
    if (
      event.target instanceof Element &&
      event.target.closest('[role="toolbar"]') &&
      ['ArrowLeft', 'ArrowRight', 'ArrowUp', 'ArrowDown', 'Home', 'End', ' ', 'Enter'].includes(event.key)
    ) {
      event.stopPropagation()
    }
  }
  transport.addEventListener('keydown', toolbarKey)
  return () => {
    transport.removeEventListener('keydown', toolbarKey)
    left.unmount()
    right.unmount()
  }
}
