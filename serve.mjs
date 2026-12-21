#!/usr/bin/env node
// POWR static server. Node core modules only.
//   node scripts/serve.mjs [--port 8080] [--host 0.0.0.0] [--cert cert.pem --key key.pem] [--root .]
// Serves the repo root with correct MIME types and cache headers, plus the same
// security headers as _headers. HTTPS when --cert and --key are given.

import { createServer as createHttp } from 'node:http';
import { createServer as createHttps } from 'node:https';
import { readFile, stat } from 'node:fs/promises';
import { readFileSync } from 'node:fs';
import { join, normalize, extname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { networkInterfaces } from 'node:os';

const args = process.argv.slice(2);
const opt = (name, dflt) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 && args[i + 1] ? args[i + 1] : dflt;
};

const ROOT = resolve(opt('root', fileURLToPath(new URL('..', import.meta.url))));
const PORT = Number(opt('port', '8080'));
const HOST = opt('host', '0.0.0.0');
const CERT = opt('cert', '');
const KEY = opt('key', '');
// --pretty-urls mimics Cloudflare Pages: /x.html and /x/index.html answer 308 to the extensionless URL.
const PRETTY = args.includes('--pretty-urls');

export const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
};

export const CSP = "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'sha256-PGG9QVCqIqP4J9t7CwaOjjUm7cIc4IANVu3oNH4vlsc='; script-src 'self'; connect-src 'self'; font-src 'self'; manifest-src 'self'; worker-src 'self'; object-src 'none'; base-uri 'none'";

const NO_CACHE = new Set(['/sw.js', '/index.html', '/manifest.webmanifest', '/']);
const BLOCKED = /^\/(node_modules|tests|scripts|\.git)(\/|$)/;

async function handler(req, res) {
  try {
    if (req.method !== 'GET' && req.method !== 'HEAD') { res.writeHead(405); res.end(); return; }
    let path = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (PRETTY && path.endsWith('.html')) {
      const to = path.endsWith('/index.html') ? path.slice(0, -'index.html'.length) : path.slice(0, -'.html'.length);
      res.writeHead(308, { Location: to }); res.end(); return;
    }
    if (path.endsWith('/')) path += 'index.html';
    const file = normalize(join(ROOT, path));
    if (!file.startsWith(ROOT) || BLOCKED.test(path)) { res.writeHead(404); res.end('Not found'); return; }
    const st = await stat(file).catch(() => null);
    if (!st || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }); res.end('Not found'); return; }
    const body = await readFile(file);
    const headers = {
      'Content-Type': MIME[extname(file)] || 'application/octet-stream',
      'Content-Length': body.length,
      'X-Content-Type-Options': 'nosniff',
      'Content-Security-Policy': CSP,
      'Referrer-Policy': 'no-referrer',
      'Cache-Control': NO_CACHE.has(path) || path.endsWith('/index.html') ? 'no-cache' : 'public, max-age=0, must-revalidate',
    };
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : body);
  } catch (err) {
    res.writeHead(500, { 'Content-Type': 'text/plain' });
    res.end('Server error');
    console.error(err);
  }
}

const server = CERT && KEY
  ? createHttps({ cert: readFileSync(CERT), key: readFileSync(KEY) }, handler)
  : createHttp(handler);

server.listen(PORT, HOST, () => {
  const proto = CERT && KEY ? 'https' : 'http';
  console.log(`POWR serving ${ROOT}`);
  console.log(`  ${proto}://localhost:${PORT}/`);
  for (const list of Object.values(networkInterfaces())) {
    for (const a of list || []) if (a.family === 'IPv4' && !a.internal) console.log(`  ${proto}://${a.address}:${PORT}/`);
  }
  if (proto === 'http') {
    console.log('  Note: plain http on a LAN IP is NOT a secure context. The service worker will not');
    console.log('  register there, so the app cannot work offline. Use --cert/--key or hosting option A.');
  }
});
