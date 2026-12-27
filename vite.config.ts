import { readFileSync } from 'node:fs'
import path from "path"
import react from "@vitejs/plugin-react"
import { defineConfig } from "vite"
import { inspectAttr } from 'kimi-plugin-inspect-react'

// La revisione appartiene alla pagina caricata, anche se il server viene aggiornato.
const revisione = process.env.RENDER_GIT_COMMIT ?? ''

// https://vite.dev/config/
export default defineConfig({
  base: './',
  define: {
    'import.meta.env.VITE_AP_REVISIONE': JSON.stringify(/^[0-9a-f]{40}$/i.test(revisione) ? revisione.slice(0, 7) : ''),
  },
  plugins: [inspectAttr(), react(), {
    name: 'agenziapro-ocr',
    generateBundle() {
      for (const asset of ['tesseract.js/dist/worker.min.js','tesseract.js-core/tesseract-core-lstm.wasm.js','@tesseract.js-data/ita/4.0.0_best_int/ita.traineddata.gz']) {
        this.emitFile({ type:'asset', fileName:'ocr/'+path.basename(asset), source:readFileSync(path.resolve(__dirname,'node_modules',asset)) })
      }
    },
  }],
  server: {
    port: 3000,
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
});
