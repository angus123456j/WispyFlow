# WhispyFlow Privacy Policy

**Last updated:** July 16, 2026

WhispyFlow (“the Extension”) is a Chrome extension that provides **local voice dictation** and **read-aloud** on web pages. This policy explains what data the Extension accesses and how it is handled.

## Who we are

Publisher contact: the email address listed on the Chrome Web Store listing for WhispyFlow.

Open-source project: [https://github.com/angus123456j/WispyFlow](https://github.com/angus123456j/WispyFlow)

## Single purpose

WhispyFlow’s only purpose is to help you **dictate text into web pages** and **hear selected text read aloud**.

## Data the Extension accesses

To provide that purpose, WhispyFlow may access:

- **Microphone audio** — only while you are actively dictating (for example, while holding the dictation shortcut). Audio is processed on your device for speech-to-text.
- **Website content** — text you select for read-aloud, and text fields where dictated words are inserted.
- **Clipboard** — only in limited cases (for example, Google Drive PDF read-aloud may use a short-lived copy to obtain selected text, then restore your previous clipboard when possible).
- **Extension settings** — language, voice, speed, and similar preferences stored with Chrome’s local extension storage on your device.

## What we do *not* do

- We do **not** create user accounts.
- We do **not** sell your data.
- We do **not** use your data for advertising profiling.
- We do **not** sell or transfer user data to third parties outside the limited cases described below (model download / optional translation).
- Core dictation and English read-aloud are designed to run **on your device**.

## Processing on your device

Speech recognition and English text-to-speech run locally in the browser using models and engines packaged with or downloaded for the Extension. Your microphone audio and dictated text are processed for the feature you invoked, not uploaded to a WhispyFlow server (there is no WhispyFlow backend account service).

## Network activity

The Extension may contact the network only for:

1. **One-time / occasional model downloads** — speech or voice model files may be fetched from model hosts (for example Hugging Face) into your browser cache so features can run on-device afterward.
2. **Optional translation** — if you choose to force English or Chinese read-aloud output and on-device translation is unavailable, text may be sent to a public translation endpoint solely to produce the spoken language you requested. Do not use that mode for highly sensitive text if you are concerned about third-party processing.

## Permissions (summary)

Permissions such as storage, tabs, scripting, offscreen documents, clipboard, and broad site access exist so WhispyFlow can run on the page you are using, show status UI, process audio/speech locally, and apply your settings. They are not used to build a browsing profile.

## Data retention

- Settings remain in Chrome local storage until you clear extension data or uninstall.
- Temporary audio buffers used for dictation are not kept as a permanent cloud archive by WhispyFlow.
- Cached models remain in browser/extension storage until cleared by you or the browser.

## Children’s privacy

WhispyFlow is not directed at children under 13.

## Changes

We may update this policy as the Extension changes. The “Last updated” date will change when we do. Continued use after an update means you accept the revised policy.

## Contact

For privacy questions, contact the publisher email on the Chrome Web Store listing, or open an issue on the GitHub repository linked above.
