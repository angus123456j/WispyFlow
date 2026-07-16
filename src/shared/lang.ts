/** Lightweight EN/ZH detection for read-aloud routing (no model). */

export type SpeakLang = 'en' | 'zh'

export type TtsOutputMode = 'auto' | 'en' | 'zh'

/** Count CJK unified ideographs vs Latin letters. */
export function detectSpeakLang(text: string): SpeakLang {
  const chinese = (text.match(/[\u4e00-\u9fff\u3400-\u4dbf]/g) ?? []).length
  const latin = (text.match(/[A-Za-z]/g) ?? []).length
  if (chinese === 0 && latin === 0) return 'en'
  // Prefer Chinese when ideographs are a meaningful share of letter-like chars.
  if (chinese >= 2 && chinese >= latin * 0.25) return 'zh'
  if (chinese > latin) return 'zh'
  return 'en'
}

export function resolveSpeakPlan(
  text: string,
  outputMode: TtsOutputMode,
): { sourceLang: SpeakLang; speakLang: SpeakLang; needsTranslation: boolean } {
  const sourceLang = detectSpeakLang(text)
  if (outputMode === 'auto') {
    return { sourceLang, speakLang: sourceLang, needsTranslation: false }
  }
  const speakLang = outputMode
  return {
    sourceLang,
    speakLang,
    needsTranslation: sourceLang !== speakLang,
  }
}
