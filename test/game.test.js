import test from 'node:test';
import assert from 'node:assert/strict';
import {bank, catalog, createService} from '../game.js';
import {buildServer} from '../server.js';

const defaults = {
  action:'create', online:true, teams:false, length:5,
  challenges:true, categories:catalog.map(c => c.name), names:[]
};
function call(request, view, action, options) {
  const {code, token, round, game} = view;
  return {token,...request({code, token, action, round, game, ...options})};
}
function correctIndex({question:q}) {
  const item = bank[q.category].find(item => item.pregunta === q.text);
  const index = q.options.indexOf(item.opciones[item.correcta]);
  assert.notEqual(index, -1);
  return index;
}

test('Cada pregunta tiene cuatro opciones diferentes y una solución válida', () => {
  const seen = new Set();
  for (const questions of Object.values(bank)) {
    for (const {pregunta, opciones, correcta} of questions) {
      assert.ok(pregunta && !seen.has(pregunta));
      seen.add(pregunta);
      assert.equal(opciones.length,4);
      assert.equal(new Set(opciones).size,4);
      assert.ok(opciones.every(value => typeof value === 'string' && value.trim()));
      assert.ok(Number.isInteger(correcta) && opciones[correcta]);
    }
  }
});

test('Una pantalla reparte las mismas preguntas a todos, sin repeticiones ni turnos duplicados', () => {
  const {request} = createService();
  let view = request({...defaults, online:false, teams:true, names:['Renos','Duendes'], length:15});
  assert.throws(() => request({action:'join', code:view.code, name:'Ana'}),/una sola pantalla/);
  const seen = new Set();
  const topics = new Set();
  const dares = new Set();
  for (let round = 0; round < 15; round++) {
    assert.equal(view.phase,'question');
    assert.equal(view.round,round);
    assert.equal(view.correct,undefined);
    seen.add(view.question.text);
    topics.add(view.question.category);
    const answer = correctIndex(view);
    const [a,b] = view.players;
    assert.throws(() => call(request,view,'answer',{answer,id:b.id}),/turno/);
    const first = call(request,view,'answer',{answer,id:a.id});
    assert.equal(first.players[0].score,round*100);
    assert.equal(first.players[0].answer,undefined);
    assert.throws(() => call(request,view,'answer',{answer,id:a.id}),/turno/);
    const result = call(request,first,'answer',{answer:(answer+1)%4,id:b.id});
    assert.equal(result.phase,'reveal');
    assert.equal(result.correct,answer);
    assert.equal(result.dare.name,'Duendes');
    dares.add(result.dare.text);
    assert.equal(result.players[0].score,(round+1)*100);
    assert.equal(result.players[1].score,0);
    assert.throws(() => call(request,result,'reveal'),/pendientes/);
    view = call(request,result,'next');
    assert.throws(() => call(request,result,'next'));
  }
  assert.equal(seen.size,15);
  assert.equal(topics.size, catalog.length);
  assert.equal(dares.size,15);
  assert.equal(view.phase,'finished');
  const rematch = call(request,view,'again');
  assert.equal(rematch.players[0].score,0);
  assert.equal(rematch.round,0);
  assert.equal(rematch.game,2);
});

test('En línea se controla el acceso, se ocultan respuestas y se puede reconectar', () => {
  const {request} = createService();
  let host = request({...defaults, names:['Guía'], categories:['Historia']});
  const join = name => request({action:'join', code:host.code, name});
  const user = join('Ana');
  assert.throws(() => join('  ana  '),/uso/);
  assert.throws(() => call(request,user,'start'),/anfitrión/);
  assert.throws(() => call(request,{...user,token:'inválido'},'state'),/sala/);
  host = call(request,host,'start');
  assert.throws(() => join('Tarde'),/comenzó/);
  assert.equal(host.question.category,'Historia');
  const guest = call(request,user,'state');
  assert.equal(guest.question.text,host.question.text);
  assert.notEqual(guest.me,host.me);
  assert.ok(!JSON.stringify(guest).includes(host.token));
  const answer = correctIndex(guest);
  assert.throws(() => call(request,guest,'answer',{id:host.me,answer}),/turno/);
  assert.throws(() => call(request,guest,'answer',{id:guest.me,answer:-1}),/válida/);
  call(request,guest,'answer',{id:guest.me,answer});
  assert.throws(() => call(request,guest,'answer',{id:guest.me,answer}),/turno/);
  assert.equal(call(request,guest,'state').players[1].answer,answer);
  const watching = call(request,host,'state');
  assert.equal(watching.players[1].answered,true);
  assert.equal(watching.players[1].answer,undefined);
  assert.equal(watching.correct,undefined);
  assert.equal(watching.players[1].score,0);
  const result = call(request,host,'answer',{id:host.me,answer});
  assert.equal(result.dare,null);
  assert.deepEqual(result.players.map(p=>p.score),[100,100]);
  assert.throws(() => call(request,guest,'next'),/anfitrión/);
  const next = call(request,result,'next');
  assert.throws(() => call(request,guest,'answer',{id:guest.me,answer}),/cambiado/);
  const early = call(request,next,'reveal');
  assert.equal(early.dare,null);
  assert.deepEqual(early.players.map(p=>p.score),[100,100]);
  call(request,host,'leave');
  assert.throws(() => call(request,user,'state'),/cerró/);
});

test('Anfitrión sin jugar, salida de participantes y retos desactivados', () => {
  const {request} = createService();
  let host = request({...defaults, challenges:false});
  assert.throws(() => call(request,host,'start'),/participante/);
  const [a,b] = ['Luis','Luz'].map(name => request({action:'join',name,code:host.code}));
  host = call(request,host,'start');
  const player = call(request,a,'state');
  const answer = (correctIndex(player)+1)%4;
  assert.throws(() => call(request,host,'answer',{id:a.me,answer}),/turno/);
  call(request,player,'answer',{id:a.me,answer});
  call(request,b,'leave');
  const result = call(request,host,'state');
  assert.equal(result.players.length,1);
  assert.equal(result.phase,'reveal');
  assert.equal(result.dare,null);
  call(request,a,'leave');
  assert.equal(call(request,host,'state').phase,'lobby');
});

test('Rechaza configuraciones no válidas y elimina salas inactivas', () => {
  const {request,expire} = createService();
  for (const bad of [{categories:[]},{categories:['constructor']},{length:500},{names:[' ']},{online:false,names:[]}]) {
    assert.throws(() => request({...defaults,...bad}));
  }
  const host = request(defaults);
  expire(Date.now()+7*3600000);
  assert.throws(() => call(request,host,'state'),/cerró/);
});

test('HTTP sirve los recursos del juego, crea una sala y protege el banco de respuestas', async t => {
  const server = buildServer();
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port;
  for (const path of ['/','/app.js','/reveal.js','/connection.js','/style.css','/qr.js','/sound.js','/icons.js','/art/titulo.svg','/art/noche.png','/art/noche-movil.png','/jersey.woff2','/nunito.woff2']) {
    const res = await fetch(base + path);
    assert.equal(res.status,200,path);
    if (path.endsWith('.js')) assert.match(res.headers.get('content-type'),/javascript/);
    await res.arrayBuffer();
  }
  assert.equal((await fetch(base + '/data/preguntas.json')).status,404);
  const post = body => fetch(base+'/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const host = await (await post(defaults)).json();
  const guest = await (await post({action:'join',code:host.code,name:'Isa'})).json();
  assert.equal(guest.players[0].name,'Isa');
  assert.equal((await post({action:'state',code:host.code})).status,403);
  assert.equal((await post({action:'create',names:['x'.repeat(4500)]})).status,413);
});
