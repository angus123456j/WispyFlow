import type { Message } from '../shared/messages'
import type { Language, ModelSize, TtsVoiceId } from '../shared/types'
import { translateFast } from '../shared/translate-fast'
import {
  clearBadge,
  collectSelectionFromTab,
  getActiveTabId,
  sendToAllFrames,
  sendToFrame,
  setBadge,
} from './tab-utils'

const OFFSCREEN_URL = 'src/offscreen/index.html'
const OFFSCREEN_REASONS: chrome.offscreen.Reason[] = [
  chrome.offscreen.Reason.BLOBS,
  chrome.offscreen.Reason.AUDIO_PLAYBACK,
]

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
      reasons: OFFSCREEN_REASONS,
      justification: 'Run local Whisper transcription and Kokoro text-to-speech',
    })
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error)
    if (!message.toLowerCase().includes('single offscreen')) throw error
  }
  await ready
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

async function speakInOffscreen(text: string, voice: TtsVoiceId, speed: number): Promise<void> {
  await ensureOffscreenDocument()
  // Fire-and-forget — audio + SPEAK_* lifecycle messages report progress.
  void chrome.runtime.sendMessage({
    type: 'SPEAK_IN_OFFSCREEN',
    text,
    voice,
    speed,
  } satisfies Message).catch((error: unknown) => {
    const err = error instanceof Error ? error.message : 'Speech failed'
    if (speakTabId) {
      void sendToAllFrames(speakTabId, { type: 'SPEAK_ERROR', error: err })
    }
  })
}

async function stopSpeakingInOffscreen(): Promise<void> {
  const existing = await getOffscreenContexts()
  if (existing.length === 0) return
  await chrome.runtime.sendMessage({ type: 'STOP_SPEAKING_IN_OFFSCREEN' } satisfies Message)
}

const KEEP_ALIVE_ALARM = 'whispyflow-keep-offscreen'

function scheduleKeepAlive(): void {
  void chrome.alarms.create(KEEP_ALIVE_ALARM, { periodInMinutes: 0.4 })
}

chrome.alarms.onAlarm.addListener((alarm) => {
  if (alarm.name !== KEEP_ALIVE_ALARM) return
  // Re-create the offscreen doc if Chrome tore it down — keeps Kokoro warm.
  void (async () => {
    try {
      await ensureOffscreenDocument()
      await chrome.runtime.sendMessage({ type: 'WARMUP_TTS_IN_OFFSCREEN' } satisfies Message)
    } catch {
      // ignore
    }
  })()
})

chrome.commands.onCommand.addListener(async (command) => {
  const tabId = await getActiveTabId()
  if (!tabId) {
    setBadge('!', '#dc2626')
    return
  }
  try {
    if (command === 'read-aloud') {
      // Drive PDF / Docs often keep the highlight in a nested frame — collect first.
      const text = await collectSelectionFromTab(tabId)
      await sendToFrame(tabId, 0, { type: 'LOCAL_READ_ALOUD', text } satisfies Message)
    } else if (command === 'stop-speaking') {
      await sendToFrame(tabId, 0, { type: 'LOCAL_STOP_SPEAKING' })
    } else {
      await sendToFrame(tabId, 0, { type: 'LOCAL_TOGGLE' })
    }
  } catch {
    setBadge('!', '#dc2626')
  }
})

chrome.runtime.onInstalled.addListener(() => {
  void chrome.action.setBadgeText({ text: 'OK' })
  void chrome.action.setBadgeBackgroundColor({ color: '#16a34a' })
  setTimeout(() => clearBadge(), 4000)
  scheduleKeepAlive()
  void ensureOffscreenDocument().catch(() => {})
})

chrome.runtime.onStartup.addListener(() => {
  scheduleKeepAlive()
  void ensureOffscreenDocument().catch(() => {})
})

let requesterTabId: number | null = null
let speakTabId: number | null = null
let lastProgressSent = 0

