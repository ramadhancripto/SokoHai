#!/usr/bin/env node
/* [DEV HARNESS 2026-12-25] tools/composer_preview_server.mjs
 *
 * Inaserve chombo cha kuona composer (preview/chat-composer-check.html) na
 * files HALISI za app kutoka mzizi wa repo — ili frame ipate markup, CSS na
 * js/app/104-chat-shell.js halisi.
 *
 * SI sehemu ya production: haijaunganishwa kwenye index.html, firebase.json
 * wala build. Inaendesha kwenye port yake mwenyewe.
 *
 *   node tools/composer_preview_server.mjs            # 127.0.0.1:5056
 *   HOST=0.0.0.0 PORT=5056 node tools/composer_preview_server.mjs
 */
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT || 5056);
const HOST = process.env.HOST || '127.0.0.1';

const MIME = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8', '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.webp': 'image/webp',
  '.woff2': 'font/woff2', '.woff': 'font/woff', '.ttf': 'font/ttf', '.ico': 'image/x-icon',
  '.mp4': 'video/mp4', '.webm': 'video/webm', '.txt': 'text/plain; charset=utf-8'
};

function send(res, code, type, body) {
  res.writeHead(code, { 'content-type': type, 'cache-control': 'no-store' });
  res.end(body);
}

const server = http.createServer((req, res) => {
  let pathname;
  try { pathname = decodeURIComponent(new URL(req.url, 'http://x').pathname); }
  catch (e) { return send(res, 400, 'text/plain', 'bad request'); }

  // Routes za harness. NB: '/index.html' HAITENGWI hapa — frame inaifetch
  // index.html HALISI (markup + <link> za app); kuipindua kunavunja harness.
  if (pathname === '/') {
    return send(res, 200, MIME['.html'], fs.readFileSync(path.join(ROOT, 'preview/chat-composer-check.html')));
  }
  if (pathname === '/frame') {
    return send(res, 200, MIME['.html'], fs.readFileSync(path.join(ROOT, 'preview/chat-composer-frame.html')));
  }

  // Static halisi kutoka mzizi (index.html, css/, js/).
  const file = path.normalize(path.join(ROOT, pathname));
  if (!file.startsWith(ROOT + path.sep) || !fs.existsSync(file) || !fs.statSync(file).isFile()) {
    return send(res, 404, 'text/plain', 'not found: ' + pathname);
  }
  return send(res, 200, MIME[path.extname(file).toLowerCase()] || 'application/octet-stream', fs.readFileSync(file));
});

server.listen(PORT, HOST, () => {
  console.log(`SokoHai composer check (dev harness) — http://${HOST}:${PORT}`);
  console.log('Frame inatumia markup/CSS/JS halisi kutoka mzizi wa repo. Hakuna backend.');
});
