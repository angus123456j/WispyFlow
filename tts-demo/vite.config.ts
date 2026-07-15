import { resolve } from 'node:path'
import { defineConfig } from 'vite'

export default defineConfig({
  server: {
    port: 5174,
    open: true,
  },
  resolve: {
    alias: {
      // Package exports only expose the Node build; point Vite at the browser bundle.
      'kokoro-js': resolve(__dirname, 'node_modules/kokoro-js/dist/kokoro.web.js'),
    },
  },
  optimizeDeps: {
    exclude: ['kokoro-js'],
  },
})