/** Content tabs + options/popup pages listening for speak lifecycle. */
function notifySpeakLifecycle(message: Message): void {
  if (speakTabId) void sendToAllFrames(speakTabId, message)
  // Options page voice samples (no tab id) — ignore errors if nobody is listening.
  void chrome.runtime.sendMessage(message).catch(() => {})
}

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
        }
      })()
      return true

    case 'SPEAK_TEXT':
      speakTabId = sender.tab?.id ?? null
      setBadge('♪', '#D04EEA')
      // Acknowledge immediately — don't block the content script until audio ends.
      void speakInOffscreen(message.text, message.voice, message.speed).finally(() => {
        // Badge clears on SPEAK_DONE / SPEAK_ERROR via those handlers
      })
      sendResponse({ ok: true })
      return false

    case 'TRANSLATE_TEXT':
      speakTabId = sender.tab?.id ?? speakTabId
      void (async () => {
        setBadge('文', '#D04EEA')
        try {
          const tabId = speakTabId
          const text = await translateFast(message.text, message.from, message.to, (stage, progress) => {
            if (tabId) {
              void sendToAllFrames(tabId, {
                type: 'SPEAK_PROGRESS',
                stage,
                progress,
              })
            }
            void chrome.runtime
              .sendMessage({ type: 'SPEAK_PROGRESS', stage, progress } satisfies Message)
              .catch(() => {})
          })
          sendResponse({ text })
        } catch (error) {
          sendResponse({
            error: error instanceof Error ? error.message : 'Translation failed',
          })
        } finally {
          clearBadge()
        }
      })()
      return true

    case 'STOP_SPEAKING':
      void (async () => {
        await stopSpeakingInOffscreen()
        clearBadge()
        sendResponse({ ok: true })
      })()
      return true

    case 'SPEAK_STARTED':
      sendResponse({ ok: true })
      notifySpeakLifecycle(message)
      break

    case 'SPEAK_DONE':
      clearBadge()
      sendResponse({ ok: true })
      notifySpeakLifecycle(message)
      break

    case 'SPEAK_ERROR':
      clearBadge()
      sendResponse({ ok: true })
      notifySpeakLifecycle(message)
      break

    case 'SPEAK_PROGRESS':
      sendResponse({ ok: true })
      notifySpeakLifecycle(message)
      break

    case 'SPEAK_ENVELOPE':
      sendResponse({ ok: true })
      notifySpeakLifecycle(message)
      break

    case 'ARM_COPY_SPEAK':
      sendResponse({ ok: true })
      void (async () => {
        const tabId = speakTabId ?? (await getActiveTabId())
        if (tabId) void sendToAllFrames(tabId, { type: 'ARM_COPY_SPEAK' } satisfies Message)
      })()
      break

    case 'SELECTION_FROM_COPY':
      sendResponse({ ok: true })
      void (async () => {
        const tabId = speakTabId ?? (await getActiveTabId())
        if (!tabId || !message.text?.trim()) return
        // Unblock the top frame's armed waiter (don't start a second read-aloud).
        await sendToFrame(tabId, 0, {
          type: 'SELECTION_FROM_COPY',
          text: message.text.trim(),
        } satisfies Message)
      })()
      break

    case 'WARMUP_TTS':
      void (async () => {
        try {
          await ensureOffscreenDocument()
          await chrome.runtime.sendMessage({ type: 'WARMUP_TTS_IN_OFFSCREEN' } satisfies Message)
        } catch {
          // ignore warmup failures
        }
        sendResponse({ ok: true })
      })()
      return true

    case 'OFFSCREEN_READY':
      offscreenReadyResolve?.()
      offscreenReadyResolve = null
      sendResponse({ ok: true })
      break

    case 'OFFSCREEN_PROGRESS': {
      const now = Date.now()
      const targetTab = speakTabId ?? requesterTabId
      if (targetTab && now - lastProgressSent > 1000) {
        lastProgressSent = now
        const label =
          (message.stage ?? '').toLowerCase().includes('voice')
            ? `Downloading voice model… ${Math.round(message.progress * 100)}% (first time only)`
            : `Downloading speech model… ${Math.round(message.progress * 100)}% (first time only)`
        void sendToAllFrames(targetTab, {
          type: 'SHOW_TOAST',
          message: label,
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
