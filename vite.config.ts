import { readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * vosk-browser carries its worker inside the library, as base64. Served as a file of its own it is
 * a third smaller, and the page doesn't have to allow the code that WebAssembly needs: the headers
 * of the app leave out what starts with "__", and firebase.json has others for it.
 */
function voiceWorker(): Plugin {
  const path = '/__voz/worker.js';
  const read = () => {
    const library = readFileSync('node_modules/vosk-browser/dist/vosk.js', 'utf8');
    const start = "createBase64WorkerFactory('";
    const from = library.indexOf(start) + start.length;
    const worker = Buffer.from(library.slice(from, library.indexOf("'", from)), 'base64');
    if (!worker.includes('RecognizerWorker')) throw new Error('vosk-browser has no worker inside');
    return worker;
  };
  return {
    name: 'voice-worker',
    configureServer(server) {
      server.middlewares.use(path, (_req, res) => {
        res.setHeader('Content-Type', 'text/javascript');
        res.end(read());
      });
    },
    generateBundle() {
      this.emitFile({ type: 'asset', fileName: path.slice(1), source: read() });
    },
  };
}

export default defineConfig({
  plugins: [react(), voiceWorker()],
  build: {
    target: 'esnext',
  },
});
