import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {networkInterfaces} from 'node:os';
import {extname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createService, GameError, catalog} from './game.js';

const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.woff2': 'font/woff2', '.svg': 'image/svg+xml'
};
const files = new Map([
  ['/','public/index.html'],
  ['/jersey.woff2','node_modules/@fontsource/jersey-10/files/jersey-10-latin-400-normal.woff2'],
  ['/nunito.woff2','node_modules/@fontsource-variable/nunito/files/nunito-latin-wght-normal.woff2'],
  ['/qr.js','node_modules/qrcode-generator/dist/qrcode.mjs'],
  ...['app.js', 'reveal.js', 'connection.js', 'icons.js', 'sound.js', 'style.css', 'art/noche.png', 'art/noche-movil.png', 'art/titulo.svg'].map(path => ['/' + path, 'public/' + path])
]);
const addresses = Object.values(networkInterfaces()).flat()
  .filter(i => !i.internal && i.family === 'IPv4' && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address))
  .map(i => i.address);

export function buildServer() {
  const service = createService();
  const cleanup = setInterval(() => service.expire(), 60000);
  cleanup.unref();
  const server = createServer(async (req, res) => {
    const path = req.url.split('?')[0];
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Cache-Control', 'no-store');
    const json = (status, data) => {
      res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8'});
      res.end(JSON.stringify(data));
    };
    try {
      if (req.method === 'POST' && path === '/api') {
        if (req.headers['content-type']?.split(';')[0] !== 'application/json') return json(415, {error:'Se requiere JSON.'});
        let raw = '';
        req.setEncoding('utf8');
        for await (const chunk of req) {
          raw += chunk;
          if (raw.length > 4096) return json(413, {error:'Petición demasiado grande.'});
        }
        let body;
        try { body = JSON.parse(raw); } catch { return json(400, {error:'JSON no válido.'}); }
        return json(200, service.request(body));
      }
      if (req.method === 'GET' && path === '/catalog') {
        const local = /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host);
        return json(200, {catalog, addresses: local ? addresses : []});
      }
      if (req.method !== 'GET' || !files.has(path)) return json(404, {error:'No encontrado.'});
      const buffer = await readFile(new URL(files.get(path), import.meta.url));
      const ext = extname(files.get(path));
      if (['.png','.woff2'].includes(ext)) res.setHeader('Cache-Control','public, max-age=86400');
      res.writeHead(200, {'Content-Type':types[ext]});
      res.end(buffer);
    } catch (e) {
      if (e instanceof GameError) return json(e.status, {error:e.message});
      console.error(e);
      json(500, {error:'Error del servidor.'});
    }
  });
  server.on('close', () => clearInterval(cleanup));
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const port = Number(process.env.PORT || 3000);
  buildServer().listen(port, '0.0.0.0', () => {
    console.log('Trivia Navideña · http://localhost:' + port);
    for (const address of addresses) console.log('Red local · http://' + address + ':' + port);
  });
}
