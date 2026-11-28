import { defineConfig, loadEnv, type Plugin } from 'vite';
import { voiceRequest } from './server/worker.mjs';
import type { IncomingMessage, ServerResponse } from 'node:http';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ['INWORLD_', 'OPENAI_']);
  const middleware = async (req: IncomingMessage, res: ServerResponse, next: () => void) => {
    if (!req.url?.startsWith('/api/voice/')) return next();
    try {
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 65536) { res.writeHead(413).end(); return; }
      }
      const request = new Request('http://' + req.headers.host + req.url, {
        method: req.method,
        headers: { Origin: req.headers.origin || '', 'Content-Type': req.headers['content-type'] || '' },
        body: req.method === 'POST' ? body : undefined,
      });
      const response = await voiceRequest(request, env);
      res.writeHead(response.status, Object.fromEntries(response.headers));
      res.end(await response.text());
    } catch {
      res.writeHead(500).end('Voice request failed.');
    }
  };
  const voiceBackend: Plugin = {
    name: 'redline-voice-backend',
    configureServer(server) { server.middlewares.use(middleware); },
    configurePreviewServer(server) { server.middlewares.use(middleware); },
  };
  return {
    base: './', build: { outDir: 'dist/client' }, plugins: [voiceBackend],
    server: { host: '127.0.0.1', port: 5175, strictPort: true,
      watch: { ignored: ['**/.sites-release/**', '**/evidence/**'] } },
    preview: { host: '127.0.0.1', port: 5175, strictPort: true },
  };
});
