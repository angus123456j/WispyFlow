import { copyFileSync, existsSync, mkdirSync, readdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { defineConfig, type Plugin } from 'vite'

function copyOrtRuntime(targetDir: string): void {
  mkdirSync(targetDir, { recursive: true })

  const sources = [
    resolve(__dirname, 'node_modules/onnxruntime-web/dist'),
    resolve(__dirname, 'node_modules/@huggingface/transformers/dist'),
  ]

  for (const dir of sources) {
    if (!existsSync(dir)) continue
    for (const file of readdirSync(dir)) {
      if (file.startsWith('ort-wasm-simd-threaded') && (file.endsWith('.wasm') || file.endsWith('.mjs'))) {
        copyFileSync(resolve(dir, file), resolve(targetDir, file))
      }
    }
  }
}

function ortRuntimePlugin(): Plugin {
  return {
    name: 'voice-lab-ort',
    configureServer() {
      copyOrtRuntime(resolve(__dirname, 'public/ort'))
    },
    closeBundle() {
      copyOrtRuntime(resolve(__dirname, 'dist/ort'))
    },
  }
}

export default defineConfig({
  plugins: [ortRuntimePlugin()],
  resolve: {
    alias: [
      { find: 'fs/promises', replacement: resolve(__dirname, 'src/stubs/fs-promises.ts') },
      { find: 'onnxruntime-node', replacement: resolve(__dirname, 'src/stubs/empty.ts') },
      { find: 'fs', replacement: resolve(__dirname, 'src/stubs/empty.ts') },
      { find: 'path', replacement: resolve(__dirname, 'src/stubs/path.ts') },
      { find: 'os', replacement: resolve(__dirname, 'src/stubs/os.ts') },
    ],
  },
  server: {
    port: 5174,
    open: true,
  },
})
