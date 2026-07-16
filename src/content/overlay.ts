import { LANGUAGES } from '../shared/types'
import type { DictationState, Language } from '../shared/types'
import { mountFluidWave, type FluidWaveHandle } from './fluid-wave'

const HOST_ID = 'whispyflow-overlay-host'
const FAB_ID = 'whispyflow-fab'

const STATE_LABELS: Record<DictationState, string> = {
  idle: 'Done',
  loading: 'Starting…',
  recording: 'Listening',
  transcribing: 'Transcribing…',
  speaking: 'Speaking…',
}

const MIC_SVG = `<svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M12 2a3 3 0 0 0-3 3v7a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z"/><path d="M19 10v2a7 7 0 0 1-14 0v-2"/><line x1="12" x2="12" y1="19" y2="22"/></svg>`

export interface WidgetCallbacks {
  onMic: () => void
  onSelectLanguage: (language: Language) => void
  onHide: () => void
}

let widgetShadow: ShadowRoot | null = null
let waveHandle: FluidWaveHandle | null = null
let envelopeRaf = 0
let envelopeToken = 0

export function createWidget(language: Language, callbacks: WidgetCallbacks): HTMLElement {
  const host = document.createElement('div')
  host.id = FAB_ID
  host.style.cssText = [
    'position:fixed',
    'bottom:18px',
    'right:18px',
    'z-index:2147483646',
  ].join(';')

  const shadow = host.attachShadow({ mode: 'open' })
  widgetShadow = shadow

  shadow.innerHTML = `
    <style>
      * { box-sizing: border-box; margin: 0; padding: 0; }
      .wrap {
        position: relative;
        display: flex;
        align-items: center;
        gap: 2px;
        padding: 3px;
        background: #F2F0EC;
        border: 1px solid #E0DDD4;
        border-radius: 10px;
        font-family: -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        opacity: 0.6;
        transition: opacity 0.15s ease;
      }
      .wrap:hover { opacity: 1; }
      .btn {
        display: flex;
        align-items: center;
        justify-content: center;
        height: 26px;
        border: none;
        border-radius: 7px;
        background: transparent;
        color: #8a857c;
        cursor: pointer;
        transition: background 0.12s ease, color 0.12s ease;
      }
      .btn:hover { background: #E7E4DC; color: #3d3a35; }
      .mic { width: 28px; }
      .mic.recording {
        background: #D04EEA;
        color: #fff;
      }
      .mic.recording:hover { background: #BC3BD6; }
      .lang {
        min-width: 34px;
        padding: 0 7px;
        font-size: 9.5px;
        font-weight: 700;
        letter-spacing: 0.4px;
        color: #B03BC9;
      }
      .lang:hover { color: #8f2fa3; }
      .menu {
        position: absolute;
        bottom: calc(100% + 6px);
        right: 0;
        display: none;
        flex-direction: column;
        width: 168px;
        max-height: 260px;
        overflow-y: auto;
        padding: 4px;
        background: #F2F0EC;
        border: 1px solid #E0DDD4;
        border-radius: 10px;
        box-shadow: 0 4px 16px rgba(0, 0, 0, 0.12);
      }
      .menu.open { display: flex; }
      .menu button {
        display: flex;
        align-items: center;
        justify-content: space-between;
        gap: 8px;
        padding: 6px 9px;
        border: none;
        border-radius: 6px;
        background: transparent;
        color: #3d3a35;
        font-family: inherit;
        font-size: 11.5px;
        text-align: left;
        cursor: pointer;
        white-space: nowrap;
      }
      .menu button:hover { background: #E7E4DC; }
      .menu button.active {
        background: #D04EEA;
        color: #fff;
      }
      .menu .chipcode {
        font-size: 9px;
        font-weight: 700;
        letter-spacing: 0.4px;
        color: #B03BC9;
      }
      .menu button.active .chipcode { color: rgba(255, 255, 255, 0.85); }
      .hide {
        position: absolute;
        top: -7px;
        right: -7px;
        width: 16px;
        height: 16px;
        display: none;
        align-items: center;
        justify-content: center;
        border: 1px solid #E0DDD4;
        border-radius: 50%;
        background: #F2F0EC;
        color: #8a857c;
        font-size: 11px;
        line-height: 1;
        cursor: pointer;
        padding: 0;
      }
      .wrap:hover .hide { display: flex; }
      .hide:hover { color: #3d3a35; }
    </style>
    <div class="wrap">
      <button class="btn lang" id="lang" title="Dictation language">${LANGUAGES[language].chip}</button>
      <button class="btn mic" id="mic" title="Dictate (hold ⌘⇧U)">${MIC_SVG}</button>
      <button class="hide" id="hide" title="Hide (shortcut still works)">×</button>
      <div class="menu" id="menu" role="listbox">
        ${(Object.entries(LANGUAGES) as [Language, (typeof LANGUAGES)[Language]][])
          .map(
            ([code, info]) =>
              `<button data-lang="${code}" class="${code === language ? 'active' : ''}">` +
              `<span>${info.label}</span><span class="chipcode">${info.chip}</span></button>`,
          )
          .join('')}
      </div>
    </div>
  `

  // Keep focus in the page's text field so streamed text lands at the caret.
  host.addEventListener('mousedown', (event) => event.preventDefault())

  const menu = shadow.getElementById('menu')

  shadow.getElementById('mic')?.addEventListener('click', (event) => {
    event.preventDefault()
    event.stopPropagation()
    menu?.classList.remove('open')
    callbacks.onMic()
  })
  shadow.getElementById('lang')?.addEventListener('click', (event) => {
    event.preventDefault()
    event.stopPropagation()
    menu?.classList.toggle('open')
  })
  shadow.getElementById('hide')?.addEventListener('click', (event) => {
    event.preventDefault()
    event.stopPropagation()
    callbacks.onHide()
  })

  menu?.addEventListener('click', (event) => {
    const target = (event.target as HTMLElement).closest<HTMLElement>('[data-lang]')
    if (!target) return
    event.preventDefault()
    event.stopPropagation()
    menu.classList.remove('open')
    callbacks.onSelectLanguage(target.dataset.lang as Language)
  })

  // Close the menu when clicking anywhere else on the page.
  window.addEventListener(
    'click',
    (event) => {
      if (!event.composedPath().includes(host)) menu?.classList.remove('open')
    },
    true,
  )

  return host
}

