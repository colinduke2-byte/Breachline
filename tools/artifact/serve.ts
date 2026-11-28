/**
 * Tiny static server for the artifact build (G4 F5). Used by tests/e2e/artifact-smoke.spec.ts;
 * also runnable by hand: `node tools/artifact/serve.ts [port]` serves `dist-artifact/` under
 * `/play/artifact/` (a sub-path, like the artifact viewer) plus two host pages that embed it in
 * a sandboxed iframe:
 *   /host-sandboxed.html     <iframe sandbox="allow-scripts">                     (opaque origin)
 *   /host-same-origin.html   <iframe sandbox="allow-scripts allow-same-origin">
 *   /host-sandboxed-nometa.html   as host-sandboxed, without a viewport meta (diagnostic only)
 *
 * Host pages carry `<meta name="viewport" content="width=device-width, initial-scale=1">` like
 * the real (mobile-ready) artifact viewer. Without it, mobile browsers lay the host out at a
 * 980 px layout viewport and scale it down; G4-fix-2 found Playwright's iPhone WebKit then
 * misroutes taps inside the iframe (see artifact-smoke.spec.ts "diagnostic").
 *
 * Every response carries `Access-Control-Allow-Origin: *`: a frame sandboxed without
 * `allow-same-origin` has an opaque ("null") origin, so its module scripts (type="module",
 * crossorigin) are CORS requests even from the same server.
 */
import { createReadStream, existsSync, statSync } from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ARTIFACT_MOUNT = '/play/artifact/';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ogg': 'audio/ogg',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.woff2': 'font/woff2',
};

/** A host page that embeds the artifact (with `query`) in an iframe with `sandbox`. */
export function hostPage(sandbox: string, query = '', viewportMeta = true): string {
  const meta = viewportMeta
    ? '<meta name="viewport" content="width=device-width, initial-scale=1">'
    : '';
  return `<!doctype html><html><head><meta charset="utf-8">${meta}<title>artifact host</title><link rel="icon" href="data:,">
<style>html,body{margin:0;height:100%;background:#000}iframe{border:0;width:100%;height:100%}</style>
</head><body><iframe id="artifact" sandbox="${sandbox}" src="${ARTIFACT_MOUNT}index.html${query}"></iframe></body></html>`;
}

export const HOSTS: Record<string, string> = {
  '/host-sandboxed.html': 'allow-scripts',
  '/host-same-origin.html': 'allow-scripts allow-same-origin',
  '/host-sandboxed-nometa.html': 'allow-scripts',
};
/** Host pages served without the viewport meta. */
const NO_META = new Set(['/host-sandboxed-nometa.html']);

export interface StaticServer {
  server: Server;
  port: number;
  close(): Promise<void>;
}

/** Serves `dir` under `ARTIFACT_MOUNT` and the host pages; `port` 0 picks a free port. */
export function serveArtifact(dir: string, port = 0): Promise<StaticServer> {
  const root = resolve(dir);
  const server = createServer((req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Cache-Control', 'no-store');
    const sandbox = HOSTS[url.pathname];
    if (sandbox !== undefined) {
      res.writeHead(200, { 'Content-Type': TYPES['.html'] });
      res.end(hostPage(sandbox, url.search, !NO_META.has(url.pathname)));
      return;
    }
    if (!url.pathname.startsWith(ARTIFACT_MOUNT)) {
      res.writeHead(404).end('not found');
      return;
    }
    let rel = decodeURIComponent(url.pathname.slice(ARTIFACT_MOUNT.length));
    if (rel === '' || rel.endsWith('/')) rel += 'index.html';
    const file = normalize(join(root, rel));
    if (!file.startsWith(root + sep) || !existsSync(file) || !statSync(file).isFile()) {
      res.writeHead(404).end('not found');
      return;
    }
    res.writeHead(200, { 'Content-Type': TYPES[extname(file)] ?? 'application/octet-stream' });
    createReadStream(file).pipe(res);
  });
  return new Promise((ok, fail) => {
    server.once('error', fail);
    server.listen(port, '127.0.0.1', () => {
      const p = (server.address() as AddressInfo).port;
      ok({
        server,
        port: p,
        close: () => new Promise<void>((done) => server.close(() => done())),
      });
    });
  });
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const root = resolve(fileURLToPath(new URL('.', import.meta.url)), '../..');
  const s = await serveArtifact(join(root, 'dist-artifact'), Number(process.argv[2] ?? 5180));
  console.log(
    `http://127.0.0.1:${s.port}${ARTIFACT_MOUNT}  (hosts: ${Object.keys(HOSTS).join(', ')})`,
  );
}
