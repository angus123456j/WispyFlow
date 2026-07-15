import { KokoroTTS } from 'kokoro-js'
import { KittenTTS } from 'kitten-tts-js'
import { env } from '@huggingface/transformers'

env.backends.onnx.wasm.wasmPaths = '/ort/'

type Engine = 'browser' | 'kokoro' | 'kitten'

const SAMPLES = {
  short: 'Hello! This is a quick voice test.',
  story:
    'Whispy Voice Lab lets you compare different text-to-speech engines side by side, entirely in your browser. No servers, no API keys, just your machine.',
  zh: '你好，这是 Whispy 语音实验室。我正在测试中文语音合成的效果。',
  es: 'Hola, estoy probando la síntesis de voz en español con Whispy Voice Lab.',
} as const

const KOKORO_PICKS: { id: string; label: string }[] = [
  { id: 'af_heart', label: 'Kokoro · af_heart (US female, best)' },
  { id: 'af_bella', label: 'Kokoro · af_bella (US female)' },
  { id: 'am_michael', label: 'Kokoro · am_michael (US male)' },
  { id: 'bf_emma', label: 'Kokoro · bf_emma (UK female)' },
  { id: 'bm_george', label: 'Kokoro · bm_george (UK male)' },
  { id: 'zf_xiaobei', label: 'Kokoro · zf_xiaobei (Chinese female)' },
  { id: 'ef_dora', label: 'Kokoro · ef_dora (Spanish female)' },
]

const KITTEN_PICKS: { id: string; label: string }[] = [
  { id: 'Bella', label: 'Kitten · Bella (female)' },
  { id: 'Jasper', label: 'Kitten · Jasper (male)' },
  { id: 'Luna', label: 'Kitten · Luna (female)' },
  { id: 'Leo', label: 'Kitten · Leo (male)' },
]

const textEl = document.getElementById('text') as HTMLTextAreaElement
const engineEl = document.getElementById('engine') as HTMLSelectElement
const voiceEl = document.getElementById('voice') as HTMLSelectElement
const kittenModelEl = document.getElementById('kitten-model') as HTMLSelectElement
const kittenModelWrap = document.getElementById('kitten-model-wrap')!
const speedEl = document.getElementById('speed') as HTMLInputElement
const speedValEl = document.getElementById('speed-val')!
const playEl = document.getElementById('play') as HTMLButtonElement
const stopEl = document.getElementById('stop') as HTMLButtonElement
const statusEl = document.getElementById('status')!
const compareGrid = document.getElementById('compare-grid')!

let kokoro: KokoroTTS | null = null
let kitten: KittenTTS | null = null
let kittenModelId: string | null = null
let browserVoices: SpeechSynthesisVoice[] = []
let currentAudio: HTMLAudioElement | null = null
let browserUtterance: SpeechSynthesisUtterance | null = null

function setStatus(message: string, kind: 'idle' | 'busy' | 'error' = 'idle'): void {
  statusEl.textContent = message
  statusEl.className = `status${kind === 'busy' ? ' busy' : kind === 'error' ? ' error' : ''}`
}

function getSpeed(): number {
  return Number(speedEl.value)
}

function stopPlayback(): void {
  if (currentAudio) {
    currentAudio.pause()
    currentAudio.src = ''
    currentAudio = null
  }
  if (browserUtterance) {
    speechSynthesis.cancel()
    browserUtterance = null
  }
}

async function playBlob(blob: Blob): Promise<void> {
  stopPlayback()
  const url = URL.createObjectURL(blob)
  const audio = new Audio(url)
  currentAudio = audio
  await new Promise<void>((resolve, reject) => {
    audio.onended = () => {
      URL.revokeObjectURL(url)
      currentAudio = null
      resolve()
    }
    audio.onerror = () => {
      URL.revokeObjectURL(url)
      reject(new Error('Audio playback failed'))
    }
    void audio.play()
  })
}

async function playAudioBuffer(buffer: AudioBuffer): Promise<void> {
  stopPlayback()
  const ctx = new AudioContext()
  const source = ctx.createBufferSource()
  source.buffer = buffer
  source.connect(ctx.destination)
  source.start()
  await new Promise<void>((resolve) => {
    source.onended = () => {
      void ctx.close()
      resolve()
    }
  })
}