export function updateWidgetLanguage(language: Language): void {
  const lang = widgetShadow?.getElementById('lang')
  if (lang) lang.textContent = LANGUAGES[language].chip

  widgetShadow?.querySelectorAll<HTMLElement>('[data-lang]').forEach((item) => {
    item.classList.toggle('active', item.dataset.lang === language)
  })
}

export function setFabRecording(recording: boolean): void {
  const mic = widgetShadow?.getElementById('mic')
  if (!mic) return
  mic.classList.toggle('recording', recording)
  const wrap = widgetShadow?.querySelector<HTMLElement>('.wrap')
  if (wrap) wrap.style.opacity = recording ? '1' : ''
}

export function createOverlay(): HTMLElement {
  const host = document.createElement('div')
  host.id = HOST_ID

  const shadow = host.attachShadow({ mode: 'open' })
  shadow.innerHTML = `
    <style>
      * { box-sizing: border-box; }
      .pill {
        position: fixed;
        bottom: 22px;
        left: 50%;
        transform: translateX(-50%) translateY(150%);
        z-index: 2147483647;
        display: flex;
        align-items: center;
        gap: 10px;
        padding: 4px 20px;
        border-radius: 8px;
        background: #F2F0EC;
        border: 1px solid #E0DDD4;
        color: #2c2a26;
        font: 500 12.5px/1.2 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        transition: transform 0.28s cubic-bezier(0.32, 0.72, 0, 1), opacity 0.2s ease;
        opacity: 0;
        pointer-events: none;
        white-space: nowrap;
      }
      .pill.visible {
        transform: translateX(-50%) translateY(0);
        opacity: 1;
      }
      .wave {
        display: block;
        width: 168px;
        height: 18px;
        flex-shrink: 0;
      }
      .label { color: #2c2a26; }
      .toast {
        position: fixed;
        bottom: 62px;
        left: 50%;
        transform: translateX(-50%);
        z-index: 2147483647;
        padding: 7px 12px;
        border-radius: 8px;
        background: #F2F0EC;
        border: 1px solid #E0DDD4;
        color: #2c2a26;
        font: 500 11.5px/1.4 -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        opacity: 0;
        transition: opacity 0.2s ease;
        pointer-events: none;
        max-width: 80vw;
        white-space: normal;
        text-align: center;
      }
      .toast.visible { opacity: 1; }
    </style>
    <div class="pill" id="pill">
      <canvas class="wave" id="wave" width="168" height="18" aria-hidden="true"></canvas>
      <div class="label" id="label">Listening</div>
    </div>
    <div class="toast" id="toast"></div>
  `

  const canvas = shadow.getElementById('wave') as HTMLCanvasElement | null
  if (canvas) {
    waveHandle?.destroy()
    waveHandle = mountFluidWave(canvas, {
      width: 168,
      height: 18,
      amplitude: 1,
      speed: 0.15,
      slim: true,
      palette: 'purple',
    })
    waveHandle.setActive(false)
  }

  return host
}

