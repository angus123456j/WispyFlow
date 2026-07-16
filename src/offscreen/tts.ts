import { KokoroTTS, env as kokoroEnv } from 'kokoro-js'
import type { TtsVoiceId } from '../shared/types'
import type { Message } from '../shared/messages'
import { mapTtsNormEnergyToWave } from '../shared/audio-level'

kokoroEnv.wasmPaths = chrome.runtime.getURL('ort/')

/**
 * Prefer whole sentences. Only hard-wrap very long run-ons (common in Docs).
 * With WebGPU, generation stays ahead of playback for normal sentence sizes,
 * so we no longer slice every ~72 chars (that caused audible gaps).
 */
const MAX_UNIT_CHARS = 320
const ENVELOPE_HZ = 28

let tts: KokoroTTS | null = null
let loading: Promise<KokoroTTS> | null = null
let speakGeneration = 0
let playChain: Promise<void> = Promise.resolve()
/** Which backend the warm engine is using — surfaced in the UI. */
let activeDevice: 'webgpu' | 'wasm' | null = null

let playCtx: AudioContext | null = null
let currentSource: AudioBufferSourceNode | null = null

function notify(message: Message): void {
  void chrome.runtime.sendMessage(message).catch(() => {})
}

function getPlayContext(): AudioContext {
  if (!playCtx || playCtx.state === 'closed') {
    playCtx = new AudioContext()
  }
  return playCtx
}

function stopCurrentSource(): void {
  if (currentSource) {
    try {
      currentSource.onended = null
      currentSource.stop()
    } catch {
      // already stopped
    }
    try {
      currentSource.disconnect()
    } catch {
      // ignore
    }
    currentSource = null
  }
}

function utterancePeak(pcm: Float32Array): number {
  let peak = 0
  for (let i = 0; i < pcm.length; i += 8) {
    const a = Math.abs(pcm[i])
    if (a > peak) peak = a
  }
  return peak > 1e-5 ? peak : 1
}

function rmsWindow(pcm: Float32Array, start: number, length: number): number {
  const end = Math.min(pcm.length, start + length)
  if (end <= start) return 0
  let sum = 0
  for (let i = start; i < end; i++) {
    const s = pcm[i]
    sum += s * s
  }
  return Math.sqrt(sum / (end - start))
}

/** One amplitude sample per envelope frame — scrubbed by the content script. */
function buildEnvelope(pcm: Float32Array, sampleRate: number): { levels: number[]; durationMs: number } {
  const peak = utterancePeak(pcm)
  const hop = Math.max(1, Math.floor(sampleRate / ENVELOPE_HZ))
  const levels: number[] = []
  for (let i = 0; i < pcm.length; i += hop) {
    const energy = Math.min(1, rmsWindow(pcm, i, hop) / peak)
    levels.push(mapTtsNormEnergyToWave(energy))
  }
  if (levels.length === 0) levels.push(0.35)
  return { levels, durationMs: (pcm.length / sampleRate) * 1000 }
}

type PlayableAudio = {
  audio: Float32Array
  sampling_rate: number
}

function playRawAudio(raw: PlayableAudio, generation: number): Promise<void> {
  if (generation !== speakGeneration) return Promise.resolve()

  return (async () => {
    const ctx = getPlayContext()
    if (ctx.state === 'suspended') await ctx.resume()
    if (generation !== speakGeneration) return

    const pcm = raw.audio
    const rate = raw.sampling_rate
    const envelope = buildEnvelope(pcm, rate)
    const buffer = ctx.createBuffer(1, pcm.length, rate)
    buffer.getChannelData(0).set(pcm)

    stopCurrentSource()

    const source = ctx.createBufferSource()
    source.buffer = buffer
    source.connect(ctx.destination)
    currentSource = source

    // Send envelope once as playback starts — content scrubs it in-process.
    notify({
      type: 'SPEAK_ENVELOPE',
      levels: envelope.levels,
      durationMs: envelope.durationMs,
    })

    await new Promise<void>((resolve, reject) => {
      source.onended = () => {
        if (currentSource === source) currentSource = null
        resolve()
      }

      try {
        source.start()
      } catch (error) {
        reject(error instanceof Error ? error : new Error('Audio playback failed'))
      }
    })
  })()
}

function enqueuePlay(raw: PlayableAudio, generation: number): void {
  playChain = playChain
    .then(() => playRawAudio(raw, generation))
    .catch((error) => {
      if (generation === speakGeneration) throw error
    })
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
  stopCurrentSource()
  playChain = Promise.resolve()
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
  enqueuePlay(firstAudio, generation)

  for (const unit of rest) {
    if (generation !== speakGeneration) break
    const audio = await engine.generate(unit, opts)
    if (generation !== speakGeneration) break
    enqueuePlay(audio, generation)
  }

  await playChain

  if (generation === speakGeneration) {
    notify({ type: 'SPEAK_DONE' })
  }
}
