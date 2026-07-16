import { getSettings, saveSettings } from '../shared/storage'
import { LANGUAGES, TTS_VOICES } from '../shared/types'
import type { Language, ModelSize, TtsVoiceId } from '../shared/types'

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
    (voice) =>
      `<label><input type="radio" name="ttsVoice" value="${voice.id}" ${voice.id === 'af_heart' ? 'checked' : ''} /> ${voice.name} · ${voice.gender} · ${voice.region}</label>`,
  ).join('')
}

const speedEl = document.getElementById('tts-speed') as HTMLInputElement | null
const speedLabel = document.getElementById('tts-speed-label')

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

async function persist(): Promise<void> {
  const current = await getSettings()
  await saveSettings({
    ...current,
    language: selectedLanguage(),
    model: selectedModel(),
    ttsVoice: selectedVoice(),
    ttsSpeed: speedEl ? Number(speedEl.value) : current.ttsSpeed,
  })
  status.textContent = 'Settings saved'
  setTimeout(() => {
    status.textContent = ''
  }, 2000)
}

document.querySelectorAll('input[name="language"], input[name="model"], input[name="ttsVoice"]').forEach((input) => {
  input.addEventListener('change', () => void persist())
})

speedEl?.addEventListener('input', () => {
  if (speedLabel) speedLabel.textContent = `${Number(speedEl.value).toFixed(2)}×`
})
speedEl?.addEventListener('change', () => void persist())

void loadSettings()
