import type { Language, ModelSize } from './types'

export type Message =
  | { type: 'PING' }
  | { type: 'LOCAL_TOGGLE' }
  | { type: 'SHOW_TOAST'; message: string }
  | { type: 'OFFSCREEN_READY' }
  | { type: 'TRANSCRIBE_AUDIO'; audio: number[]; language: Language; model: ModelSize }
  | { type: 'TRANSCRIBE_IN_OFFSCREEN'; audio: number[]; language: Language; model: ModelSize }
  | { type: 'OFFSCREEN_PROGRESS'; stage: string; progress: number }

export function sendMessage(message: Message): Promise<unknown> {
  return chrome.runtime.sendMessage(message)
}
