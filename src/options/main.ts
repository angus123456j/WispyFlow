import { getSettings, saveSettings } from '../shared/storage'
import { LANGUAGES, TTS_VOICES, CHINESE_VOICES, resolveChineseVoice } from '../shared/types'
import type { ChineseVoiceId, Language, ModelSize, TtsOutputMode, TtsVoiceId } from '../shared/types'
import type { Message } from '../shared/messages'

const SAMPLE_EN =
  'Hi, this is WhispyFlow. Here’s how this English voice sounds.'
const SAMPLE_ZH = '你好，这是 WhispyFlow。这是中文朗读的声音示例。'

const status = document.getElementById('status')!

const languageList = document.getElementById('language-list')
if (languageList) {
  languageList.innerHTML = Object.entries(LANGUAGES)
    .map(
      ([code, info]) =>
        `<label><input type="radio" name="language" value="${code}" ${code === 'auto' ? 'checked' : ''} /> ${info.label}</label>`,
    )
    .join('')
}

const voiceList = document.getElementById('voice-list')
if (voiceList) {
  voiceList.innerHTML = TTS_VOICES.map(
    (voice) => `
      <div class="voice-row">
        <label>
          <input type="radio" name="ttsVoice" value="${voice.id}" ${voice.id === 'af_heart' ? 'checked' : ''} />
          <span>${voice.name} · ${voice.gender} · ${voice.region}</span>
        </label>
        <button type="button" class="sample-btn" data-en-voice="${voice.id}" title="Play sample">▶ Sample</button>
      </div>`,
  ).join('')
}

const chineseVoiceList = document.getElementById('chinese-voice-list')
if (chineseVoiceList) {
  chineseVoiceList.innerHTML = CHINESE_VOICES.map(
    (voice) => `
      <div class="voice-row">
        <label>
          <input type="radio" name="ttsChineseVoice" value="${voice.id}" ${voice.id === 'google-zh-cn' ? 'checked' : ''} />
          <span class="voice-copy">
            <span class="voice-title">${voice.label}</span>
            <span class="note">${voice.hint}</span>
          </span>
        </label>
        <button type="button" class="sample-btn" data-zh-voice="${voice.id}" title="Play sample">▶ Sample</button>
      </div>`,
  ).join('')
}

const speedEl = document.getElementById('tts-speed') as HTMLInputElement | null
const speedLabel = document.getElementById('tts-speed-label')

let previewBusy = false
let chineseUtterance: SpeechSynthesisUtterance | null = null

function setPreviewStatus(message: string, kind: '' | 'busy' | 'err' = '') {
  status.textContent = message
  status.className = `status${kind ? ` ${kind}` : ''}`
}

function setSampleButtonsEnabled(enabled: boolean): void {
  document.querySelectorAll<HTMLButtonElement>('.sample-btn').forEach((btn) => {
    btn.disabled = !enabled
  })
}

function stopChinesePreview(): void {
  chineseUtterance = null
  try {
    speechSynthesis.cancel()
  } catch {
    // ignore
  }
}

async function stopEnglishPreview(): Promise<void> {
  try {
    await chrome.runtime.sendMessage({ type: 'STOP_SPEAKING' } satisfies Message)
  } catch {
    // ignore
  }
}

async function playEnglishSample(voiceId: TtsVoiceId): Promise<void> {
  if (previewBusy) return
  previewBusy = true
  setSampleButtonsEnabled(false)
  stopChinesePreview()
  await stopEnglishPreview()

  const speed = speedEl ? Number(speedEl.value) : 1
  setPreviewStatus(`Playing ${voiceId}… (first Kokoro use may download the model)`, 'busy')

  try {
    const result = (await chrome.runtime.sendMessage({
      type: 'SPEAK_TEXT',
      text: SAMPLE_EN,
      voice: voiceId,
      speed,
    } satisfies Message)) as { ok?: boolean; error?: string }

    if (result?.error) {
      setPreviewStatus(result.error, 'err')
      previewBusy = false
      setSampleButtonsEnabled(true)
    }
    // SPEAK_DONE / SPEAK_ERROR from background finish the preview.
  } catch (error) {
    setPreviewStatus(error instanceof Error ? error.message : 'Sample failed', 'err')
    previewBusy = false
    setSampleButtonsEnabled(true)
  }
}

