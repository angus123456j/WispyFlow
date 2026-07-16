/**
 * Chinese TTS Lab — Chrome / system Chinese voices (Web Speech API).
 * Kokoro Mandarin (zf_/zm_) sounded unnatural; these are clearer for auditioning.
 */

const SAMPLES = [
  '你好，这是 WhispyFlow 中文朗读测试。',
  '今天天气很好，我们一起去公园散步吧。',
  '人工智能可以在浏览器里本地运行，保护你的隐私。',
  '请把选中的中文段落读出来，听听哪个声音最自然。',
]

declare global {
  interface Window {
    __zhTtsBoot?: (msg: string, kind?: '' | 'ok' | 'err') => void
  }
}

const textEl = document.getElementById('text') as HTMLTextAreaElement
const speedEl = document.getElementById('speed') as HTMLInputElement
const speedLabel = document.getElementById('speed-label')!
const speakBtn = document.getElementById('speak') as HTMLButtonElement
const stopBtn = document.getElementById('stop') as HTMLButtonElement
const statusEl = document.getElementById('status')!
const badgeEl = document.getElementById('engine-badge')!
const voiceGrid = document.getElementById('voices')!
const samplesEl = document.getElementById('samples')!
const emptyEl = document.getElementById('empty')!

let voices: SpeechSynthesisVoice[] = []
let selectedVoiceURI: string | null = null
let currentUtterance: SpeechSynthesisUtterance | null = null

function bootMsg(message: string, kind: '' | 'ok' | 'err' = '') {
  window.__zhTtsBoot?.(message, kind)
}

function setStatus(message: string, kind: '' | 'busy' | 'err' = '') {
  statusEl.textContent = message
  statusEl.className = `status${kind ? ` ${kind}` : ''}`
  if (kind === 'busy' || kind === 'err') bootMsg(message, kind === 'err' ? 'err' : '')
}

function regionLabel(lang: string): string {
  const lower = lang.toLowerCase()
  if (lower.startsWith('zh-cn') || lower === 'zh') return '普通话 · Mainland'
  if (lower.startsWith('zh-tw')) return '国语 · Taiwan'
  if (lower.startsWith('zh-hk')) return '粤语 · Hong Kong'
  if (lower.startsWith('zh-sg')) return '华语 · Singapore'
  return lang
}

function scoreVoice(voice: SpeechSynthesisVoice): number {
  const lang = voice.lang.toLowerCase()
  let score = 0
  if (lang.startsWith('zh-cn') || lang === 'zh') score += 100
  else if (lang.startsWith('zh-tw')) score += 80
  else if (lang.startsWith('zh-hk')) score += 40
  else if (lang.startsWith('zh')) score += 60
  if (/google/i.test(voice.name)) score += 25
  if (/ting|meijia|sinji|li-mu|yun|xiaoxiao|xiaoyi/i.test(voice.name)) score += 10
  if (voice.localService) score += 5
  return score
}

function isChineseVoice(voice: SpeechSynthesisVoice): boolean {
  return /^zh\b/i.test(voice.lang) || /chinese|中文|普通话|国语|粤语/i.test(voice.name)
}

/** The three voices you liked — pick at most one per slot. */
function loadVoices(): SpeechSynthesisVoice[] {
  const all = speechSynthesis.getVoices().filter(isChineseVoice)

  const mainlandGoogle =
    all.find(
      (v) =>
        /^zh-cn$/i.test(v.lang) &&
        /google/i.test(v.name) &&
        /普通话|中国大陆|china|mandarin/i.test(v.name),
    ) ?? all.find((v) => /^zh-cn$/i.test(v.lang) && /google/i.test(v.name))

  const taiwanGoogle =
    all.find(
      (v) =>
        /^zh-tw$/i.test(v.lang) &&
        /google/i.test(v.name) &&
        /國語|国语|臺灣|台湾|taiwan/i.test(v.name),
    ) ??
    all.find(
      (v) =>
        /^zh-tw$/i.test(v.lang) &&
        /google/i.test(v.name) &&
        !/hong.?kong|香港|粤|粵/i.test(v.name),
    )

  const meijia = all.find((v) => /^meijia$/i.test(v.name.trim()))

  return [mainlandGoogle, taiwanGoogle, meijia].filter(
    (v): v is SpeechSynthesisVoice => Boolean(v),
  )
}

function stopSpeaking() {
  speechSynthesis.cancel()
  currentUtterance = null
}

