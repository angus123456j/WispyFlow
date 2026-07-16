export type TtsVoiceId =
  | 'af_heart'
  | 'af_sarah'
  | 'af_sky'
  | 'am_echo'
  | 'am_eric'
  | 'bm_daniel'

export interface TtsVoiceInfo {
  id: TtsVoiceId
  name: string
  gender: 'Female' | 'Male'
  region: string
}

/** Shortlist chosen in Voice Lab for the read-aloud MVP. */
export const TTS_VOICES: readonly TtsVoiceInfo[] = [
  { id: 'af_heart', name: 'Heart', gender: 'Female', region: 'American' },
  { id: 'af_sarah', name: 'Sarah', gender: 'Female', region: 'American' },
  { id: 'af_sky', name: 'Sky', gender: 'Female', region: 'American' },
  { id: 'am_echo', name: 'Echo', gender: 'Male', region: 'American' },
  { id: 'am_eric', name: 'Eric', gender: 'Male', region: 'American' },
  { id: 'bm_daniel', name: 'Daniel', gender: 'Male', region: 'British' },
] as const

export const DEFAULT_TTS_VOICE: TtsVoiceId = 'af_heart'
export const DEFAULT_TTS_SPEED = 1