function waitForVoices(): Promise<SpeechSynthesisVoice[]> {
  const existing = speechSynthesis.getVoices()
  if (existing.length > 0) return Promise.resolve(existing)
  return new Promise((resolve) => {
    const timer = window.setTimeout(() => resolve(speechSynthesis.getVoices()), 1200)
    const onChange = () => {
      window.clearTimeout(timer)
      speechSynthesis.removeEventListener('voiceschanged', onChange)
      resolve(speechSynthesis.getVoices())
    }
    speechSynthesis.addEventListener('voiceschanged', onChange)
  })
}

async function playChineseSample(voiceId: ChineseVoiceId): Promise<void> {
  if (previewBusy) return
  previewBusy = true
  setSampleButtonsEnabled(false)
  stopChinesePreview()
  await stopEnglishPreview()

  const speed = speedEl ? Number(speedEl.value) : 1
  setPreviewStatus('Playing Chinese sample…', 'busy')

  try {
    const voices = await waitForVoices()
    const voice = resolveChineseVoice(voices, voiceId)
    if (!voice) {
      throw new Error('That Chinese voice isn’t installed in Chrome/macOS yet.')
    }

    await new Promise<void>((resolve, reject) => {
      const utter = new SpeechSynthesisUtterance(SAMPLE_ZH)
      utter.voice = voice
      utter.lang = voice.lang
      utter.rate = Math.min(1.4, Math.max(0.7, speed))
      chineseUtterance = utter
      utter.onend = () => {
        if (chineseUtterance === utter) chineseUtterance = null
        resolve()
      }
      utter.onerror = (event) => {
        if (event.error === 'canceled' || event.error === 'interrupted') {
          resolve()
          return
        }
        reject(new Error(event.error))
      }
      speechSynthesis.resume()
      speechSynthesis.speak(utter)
    })

    setPreviewStatus(`Played ${voice.name}`)
  } catch (error) {
    setPreviewStatus(error instanceof Error ? error.message : 'Sample failed', 'err')
  } finally {
    previewBusy = false
    setSampleButtonsEnabled(true)
  }
}

chrome.runtime.onMessage.addListener((message: Message) => {
  if (!previewBusy) return
  if (message.type === 'SPEAK_PROGRESS') {
    setPreviewStatus(message.stage, 'busy')
  }
  if (message.type === 'SPEAK_STARTED') {
    setPreviewStatus('Playing English sample…', 'busy')
  }
  if (message.type === 'SPEAK_DONE') {
    setPreviewStatus('Sample finished')
    previewBusy = false
    setSampleButtonsEnabled(true)
  }
  if (message.type === 'SPEAK_ERROR') {
    setPreviewStatus(message.error, 'err')
    previewBusy = false
    setSampleButtonsEnabled(true)
  }
})

document.querySelectorAll<HTMLButtonElement>('.sample-btn[data-en-voice]').forEach((btn) => {
  btn.addEventListener('click', (event) => {
    event.preventDefault()
    event.stopPropagation()
    const id = btn.dataset.enVoice as TtsVoiceId
    // Also select this voice when sampling
    const radio = document.querySelector<HTMLInputElement>(
      `input[name="ttsVoice"][value="${id}"]`,
    )
    if (radio) {
      radio.checked = true
      void persist()
    }
    void playEnglishSample(id)
  })
})

