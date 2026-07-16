<p align="center">
  <img src="docs/logo.png" alt="WhispyFlow logo" width="220" />
</p>

<h1 align="center">WhispyFlow</h1>

<p align="center">
  <strong>Free, open-source voice dictation &amp; read-aloud for Chrome</strong><br />
  Local · Private · No subscription · No Chrome Web Store required
</p>

---

WhispyFlow is a Chrome extension that lets you **speak into any webpage** and **hear selected text read aloud** — powered by open-source AI that runs **on your own computer**.

Audio and text stay on your device. Nothing is sent to a cloud speech API.

## Features

- **Hold-to-talk dictation** — hold `⌘⇧U` (Mac) / `Ctrl+Shift+U` (Windows/Linux), speak, release — text streams in as you talk
- **Read aloud** — select text, press `⌘⇧Space` / `Ctrl+Shift+Space`
  - English: local Kokoro TTS (WebGPU when available)
  - Chinese: Chrome/macOS system voices (普通话 / 國語 / Meijia)
  - Output language: **auto** (match the text), or force **English** / **Chinese** (translates locally when needed)
- **Speech-reactive status pill** — fluid purple wave that follows mic energy while dictating and TTS amplitude while speaking
- **Stop speaking** — `⌘⇧X` / `Ctrl+Shift+X` (or Escape)
- **20+ languages** for dictation (Whisper) — English, Chinese, Spanish, French, Japanese, and more
- **Works in** Gmail, Google Docs, Instagram, Notion, and most web text fields
- **Sleek on-page mic** with language picker (can be hidden)
- **100% free** — load it yourself in Chrome Developer mode

---

## Install as a free Chrome extension (recommended)

You do **not** need the Chrome Web Store. Anyone can install WhispyFlow in about a minute.

### Option A — Build from this repo (best for GitHub users)

**Requirements:** [Node.js](https://nodejs.org/) 18+ and Chrome.

```bash
git clone https://github.com/angus123456j/WispyFlow.git
cd WispyFlow
npm install
npm run build
```

Then in Chrome:

1. Open **`chrome://extensions`**
2. Turn on **Developer mode** (toggle in the top-right)
3. Click **Load unpacked**
4. Select the **`dist`** folder inside this project  
   (`…/WispyFlow/dist`)
5. Pin WhispyFlow from the puzzle-piece extension menu if you like

You’re done. Open any webpage and try the shortcuts below.

### Option B — Pre-built zip (no Node.js)

If someone shares a `whispyflow-install.zip` (or you build one with `npm run package`):

1. **Unzip** the file — you should see a folder that contains `manifest.json`
2. Open **`chrome://extensions`**
3. Turn on **Developer mode**
4. Click **Load unpacked**
5. Select that **unzipped folder** (the one with `manifest.json` inside)

### After installing

| Action | Mac | Windows / Linux |
| --- | --- | --- |
| **Dictate** (hold) | `⌘` `⇧` `U` | `Ctrl` `⇧` `U` |
| **Read aloud** (select text first) | `⌘` `⇧` `Space` | `Ctrl` `⇧` `Space` |
| **Stop speaking** | `⌘` `⇧` `X` | `Ctrl` `⇧` `X` |

- First dictation downloads a Whisper speech model (~64–136 MB) — one time, then cached  
- First read-aloud downloads/loads the Kokoro voice model — one time, then cached (fast on Apple Silicon with WebGPU)  
- Remap shortcuts anytime: [`chrome://extensions/shortcuts`](chrome://extensions/shortcuts)
- **Google Drive PDFs:** highlight text → `⌘⇧Space` → when prompted, press `⌘C` once (Drive only exposes selection via copy)

> **Note:** Chrome may show a banner that “extensions in developer mode” are active. That’s normal for free / sideloaded extensions that aren’t from the Web Store.

---

## Quick usage

1. Click into a text box on any site (or select text to read aloud)
2. **Dictate:** hold `⌘⇧U`, speak, release — words appear as you go  
3. **Listen:** select a paragraph, press `⌘⇧Space`  
4. Optional: use the cream mic bubble (bottom-right) for dictation; click the language chip to switch languages  
5. Hide the bubble from the popup → toggle **Show mic button on pages** (shortcut still works)

Full settings: click the WhispyFlow toolbar icon → **Settings**.

---

## Develop locally

```bash
npm install
npm run dev
```

Load the `dist/` folder as **Load unpacked**. With the Vite + CRXJS setup, changes rebuild into `dist/`.

```bash
npm run build      # production build → dist/
npm run package    # build + zip → releases/whispyflow-install.zip
```

---

## Privacy

- Dictation: Whisper runs locally (WASM)  
- English read-aloud: Kokoro runs locally (WebGPU when available, otherwise WASM)  
- Chinese read-aloud: on-device Chrome / macOS `speechSynthesis` voices  
- Forced EN↔ZH output uses on-device translation when available, with a lightweight public translate fallback only when needed  
- No account, no paid API key, no speech cloud for core dictation / English TTS  

Models may be **downloaded once** from Hugging Face / model hosts into your browser cache; after that they work offline.

---

## Project layout (high level)

```
Hold ⌘⇧U  → content script (mic) → background → offscreen (Whisper) → insert text
⌘⇧Space   → content script (selection)
              ├─ English → background → offscreen (Kokoro) → play + wave envelope
              └─ Chinese → content script (speechSynthesis) → play
```

Optional labs (not required to use the extension):

- `wave-lab/` — speaking-pill animation experiments (`npm install && npm run dev` inside the folder)
- `chinese-tts-demo/` — Chinese voice picker lab

---

## License

MIT — free to use, share, and modify.

<p align="center">
  <img src="docs/logo.png" alt="WhispyFlow" width="120" />
</p>
