import { getSettings, saveSettings } from '../shared/storage'

const versionEl = document.getElementById('version')
if (versionEl) versionEl.textContent = `v${chrome.runtime.getManifest().version}`

document.getElementById('options-link')?.addEventListener('click', (event) => {
  event.preventDefault()
  void chrome.runtime.openOptionsPage()
})

const showFabCheckbox = document.getElementById('show-fab') as HTMLInputElement | null

void getSettings().then((settings) => {
  if (showFabCheckbox) showFabCheckbox.checked = settings.showFab
})

showFabCheckbox?.addEventListener('change', () => {
  void getSettings().then((settings) =>
    saveSettings({ ...settings, showFab: showFabCheckbox.checked }),
  )
})

const statusEl = document.getElementById('status')
const toggleBtn = document.getElementById('toggle-btn')

toggleBtn?.addEventListener('click', async () => {
  if (statusEl) statusEl.textContent = 'Starting…'
  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
    if (!tab?.id) {
      if (statusEl) statusEl.textContent = 'Open a webpage first'
      return
    }
    await chrome.tabs.sendMessage(tab.id, { type: 'LOCAL_TOGGLE' })
    if (statusEl) statusEl.textContent = 'Check the page for the listening pill'
    window.close()
  } catch (error) {
    if (statusEl) {
      statusEl.textContent = error instanceof Error ? error.message : 'Failed — refresh the page'
    }
  }
})