function loadBrowserVoices(): void {
  browserVoices = speechSynthesis.getVoices().filter((v) => v.lang.startsWith('en'))
  if (browserVoices.length === 0) return

  voiceEl.innerHTML = browserVoices
    .map((v) => `<option value="${v.name}">${v.name} (${v.lang})</option>`)
    .join('')
}

function populateVoices(): void {
  const engine = engineEl.value as Engine
  kittenModelWrap.classList.toggle('hidden', engine !== 'kitten')

  if (engine === 'browser') {
    loadBrowserVoices()
    if (browserVoices.length === 0) {
      voiceEl.innerHTML = '<option>Loading Chrome voices…</option>'
    }
    return
  }

  if (engine === 'kokoro') {
    voiceEl.innerHTML = [
      '<optgroup label="Recommended">',
      '<option value="af_heart">af_heart — US female (best)</option>',
      '<option value="af_bella">af_bella — US female</option>',
      '<option value="am_michael">am_michael — US male</option>',
      '<option value="bf_emma">bf_emma — UK female</option>',
      '<option value="bm_george">bm_george — UK male</option>',
      '</optgroup>',
      '<optgroup label="More US English">',
      '<option value="af_sarah">af_sarah</option>',
      '<option value="af_nicole">af_nicole</option>',
      '<option value="am_fenrir">am_fenrir</option>',
      '<option value="am_puck">am_puck</option>',
      '</optgroup>',
      '<optgroup label="Other languages">',
      '<option value="zf_xiaobei">zf_xiaobei — Chinese</option>',
      '<option value="ef_dora">ef_dora — Spanish</option>',
      '<option value="ff_siwis">ff_siwis — French</option>',
      '<option value="jf_alpha">jf_alpha — Japanese</option>',
      '</optgroup>',
    ].join('')
    return
  }

  voiceEl.innerHTML = ['Bella', 'Luna', 'Rosie', 'Kiki', 'Leo', 'Jasper', 'Bruno', 'Hugo']
    .map((v) => `<option value="${v}">${v}</option>`)
    .join('')
}

async function ensureKokoro(): Promise<KokoroTTS> {
  if (kokoro) return kokoro
  setStatus('Downloading Kokoro model… first time only, ~80 MB.', 'busy')
  const device = 'webgpu' in navigator ? 'webgpu' : 'wasm'
  kokoro = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {
    dtype: device === 'webgpu' ? 'fp32' : 'q8',
    device,
    progress_callback: (p: { status?: string; progress?: number }) => {
      if (p.status === 'progress' && typeof p.progress === 'number') {
        setStatus(`Loading Kokoro… ${Math.round(p.progress)}%`, 'busy')
      }
    },
  })
  return kokoro
}

async function ensureKitten(): Promise<KittenTTS> {
  const modelId = kittenModelEl.value
  if (kitten && kittenModelId === modelId) return kitten

  if (kitten) {
    kitten.release()
    kitten = null
  }

  setStatus(`Downloading KittenTTS model… first time only.`, 'busy')
  kitten = await KittenTTS.from_pretrained(modelId, {
    runtime: 'gpu',
    wasmThreads: 4,
    wasmSimd: true,
  })
  kittenModelId = modelId
  return kitten
}

async function speakBrowser(text: string, voiceName: string, speed: number): Promise<void> {
  const voice = browserVoices.find((v) => v.name === voiceName) ?? browserVoices[0]
  if (!voice) throw new Error('No browser voices found. Try reloading the page.')

  stopPlayback()
  const utterance = new SpeechSynthesisUtterance(text)
  utterance.voice = voice
  utterance.rate = speed
  browserUtterance = utterance

  await new Promise<void>((resolve, reject) => {
    utterance.onend = () => resolve()
    utterance.onerror = () => reject(new Error('Browser speech failed'))
    speechSynthesis.speak(utterance)
  })
}

