const INJECTED_VERSION_KEY = '__whispyflowVersion'

export function prepareInjection(version: string): boolean {
  const win = window as Window & { [INJECTED_VERSION_KEY]?: string }
  if (win[INJECTED_VERSION_KEY] === version) return false

  win[INJECTED_VERSION_KEY] = version
  document.getElementById('whispyflow-fab')?.remove()
  document.getElementById('whispyflow-overlay-host')?.remove()
  return true
}

export function isExtensionValid(): boolean {
  try {
    return Boolean(chrome.runtime?.id)
  } catch {
    return false
  }
}

export function isContextInvalidatedError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : String(error)
  return message.includes('Extension context invalidated')
}

export function isShortcutEvent(event: KeyboardEvent): boolean {
  if (event.repeat || event.altKey) return false

  const key = event.key.toLowerCase()
  if (key !== 'u') return false

  const isMac = navigator.platform.toUpperCase().includes('MAC')
  return isMac
    ? event.metaKey && event.shiftKey && !event.ctrlKey
    : event.ctrlKey && event.shiftKey && !event.metaKey
}
