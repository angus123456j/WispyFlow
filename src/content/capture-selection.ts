/**
 * Selection capture for sites where highlight ≠ a normal DOM selection string
 * (Google Drive PDF preview, Google Docs canvas, Chrome PDF embed, nested viewers).
 */

function host(): string {
  try {
    return location.hostname
  } catch {
    return ''
  }
}

/** Drive PDF / Docs / generic PDF viewers need extra fallbacks. */
export function needsCopyFallback(hostname = host()): boolean {
  return (
    hostname.includes('drive.google.com') ||
    hostname.includes('docs.google.com') ||
    hostname.includes('docs.googleusercontent.com') ||
    /\.pdf($|\?)/i.test(location.pathname + location.search) ||
    document.contentType === 'application/pdf' ||
    Boolean(document.querySelector('embed[type="application/pdf"], embed[src*=".pdf"]'))
  )
}

function selectionFrom(doc: Document | null | undefined): string {
  if (!doc) return ''
  try {
    return (doc.getSelection()?.toString() ?? '').trim()
  } catch {
    return ''
  }
}

function selectionFromWindow(): string {
  return (window.getSelection()?.toString() ?? '').trim()
}

function selectionFromDocsIframe(): string {
  const iframe = document.querySelector<HTMLIFrameElement>('iframe.docs-texteventtarget-iframe')
  return selectionFrom(iframe?.contentDocument)
}

function selectionFromIframes(root: Document = document, depth = 0): string {
  if (depth > 6) return ''
  const frames = root.querySelectorAll('iframe')
  for (const frame of frames) {
    try {
      const doc = frame.contentDocument
      if (!doc) continue
      const text = selectionFrom(doc)
      if (text) return text
      const nested = selectionFromIframes(doc, depth + 1)
      if (nested) return nested
    } catch {
      // Cross-origin — other frames report via GET_SELECTION.
    }
  }
  return ''
}

export function getSelectedTextSync(): string {
  return selectionFromWindow() || selectionFromDocsIframe() || selectionFromIframes()
}

async function readClipboard(): Promise<string> {
  try {
    return (await navigator.clipboard.readText()).trim()
  } catch {
    return ''
  }
}

async function writeClipboard(text: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(text)
  } catch {
    // ignore
  }
}

function execCopy(doc: Document): boolean {
  try {
    return doc.execCommand('copy')
  } catch {
    return false
  }
}

export async function copySelectionTransient(): Promise<string> {
  const previous = await readClipboard()
  const docs = new Set<Document>([document])
  const docsIframe = document.querySelector<HTMLIFrameElement>('iframe.docs-texteventtarget-iframe')
  if (docsIframe?.contentDocument) docs.add(docsIframe.contentDocument)
  document.querySelectorAll('iframe').forEach((frame) => {
    try {
      if (frame.contentDocument) docs.add(frame.contentDocument)
    } catch {
      // cross-origin
    }
  })

  for (const doc of docs) {
    if (!execCopy(doc)) continue
    await new Promise((r) => setTimeout(r, 30))
    const copied = await readClipboard()
    if (copied && copied !== previous) {
      if (previous) await writeClipboard(previous)
      return copied
    }
  }

  execCopy(document)
  await new Promise((r) => setTimeout(r, 40))
  const copied = await readClipboard()
  if (previous) await writeClipboard(previous)
  if (copied && copied !== previous) return copied
  return ''
}

/**
 * Chrome's built-in PDF viewer (embed) — postMessage getSelectedText.
 * Works for chrome:// / file PDF tabs; usually NOT Drive's custom preview.
 */
export function captureChromePdfEmbedSelection(timeoutMs = 600): Promise<string> {
  const embed = document.querySelector<HTMLEmbedElement>(
    'embed[type="application/x-google-chrome-pdf"], embed[type="application/pdf"]',
  )
  if (!embed || typeof (embed as unknown as { postMessage?: unknown }).postMessage !== 'function') {
    return Promise.resolve('')
  }

  return new Promise((resolve) => {
    const timer = window.setTimeout(() => {
      window.removeEventListener('message', onMessage)
      resolve('')
    }, timeoutMs)

    function onMessage(event: MessageEvent) {
      const data = event.data as { type?: string; selectedText?: string } | null
      if (!data || data.type !== 'getSelectedTextReply') return
      window.clearTimeout(timer)
      window.removeEventListener('message', onMessage)
      resolve((data.selectedText ?? '').trim())
    }

    window.addEventListener('message', onMessage)
    try {
      // Page-world access: inject a tiny script so embed.postMessage is the plugin's.
      const script = document.createElement('script')
      script.textContent = `(${function probe() {
        const el = document.querySelector('embed')
        ;(el as unknown as { postMessage: (msg: unknown, origin: string) => void } | null)?.postMessage(
          { type: 'getSelectedText' },
          '*',
        )
      }.toString()})()`
      document.documentElement.appendChild(script)
      script.remove()
    } catch {
      window.clearTimeout(timer)
      window.removeEventListener('message', onMessage)
      resolve('')
    }
  })
}

export async function captureLocalSelection(): Promise<string> {
  const direct = getSelectedTextSync()
  if (direct) return direct

  const fromPdf = await captureChromePdfEmbedSelection()
  if (fromPdf) return fromPdf

  if (!needsCopyFallback()) return ''
  return copySelectionTransient()
}

type CopyArmHandle = { cancel: () => void }

/**
 * Drive's PDF preview only puts text on the clipboard via its own ⌘C handler.
 * Arm a one-shot listener: next copy → return that text (then speak).
 */
export function armCopyCapture(timeoutMs = 10_000): {
  promise: Promise<string>
  cancel: () => void
} {
  let settled = false
  let timer = 0
  let resolve!: (text: string) => void
  const promise = new Promise<string>((res) => {
    resolve = res
  })

  const finish = (text: string) => {
    if (settled) return
    settled = true
    window.clearTimeout(timer)
    document.removeEventListener('copy', onCopy, true)
    window.removeEventListener('keydown', onKeyDown, true)
    resolve(text)
  }

  const onCopy = (event: ClipboardEvent) => {
    const fromEvent = event.clipboardData?.getData('text/plain')?.trim() ?? ''
    if (fromEvent) {
      finish(fromEvent)
      return
    }
    // Drive often writes clipboard async after the event.
    window.setTimeout(() => {
      void readClipboard().then((text) => {
        if (text) finish(text)
      })
    }, 60)
  }

  // If they hit ⌘C, also poll shortly after (covers handlers that skip clipboardData).
  const onKeyDown = (event: KeyboardEvent) => {
    const key = (event.key ?? '').toLowerCase()
    const mod = event.metaKey || event.ctrlKey
    if (!mod || key !== 'c' || event.shiftKey || event.altKey) return
    window.setTimeout(() => {
      void readClipboard().then((text) => {
        if (text) finish(text)
      })
    }, 120)
  }

  document.addEventListener('copy', onCopy, true)
  window.addEventListener('keydown', onKeyDown, true)
  timer = window.setTimeout(() => finish(''), timeoutMs)

  return {
    promise,
    cancel: () => finish(''),
  }
}

export type { CopyArmHandle }
