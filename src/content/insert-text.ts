function deepActiveElement(doc: Document): Element | null {
  let el = doc.activeElement
  while (el?.shadowRoot?.activeElement) {
    el = el.shadowRoot.activeElement
  }
  return el
}

/**
 * Google Docs renders on a canvas — there is no editable DOM element. Text must
 * be delivered as a synthetic paste event to its hidden input iframe.
 */
function insertIntoGoogleDocs(text: string): boolean {
  if (!location.hostname.includes('docs.google.com')) return false

  const iframe = document.querySelector<HTMLIFrameElement>('iframe.docs-texteventtarget-iframe')
  const doc = iframe?.contentDocument
  if (!doc) return false

  const target = doc.activeElement ?? doc.body
  if (!target) return false

  const data = new DataTransfer()
  data.setData('text/plain', text)
  target.dispatchEvent(
    new ClipboardEvent('paste', {
      clipboardData: data,
      bubbles: true,
      cancelable: true,
    }),
  )
  return true
}

/**
 * React (Instagram, Twitter, etc.) tracks input values internally and ignores
 * direct `.value` writes — use the native prototype setter so the framework
 * sees the change.
 */
function insertIntoInput(el: HTMLInputElement | HTMLTextAreaElement, text: string): void {
  const start = el.selectionStart ?? el.value.length
  const end = el.selectionEnd ?? el.value.length
  const newValue = el.value.slice(0, start) + text + el.value.slice(end)

  const proto = el instanceof HTMLInputElement ? HTMLInputElement.prototype : HTMLTextAreaElement.prototype
  const setter = Object.getOwnPropertyDescriptor(proto, 'value')?.set
  if (setter) {
    setter.call(el, newValue)
  } else {
    el.value = newValue
  }

  const caret = start + text.length
  try {
    el.selectionStart = caret
    el.selectionEnd = caret
  } catch {
    // Some input types don't support selection.
  }

  el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }))
  el.dispatchEvent(new Event('change', { bubbles: true }))
}

function insertIntoContentEditable(el: HTMLElement, text: string): void {
  el.focus()

  // execCommand fires beforeinput/input, which editor frameworks
  // (Gmail, Notion, Lexical, Draft.js) rely on.
  if (document.execCommand('insertText', false, text)) return

  const selection = window.getSelection()
  if (!selection || selection.rangeCount === 0) {
    el.textContent = (el.textContent ?? '') + text
    return
  }

  const range = selection.getRangeAt(0)
  range.deleteContents()
  const node = document.createTextNode(text)
  range.insertNode(node)
  range.setStartAfter(node)
  range.collapse(true)
  selection.removeAllRanges()
  selection.addRange(range)

  el.dispatchEvent(new InputEvent('input', { bubbles: true, inputType: 'insertText', data: text }))
}

export function insertTextAtCursor(text: string): boolean {
  if (insertIntoGoogleDocs(text)) return true

  const el = deepActiveElement(document)

  if (el instanceof HTMLInputElement || el instanceof HTMLTextAreaElement) {
    if (el.readOnly || el.disabled) return false
    insertIntoInput(el, text)
    return true
  }

  if (el instanceof HTMLElement && el.isContentEditable) {
    insertIntoContentEditable(el, text)
    return true
  }

  return false
}
