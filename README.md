# WhispyFlow

Free, open-source voice dictation for Chrome — a Wispr Flow-style experience that runs entirely in your browser.

- **Local & private** — Whisper runs on your device; audio never leaves your machine
- **Hold-to-talk** — hold `⌘⇧U` (Mac) or `Ctrl+Shift+U` (Windows/Linux), speak, release
- **Streaming** — text appears while you talk, not only after you stop
- **20 languages** — English, Chinese, Spanish, French, German, Japanese, Korean, and more
- **Works in web text fields** — Gmail, Google Docs, Instagram, Notion, and more

## Install (for friends — no coding)

If someone sent you a zip file:

1. **Unzip** it — you should get a folder with `manifest.json` inside
2. Open Chrome → `chrome://extensions`
3. Turn on **Developer mode** (top-right)
4. Click **Load unpacked**
5. Select that unzipped folder (the one containing `manifest.json`)
6. Go to any webpage, click a text field, hold `⌘⇧U` / `Ctrl+Shift+U`, and speak

On first use, WhispyFlow downloads the Whisper model (~64–136 MB). After that, it works offline.

**Note:** Chrome may show a small “unpacked extension” warning in developer mode. That’s normal for extensions not installed from the Chrome Web Store.

## Build from source (developers)

```bash
git clone https://github.com/YOUR_USERNAME/whispyflow.git
cd whispyflow
npm install
npm run build
```

Then load the `dist/` folder in Chrome (`chrome://extensions` → Developer mode → Load unpacked).

## Usage

1. Click into any text field on a webpage
2. **Hold** `⌘⇧U` / `Ctrl+Shift+U` and speak — text streams in as you talk
3. **Release** the keys to finish
4. Or click the mic bubble (bottom-right) to toggle recording

Remap the shortcut at [chrome://extensions/shortcuts](chrome://extensions/shortcuts).

## Settings

Click the WhispyFlow toolbar icon, or right-click → **Options**.

- **Language** — auto-detect or pick one of 20 languages
- **Model** — `whisper-tiny` (faster) or `whisper-base` (recommended)
- **Show mic button** — hide the on-page widget; the keyboard shortcut still works

## Share with friends

### Option A — Google Drive / email (easiest)

Share the pre-built zip from `releases/` (e.g. `whispyflow-v0.4.0-install.zip`). Friends unzip and use **Load unpacked** — no Node.js or build step.

To create a fresh zip after changes:

```bash
npm run build
npm run package
```

### Option B — GitHub (open source)

1. Create a repo on GitHub
2. Push this project (source code only — `node_modules/` and `dist/` are gitignored)
3. Optionally attach the install zip to a [GitHub Release](https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository)

Friends who want to **install only** → download the release zip.  
Friends who want to **hack on it** → clone the repo, `npm install`, `npm run build`.

## Architecture

```
Hold ⌘⇧U → Content Script (mic + UI) → Service Worker → Offscreen (Whisper WASM) → text field
```

## Development

```bash
npm run dev
```

Load the `dist/` folder in Chrome. CRXJS rebuilds on file changes.

## License

MIT
