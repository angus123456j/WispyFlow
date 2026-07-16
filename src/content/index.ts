import type { Message } from '../shared/messages'
import type { Language, Settings } from '../shared/types'
import { isContextInvalidatedError, isExtensionValid, isShortcutEvent, isReadAloudShortcut, isStopSpeakingShortcut, prepareInjection } from '../shared/constants'
import { getSettings, saveSettings } from '../shared/storage'
import { resolveSpeakPlan } from '../shared/lang'
import {
  startMicCapture,
  stopMicCapture,
  recordingActive,
  drainPcm,
  bufferedSeconds,
  setMicLevelListener,
  TARGET_RATE,
} from './audio-recorder'
import { float32ToWav } from '../offscreen/wav'
import {
  createOverlay,
  updateOverlay,
  hideOverlay,
  showToast,
  createWidget,
  updateWidgetLanguage,
  setFabRecording,
  setOverlayAmplitude,
  startSpeakEnvelope,
  stopSpeakEnvelope,
} from './overlay'
import { insertTextAtCursor } from './insert-text'
import { speakChinese, stopChineseSpeech } from './chinese-speak'
import { captureLocalSelection, needsCopyFallback, armCopyCapture } from './capture-selection'

const EXTENSION_VERSION = chrome.runtime.getManifest().version
const REFRESH_HINT = 'WhispyFlow was reloaded — refresh this page (⌘R) to reconnect'
const CHUNK_SECONDS = 4
const MIN_CHUNK_SECONDS = 0.3

const IS_BLANK_SUBFRAME = window.top !== window.self && location.href === 'about:blank'

