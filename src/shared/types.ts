export interface LanguageInfo {
  /** Name shown in menus. */
  label: string
  /** Short label for the on-page chip. */
  chip: string
  /** Whisper language name — undefined lets the model auto-detect. */
  whisper?: string
}

export const LANGUAGES = {
  auto: { label: 'Auto-detect', chip: 'AUTO' },
  en: { label: 'English', chip: 'EN', whisper: 'english' },
  zh: { label: '中文 Chinese', chip: '中', whisper: 'chinese' },
  es: { label: 'Español Spanish', chip: 'ES', whisper: 'spanish' },
  fr: { label: 'Français French', chip: 'FR', whisper: 'french' },
  de: { label: 'Deutsch German', chip: 'DE', whisper: 'german' },
  ja: { label: '日本語 Japanese', chip: '日', whisper: 'japanese' },
  ko: { label: '한국어 Korean', chip: '한', whisper: 'korean' },
  pt: { label: 'Português Portuguese', chip: 'PT', whisper: 'portuguese' },
  it: { label: 'Italiano Italian', chip: 'IT', whisper: 'italian' },
  ru: { label: 'Русский Russian', chip: 'RU', whisper: 'russian' },
  hi: { label: 'हिन्दी Hindi', chip: 'HI', whisper: 'hindi' },
  ar: { label: 'العربية Arabic', chip: 'AR', whisper: 'arabic' },
  nl: { label: 'Nederlands Dutch', chip: 'NL', whisper: 'dutch' },
  tr: { label: 'Türkçe Turkish', chip: 'TR', whisper: 'turkish' },
  pl: { label: 'Polski Polish', chip: 'PL', whisper: 'polish' },
  vi: { label: 'Tiếng Việt Vietnamese', chip: 'VI', whisper: 'vietnamese' },
  id: { label: 'Bahasa Indonesian', chip: 'ID', whisper: 'indonesian' },
  th: { label: 'ไทย Thai', chip: 'TH', whisper: 'thai' },
  uk: { label: 'Українська Ukrainian', chip: 'UK', whisper: 'ukrainian' },
} as const satisfies Record<string, LanguageInfo>

export type Language = keyof typeof LANGUAGES

export type ModelSize = 'whisper-tiny' | 'whisper-base'

export type { TtsVoiceId } from './voices'
export { TTS_VOICES, DEFAULT_TTS_VOICE, DEFAULT_TTS_SPEED } from './voices'

export interface Settings {
  language: Language
  model: ModelSize
  showFab: boolean
  /** Kokoro voice for read-aloud. */
  ttsVoice: import('./voices').TtsVoiceId
  /** Speech rate for read-aloud (0.7–1.4). */
  ttsSpeed: number
}

export const DEFAULT_SETTINGS: Settings = {
  language: 'auto',
  model: 'whisper-base',
  showFab: true,
  ttsVoice: 'af_heart',
  ttsSpeed: 1,
}

export type DictationState = 'idle' | 'loading' | 'recording' | 'transcribing' | 'speaking'
