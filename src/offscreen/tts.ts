import { KokoroTTS, env as kokoroEnv } from 'kokoro-js'
import type { TtsVoiceId } from '../shared/types'
import type { Message } from '../shared/messages'

kokoroEnv.wasmPaths = chrome.runtime.getURL('ort/')

/**
 * Prefer whole sentences. Only hard-wrap very long run-ons (common in Docs).
 * With WebGPU, generation stays ahead of playback for normal sentence sizes,
 * so we no longer slice every ~72 chars (that caused audible gaps).
 */
const MAX_UNIT_CHARS = 320

let tts: KokoroTTS | null = null
let loading: Promise<KokoroTTS> | null = null
let currentAudio: HTMLAudioElement | null = null
let speakGeneration = 0
let playChain: Promise<void> = Promise.resolve()
/** Which backend the warm engine is using — surfaced in the UI. */
let activeDevice: 'webgpu' | 'wasm' | null = null

function notify(message: Message): void {
  void chrome.runtime.sendMessage(message).catch(() => {})
}

function reportProgress(progress: unknown): void {
  const p = progress as { status?: string; progress?: number }
  if (p.status === 'progress' && typeof p.progress === 'number') {
    notify({
      type: 'OFFSCREEN_PROGRESS',
      stage: 'Downloading voice model',
      progress: p.progress / 100,
    })
    notify({
      type: 'SPEAK_PROGRESS',
      stage: `Loading voice… ${Math.round(p.progress)}%`,
      progress: p.progress / 100,
    })
  }
}

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`${label} timed out after ${ms}ms`)), ms)
    promise.then(
      (value) => {
        clearTimeout(timer)
        resolve(value)
      },
      (error) => {
        clearTimeout(timer)
        reject(error)
      },
    )
  })
}

async function loadWebGpu(): Promise<KokoroTTS> {
  if (!('gpu' in navigator)) {
    throw new Error('WebGPU not available in this browser')
  }

  notify({ type: 'SPEAK_PROGRESS', stage: 'Starting GPU voice engine…' })

  // Kokoro docs: use fp32 with WebGPU.
  return withTimeout(
    KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {
      dtype: 'fp32',
      device: 'webgpu',
      progress_callback: reportProgress,
    }),
    20_000,
    'WebGPU Kokoro load',
  )
}

async function loadWasm(): Promise<KokoroTTS> {
  notify({ type: 'SPEAK_PROGRESS', stage: 'Starting CPU voice engine…' })

  return KokoroTTS.from_pretrained('onnx-community/Kokoro-82M-v1.0-ONNX', {
    dtype: 'q8',
    device: 'wasm',
    progress_callback: reportProgress,
  })
}

async function loadEngine(): Promise<KokoroTTS> {
  try {
    const engine = await loadWebGpu()
    activeDevice = 'webgpu'
    console.info('[WhispyFlow] TTS ready on WebGPU')
    return engine
  } catch (error) {
    console.warn('[WhispyFlow] WebGPU TTS failed, falling back to WASM:', error)
    notify({ type: 'SPEAK_PROGRESS', stage: 'GPU unavailable — using CPU…' })
    const engine = await loadWasm()
    activeDevice = 'wasm'
    console.info('[WhispyFlow] TTS ready on WASM')
    return engine
  }
}

async function getTts(): Promise<KokoroTTS> {
  if (tts) return tts
  if (loading) return loading

  loading = loadEngine()
    .then((engine) => {
      tts = engine
      loading = null
      return engine
    })
    .catch((error) => {
      loading = null
      activeDevice = null
      throw error
    })

  return loading
}

export function warmupTts(): void {
  void getTts().catch((error) => {
    console.warn('[WhispyFlow] TTS warmup failed:', error)
  })
}

export function isTtsWarm(): boolean {
  return tts !== null
}

export function getTtsDevice(): 'webgpu' | 'wasm' | null {
  return activeDevice
}

