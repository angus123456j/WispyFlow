import type { SpeakLang } from './lang'

export type TranslateProgress = (stage: string, progress?: number) => void

/** Chrome Built-in AI Translator (Chrome 138+). */
type ChromeTranslator = {
  translate: (input: string) => Promise<string>
  destroy?: () => void
}

type ChromeTranslatorCtor = {
  availability: (opts: {
    sourceLanguage: string
    targetLanguage: string
  }) => Promise<'unavailable' | 'downloadable' | 'downloading' | 'available'>
  create: (opts: {
    sourceLanguage: string
    targetLanguage: string
    monitor?: (m: EventTarget) => void
  }) => Promise<ChromeTranslator>
}

function getTranslatorCtor(): ChromeTranslatorCtor | null {
  const g = globalThis as typeof globalThis & { Translator?: ChromeTranslatorCtor }
  return g.Translator ?? null
}

function bcp47(lang: SpeakLang): string {
  return lang === 'zh' ? 'zh' : 'en'
}

async function translateWithChromeBuiltIn(
  text: string,
  from: SpeakLang,
  to: SpeakLang,
  onProgress?: TranslateProgress,
): Promise<string | null> {
  const Translator = getTranslatorCtor()
  if (!Translator) return null

  const sourceLanguage = bcp47(from)
  const targetLanguage = bcp47(to)

  let availability: string
  try {
    availability = await Translator.availability({ sourceLanguage, targetLanguage })
  } catch {
    return null
  }

  if (availability === 'unavailable') return null

  onProgress?.(
    availability === 'available'
      ? 'Translating with Chrome…'
      : 'Chrome translator ready — may download once…',
  )

  try {
    const translator = await Translator.create({
      sourceLanguage,
      targetLanguage,
      monitor(m) {
        m.addEventListener('downloadprogress', ((event: Event) => {
          const e = event as Event & { loaded?: number }
          if (typeof e.loaded === 'number') {
            onProgress?.(`Chrome translator… ${Math.round(e.loaded * 100)}%`, e.loaded)
          }
        }) as EventListener)
      },
    })

    const out = await translator.translate(text)
    translator.destroy?.()
    return out.trim() || null
  } catch (error) {
    console.warn('[WhispyFlow] Chrome Translator API failed:', error)
    return null
  }
}

/**
 * Lightweight Google Translate endpoint (same family as Chrome’s translate).
 * No API key; used when Built-in Translator isn’t available yet.
 */
async function translateWithGoogleGtx(
  text: string,
  from: SpeakLang,
  to: SpeakLang,
  onProgress?: TranslateProgress,
): Promise<string> {
  const sl = from === 'zh' ? 'zh-CN' : 'en'
  const tl = to === 'zh' ? 'zh-CN' : 'en'

  const chunks: string[] = []
  const max = 1500
  if (text.length <= max) {
    chunks.push(text)
  } else {
    const parts = text.split(/(?<=[。！？.!?；;\n])\s*/)
    let buf = ''
    for (const part of parts) {
      if (!part) continue
      if (buf && buf.length + part.length > max) {
        chunks.push(buf)
        buf = part
      } else {
        buf = buf ? `${buf}${part}` : part
      }
    }
    if (buf) chunks.push(buf)
  }

  const outputs: string[] = []
  for (let i = 0; i < chunks.length; i++) {
    if (chunks.length > 1) {
      onProgress?.(`Google Translate… ${i + 1}/${chunks.length}`)
    } else {
      onProgress?.('Translating with Google…')
    }

    const url =
      'https://translate.googleapis.com/translate_a/single' +
      `?client=gtx&sl=${encodeURIComponent(sl)}&tl=${encodeURIComponent(tl)}` +
      `&dt=t&q=${encodeURIComponent(chunks[i]!)}`

    const response = await fetch(url)
    if (!response.ok) {
      throw new Error(`Google Translate failed (${response.status})`)
    }

    const data = (await response.json()) as unknown
    const rows = Array.isArray(data) && Array.isArray(data[0]) ? data[0] : []
    const piece = rows
      .map((row: unknown) => (Array.isArray(row) && typeof row[0] === 'string' ? row[0] : ''))
      .join('')
    if (piece) outputs.push(piece)
  }

  const joined = outputs.join(to === 'en' ? ' ' : '')
  if (!joined.trim()) throw new Error('Google Translate returned empty text')
  return joined.trim()
}

/** Fast translation: Chrome built-in AI first, then Google Translate network. */
export async function translateFast(
  text: string,
  from: SpeakLang,
  to: SpeakLang,
  onProgress?: TranslateProgress,
): Promise<string> {
  if (from === to) return text
  const trimmed = text.trim()
  if (!trimmed) return text

  const chromeResult = await translateWithChromeBuiltIn(trimmed, from, to, onProgress)
  if (chromeResult) return chromeResult

  return translateWithGoogleGtx(trimmed, from, to, onProgress)
}
