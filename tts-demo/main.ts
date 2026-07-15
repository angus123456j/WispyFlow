import { KokoroTTS } from 'kokoro-js'

/** Shortlist of Kokoro voices for the Voice Lab. */
const KOKORO_VOICES: Record<
  string,
  { name: string; gender: string; region: string; grade?: string; traits?: string }
> = {
  af_heart: { name: 'Heart', gender: 'Female', region: 'American', grade: 'A', traits: '❤️' },
  af_sarah: { name: 'Sarah', gender: 'Female', region: 'American', grade: 'C+' },
  af_sky: { name: 'Sky', gender: 'Female', region: 'American', grade: 'C-' },
  am_echo: { name: 'Echo', gender: 'Male', region: 'American', grade: 'D' },
  am_eric: { name: 'Eric', gender: 'Male', region: 'American', grade: 'D' },
  bm_daniel: { name: 'Daniel', gender: 'Male', region: 'British', grade: 'D' },
}

const textEl = document.getElementById('text') as HTMLTextAreaElement
const speedEl = document.getElementById('speed') as HTMLInputElement
const speedLabel = document.getElementById('speed-label')!
const speakBtn = document.getElementById('speak') as HTMLButtonElement
const stopBtn = document.getElementById('stop') as HTMLButtonElement
const statusEl = document.getElementById('status')!
const badgeEl = document.getElementById('engine-badge')!
const barEl = document.getElementById('bar')!
const barFill = document.getElementById('bar-fill')!
const kokoroGrid = document.getElementById('kokoro-voices')!

let tts: Awaited<ReturnType<typeof KokoroTTS.from_pretrained>> | null = null
let selectedVoice = 'af_heart'
let currentAudio: HTMLAudioElement | null = null

function setStatus(message: string, kind: '' | 'busy' | 'err' = '') {
  statusEl.textContent = message
  statusEl.className = `status${kind ? ` ${kind}` : ''}`
}

function setProgress(pct: number | null) {
  if (pct === null) {
    barEl.classList.remove('on')
    barFill.style.width = '0%'
    return
  }
  barEl.classList.add('on')
  barFill.style.width = `${Math.max(2, Math.min(100, pct))}%`
}

speedEl.addEventListener('input', () => {
  speedLabel.textContent = `${Number(speedEl.value).toFixed(2)}×`
})

function stopPlayback() {
  if (currentAudio) {
    currentAudio.pause()
    currentAudio.src = ''
    currentAudio = null
  }
}

stopBtn.addEventListener('click', () => {
  stopPlayback()
  setStatus('Stopped')
})

function renderVoices() {
  for (const [id, info] of Object.entries(KOKORO_VOICES)) {
    const btn = document.createElement('button')
    btn.type = 'button'
    btn.className = `voice${id === selectedVoice ? ' active' : ''}`
    btn.dataset.voice = id
    btn.innerHTML = `
      <span class="name">${info.name}${info.traits ? ` ${info.traits}` : ''}</span>
      <span class="meta">${info.gender} · ${info.region}</span>
      ${info.grade ? `<span class="grade">Grade ${info.grade}</span>` : ''}
    `
    btn.addEventListener('click', () => {
      selectedVoice = id
      document.querySelectorAll('#kokoro-voices .voice').forEach((el) => el.classList.remove('active'))
      btn.classList.add('active')
      void speak()
    })
    kokoroGrid.appendChild(btn)
  }
}

async function speak() {
  if (!tts) {
    setStatus('Model still loading…', 'busy')
    return
  }

  const text = textEl.value.trim()
  if (!text) {
    setStatus('Type some text first', 'err')
    return
  }

  stopPlayback()
  speakBtn.disabled = true
  setStatus(`Generating with ${selectedVoice}…`, 'busy')

  try {
    const audio = await tts.generate(text, {
      voice: selectedVoice as never,
      speed: Number(speedEl.value),
    })
    const blob = audio.toBlob()
    const url = URL.createObjectURL(blob)
    currentAudio = new Audio(url)
    currentAudio.onended = () => {
      URL.revokeObjectURL(url)
      setStatus(`Done — ${selectedVoice}`)
      speakBtn.disabled = false
    }
    currentAudio.onerror = () => {
      setStatus('Playback failed', 'err')
      speakBtn.disabled = false
    }
    await currentAudio.play()
    setStatus(`Playing ${selectedVoice}`)
  } catch (error) {
    setStatus(error instanceof Error ? error.message : 'Generation failed', 'err')
    speakBtn.disabled = false
  }
}

speakBtn.addEventListener('click', () => void speak())

renderVoices()

async function boot() {
  badgeEl.textContent = 'Loading Kokoro…'
  setStatus('Downloading / loading Kokoro model (first time only)…', 'busy')
  setProgress(3)

  try {
    const preferWebGpu = 'gpu' in navigator
    tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {
      dtype: preferWebGpu ? 'fp32' : 'q8',
      device: preferWebGpu ? 'webgpu' : 'wasm',
      progress_callback: (progressive) => {
        const p = progressive as { status?: string; progress?: number }
        if (p.status === 'progress' && typeof p.progress === 'number') {
          setProgress(p.progress)
          setStatus(`Downloading model… ${Math.round(p.progress)}%`, 'busy')
        }
      },
    })
    setProgress(100)
    setTimeout(() => setProgress(null), 400)
    speakBtn.disabled = false
    badgeEl.textContent = preferWebGpu ? 'Kokoro · WebGPU' : 'Kokoro · WASM'
    setStatus('Ready — click any voice card to hear it')
  } catch (error) {
    console.warn('WebGPU path failed, retrying WASM…', error)
    try {
      tts = await KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {
        dtype: 'q8',
        device: 'wasm',
        progress_callback: (progressive) => {
          const p = progressive as { status?: string; progress?: number }
          if (p.status === 'progress' && typeof p.progress === 'number') {
            setProgress(p.progress)
            setStatus(`Downloading model… ${Math.round(p.progress)}%`, 'busy')
          }
        },
      })
      setProgress(null)
      speakBtn.disabled = false
      badgeEl.textContent = 'Kokoro · WASM'
      setStatus('Ready — click any voice card to hear it')
    } catch (fallbackError) {
      setProgress(null)
      badgeEl.textContent = 'Kokoro failed'
      setStatus(
        fallbackError instanceof Error
          ? `Could not load Kokoro: ${fallbackError.message}`
          : 'Could not load Kokoro',
        'err',
      )
    }
  }
}

void boot()
