import type { Language, ModelSize, SpeakLang, TtsVoiceId } from './types'

export type Message =
  | { type: 'PING' }
  | { type: 'LOCAL_TOGGLE' }
  | { type: 'LOCAL_READ_ALOUD'; text?: string }
  | { type: 'LOCAL_STOP_SPEAKING' }
  /** Ask a frame for its current selection (Drive PDF / nested viewers). */
  | { type: 'GET_SELECTION' }
  /** Arm one-shot ⌘C capture (Drive PDF preview). */
  | { type: 'ARM_COPY_SPEAK' }
  /** A frame captured text via Drive's copy handler — speak in the top frame. */
  | { type: 'SELECTION_FROM_COPY'; text: string }
  | { type: 'SHOW_TOAST'; message: string }
  | { type: 'OFFSCREEN_READY' }
  | { type: 'TRANSCRIBE_AUDIO'; audio: number[]; language: Language; model: ModelSize }
  | { type: 'TRANSCRIBE_IN_OFFSCREEN'; audio: number[]; language: Language; model: ModelSize }
  | { type: 'SPEAK_TEXT'; text: string; voice: TtsVoiceId; speed: number }
  | { type: 'SPEAK_IN_OFFSCREEN'; text: string; voice: TtsVoiceId; speed: number }
  | {
      type: 'TRANSLATE_TEXT'
      text: string
      from: SpeakLang
      to: SpeakLang
    }
  | { type: 'STOP_SPEAKING' }
  | { type: 'STOP_SPEAKING_IN_OFFSCREEN' }
  | { type: 'OFFSCREEN_PROGRESS'; stage: string; progress: number }
  | { type: 'WARMUP_TTS' }
  | { type: 'WARMUP_TTS_IN_OFFSCREEN' }
  | { type: 'SPEAK_PROGRESS'; stage: string; progress?: number }
  | { type: 'SPEAK_STARTED' }
  | { type: 'SPEAK_DONE' }
  | { type: 'SPEAK_ERROR'; error: string }
  /** Precomputed TTS amplitude envelope — content scrubs locally (reliable). */
  | { type: 'SPEAK_ENVELOPE'; levels: number[]; durationMs: number }

export function sendMessage(message: Message): Promise<unknown> {
  return chrome.runtime.sendMessage(message)
}
