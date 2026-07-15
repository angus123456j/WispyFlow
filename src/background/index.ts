import type { Message } from '../shared/messages'
import type { Language, ModelSize } from '../shared/types'
import {
  clearBadge,
  getActiveTabId,
  sendToAllFrames,
  sendToFrame,
  setBadge,
} from './tab-utils'

const OFFSCREEN_URL = 'src/offscreen/index.html'
const OFFSCREEN_REASONS = chrome.offscreen.Reason.BLOBS

let offscreenReadyResolve: (() => void) | null = null

function waitForOffscreenReady(timeoutMs = 15_000): Promise<void> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('Speech engine timed out')), timeoutMs)
    offscreenReadyResolve = () => {
      clearTimeout(timer)
      resolve()
    }
  })
}

async function getOffscreenContexts(): Promise<chrome.runtime.ExtensionContext[]> {
  if (!chrome.runtime.getContexts) return []
  try {
    return await chrome.runtime.getContexts({
      contextTypes: [chrome.runtime.ContextType.OFFSCREEN_DOCUMENT],
      documentUrls: [chrome.runtime.getURL(OFFSCREEN_URL)],
    })
  } catch {
    return []
  }
}

async function ensureOffscreenDocument(): Promise<void> {
  const existing = await getOffscreenContexts()
  if (existing.length > 0) return

  const ready = waitForOffscreenReady()
  try {
    await chrome.offscreen.createDocument({
      url: OFFSCREEN_URL,
      reasons: [OFFSCREEN_REASONS],
      justification: 'Run local Whisper speech-to-text transcription',
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (!message.toLowerCase().includes('single offscreen')) throw error
  }
  await ready
}

async function closeOffscreenDocument(): Promise<void> {
  try {
    const existing = await getOffscreenContexts()
    if (existing.length > 0) await chrome.offscreen.closeDocument()
  } catch {
    // already closed
  }
}

async function transcribeInOffscreen(
  audio: number[],
  language: Language,
  model: ModelSize,
): Promise<{ text?: string; error?: string }> {
  await ensureOffscreenDocument()

  return chrome.runtime.sendMessage({
    type: 'TRANSCRIBE_IN_OFFSCREEN',
    audio,
    language,
    model,
  } satisfies Message) as Promise<{ text?: string; error?: string }>
}

chrome.commands.onCommand.addListener(async () => {
  const tabId = await getActiveTabId()
  if (!tabId) {
    setBadge('!', '#dc2626')
    return
  }
  try {
    await sendToFrame(tabId, 0, { type: 'LOCAL_TOGGLE' })
  } catch {
    setBadge('!', '#dc2626')
  }
})

chrome.runtime.onInstalled.addListener(() => {
  void chrome.action.setBadgeText({ text: 'OK' })
  void chrome.action.setBadgeBackgroundColor({ color: '#16a34a' })
  setTimeout(() => clearBadge(), 4000)
})

let requesterTabId: number | null = null
let lastProgressSent = 0

chrome.runtime.onMessage.addListener((message: Message, sender, sendResponse) => {
  switch (message.type) {
    case 'TRANSCRIBE_AUDIO':
      requesterTabId = sender.tab?.id ?? null
      void (async () => {
        setBadge('…', '#d97706')
        try {
          const result = await transcribeInOffscreen(
            message.audio,
            message.language,
            message.model,
          )
          sendResponse(result)
        } catch (error) {
          sendResponse({
            error: error instanceof Error ? error.message : 'Transcription failed',
          })
        } finally {
          clearBadge()
          // Keep the offscreen document open so the model stays loaded
          // and the next dictation is fast.
        }
      })()
      return true

    case 'OFFSCREEN_READY':
      offscreenReadyResolve?.()
      offscreenReadyResolve = null
      sendResponse({ ok: true })
      break

    case 'OFFSCREEN_PROGRESS': {
      const now = Date.now()
      if (requesterTabId && now - lastProgressSent > 1000) {
        lastProgressSent = now
        void sendToAllFrames(requesterTabId, {
          type: 'SHOW_TOAST',
          message: `Downloading speech model… ${Math.round(message.progress * 100)}% (first time only)`,
        })
      }
      sendResponse({ ok: true })
      break
    }
  }

  return false
})

self.addEventListener('unhandledrejection', (event) => {
  console.error('[WhispyFlow] Unhandled error:', event.reason)
})
