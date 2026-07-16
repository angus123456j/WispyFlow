/** User-picked Chinese system voices (Chrome / macOS Speech Synthesis). */

export type ChineseVoiceId = 'google-zh-cn' | 'google-zh-tw' | 'meijia'

export interface ChineseVoiceInfo {
  id: ChineseVoiceId
  label: string
  lang: 'zh-CN' | 'zh-TW'
  hint: string
}

export const CHINESE_VOICES: readonly ChineseVoiceInfo[] = [
  {
    id: 'google-zh-cn',
    label: 'Google 普通话 (中国大陆)',
    lang: 'zh-CN',
    hint: 'Network · Mainland Mandarin',
  },
  {
    id: 'google-zh-tw',
    label: 'Google 國語 (臺灣)',
    lang: 'zh-TW',
    hint: 'Network · Taiwan Mandarin',
  },
  {
    id: 'meijia',
    label: 'Meijia',
    lang: 'zh-TW',
    hint: 'On-device · Taiwan',
  },
] as const

export const DEFAULT_CHINESE_VOICE: ChineseVoiceId = 'google-zh-cn'

/** Resolve a SpeechSynthesisVoice for the saved preference. */
export function resolveChineseVoice(
  voices: SpeechSynthesisVoice[],
  preferred: ChineseVoiceId,
): SpeechSynthesisVoice | null {
  const zh = voices.filter((v) => /^zh\b/i.test(v.lang))

  const find = (pred: (v: SpeechSynthesisVoice) => boolean) => zh.find(pred) ?? null

  if (preferred === 'meijia') {
    return find((v) => /^meijia$/i.test(v.name.trim()))
  }

  if (preferred === 'google-zh-cn') {
    return (
      find(
        (v) =>
          /^zh-cn$/i.test(v.lang) &&
          /google/i.test(v.name) &&
          /普通话|中国大陆|china|mandarin/i.test(v.name),
      ) ?? find((v) => /^zh-cn$/i.test(v.lang) && /google/i.test(v.name))
    )
  }

  // google-zh-tw
  return (
    find(
      (v) =>
        /^zh-tw$/i.test(v.lang) &&
        /google/i.test(v.name) &&
        /國語|国语|臺灣|台湾|taiwan/i.test(v.name),
    ) ??
    find(
      (v) =>
        /^zh-tw$/i.test(v.lang) &&
        /google/i.test(v.name) &&
        !/hong.?kong|香港|粤|粵/i.test(v.name),
    )
  )
}
