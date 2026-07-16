# Chinese TTS Lab

Audition **Chinese read-aloud voices** before wiring them into WhispyFlow.

## Engine

Uses **Chrome / system Chinese voices** via the Web Speech API  
(not the old Kokoro `zf_` / `zm_` set — those sounded unnatural / dialectal).

## Run

```bash
cd chinese-tts-demo
npm install
npm run dev
```

Opens **http://localhost:5199**

## Tips

- Prefer voices labeled `zh-CN` / 普通话
- On Mac, install more voices in **System Settings → Accessibility → Spoken Content**
- In Chrome, also check **Settings → Languages** so Google 普通话 can appear
