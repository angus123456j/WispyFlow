import { getSettings, saveSettings } from '../shared/storage'
import { LANGUAGES } from '../shared/types'
import type { Language, ModelSize } from '../shared/types'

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
}

function selectedLanguage(): Language {
  const checked = document.querySelector<HTMLInputElement>('input[name="language"]:checked')
  return (checked?.value as Language) ?? 'auto'
}

function selectedModel(): ModelSize {
  const checked = document.querySelector<HTMLInputElement>('input[name="model"]:checked')
  return (checked?.value as ModelSize) ?? 'whisper-base'
}

async function persist(): Promise<void> {
  const current = await getSettings()
  await saveSettings({
    ...current,
    language: selectedLanguage(),
    model: selectedModel(),
  })
  status.textContent = 'Settings saved'
  setTimeout(() => {
    status.textContent = ''
  }, 2000)
}

document.querySelectorAll('input[name="language"], input[name="model"]').forEach((input) => {
  input.addEventListener('change', () => void persist())
})

void loadSettings()
