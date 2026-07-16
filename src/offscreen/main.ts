import { env, pipeline } from '@huggingface/transformers'
import type { Message } from '../shared/messages'
import { LANGUAGES } from '../shared/types'
import type { Language, ModelSize } from '../shared/types'
import { speakText, stopSpeaking, warmupTts } from './tts'

// Load the ONNX runtime from files bundled in the extension — Chrome extensions
// cannot import scripts from CDNs (Content Security Policy).
env.allowLocalModels = false
if (env.backends?.onnx?.wasm) {
  env.backends.onnx.wasm.wasmPaths = chrome.runtime.getURL('ort/')
  env.backends.onnx.wasm.numThreads = 1
}

const MODEL_IDS: Record<ModelSize, string> = {
  'whisper-tiny': 'onnx-community/whisper-tiny',
  'whisper-base': 'onnx-community/whisper-base',
}

// eslint-disable-next-line @typescript-eslint/no-explicit-any
let transcriber: any = null
let loadedModel: ModelSize | null = null

function reportProgress(progress: unknown): void {
  const p = progress as { status?: string; progress?: number; file?: string }
  if (p.status === 'progress' && typeof p.progress === 'number') {
    void chrome.runtime.sendMessage({
      type: 'OFFSCREEN_PROGRESS',
      stage: 'Downloading model',
      progress: p.progress / 100,
    } satisfies Message).catch(() => {})
  }
}

// Some quantized variants fail to load in this ONNX runtime build; try in order.
const DTYPE_CANDIDATES: unknown[] = [
  { encoder_model: 'fp32', decoder_model_merged: 'q4' },
  'fp32',
]

async function getTranscriber(model: ModelSize) {
  if (transcriber && loadedModel === model) return transcriber

  let lastError: unknown = null
  for (const dtype of DTYPE_CANDIDATES) {
    try {
      transcriber = await pipeline('automatic-speech-recognition', MODEL_IDS[model], {
        dtype: dtype as never,
        device: 'wasm',
        progress_callback: reportProgress,
      })
      loadedModel = model
      return transcriber
    } catch (error) {
      lastError = error
      console.warn('[WhispyFlow] dtype failed, trying next:', dtype, error)
    }
  }

  throw lastError instanceof Error ? lastError : new Error('Failed to load speech model')
}

function languageName(language: Language): string | undefined {
  return (LANGUAGES[language] as { whisper?: string }).whisper
}

/** Parse the 16-bit mono 16 kHz WAV produced by the content script back to Float32. */
function wavToFloat32(bytes: Uint8Array): Float32Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  const samples = new Float32Array((bytes.byteLength - 44) / 2)
  for (let i = 0; i < samples.length; i++) {
    samples[i] = view.getInt16(44 + i * 2, true) / 32768
  }
  return samples
}

async function transcribeAudio(
  audioBytes: number[],
  language: Language,
  model: ModelSize,
): Promise<string> {
  const engine = await getTranscriber(model)
  const audio = wavToFloat32(new Uint8Array(audioBytes))

  const options: Record<string, unknown> = {
    task: 'transcribe',
    chunk_length_s: 30,
  }
  const lang = languageName(language)
  if (lang) options.language = lang

  const result = (await engine(audio, options)) as { text?: string }
  return (result.text ?? '').trim()
}

chrome.runtime.onMessage.addListener((message: Message, _sender, sendResponse) => {
  if (message.type === 'TRANSCRIBE_IN_OFFSCREEN') {
    void transcribeAudio(message.audio, message.language, message.model)
      .then((text) => {
        if (!text) {
          sendResponse({ error: 'No speech detected. Try speaking louder.' })
          return
        }
        sendResponse({ text })
      })
      .catch((error: unknown) => {
        console.error('[WhispyFlow] Transcription error:', error)
        sendResponse({
          error: error instanceof Error ? error.message : 'Transcription failed',
        })
      })
    return true
  }

  if (message.type === 'SPEAK_IN_OFFSCREEN') {
    void speakText(message.text, message.voice, message.speed)
      .then(() => sendResponse({ ok: true }))
      .catch((error: unknown) => {
        console.error('[WhispyFlow] Speak error:', error)
        const err = error instanceof Error ? error.message : 'Speech failed'
        void chrome.runtime.sendMessage({ type: 'SPEAK_ERROR', error: err } satisfies Message).catch(() => {})
        sendResponse({ error: err })
      })
    return true
  }

  if (message.type === 'STOP_SPEAKING_IN_OFFSCREEN') {
    stopSpeaking()
    sendResponse({ ok: true })
    return false
  }

  if (message.type === 'WARMUP_TTS_IN_OFFSCREEN') {
    warmupTts()
    sendResponse({ ok: true })
    return false
  }

  return false
})

chrome.runtime.sendMessage({ type: 'OFFSCREEN_READY' } satisfies Message)
// Warm the voice model as soon as the offscreen page is up so the first
// read-aloud doesn't pay the full load cost.
warmupTts()
