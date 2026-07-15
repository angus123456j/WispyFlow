import { defineManifest } from '@crxjs/vite-plugin'

export default defineManifest({
  manifest_version: 3,
  name: 'WhispyFlow',
  description: 'Free, local voice dictation. Hold Cmd+Shift+U, speak, release — text streams in as you talk.',
  version: '0.4.0',
  icons: {
    '16': 'public/icons/icon-16.png',
    '48': 'public/icons/icon-48.png',
    '128': 'public/icons/icon-128.png',
  },
  action: {
    default_popup: 'src/popup/index.html',
    default_title: 'WhispyFlow',
    default_icon: {
      '16': 'public/icons/icon-16.png',
      '48': 'public/icons/icon-48.png',
      '128': 'public/icons/icon-128.png',
    },
  },
  options_ui: {
    page: 'src/options/index.html',
    open_in_tab: true,
  },
  background: {
    service_worker: 'src/background/index.ts',
    type: 'module',
  },
  // Builds offscreen HTML via CRXJS; page is used by chrome.offscreen, not shown as UI
  side_panel: {
    default_path: 'src/offscreen/index.html',
  },
  content_scripts: [
    {
      matches: ['<all_urls>'],
      js: ['src/content/index.ts'],
      run_at: 'document_idle',
      all_frames: true,
      // Google Docs routes keystrokes to a hidden about:blank iframe
      match_about_blank: true,
    },
  ],
  permissions: ['storage', 'activeTab', 'offscreen', 'tabs', 'scripting', 'webNavigation', 'sidePanel'],
  host_permissions: ['<all_urls>'],
  // Required for running the Whisper WASM engine inside extension pages
  content_security_policy: {
    extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self';",
  },
  commands: {
    'toggle-dictation': {
      suggested_key: {
        default: 'Ctrl+Shift+U',
        mac: 'Command+Shift+U',
      },
      description: 'Start / stop voice dictation',
      global: true,
    },
  },
})
