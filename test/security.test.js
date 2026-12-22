import test from 'node:test';
import assert from 'node:assert/strict';
import {networkInterfaces} from 'node:os';
import {addresses, buildServer, limits} from '../server.js';
import {catalog, createService} from '../game.js';

const room = {action:'create', online:true, teams:false, length:5, challenges:false, categories:[catalog[0].name], names:[]};

async function start(t, options) {
  // Tests choose trustProxy themselves: the TRUST_PROXY of the machine running them (e.g. Render) must not change results.
  const server = buildServer({trustProxy:false, ipHeader:'', ...options});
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
  // Requests without a room code: only the general anonymous quota applies to them.
  for (let i = 0; i < limits.api[0]; i++) assert.notEqual((await post({action:'state'})).status, 429);
  assert.equal((await post({action:'state'})).status, 429);
  now += limits.api[1];
  assert.equal((await post({action:'state'})).status, 404);
});

test('S1/S2 · Tras un proxy de confianza, los límites distinguen a cada cliente', async t => {
  const {post} = await start(t, {trustProxy:true});
  for (let i = 0; i < limits.create[0]; i++) await post(room, {'X-Forwarded-For':'203.0.113.1'});
  assert.equal((await post(room, {'X-Forwarded-For':'203.0.113.1'})).status, 429);
  assert.equal((await post(room, {'X-Forwarded-For':'203.0.113.2'})).status, 200);
});

test('S2 · Tras el proxy no sirve inventar IP en X-Forwarded-For para esquivar el límite de códigos', async t => {
  const {post} = await start(t, {trustProxy:true});
  // Like Render: the proxy appends the real address after whatever the visitor sent.
  for (let i = 0; i < limits.joinFail[0]; i++) {
    assert.equal((await post({action:'join', code:'00000', name:'x'}, {'X-Forwarded-For':`198.51.100.${i}, 203.0.113.7`})).status, 404);
  }
  assert.equal((await post({action:'join', code:'00000', name:'x'}, {'X-Forwarded-For':'198.51.100.99, 203.0.113.7'})).status, 429);
  // Another real visitor is not affected.
  assert.equal((await post({action:'join', code:'00000', name:'x'}, {'X-Forwarded-For':'198.51.100.99, 203.0.113.8'})).status, 404);
});

test('S2 · Con CLIENT_IP_HEADER, los límites usan la cabecera que fija el proxy', async t => {
  const {post} = await start(t, {trustProxy:true, ipHeader:'true-client-ip'});
  const original = console.warn;
  t.after(() => { console.warn = original; });
  for (let i = 0; i < limits.joinFail[0]; i++) {
    await post({action:'join', code:'00000', name:'x'}, {'True-Client-IP':'203.0.113.7', 'X-Forwarded-For':`198.51.100.${i}`});
  }
  assert.equal((await post({action:'join', code:'00000', name:'x'}, {'True-Client-IP':'203.0.113.7', 'X-Forwarded-For':'198.51.100.99'})).status, 429);
  assert.equal((await post({action:'join', code:'00000', name:'x'}, {'True-Client-IP':'203.0.113.8'})).status, 404);
  // If the header is missing, the server warns once and falls back to X-Forwarded-For.
  const warnings = [];
  console.warn = message => warnings.push(message);
  await post({action:'join', code:'00000', name:'x'}, {'X-Forwarded-For':'203.0.113.9'});
  await post({action:'join', code:'00000', name:'x'}, {'X-Forwarded-For':'203.0.113.9'});
  assert.equal(warnings.length, 1);
  assert.match(warnings[0], /true-client-ip/);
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

test('S3 · Detrás de un proxy en el mismo equipo, los visitantes no ven las IP de la red local', async t => {
  const catalog = async (port, headers = {}) => (await (await fetch(`http://127.0.0.1:${port}/catalog`, {headers})).json()).addresses;
  // The host's own browser, without a proxy, still gets this machine's private addresses (none on many cloud hosts).
  const direct = await start(t);
  assert.deepEqual(await catalog(direct.port), addresses);
  // A local proxy forwards every visitor from 127.0.0.1, often with Host: localhost.
  for (const headers of [{'X-Forwarded-For':'203.0.113.9'}, {'X-Forwarded-For':'127.0.0.1'}, {Forwarded:'for=203.0.113.9'}, {'X-Real-IP':'203.0.113.9'}]) {
    assert.deepEqual(await catalog(direct.port, headers), [], JSON.stringify(headers));
  }
  // With TRUST_PROXY the server knows it is public: never, not even for a request that looks local.
  const proxied = await start(t, {trustProxy:true});
  assert.deepEqual(await catalog(proxied.port), []);
  assert.deepEqual(await catalog(proxied.port, {'X-Forwarded-For':'203.0.113.9'}), []);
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

test('Hasta 24 dispositivos detrás de la misma IP pueden jugar sin que el límite los frene', async t => {
  let now = 0;
  const {post} = await start(t, {now: () => now});
  const host = await (await post(room)).json();
  const guests = [];
  for (let i = 0; i < 23; i++) guests.push(await (await post({action:'join', code:host.code, name:'Jugador ' + i})).json());
  const devices = [host, ...guests];
  // Ten seconds of polling from every device, a little faster than the real client (950 ms).
  for (let poll = 0; poll < 11; poll++) {
    const statuses = await Promise.all(devices.map(d => post({action:'state', code:host.code, token:d.token}).then(r => r.status)));
    assert.ok(statuses.every(status => status === 200), 'Sondeo ' + poll + ': ' + statuses.join(','));
  }
});

test('Un dispositivo que abusa se frena solo, sin afectar al resto ni abrir la puerta a tokens falsos', async t => {
  let now = 0;
  const {post} = await start(t, {now: () => now});
  const host = await (await post(room)).json();
  const guest = await (await post({action:'join', code:host.code, name:'Luz'})).json();
  const poll = d => post({action:'state', code:host.code, token:d.token}).then(r => r.status);
  for (let i = 0; i < limits.session[0]; i++) assert.equal(await poll(guest), 200);
  assert.equal(await poll(guest), 429);
  assert.equal(await poll(host), 200);
  // Invented tokens are not a session: they share the strict anonymous quota of the IP.
  let blocked = false;
  for (let i = 0; i <= limits.api[0] && !blocked; i++) blocked = await poll({token:'falso' + i}) === 429;
  assert.ok(blocked);
  now += limits.session[1];
  assert.equal(await poll(guest), 200);
});

test('S2 · Ninguna acción sin sesión revela si una sala existe ni esquiva el límite de códigos', async t => {
  const {post} = await start(t);
  const host = await (await post(room)).json();
  const missing = host.code === '10000' ? '10001' : '10000';
  const reply = async body => { const res = await post(body); return [res.status, (await res.json()).error]; };
  // An existing room and a missing one answer exactly the same, with or without an invented token.
  for (const action of ['state', 'answer', 'start', 'leave']) {
    assert.deepEqual(await reply({action, code:host.code}), await reply({action, code:missing}), action);
    assert.deepEqual(await reply({action, code:host.code, token:'falso'}), await reply({action, code:missing, token:'falso'}), action);
  }
  // Those lookups spend the same attempts as a wrong join: after them, even the right code is refused.
  const blocked = await post({action:'join', code:host.code, name:'Intruso'});
  assert.equal(blocked.status, 429);
  assert.match((await blocked.json()).error, /códigos incorrectos/);
  // The host's own session is not a lookup and keeps working.
  assert.equal((await post({action:'state', code:host.code, token:host.token})).status, 200);
});