export function stopSpeaking(): void {
  speakGeneration += 1
  if (currentAudio) {
    currentAudio.pause()
    currentAudio.src = ''
    currentAudio = null
  }
  playChain = Promise.resolve()
}

function playBlob(blob: Blob, generation: number): Promise<void> {
  if (generation !== speakGeneration) return Promise.resolve()

  return new Promise<void>((resolve, reject) => {
    if (generation !== speakGeneration) {
      resolve()
      return
    }

    const url = URL.createObjectURL(blob)
    const el = new Audio(url)
    currentAudio = el

    el.onended = () => {
      URL.revokeObjectURL(url)
      if (currentAudio === el) currentAudio = null
      resolve()
    }
    el.onerror = () => {
      URL.revokeObjectURL(url)
      if (currentAudio === el) currentAudio = null
      reject(new Error('Audio playback failed'))
    }

    void el.play().catch(reject)
  })
}

function enqueuePlay(blob: Blob, generation: number): void {
  playChain = playChain
    .then(() => playBlob(blob, generation))
    .catch((error) => {
      if (generation === speakGeneration) throw error
    })
}

function chunkByWords(text: string, maxChars: number): string[] {
  const words = text.split(/\s+/).filter(Boolean)
  const chunks: string[] = []
  let current = ''

  for (const word of words) {
    const next = current ? `${current} ${word}` : word
    if (next.length <= maxChars) {
      current = next
    } else {
      if (current) chunks.push(current)
      if (word.length > maxChars) {
        for (let i = 0; i < word.length; i += maxChars) {
          chunks.push(word.slice(i, i + maxChars))
        }
        current = ''
      } else {
        current = word
      }
    }
  }

  if (current) chunks.push(current)
  return chunks
}

/** Prefer sentence boundaries; only hard-wrap huge run-ons. */
function splitIntoSpeakUnits(text: string): string[] {
  const rough = text.match(/[^.!?…\n]+[.!?…]+(?:["'"\)\]]+)?|[^.!?…\n]+/g) ?? [text]
  const units: string[] = []

  for (const part of rough) {
    const trimmed = part.trim()
    if (!trimmed) continue
    if (trimmed.length <= MAX_UNIT_CHARS) {
      units.push(trimmed)
    } else {
      units.push(...chunkByWords(trimmed, MAX_UNIT_CHARS))
    }
  }

  return units.length > 0 ? units : chunkByWords(text, MAX_UNIT_CHARS)
}

export async function speakText(
  text: string,
  voice: TtsVoiceId,
  speed: number,
): Promise<void> {
  const trimmed = text.trim()
  if (!trimmed) throw new Error('No text selected')

  stopSpeaking()
  const generation = speakGeneration
  const opts = { voice: voice as never, speed }

  if (!tts) {
    notify({ type: 'SPEAK_PROGRESS', stage: 'Loading voice model…' })
  } else {
    const label = activeDevice === 'webgpu' ? 'GPU' : 'CPU'
    notify({ type: 'SPEAK_PROGRESS', stage: `Generating… (${label})` })
  }

  const engine = await getTts()
  if (generation !== speakGeneration) return

  const units = splitIntoSpeakUnits(trimmed)
  const [first, ...rest] = units
  const deviceLabel = activeDevice === 'webgpu' ? 'GPU' : 'CPU'

  notify({
    type: 'SPEAK_PROGRESS',
    stage: `Generating… (${deviceLabel}, ${units.length} part${units.length === 1 ? '' : 's'})`,
  })

  const firstAudio = await engine.generate(first, opts)
  if (generation !== speakGeneration) return

  notify({ type: 'SPEAK_STARTED' })
  enqueuePlay(firstAudio.toBlob(), generation)

  for (const unit of rest) {
    if (generation !== speakGeneration) break
    const audio = await engine.generate(unit, opts)
    if (generation !== speakGeneration) break
    enqueuePlay(audio.toBlob(), generation)
  }

  await playChain

  if (generation === speakGeneration) {
    notify({ type: 'SPEAK_DONE' })
  }
}