document.querySelectorAll<HTMLButtonElement>('.sample-btn[data-zh-voice]').forEach((btn) => {
  btn.addEventListener('click', (event) => {
    event.preventDefault()
    event.stopPropagation()
    const id = btn.dataset.zhVoice as ChineseVoiceId
    const radio = document.querySelector<HTMLInputElement>(
      `input[name="ttsChineseVoice"][value="${id}"]`,
    )
    if (radio) {
      radio.checked = true
      void persist()
    }
    void playChineseSample(id)
  })
})

async function loadSettings(): Promise<void> {
  const settings = await getSettings()

  const languageInput = document.querySelector<HTMLInputElement>(
    `input[name="language"][value="${settings.language}"]`,
  )
  if (languageInput) languageInput.checked = true

  const modelInput = document.querySelector<HTMLInputElement>(
    `input[name="model"][value="${settings.model}"]`,
  )
  if (modelInput) modelInput.checked = true

  const voiceInput = document.querySelector<HTMLInputElement>(
    `input[name="ttsVoice"][value="${settings.ttsVoice}"]`,
  )
  if (voiceInput) voiceInput.checked = true

  const outputInput = document.querySelector<HTMLInputElement>(
    `input[name="ttsOutputLang"][value="${settings.ttsOutputLang}"]`,
  )
  if (outputInput) outputInput.checked = true

  const chineseInput = document.querySelector<HTMLInputElement>(
    `input[name="ttsChineseVoice"][value="${settings.ttsChineseVoice}"]`,
  )
  if (chineseInput) chineseInput.checked = true

  if (speedEl) {
    speedEl.value = String(settings.ttsSpeed)
    if (speedLabel) speedLabel.textContent = `${settings.ttsSpeed.toFixed(2)}×`
  }
}

function selectedLanguage(): Language {
  const checked = document.querySelector<HTMLInputElement>('input[name="language"]:checked')
  return (checked?.value as Language) ?? 'auto'
}

function selectedModel(): ModelSize {
  const checked = document.querySelector<HTMLInputElement>('input[name="model"]:checked')
  return (checked?.value as ModelSize) ?? 'whisper-base'
}

function selectedVoice(): TtsVoiceId {
  const checked = document.querySelector<HTMLInputElement>('input[name="ttsVoice"]:checked')
  return (checked?.value as TtsVoiceId) ?? 'af_heart'
}

function selectedOutputLang(): TtsOutputMode {
  const checked = document.querySelector<HTMLInputElement>('input[name="ttsOutputLang"]:checked')
  return (checked?.value as TtsOutputMode) ?? 'auto'
}

function selectedChineseVoice(): ChineseVoiceId {
  const checked = document.querySelector<HTMLInputElement>(
    'input[name="ttsChineseVoice"]:checked',
  )
  return (checked?.value as ChineseVoiceId) ?? 'google-zh-cn'
}

async function persist(): Promise<void> {
  const current = await getSettings()
  await saveSettings({
    ...current,
    language: selectedLanguage(),
    model: selectedModel(),
    ttsVoice: selectedVoice(),
    ttsSpeed: speedEl ? Number(speedEl.value) : current.ttsSpeed,
    ttsOutputLang: selectedOutputLang(),
    ttsChineseVoice: selectedChineseVoice(),
  })
  if (!previewBusy) {
    status.className = 'status'
    status.textContent = 'Settings saved'
    setTimeout(() => {
      if (!previewBusy && status.textContent === 'Settings saved') status.textContent = ''
    }, 2000)
  }
}

document
  .querySelectorAll(
    'input[name="language"], input[name="model"], input[name="ttsVoice"], input[name="ttsOutputLang"], input[name="ttsChineseVoice"]',
  )
  .forEach((input) => {
    input.addEventListener('change', () => void persist())
  })

speedEl?.addEventListener('input', () => {
  if (speedLabel) speedLabel.textContent = `${Number(speedEl.value).toFixed(2)}×`
})
speedEl?.addEventListener('change', () => void persist())

void loadSettings()