async function speakKokoro(text: string, voice: string, speed: number): Promise<void> {
  const tts = await ensureKokoro()
  setStatus(`Generating with Kokoro (${voice})…`, 'busy')
  const audio = await tts.generate(text, { voice, speed })
  const blob = audio.toBlob()
  setStatus('Playing Kokoro…', 'busy')
  await playBlob(blob)
}

async function speakKitten(text: string, voice: string, speed: number): Promise<void> {
  const tts = await ensureKitten()
  setStatus(`Generating with KittenTTS (${voice})…`, 'busy')
  const audio = await tts.generate(text, { voice, speed })
  setStatus('Playing KittenTTS…', 'busy')
  const ctx = new AudioContext({ sampleRate: audio.sampling_rate })
  await playAudioBuffer(audio.toAudioBuffer(ctx))
}

async function speak(engine: Engine, voice: string, text: string): Promise<void> {
  const speed = getSpeed()
  if (engine === 'browser') return speakBrowser(text, voice, speed)
  if (engine === 'kokoro') return speakKokoro(text, voice, speed)
  return speakKitten(text, voice, speed)
}

async function onPlay(engine?: Engine, voice?: string): Promise<void> {
  const text = textEl.value.trim()
  if (!text) {
    setStatus('Type some text first.', 'error')
    return
  }

  const resolvedEngine = engine ?? (engineEl.value as Engine)
  let resolvedVoice = voice ?? voiceEl.value
  if (resolvedEngine === 'browser' && !resolvedVoice) {
    loadBrowserVoices()
    resolvedVoice = browserVoices[0]?.name ?? ''
  }

  playEl.disabled = true
  try {
    await speak(resolvedEngine, resolvedVoice, text)
    setStatus('Done.')
  } catch (error) {
    setStatus(error instanceof Error ? error.message : 'Playback failed', 'error')
  } finally {
    playEl.disabled = false
  }
}

function buildCompareGrid(): void {
  const items = [
    { engine: 'browser' as const, voice: '', label: 'Chrome default', sub: 'Instant · robotic baseline' },
    ...KOKORO_PICKS.map((p) => ({
      engine: 'kokoro' as const,
      voice: p.id,
      label: p.label.split(' · ')[1] ?? p.id,
      sub: p.label.split(' · ')[0] ?? 'Kokoro',
    })),
    ...KITTEN_PICKS.map((p) => ({
      engine: 'kitten' as const,
      voice: p.id,
      label: p.id,
      sub: 'KittenTTS Micro',
    })),
  ]

  compareGrid!.innerHTML = items
    .map(
      (item) => `
        <button type="button" class="compare-btn" data-engine="${item.engine}" data-voice="${item.voice}">
          <strong>${item.label}</strong>
          <span>${item.sub}</span>
        </button>
      `,
    )
    .join('')

  compareGrid!.querySelectorAll<HTMLButtonElement>('.compare-btn').forEach((btn) => {
    btn.addEventListener('click', () => {
      const engine = btn.dataset.engine as Engine
      const voice = btn.dataset.voice ?? ''
      engineEl.value = engine
      populateVoices()
      if (voice) voiceEl.value = voice
      void onPlay(engine, voice || voiceEl.value)
    })
  })
}

engineEl.addEventListener('change', () => {
  populateVoices()
})

kittenModelEl.addEventListener('change', () => {
  kitten = null
  kittenModelId = null
})

speedEl.addEventListener('input', () => {
  speedValEl.textContent = `${Number(speedEl.value).toFixed(1)}×`
})

playEl.addEventListener('click', () => void onPlay())
stopEl.addEventListener('click', () => {
  stopPlayback()
  setStatus('Stopped.')
})

document.querySelectorAll<HTMLButtonElement>('[data-sample]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const key = btn.dataset.sample as keyof typeof SAMPLES
    textEl.value = SAMPLES[key]
  })
})

speechSynthesis.onvoiceschanged = () => {
  if (engineEl.value === 'browser') loadBrowserVoices()
}

populateVoices()
buildCompareGrid()
loadBrowserVoices()

if (speechSynthesis.getVoices().length === 0) {
  setTimeout(loadBrowserVoices, 250)
}