function syncWaveForState(state: DictationState, opts?: { resetAmp?: boolean }): void {
  if (!waveHandle) return
  if (state === 'idle') {
    waveHandle.setActive(false)
    return
  }

  const resetAmp = opts?.resetAmp !== false
  waveHandle.setActive(true)
  if (state === 'loading') {
    waveHandle.setPalette('grey')
    if (resetAmp) waveHandle.setAmplitude(0.4)
    waveHandle.setSpeed(0.08)
  } else if (state === 'transcribing') {
    waveHandle.setPalette('soft')
    if (resetAmp) waveHandle.setAmplitude(0.55)
    waveHandle.setSpeed(0.18)
  } else if (state === 'recording') {
    waveHandle.setPalette('purple')
    if (resetAmp) waveHandle.setAmplitude(0.3)
    waveHandle.setSpeed(0.12)
  } else {
    // Speaking: only seed floor on first enter — AUDIO_LEVEL owns amp after that.
    waveHandle.setPalette('purple')
    if (resetAmp) waveHandle.setAmplitude(0.35)
    waveHandle.setSpeed(0.16)
  }
}

/** Live speech energy → wave height (mic RMS or TTS envelope). */
export function setOverlayAmplitude(level: number): void {
  waveHandle?.setAmplitude(Math.max(0.2, Math.min(1.85, level)))
}

export function stopSpeakEnvelope(): void {
  envelopeToken += 1
  cancelAnimationFrame(envelopeRaf)
  envelopeRaf = 0
}

/** Scrub a precomputed TTS amplitude envelope in the content process (no hot messages). */
export function startSpeakEnvelope(levels: number[], durationMs: number): void {
  stopSpeakEnvelope()
  if (!waveHandle || levels.length === 0 || durationMs <= 0) return

  waveHandle.setActive(true)
  const token = envelopeToken
  const started = performance.now()

  const tick = () => {
    if (token !== envelopeToken) return
    const t = performance.now() - started
    if (t >= durationMs) {
      setOverlayAmplitude(0.3)
      return
    }
    const idx = Math.min(
      levels.length - 1,
      Math.floor((t / durationMs) * levels.length),
    )
    setOverlayAmplitude(levels[idx] ?? 0.3)
    envelopeRaf = requestAnimationFrame(tick)
  }

  envelopeRaf = requestAnimationFrame(tick)
}

export function updateOverlay(state: DictationState, detail?: string): void {
  const host = document.getElementById(HOST_ID)
  if (!host?.shadowRoot) return

  const pill = host.shadowRoot.getElementById('pill')
  const label = host.shadowRoot.getElementById('label')
  if (!pill || !label) return

  if (state === 'idle') {
    pill.classList.remove('visible', 'recording', 'transcribing', 'speaking')
    syncWaveForState('idle')
    return
  }

  const wasSame =
    pill.classList.contains('visible') &&
    ((state === 'speaking' && pill.classList.contains('speaking')) ||
      (state === 'recording' && pill.classList.contains('recording')) ||
      (state === 'transcribing' && pill.classList.contains('transcribing')) ||
      (state === 'loading' && !pill.classList.contains('recording') && !pill.classList.contains('speaking') && !pill.classList.contains('transcribing')))

  pill.className = 'pill visible'
  if (state === 'recording') pill.classList.add('recording')
  if (state === 'transcribing') pill.classList.add('transcribing')
  if (state === 'speaking') pill.classList.add('speaking')

  // Keep live mic/TTS amplitude — don't reset to floor on every progress tick.
  syncWaveForState(state, { resetAmp: !wasSame })
  label.textContent = detail ?? STATE_LABELS[state]
}

export function hideOverlay(host: HTMLElement | null): void {
  const pill = host?.shadowRoot?.getElementById('pill')
  if (pill) pill.classList.remove('visible', 'recording', 'transcribing', 'speaking')
  stopSpeakEnvelope()
  syncWaveForState('idle')
}

export function showToast(host: HTMLElement | null, message: string): void {
  const toast = host?.shadowRoot?.getElementById('toast')
  if (!toast) return

  toast.textContent = message
  toast.classList.add('visible')
  setTimeout(() => toast.classList.remove('visible'), 3500)
}
