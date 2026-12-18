/** Serves the web build of the game, so one service is both the game and its match server. */
import { createReadStream, existsSync, readFileSync, statSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { extname, join, resolve, sep } from 'node:path';
import { gzipSync } from 'node:zlib';

const TYPES: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.map': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.ico': 'image/x-icon',
  '.ttf': 'font/ttf',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.webmanifest': 'application/manifest+json',
};
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.json', '.map', '.svg', '.ttf']);

/** True when `dir` holds a web build (an index.html). */
export const hasWebBuild = (dir: string | undefined): dir is string => !!dir && existsSync(join(dir, 'index.html'));

/**
 * Returns a handler that answers GET/HEAD for files under `root`, and gives the game's index.html to any
 * other page address (/, /j/CODE) so links open the game. It returns false for anything it does not answer.
 */
export function staticHandler(root: string) {
  const base = resolve(root);
  const zipped = new Map<string, Buffer>();

  return function serve(req: IncomingMessage, res: ServerResponse, pathname: string): boolean {
    if (req.method !== 'GET' && req.method !== 'HEAD') return false;
    let rel: string;
    try {
      rel = decodeURIComponent(pathname);
    } catch {
      res.writeHead(400).end();
      return true;
    }
    if (rel.includes('\0')) {
      res.writeHead(400).end();
      return true;
    }
    let file = resolve(base, `.${rel}`);
    // Never leave the build folder, whatever the address says.
    if (file !== base && !file.startsWith(base + sep)) {
      res.writeHead(403).end();
      return true;
    }
    let isFile = existsSync(file) && statSync(file).isFile();
    if (!isFile) {
      // An address with a file extension that is missing is a real 404; any other is a page of the game.
      if (extname(rel)) {
        res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' }).end('Not found');
        return true;
      }
      file = join(base, 'index.html');
      isFile = true;
    }

    const ext = extname(file).toLowerCase();
    const type = TYPES[ext] ?? 'application/octet-stream';
    // Built files carry a content hash in their names, so they never change; pages must be re-checked.
    const cache = ext === '.html' ? 'no-cache' : /\/_expo\/static\/|\/assets\//.test(file.replace(/\\/g, '/')) ? 'public, max-age=31536000, immutable' : 'public, max-age=3600';
    const headers: Record<string, string | number> = { 'content-type': type, 'cache-control': cache, 'x-content-type-options': 'nosniff' };

    if (COMPRESSIBLE.has(ext) && /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''))) {
      let body = zipped.get(file);
      if (!body) {
        body = gzipSync(readFileSync(file), { level: 9 });
        zipped.set(file, body);
      }
      res.writeHead(200, { ...headers, 'content-encoding': 'gzip', vary: 'accept-encoding', 'content-length': body.length });
      res.end(req.method === 'HEAD' ? undefined : body);
      return true;
    }
    const size = statSync(file).size;
    headers['accept-ranges'] = 'bytes';
    // Safari will not play a video unless the server answers byte-range requests.
    const range = /^bytes=(\d*)-(\d*)$/.exec(String(req.headers.range ?? ''));
    if (range && (range[1] || range[2])) {
      let start = range[1] ? Number(range[1]) : size - Number(range[2]);
      let end = range[1] && range[2] ? Number(range[2]) : size - 1;
      start = Math.max(0, start);
      end = Math.min(size - 1, end);
      if (start > end || start >= size) {
        res.writeHead(416, { 'content-range': `bytes */${size}` }).end();
        return true;
      }
      res.writeHead(206, { ...headers, 'content-range': `bytes ${start}-${end}/${size}`, 'content-length': end - start + 1 });
      if (req.method === 'HEAD') res.end();
      else createReadStream(file, { start, end }).pipe(res);
      return true;
    }
    res.writeHead(200, { ...headers, 'content-length': size });
    if (req.method === 'HEAD') res.end();
    else createReadStream(file).pipe(res);
    return true;
  };
}
