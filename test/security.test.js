import test from 'node:test';
import assert from 'node:assert/strict';
import {networkInterfaces} from 'node:os';
import {buildServer, limits} from '../server.js';
import {catalog, createService} from '../game.js';

const room = {action:'create', online:true, teams:false, length:5, challenges:false, categories:[catalog[0].name], names:[]};

async function start(t, options) {
  const server = buildServer(options);
  await new Promise(resolve => server.listen(0, '0.0.0.0', resolve));
  t.after(() => server.close());
  const port = server.address().port;
  const post = (body, headers = {}) => fetch(`http://127.0.0.1:${port}/api`, {
    method:'POST', headers:{'Content-Type':'application/json', ...headers}, body:JSON.stringify(body)
  });
  return {port, post};
}

test('S1 · Un cliente no puede llenar el servidor creando salas', async t => {
  const {post} = await start(t);
  for (let i = 0; i < limits.create[0]; i++) assert.equal((await post(room)).status, 200);
  const blocked = await post(room);
  assert.equal(blocked.status, 429);
  assert.ok(Number(blocked.headers.get('retry-after')) > 0);
  assert.match((await blocked.json()).error, /demasiadas salas/);
});

test('S1 · Las salas en espera abandonadas caducan a los 30 minutos, las partidas activas no', () => {
  let now = 0;
  const {request, expire} = createService(() => now);
  const idle = request(room);
  const playing = request({...room, online:false, names:['Ana']});
  now = 31 * 60000;
  expire(now);
  assert.throws(() => request({action:'state', code:idle.code, token:idle.token}), /cerró/);
  assert.equal(request({action:'state', code:playing.code, token:playing.token}).phase, 'question');
});

test('S2 · Se bloquea adivinar códigos de sala por fuerza bruta', async t => {
  const {post} = await start(t);
  const host = await (await post(room)).json();
  let wrong = 10000;
  for (let i = 0; i < limits.joinFail[0]; i++) {
    if (String(wrong) === host.code) wrong++;
    assert.equal((await post({action:'join', code:String(wrong++), name:'x' + i})).status, 404);
  }
  // Even the right code is refused once the attempts run out.
  const blocked = await post({action:'join', code:host.code, name:'Intruso'});
  assert.equal(blocked.status, 429);
  assert.match((await blocked.json()).error, /códigos incorrectos/);
});

test('S1/S2 · El límite general frena la inundación de peticiones y se recupera con el tiempo', async t => {
  let now = 0;
  const {post} = await start(t, {now: () => now});
  for (let i = 0; i < limits.api[0]; i++) assert.notEqual((await post({action:'state', code:'00000'})).status, 429);
  assert.equal((await post({action:'state', code:'00000'})).status, 429);
  now += limits.api[1];
  assert.equal((await post({action:'state', code:'00000'})).status, 404);
});

test('S1/S2 · Tras un proxy de confianza, los límites distinguen a cada cliente', async t => {
  const {post} = await start(t, {trustProxy:true});
  for (let i = 0; i < limits.create[0]; i++) await post(room, {'X-Forwarded-For':'203.0.113.1'});
  assert.equal((await post(room, {'X-Forwarded-For':'203.0.113.1'})).status, 429);
  assert.equal((await post(room, {'X-Forwarded-For':'203.0.113.2'})).status, 200);
});

test('S3 · Falsificar la cabecera Host no revela las IP de la red local', async t => {
  const lan = Object.values(networkInterfaces()).flat().find(i => !i.internal && i.family === 'IPv4');
  if (!lan) return t.skip('Sin interfaz de red para conectar desde fuera de localhost');
  const {port} = await start(t);
  const http = await import('node:http');
  const body = await new Promise((resolve, reject) => http.get({host:lan.address, port, path:'/catalog', headers:{host:'localhost'}}, res => {
    let data = '';
    res.on('data', chunk => data += chunk);
    res.on('end', () => resolve(JSON.parse(data)));
  }).on('error', reject));
  assert.deepEqual(body.addresses, []);
});

test('S4 · Las respuestas llevan CSP y prohíben incrustar el juego en otra web', async t => {
  const {port} = await start(t);
  for (const path of ['/', '/app.js', '/catalog']) {
    const res = await fetch(`http://127.0.0.1:${port}${path}`);
    const csp = res.headers.get('content-security-policy');
    assert.match(csp, /default-src 'self'/, path);
    assert.match(csp, /script-src 'self'(;|$)/, path);
    assert.match(csp, /frame-ancestors 'none'/, path);
    assert.equal(res.headers.get('x-frame-options'), 'DENY', path);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff', path);
    await res.arrayBuffer();
  }
});
