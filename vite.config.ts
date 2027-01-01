import { readdirSync, readFileSync } from 'node:fs';
import { defineConfig, type Plugin } from 'vite';
import react from '@vitejs/plugin-react';

/**
 * vosk-browser carries its worker inside the library, as base64. Served as a file of its own it is
 * a third smaller, and the page doesn't have to allow the code that WebAssembly needs: the headers
 * of the app leave out what starts with "__", and firebase.json has others for it.
 *
 * The library doesn't tell how a download goes, so its worker starts with a few lines that do.
 */
const REPORT_DOWNLOAD = `
const plainFetch = self.fetch;
self.fetch = async (...args) => {
  if (!String(args[0]).endsWith('.tar.gz')) return plainFetch(...args);
  let loaded = 0;
  self.postMessage({ event: 'download', loaded, total: 0 });
  const response = await plainFetch(...args);
  if (!response.ok || !response.body) return response;
  const total = Number(response.headers.get('Content-Length')) || 0;
  const counted = response.body.pipeThrough(new TransformStream({
    transform(chunk, controller) {
      loaded += chunk.byteLength;
      self.postMessage({ event: 'download', loaded, total });
      controller.enqueue(chunk);
    },
  }));
  return new Response(counted, { headers: response.headers });
};
`;

function voiceWorker(): Plugin {
  const path = '/__voz/worker.js';
  const read = () => {
    const library = readFileSync('node_modules/vosk-browser/dist/vosk.js', 'utf8');
    const start = "createBase64WorkerFactory('";
    const from = library.indexOf(start) + start.length;
    const worker = Buffer.from(library.slice(from, library.indexOf("'", from)), 'base64');
    if (!worker.includes('RecognizerWorker')) throw new Error('vosk-browser has no worker inside');
    return Buffer.concat([Buffer.from(REPORT_DOWNLOAD), worker]);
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

/**
 * What the PDF reader looks for by name while it reads: the letters of a PDF that doesn't carry its
 * own, and the decoders of some scanners. The page's headers don't allow WebAssembly, so only the
 * JavaScript version of those is included.
 */
function pdfFiles(): Plugin {
  const fonts = 'node_modules/pdfjs-dist/standard_fonts/';
  const decoders = 'node_modules/pdfjs-dist/wasm/';
  const files = new Map([
    ...readdirSync(fonts).map((name) => [`/pdf/${name}`, fonts + name] as const),
    ...readdirSync(decoders)
      .filter((name) => name.endsWith('_nowasm_fallback.js') || name.startsWith('LICENSE'))
      .map((name) => [`/pdf/${name}`, decoders + name] as const),
  ]);
  return {
    name: 'pdf-files',
    configureServer(server) {
      server.middlewares.use((req, res, next) => {
        const file = files.get(req.url?.split('?')[0] || '');
        if (!file) return next();
        if (file.endsWith('.js')) res.setHeader('Content-Type', 'text/javascript');
        res.end(readFileSync(file));
      });
    },
    generateBundle() {
      for (const [path, file] of files) {
        this.emitFile({ type: 'asset', fileName: path.slice(1), source: readFileSync(file) });
      }
    },
  };
}

export default defineConfig({
  plugins: [react(), voiceWorker(), pdfFiles()],
  worker: { format: 'es' },
  build: {
    target: 'esnext',
  },
});
