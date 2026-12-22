import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import {networkInterfaces} from 'node:os';
import {extname} from 'node:path';
import {pathToFileURL} from 'node:url';
import {createService, GameError, catalog, emojis} from './game.js';

const types = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.png': 'image/png', '.woff2': 'font/woff2', '.svg': 'image/svg+xml'
};
const files = new Map([
  ['/','public/index.html'],
  ['/jersey.woff2','node_modules/@fontsource/jersey-10/files/jersey-10-latin-400-normal.woff2'],
  ['/nunito.woff2','node_modules/@fontsource-variable/nunito/files/nunito-latin-wght-normal.woff2'],
  ['/qr.js','node_modules/qrcode-generator/dist/qrcode.mjs'],
  ...['app.js', 'reveal.js', 'progress.js', 'connection.js', 'icons.js', 'sound.js', 'style.css', 'art/noche.png', 'art/noche-movil.png', 'art/titulo.svg'].map(path => ['/' + path, 'public/' + path])
]);
// Private LAN addresses only (cloud machines may have public or other non-private ones).
export const addresses = Object.values(networkInterfaces()).flat()
  .filter(i => !i.internal && i.family === 'IPv4' && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address))
  .map(i => i.address);

// Inline style attributes are part of the templates; scripts, fonts and images stay same-origin.
const securityHeaders = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
  'Cross-Origin-Opener-Policy': 'same-origin',
  'Content-Security-Policy': "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; font-src 'self'; connect-src 'self'; object-src 'none'; base-uri 'none'; form-action 'self'; frame-ancestors 'none'"
};

// Fixed-window counter per key. Limits: [max hits, window in ms].
// A whole family can share one public IP (NAT): each device polls about 11 times every 10 s,
// so players are limited per session and the per-IP ceiling leaves room for 24 devices.
// Requests without a valid session (create, join, guesses) keep the strict per-IP quota.
export const limits = {
  ip: [600, 10000], session: [30, 10000], api: [40, 10000],
  create: [10, 600000], joinFail: [10, 60000]
};
function limiter(now) {
  const windows = new Map();
  return {
    blocked(kind, key) {
      const entry = windows.get(kind + key);
      return !!entry && entry.reset > now() && entry.count >= limits[kind][0];
    },
    hit(kind, key) {
      const [max, span] = limits[kind];
      let entry = windows.get(kind + key);
      if (!entry || entry.reset <= now()) windows.set(kind + key, entry = {count: 0, reset: now() + span});
      entry.count++;
      return entry.count > max;
    },
    sweep() {
      for (const [key, entry] of windows) if (entry.reset <= now()) windows.delete(key);
    }
  };
}

const loopback = address => ['127.0.0.1', '::1', '::ffff:127.0.0.1'].includes(address);

// The visitor's address for rate limits. Behind a reverse proxy every client shares the proxy's address,
// so TRUST_PROXY=1 reads it from the proxy's headers instead:
// - CLIENT_IP_HEADER names a header the proxy always overwrites (Render, behind Cloudflare: true-client-ip).
// - Otherwise the rightmost X-Forwarded-For entry, the one the nearest proxy added. Proxies like Render
//   append to whatever the visitor sent, so entries to its left can be invented.
export function clientAddress(req, {trustProxy = false, ipHeader = ''} = {}) {
  if (!trustProxy) return req.socket.remoteAddress;
  const named = ipHeader && req.headers[ipHeader]?.trim();
  const forwarded = req.headers['x-forwarded-for']?.split(',').map(part => part.trim()).filter(Boolean).at(-1);
  return named || forwarded || req.socket.remoteAddress;
}

export function buildServer({now = Date.now, trustProxy = process.env.TRUST_PROXY === '1',
  ipHeader = (process.env.CLIENT_IP_HEADER ?? '').trim().toLowerCase()} = {}) {
  let warned = false;
  const service = createService(now);
  const limit = limiter(now);
  const cleanup = setInterval(() => { service.expire(now()); limit.sweep(); }, 60000);
  cleanup.unref();
  const server = createServer(async (req, res) => {
    const path = req.url.split('?')[0];
    for (const [name, value] of Object.entries(securityHeaders)) res.setHeader(name, value);
    res.setHeader('Cache-Control', 'no-store');
    const json = (status, data) => {
      res.writeHead(status, {'Content-Type': 'application/json; charset=utf-8'});
      res.end(JSON.stringify(data));
    };
    const client = clientAddress(req, {trustProxy, ipHeader});
    if (trustProxy && ipHeader && !req.headers[ipHeader] && !warned) {
      warned = true;
      console.warn(`Aviso: falta la cabecera ${ipHeader}; los límites usan X-Forwarded-For. Revisa CLIENT_IP_HEADER.`);
    }
    const tooMany = (kind, message) => {
      res.setHeader('Retry-After', String(Math.ceil(limits[kind][1] / 1000)));
      return json(429, {error: message});
    };
    try {
      if (req.method === 'POST' && path === '/api') {
        if (limit.hit('ip', client)) return tooMany('ip', 'Demasiadas peticiones. Espera unos segundos.');
        if (req.headers['content-type']?.split(';')[0] !== 'application/json') return json(415, {error:'Se requiere JSON.'});
        let raw = '';
        req.setEncoding('utf8');
        for await (const chunk of req) {
          raw += chunk;
          if (raw.length > 4096) return json(413, {error:'Petición demasiado grande.'});
        }
        let body;
        try { body = JSON.parse(raw); } catch { return json(400, {error:'JSON no válido.'}); }
        const action = body?.action;
        // A real seat is limited on its own, so devices behind the same router don't starve each other.
        const seat = service.member(body ?? undefined);
        if (seat ? limit.hit('session', body.code + body.token) : limit.hit('api', client)) {
          return tooMany(seat ? 'session' : 'api', 'Demasiadas peticiones. Espera unos segundos.');
        }
        if (action === 'create' && limit.hit('create', client)) return tooMany('create', 'Has creado demasiadas salas. Espera unos minutos.');
        // Any request that names a room without a valid seat is a code lookup, whatever its action.
        const lookup = !seat && action !== 'create' && body?.code !== undefined;
        if (lookup && limit.blocked('joinFail', client)) return tooMany('joinFail', 'Demasiados códigos incorrectos. Espera un minuto.');
        try {
          return json(200, service.request(body));
        } catch (e) {
          // Count wrong room codes so nobody can try all 90,000 of them.
          if (lookup && e instanceof GameError && e.status === 404) limit.hit('joinFail', client);
          throw e;
        }
      }
      if (req.method === 'GET' && path === '/catalog') {
        // Only the host's own browser sees the LAN addresses: the Host header alone can be forged, and
        // behind a reverse proxy every visitor arrives from loopback. A proxy (declared with TRUST_PROXY
        // or revealed by its forwarding headers) means a public server, where LAN addresses are useless.
        const proxied = trustProxy || ['x-forwarded-for', 'forwarded', 'x-real-ip'].some(name => name in req.headers);
        const local = !proxied && loopback(req.socket.remoteAddress) && loopback(client) &&
          /^(localhost|127\.0\.0\.1|\[::1\])(:\d+)?$/.test(req.headers.host ?? '');
        return json(200, {catalog, emojis, addresses: local ? addresses : []});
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
  const port = Number(process.env.PORT || 3026);
  buildServer().listen(port, '0.0.0.0', () => {
    console.log('Trivia Navideña · http://localhost:' + port);
    for (const address of addresses) console.log('Red local · http://' + address + ':' + port);
  });
}
