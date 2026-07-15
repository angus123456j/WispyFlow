# Whispy Voice Lab

A tiny local page to **hear and compare** open-source text-to-speech voices before you build a read-aloud extension.

## Engines included

| Engine | Quality | First load |
|--------|---------|------------|
| **Chrome built-in** | Robotic baseline | Instant |
| **Kokoro** | Most natural (English + some multilingual) | ~80 MB download |
| **KittenTTS** | Lightweight neural, 8 voices | ~45–80 MB download |

## Run it

```bash
cd voice-lab
npm install
npm run dev
```

Opens at **http://localhost:5174** in your browser.

## How to use

1. Type or pick sample text (Short / Story / Chinese / Spanish)
2. Choose an engine and voice
3. Press **Play voice**
4. Or use **Quick compare** buttons to audition popular voices one by one

First time you play a neural voice, the model downloads from Hugging Face and caches in your browser. After that it's offline.

## Notes

- Best results in **Chrome** (WebGPU for Kokoro if available)
- Kokoro `af_heart` and `af_bella` are usually the most natural English voices
- Kitten **Micro** is the default model — switch to Mini for higher quality (slower)
