import type { Message } from '../shared/messages'

function contentScriptFiles(): string[] {
  const manifest = chrome.runtime.getManifest()
  return manifest.content_scripts?.[0]?.js ?? []
}

async function getFrameIds(tabId: number): Promise<number[]> {
  try {
    const frames = await chrome.webNavigation.getAllFrames({ tabId })
    if (!frames?.length) return [0]
    return frames
      .map((frame) => frame.frameId)
      .filter((frameId): frameId is number => frameId !== undefined)
  } catch {
    return [0]
  }
}

async function pingFrame(tabId: number, frameId: number): Promise<boolean> {
  try {
    await chrome.tabs.sendMessage(tabId, { type: 'PING' } satisfies Message, { frameId })
    return true
  } catch {
    return false
  }
}

export async function ensureContentScript(tabId: number): Promise<void> {
  const frameIds = await getFrameIds(tabId)
  const pingResults = await Promise.all(frameIds.map((frameId) => pingFrame(tabId, frameId)))
  if (pingResults.some(Boolean)) return

  const files = contentScriptFiles()
  if (files.length === 0) {
    throw new Error('WhispyFlow content script missing from manifest')
  }

  await chrome.scripting.executeScript({
    target: { tabId, allFrames: true },
    files,
  })
}

export async function sendToAllFrames(tabId: number, message: Message): Promise<void> {
  await ensureContentScript(tabId)
  const frameIds = await getFrameIds(tabId)
  const results = await Promise.allSettled(
    frameIds.map((frameId) => chrome.tabs.sendMessage(tabId, message, { frameId })),
  )

  if (results.every((result) => result.status === 'rejected')) {
    throw new Error('Could not reach this page — refresh the tab and try again')
  }
}

export async function sendToFrame(
  tabId: number,
  frameId: number,
  message: Message,
): Promise<void> {
  await ensureContentScript(tabId)
  await chrome.tabs.sendMessage(tabId, message, { frameId })
}

export async function getActiveTabId(): Promise<number | null> {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true })
  if (!tab?.id) return null

  const url = tab.url ?? ''
  if (
    url.startsWith('chrome://') ||
    url.startsWith('chrome-extension://') ||
    url.startsWith('edge://') ||
    url.startsWith('about:')
  ) {
    return null
  }

  return tab.id
}

export function setBadge(text: string, color = '#2563eb'): void {
  void chrome.action.setBadgeText({ text })
  void chrome.action.setBadgeBackgroundColor({ color })
}

export function clearBadge(): void {
  void chrome.action.setBadgeText({ text: '' })
}
