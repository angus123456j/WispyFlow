import type { Language, ModelSize, TtsVoiceId } from './types'

export type Message =
  | { type: 'PING' }
  | { type: 'LOCAL_TOGGLE' }
  | { type: 'LOCAL_READ_ALOUD' }
  | { type: 'LOCAL_STOP_SPEAKING' }
  | { type: 'SHOW_TOAST'; message: string }
  | { type: 'OFFSCREEN_READY' }
  | { type: 'TRANSCRIBE_AUDIO'; audio: number[]; language: Language; model: ModelSize }
  | { type: 'TRANSCRIBE_IN_OFFSCREEN'; audio: number[]; language: Language; model: ModelSize }
  | { type: 'SPEAK_TEXT'; text: string; voice: TtsVoiceId; speed: number }
  | { type: 'SPEAK_IN_OFFSCREEN'; text: string; voice: TtsVoiceId; speed: number }
  | { type: 'STOP_SPEAKING' }
  | { type: 'STOP_SPEAKING_IN_OFFSCREEN' }
  | { type: 'OFFSCREEN_PROGRESS'; stage: string; progress: number }
  | { type: 'WARMUP_TTS' }
  | { type: 'WARMUP_TTS_IN_OFFSCREEN' }
  | { type: 'SPEAK_PROGRESS'; stage: string; progress?: number }
  | { type: 'SPEAK_STARTED' }
  | { type: 'SPEAK_DONE' }
  | { type: 'SPEAK_ERROR'; error: string }

export function sendMessage(message: Message): Promise<unknown> {
  return chrome.runtime.sendMessage(message)
}
