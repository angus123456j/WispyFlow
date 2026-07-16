import {
  resolveChineseVoice,
  type ChineseVoiceId,
} from '../shared/chinese-voices'
import { setOverlayAmplitude } from './overlay'

let currentUtterance: SpeechSynthesisUtterance | null = null
let speakGeneration = 0
let pulseRaf = 0
let boundaryBoost = 0

function stopSyntheticLevels(): void {
  cancelAnimationFrame(pulseRaf)
  pulseRaf = 0
  boundaryBoost = 0
  setOverlayAmplitude(0.28)
}

/**
 * Chrome speechSynthesis has no waveform API — approximate energy from
 * word boundaries + a soft speech-like envelope while uttering.
 */
function startSyntheticLevels(generation: number): void {
  stopSyntheticLevels()
  const start = performance.now()

  const tick = () => {
    if (generation !== speakGeneration) return
    const t = (performance.now() - start) / 1000
    boundaryBoost *= 0.88
    const envelope =
      0.32 +
      0.28 * Math.abs(Math.sin(t * 6.2)) +
      0.18 * Math.abs(Math.sin(t * 13.1)) +
      boundaryBoost
    setOverlayAmplitude(Math.min(1.55, envelope))
    pulseRaf = requestAnimationFrame(tick)
  }

  pulseRaf = requestAnimationFrame(tick)
}

export function stopChineseSpeech(): void {
  speakGeneration += 1
  currentUtterance = null
  stopSyntheticLevels()
  try {
    speechSynthesis.cancel()
  } catch {
    // ignore
  }
}

function waitForVoices(timeoutMs = 1500): Promise<SpeechSynthesisVoice[]> {
  const existing = speechSynthesis.getVoices()
  if (existing.length > 0) return Promise.resolve(existing)

  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(speechSynthesis.getVoices()), timeoutMs)
    const onChange = () => {
      window.clearTimeout(timer)
      speechSynthesis.removeEventListener('voiceschanged', onChange)
      resolve(speechSynthesis.getVoices())
    }
    speechSynthesis.addEventListener('voiceschanged', onChange)
  })
}

export async function speakChinese(
  text: string,
  preferred: ChineseVoiceId,
  speed: number,
): Promise<void> {
  const generation = ++speakGeneration
  currentUtterance = null
  try {
    speechSynthesis.cancel()
  } catch {
    // ignore
  }

  const voices = await waitForVoices()
  if (generation !== speakGeneration) return

  const voice = resolveChineseVoice(voices, preferred)
  if (!voice) {
    throw new Error(
      'Chinese voice not found. Install Google 普通话 / 國語 or Meijia in Chrome/macOS speech settings.',
    )
  }

  await new Promise<void>((resolve, reject) => {
    if (generation !== speakGeneration) {
      resolve()
      return
    }

    const utter = new SpeechSynthesisUtterance(text)
    utter.voice = voice
    utter.lang = voice.lang
    utter.rate = Math.min(1.4, Math.max(0.7, speed))
    currentUtterance = utter

    startSyntheticLevels(generation)
    utter.onboundary = () => {
      if (generation === speakGeneration) boundaryBoost = 0.55
    }

    utter.onend = () => {
      if (currentUtterance === utter) currentUtterance = null
      stopSyntheticLevels()
      resolve()
    }
    utter.onerror = (event) => {
      stopSyntheticLevels()
      if (event.error === 'canceled' || event.error === 'interrupted') {
        resolve()
        return
      }
      reject(new Error(`Chinese speech failed: ${event.error}`))
    }

    speechSynthesis.resume()
    speechSynthesis.speak(utter)
  })
}