if (IS_BLANK_SUBFRAME && prepareInjection(EXTENSION_VERSION)) {
  // Google Docs (and similar) focus a hidden about:blank iframe for keyboard
  // input. Forward shortcuts to the top frame, which owns the session.
  window.addEventListener(
    'keydown',
    (event) => {
      if (isStopSpeakingShortcut(event)) {
        event.preventDefault()
        event.stopPropagation()
        window.top?.postMessage({ __whispyflow: 'stop-speaking' }, '*')
        return
      }

      if (isReadAloudShortcut(event)) {
        event.preventDefault()
        event.stopPropagation()
        // Docs may keep a DOM selection in this iframe — send it along when present.
        const selected = (window.getSelection()?.toString() ?? '').trim()
        window.top?.postMessage({ __whispyflow: 'read-aloud', text: selected }, '*')
        return
      }

      if (!isShortcutEvent(event)) return
      event.preventDefault()
      event.stopPropagation()
      window.top?.postMessage({ __whispyflow: 'hold-start' }, '*')
    },
    true,
  )

  window.addEventListener(
    'keyup',
    (event) => {
      const key = event.key ?? ''
      if (key.toLowerCase() === 'u' || key === 'Meta' || key === 'Shift' || key === 'Control') {
        window.top?.postMessage({ __whispyflow: 'hold-end' }, '*')
      }
    },
    true,
  )

  window.addEventListener('blur', () => {
    window.top?.postMessage({ __whispyflow: 'hold-end' }, '*')
  })
} else if (prepareInjection(EXTENSION_VERSION)) {
  let overlayHost: HTMLElement | null = null
  let sessionActive = false
  let starting = false
  let releaseAfterStart = false
  let holdSession = false
  let streamTimer: number | null = null
  let insertedAny = false
  let clipboardBuffer = ''
  let queue: Promise<void> = Promise.resolve()
  let speaking = false
  let copyArm: { cancel: () => void } | null = null
  let pendingCopyResolve: ((text: string) => void) | null = null

  function ensureOverlay(): void {
    if (overlayHost) return
    overlayHost = createOverlay()
    document.documentElement.appendChild(overlayHost)
  }

  async function captureSelection(): Promise<string> {
    return captureLocalSelection()
  }

  function resolvePendingCopy(text: string): boolean {
    if (!pendingCopyResolve) return false
    const resolve = pendingCopyResolve
    pendingCopyResolve = null
    copyArm?.cancel()
    copyArm = null
    resolve(text)
    return true
  }

  /** Drive PDF: wait for the next real ⌘C (viewer only exposes text that way). */
  async function captureViaArmedCopy(): Promise<string> {
    resolvePendingCopy('')
    ensureOverlay()
    updateOverlay('speaking', 'Press ⌘C to speak…')
    showToast(overlayHost, 'Drive PDF: press ⌘C now to speak the highlight')

    void chrome.runtime.sendMessage({ type: 'ARM_COPY_SPEAK' } satisfies Message).catch(() => {})

    return new Promise<string>((resolve) => {
      pendingCopyResolve = resolve
      const local = armCopyCapture(12_000)
      copyArm = local
      void local.promise.then((text) => {
        if (!resolvePendingCopy(text)) return
        if (!text) {
          updateOverlay('idle')
          setTimeout(() => hideOverlay(overlayHost), 300)
          showToast(overlayHost, 'No copy detected — highlight, ⌘⇧Space, then ⌘C')
        }
      })
    })
  }

  /** Child frames: listen for Drive's ⌘C and forward text to the top frame. */
  function armCopyInThisFrame(): void {
    const local = armCopyCapture(12_000)
    void local.promise.then((text) => {
      if (!text) return
      if (window.top === window.self) {
        if (!resolvePendingCopy(text)) void startReadAloud(text)
        return
      }
      void chrome.runtime
        .sendMessage({ type: 'SELECTION_FROM_COPY', text } satisfies Message)
        .catch(() => {})
    })
  }

  async function startReadAloud(explicitText?: string): Promise<void> {
    if (sessionActive || starting) {
      ensureOverlay()
      showToast(overlayHost, 'Finish dictation first')
      return
    }

    let text = (explicitText?.trim() || (await captureSelection())).trim()
    if (!text && needsCopyFallback()) {
      text = (await captureViaArmedCopy()).trim()
    }
    if (!text) {
      ensureOverlay()
      showToast(
        overlayHost,
        needsCopyFallback()
          ? 'Couldn’t read this PDF selection — open outside Drive, or use ⌘⇧Space then ⌘C'
          : 'Select some text first, then press ⌘⇧Space',
      )
      return
    }

    speaking = true
    ensureOverlay()
    updateOverlay('speaking', 'Starting…')

    try {
      const settings = await getSettings()
      const plan = resolveSpeakPlan(text, settings.ttsOutputLang)
      let speakText = text

      if (plan.needsTranslation) {
        updateOverlay(
          'speaking',
          plan.speakLang === 'en' ? 'Translating to English…' : 'Translating to Chinese…',
        )
        const translated = (await chrome.runtime.sendMessage({
          type: 'TRANSLATE_TEXT',
          text,
          from: plan.sourceLang,
          to: plan.speakLang,
        } satisfies Message)) as { text?: string; error?: string }

        if (translated?.error) {
          showError(translated.error)
          speaking = false
          return
        }
        speakText = (translated?.text ?? '').trim()
        if (!speakText) {
          showError('Translation returned empty text')
          speaking = false
          return
        }
      }

      if (plan.speakLang === 'zh') {
        updateOverlay('speaking', 'Speaking Chinese…')
        // Stop any leftover Kokoro audio from a previous read.
        void chrome.runtime.sendMessage({ type: 'STOP_SPEAKING' } satisfies Message).catch(() => {})
        await speakChinese(speakText, settings.ttsChineseVoice, settings.ttsSpeed)
        speaking = false
        updateOverlay('idle')
        setTimeout(() => hideOverlay(overlayHost), 300)
        return
      }

      const result = (await chrome.runtime.sendMessage({
        type: 'SPEAK_TEXT',
        text: speakText,
        voice: settings.ttsVoice,
        speed: settings.ttsSpeed,
      } satisfies Message)) as { ok?: boolean; error?: string }

      // Background acks immediately; SPEAK_STARTED / SPEAK_DONE drive the UI after this.
      if (result?.error) {
        showError(result.error)
        speaking = false
      }
    } catch (error) {
      speaking = false
      if (isContextInvalidatedError(error)) {
        handleDisconnected()
        return
      }
      showError(error instanceof Error ? error.message : 'Read-aloud failed')
    }
  }

  async function stopReadAloud(): Promise<void> {
    speaking = false
    copyArm?.cancel()
    copyArm = null
    stopSpeakEnvelope()
    stopChineseSpeech()
    try {
      await chrome.runtime.sendMessage({ type: 'STOP_SPEAKING' } satisfies Message)
    } catch {
      // ignore
    }
    updateOverlay('idle')
    setTimeout(() => hideOverlay(overlayHost), 300)
  }

  function showError(message: string): void {
    ensureOverlay()
    updateOverlay('idle')
    showToast(overlayHost, message)
    setFabRecording(false)
  }

  function handleDisconnected(): void {
    showError(REFRESH_HINT)
    document.getElementById('whispyflow-fab')?.remove()
  }

  async function transcribeAndInsert(pcm: Float32Array): Promise<void> {
    if (pcm.length < TARGET_RATE * MIN_CHUNK_SECONDS) return

    const settings = await getSettings()
    const wavBlob = float32ToWav(pcm, TARGET_RATE)
    const buffer = await wavBlob.arrayBuffer()

    const response = (await chrome.runtime.sendMessage({
      type: 'TRANSCRIBE_AUDIO',
      audio: Array.from(new Uint8Array(buffer)),
      language: settings.language,
      model: settings.model,
    } satisfies Message)) as { text?: string; error?: string } | undefined

    if (response?.error) {
      ensureOverlay()
      showToast(overlayHost, response.error)
      return
    }

    const text = (response?.text ?? '').trim()
    if (!text) return

    const inserted = insertTextAtCursor(text + ' ')
    if (inserted) {
      insertedAny = true
    } else {
      clipboardBuffer += text + ' '
    }
  }

  function enqueuePcm(pcm: Float32Array): Promise<void> {
    queue = queue
      .then(() => transcribeAndInsert(pcm))
      .catch((error: unknown) => {
        if (isContextInvalidatedError(error)) {
          handleDisconnected()
          return
        }
        ensureOverlay()
        showToast(overlayHost, error instanceof Error ? error.message : 'Transcription failed')
      })
    return queue
  }

  async function startSession(): Promise<void> {
    if (sessionActive || starting) return

    if (!isExtensionValid()) {
      handleDisconnected()
      return
    }

    starting = true
    ensureOverlay()
    updateOverlay('loading')
    setFabRecording(true)

    try {
      setMicLevelListener((level) => setOverlayAmplitude(level))
      await startMicCapture()
      sessionActive = true
      insertedAny = false
      clipboardBuffer = ''
      updateOverlay('recording')

      streamTimer = window.setInterval(() => {
        if (recordingActive() && bufferedSeconds() >= CHUNK_SECONDS) {
          void enqueuePcm(drainPcm())
        }
      }, 500)
    } catch (error) {
      setFabRecording(false)
      if (isContextInvalidatedError(error)) {
        handleDisconnected()
      } else {
        showError(error instanceof Error ? error.message : 'Microphone access failed')
      }
    } finally {
      starting = false
      if (releaseAfterStart) {
        releaseAfterStart = false
        void endSession()
      }
    }
  }

  async function endSession(): Promise<void> {
    if (starting) {
      releaseAfterStart = true
      return
    }
    if (!sessionActive) return

    sessionActive = false
    holdSession = false

    if (streamTimer !== null) {
      clearInterval(streamTimer)
      streamTimer = null
    }

    setFabRecording(false)
    setMicLevelListener(null)
    updateOverlay('transcribing')

    try {
      const tail = await stopMicCapture()
      await enqueuePcm(tail)
      await queue

      if (clipboardBuffer.trim()) {
        await navigator.clipboard.writeText(clipboardBuffer.trim())
        showToast(overlayHost, 'Copied to clipboard — no text field focused')
      } else if (!insertedAny) {
        showToast(overlayHost, 'No speech detected')
      }
    } catch (error) {
      if (isContextInvalidatedError(error)) {
        handleDisconnected()
        return
      }
      showError(error instanceof Error ? error.message : 'Dictation failed')
      return
    } finally {
      clipboardBuffer = ''
    }

    updateOverlay('idle')
    setTimeout(() => hideOverlay(overlayHost), 400)
  }

  function toggleSession(): void {
    if (sessionActive || starting) {
      void endSession()
    } else {
      void startSession()
    }
  }

  chrome.runtime.onMessage.addListener((message: Message, _sender, sendResponse) => {
    switch (message.type) {
      case 'PING':
        sendResponse({ ok: true })
        break

      case 'LOCAL_TOGGLE':
        toggleSession()
        sendResponse({ ok: true })
        break

      case 'LOCAL_READ_ALOUD':
        void startReadAloud(message.text)
        sendResponse({ ok: true })
        break

      case 'GET_SELECTION':
        void captureLocalSelection().then((text) => {
          sendResponse({ text })
        })
        return true

      case 'ARM_COPY_SPEAK':
        // Top frame already armed inside captureViaArmedCopy; children must arm too.
        if (window.top !== window.self) armCopyInThisFrame()
        sendResponse({ ok: true })
        break

      case 'SELECTION_FROM_COPY':
        if (message.text?.trim()) {
          if (!resolvePendingCopy(message.text.trim())) {
            void startReadAloud(message.text.trim())
          }
        }
        sendResponse({ ok: true })
        break

      case 'LOCAL_STOP_SPEAKING':
        void stopReadAloud()
        sendResponse({ ok: true })
        break

      case 'SPEAK_PROGRESS':
        speaking = true
        ensureOverlay()
        updateOverlay('speaking', message.stage)
        sendResponse({ ok: true })
        break

      case 'SPEAK_STARTED':
        speaking = true
        ensureOverlay()
        updateOverlay('speaking')
        sendResponse({ ok: true })
        break

      case 'SPEAK_ENVELOPE':
        speaking = true
        ensureOverlay()
        startSpeakEnvelope(message.levels, message.durationMs)
        sendResponse({ ok: true })
        break

      case 'SPEAK_DONE':
        speaking = false
        stopSpeakEnvelope()
        updateOverlay('idle')
        setTimeout(() => hideOverlay(overlayHost), 300)
        sendResponse({ ok: true })
        break

      case 'SPEAK_ERROR':
        speaking = false
        stopSpeakEnvelope()
        showError(message.error)
        sendResponse({ ok: true })
        break

      case 'SHOW_TOAST':
        ensureOverlay()
        showToast(overlayHost, message.message)
        sendResponse({ ok: true })
        break
    }

    return false
  })

  // Hold-to-talk: keydown starts, releasing any part of the combo stops.
  window.addEventListener(
    'keydown',
    (event) => {
      if (!isExtensionValid()) return

      if (isStopSpeakingShortcut(event) || (speaking && event.key === 'Escape')) {
        event.preventDefault()
        event.stopPropagation()
        void stopReadAloud()
        return
      }

      if (isReadAloudShortcut(event)) {
        event.preventDefault()
        event.stopPropagation()
        void startReadAloud()
        return
      }

      if (!isShortcutEvent(event)) return
      event.preventDefault()
      event.stopPropagation()
      if (!sessionActive && !starting) {
        holdSession = true
        void startSession()
      }
    },
    true,
  )

  window.addEventListener(
    'keyup',
    (event) => {
      if (!holdSession) return
      const key = event.key ?? ''
      if (key.toLowerCase() === 'u' || key === 'Meta' || key === 'Shift' || key === 'Control') {
        holdSession = false
        void endSession()
      }
    },
    true,
  )

  // Safety net: stop if the window loses focus mid-hold (e.g. Cmd+Tab).
  window.addEventListener('blur', () => {
    if (holdSession) {
      holdSession = false
      void endSession()
    }
  })

  if (window.top === window.self) {
    // Warm Kokoro as soon as a top-level page loads so speak starts faster.
    void chrome.runtime.sendMessage({ type: 'WARMUP_TTS' } satisfies Message).catch(() => {})

    function mountWidget(language: Language): void {
      document.getElementById('whispyflow-fab')?.remove()
      const widget = createWidget(language, {
        onMic: () => toggleSession(),
        onSelectLanguage: (next) => {
          void (async () => {
            const settings = await getSettings()
            await saveSettings({ ...settings, language: next })
            updateWidgetLanguage(next)
          })()
        },
        onHide: () => {
          void (async () => {
            const settings = await getSettings()
            await saveSettings({ ...settings, showFab: false })
            document.getElementById('whispyflow-fab')?.remove()
            ensureOverlay()
            showToast(overlayHost, 'Mic hidden — hold ⌘⇧U to dictate. Re-enable in the WhispyFlow popup.')
          })()
        },
      })
      document.documentElement.appendChild(widget)
    }

    void getSettings().then((settings) => {
      if (settings.showFab) mountWidget(settings.language)
    })

    // React to settings changes from the popup, options page, or other tabs.
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !changes.settings) return
      const next = changes.settings.newValue as Settings | undefined
      if (!next) return

      const existing = document.getElementById('whispyflow-fab')
      if (next.showFab && !existing) {
        mountWidget(next.language)
      } else if (!next.showFab && existing) {
        existing.remove()
      } else if (next.showFab) {
        updateWidgetLanguage(next.language)
      }
    })

    // Events forwarded from hidden input iframes (Google Docs).
    window.addEventListener('message', (event) => {
      const data = event.data as { __whispyflow?: string; text?: string } | null
      const flag = data?.__whispyflow
      if (flag === 'hold-start' && !sessionActive && !starting) {
        holdSession = true
        void startSession()
      } else if (flag === 'hold-end' && holdSession) {
        holdSession = false
        void endSession()
      } else if (flag === 'read-aloud') {
        void startReadAloud(data?.text)
      } else if (flag === 'stop-speaking') {
        void stopReadAloud()
      }
    })
  }
}
