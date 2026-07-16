import { copyFileSync, mkdirSync, readdirSync, existsSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'
import { crx } from '@crxjs/vite-plugin'
import manifest from './manifest.config'

/** Copy the ONNX runtime (wasm + loader) into dist/ort so the extension never hits a CDN. */
function copyOrtRuntime(): Plugin {
  return {
    name: 'whispyflow-copy-ort',
    closeBundle() {
      const outDir = resolve(__dirname, 'dist/ort')
      mkdirSync(outDir, { recursive: true })

      const sources = [
        resolve(__dirname, 'node_modules/onnxruntime-web/dist'),
        resolve(__dirname, 'node_modules/@huggingface/transformers/dist'),
        // Kokoro pulls its own transformers@3 copy — copy its ORT files too.
        resolve(__dirname, 'node_modules/kokoro-js/node_modules/@huggingface/transformers/dist'),
        resolve(__dirname, 'node_modules/kokoro-js/node_modules/onnxruntime-web/dist'),
      ]

      for (const dir of sources) {
        if (!existsSync(dir)) continue
        for (const file of readdirSync(dir)) {
          if (file.startsWith('ort-wasm-simd-threaded') && (file.endsWith('.wasm') || file.endsWith('.mjs'))) {
            copyFileSync(resolve(dir, file), resolve(outDir, file))
          }
        }
      }
    },
  }
}

export default defineConfig({
  plugins: [crx({ manifest }), copyOrtRuntime()],
  resolve: {
    alias: [
      // Browser build of Kokoro (avoids Node fs/path; exposes env.wasmPaths).
      { find: 'kokoro-js', replacement: resolve(__dirname, 'node_modules/kokoro-js/dist/kokoro.web.js') },
      { find: 'fs/promises', replacement: resolve(__dirname, 'src/stubs/fs-promises.ts') },
      { find: 'onnxruntime-node', replacement: resolve(__dirname, 'src/stubs/empty.ts') },
      { find: 'fs', replacement: resolve(__dirname, 'src/stubs/empty.ts') },
      { find: 'path', replacement: resolve(__dirname, 'src/stubs/path.ts') },
      { find: 'os', replacement: resolve(__dirname, 'src/stubs/os.ts') },
    ],
  },
  optimizeDeps: {
    exclude: ['kokoro-js'],
  },
  build: {
    rollupOptions: {
      preserveEntrySignatures: 'exports-only',
    },
  },
  server: {
    cors: {
      origin: [/chrome-extension:\/\//],
    },
  },
})