stopBtn.addEventListener('click', () => {
  stopSpeaking()
  setStatus('已停止 Stopped')
})

speedEl.addEventListener('input', () => {
  speedLabel.textContent = `${Number(speedEl.value).toFixed(2)}×`
})

function renderSamples() {
  samplesEl.innerHTML = ''
  for (const sample of SAMPLES) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = 'sample'
    btn.textContent = sample
    btn.addEventListener('click', () => {
      textEl.value = sample
      void speak()
    })
    samplesEl.appendChild(btn)
  }
}

function renderVoices() {
  voiceGrid.innerHTML = ''
  emptyEl.hidden = voices.length > 0

  if (voices.length === 0) {
    emptyEl.hidden = false
    emptyEl.textContent =
      'Couldn’t find your three favorites yet (Google 普通话 zh-CN, Google 國語 zh-TW, Meijia). Install them in Chrome languages / macOS Spoken Content, then refresh.'
    speakBtn.disabled = true
    return
  }

  if (!selectedVoiceURI || !voices.some((v) => v.voiceURI === selectedVoiceURI)) {
    selectedVoiceURI = voices[0]!.voiceURI
  }

  for (const voice of voices) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = `voice${voice.voiceURI === selectedVoiceURI ? ' active' : ''}`
    btn.innerHTML = `
      <span class="name">${voice.name}</span>
      <span class="meta">${regionLabel(voice.lang)} · ${voice.localService ? 'On-device' : 'Network'}</span>
      <span class="id">${voice.lang}</span>
    `
    btn.addEventListener('click', () => {
      selectedVoiceURI = voice.voiceURI
      document.querySelectorAll('#voices .voice').forEach((el) => el.classList.remove('active'))
      btn.classList.add('active')
      void speak()
    })
    voiceGrid.appendChild(btn)
  }

  speakBtn.disabled = false
}

function speak() {
  const text = textEl.value.trim()
  if (!text) {
    setStatus('先输入中文 First type some Chinese', 'err')
    return
  }

  const voice = voices.find((v) => v.voiceURI === selectedVoiceURI) ?? voices[0]
  if (!voice) {
    setStatus('No Chinese voice available', 'err')
    return
  }

  stopSpeaking()
  const utter = new SpeechSynthesisUtterance(text)
  utter.voice = voice
  utter.lang = voice.lang
  utter.rate = Number(speedEl.value)
  currentUtterance = utter

  utter.onstart = () => setStatus(`播放中 Playing · ${voice.name}`, 'busy')
  utter.onend = () => {
    if (currentUtterance === utter) {
      setStatus(`完成 Done — ${voice.name}`)
      currentUtterance = null
    }
  }
  utter.onerror = (event) => {
    if (event.error === 'canceled' || event.error === 'interrupted') return
    setStatus(`播放失败: ${event.error}`, 'err')
  }

  // Chrome sometimes drops the first speak() if voices just loaded.
  speechSynthesis.resume()
  speechSynthesis.speak(utter)
}

speakBtn.addEventListener('click', () => speak())

function ready(list: SpeechSynthesisVoice[]) {
  voices = list
  renderSamples()
  renderVoices()

  if (voices.length === 0) {
    badgeEl.textContent = 'No ZH voices'
    setStatus('No Chinese voices detected on this browser', 'err')
    bootMsg('No Chinese system voices found', 'err')
    return
  }

  badgeEl.textContent = `${voices.length} Chinese voices`
  setStatus(`就绪 — ${voices.length} voices · click a card`)
  bootMsg(`Ready — ${voices.length} Chinese system voices`, 'ok')
}

function boot() {
  if (!('speechSynthesis' in window)) {
    setStatus('This browser has no speechSynthesis API', 'err')
    bootMsg('speechSynthesis not supported', 'err')
    return
  }

  const immediate = loadVoices()
  if (immediate.length > 0) {
    ready(immediate)
  } else {
    setStatus('Waiting for Chrome to list voices…', 'busy')
  }

  speechSynthesis.addEventListener('voiceschanged', () => {
    ready(loadVoices())
  })

  // Some Chrome builds only populate voices after a tick / second call.
  window.setTimeout(() => {
    const again = loadVoices()
    if (again.length > 0 && again.length !== voices.length) ready(again)
    else if (voices.length === 0 && again.length > 0) ready(again)
  }, 250)
}

boot()
