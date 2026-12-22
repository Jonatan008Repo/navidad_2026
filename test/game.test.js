import test from 'node:test';
import assert from 'node:assert/strict';
import {bank, catalog, createService, emojis, pick, points, autoSeconds} from '../game.js';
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

test('Cada pregunta tiene una dificultad de 1 a 3 y hay de los tres niveles', () => {
  const levels = Object.values(bank).flat().map(q => q.dificultad);
  assert.ok(levels.every(level => [1,2,3].includes(level)));
  for (const level of [1,2,3]) assert.ok(levels.filter(l => l === level).length >= 60, 'nivel ' + level);
});

test('Una pantalla da a cada equipo su propia pregunta por turnos, en orden barajado y sin repeticiones', () => {
  const {request} = createService();
  let view = request({...defaults, online:false, teams:true, names:['Renos','Duendes'], length:15});
  assert.throws(() => request({action:'join', code:view.code, name:'Ana'}),/una sola pantalla/);
  const [renos, duendes] = view.players;
  const order = [view.turn, view.next];
  assert.deepEqual([...order].sort(), [renos.id, duendes.id].sort());
  const seen = new Set();
  const topics = new Set();
  const dares = [];
  const expected = {[renos.id]:0, [duendes.id]:0};
  for (let round = 0; round < 30; round++) {
    const owner = order[round % 2];
    const other = order[(round + 1) % 2];
    assert.equal(view.phase,'question');
    assert.equal(view.round,round);
    assert.equal(view.turn,owner);
    assert.equal(view.next,round === 29 ? null : other);
    assert.equal(view.turnRound,Math.floor(round/2) + 1);
    assert.equal(view.correct,undefined);
    assert.equal(view.question.player,undefined);
    assert.equal(view.question.recycled,undefined);
    assert.ok([1,2,3].includes(view.question.level));
    seen.add(view.question.text);
    topics.add(view.question.category);
    const answer = correctIndex(view);
    assert.throws(() => call(request,view,'answer',{answer,id:other}),/turno/);
    // Renos always hit, Duendes always miss; harder questions are worth more.
    const hit = owner === renos.id;
    const result = call(request,view,'answer',{answer:hit ? answer : (answer+1)%4,id:owner});
    if (hit) expected[owner] += points[view.question.level];
    assert.equal(result.phase,'reveal');
    assert.equal(result.correct,answer);
    assert.throws(() => call(request,result,'answer',{answer,id:owner}),/terminó/);
    if (!hit) {
      assert.equal(result.dare.name,'Duendes');
      dares.push(result.dare.text);
    } else assert.equal(result.dare,null);
    assert.deepEqual(result.players.map(p => p.score),[expected[renos.id],0]);
    assert.equal(result.last,round === 29);
    assert.throws(() => call(request,result,'reveal'),/pendientes/);
    view = call(request,result,'next');
    assert.throws(() => call(request,result,'next'));
  }
  assert.equal(seen.size,30);
  assert.equal(topics.size, catalog.length);
  assert.equal(dares.length,15);
  assert.equal(new Set(dares).size,15);
  assert.equal(view.phase,'finished');
  assert.equal(view.shown.length,30);
  const rematch = call(request,view,'again');
  assert.equal(rematch.players[0].score,0);
  assert.equal(rematch.round,0);
  assert.equal(rematch.game,2);
});

test('Precisión, rachas y repaso de fallos calculados en el servidor', () => {
  const {request} = createService();
  let view = request({...defaults, online:false, names:['Ana'], length:5, challenges:false});
  const plan = [true, true, false, true, false];
  const missed = [];
  for (const hit of plan) {
    assert.equal(view.players[0].misses, undefined);
    const answer = correctIndex(view);
    const pickedIndex = hit ? answer : (answer + 1) % 4;
    if (!hit) missed.push({category:view.question.category, text:view.question.text, correct:view.question.options[answer], answer:view.question.options[pickedIndex]});
    view = call(request, call(request,view,'answer',{id:view.turn, answer:pickedIndex}), 'next');
  }
  const [ana] = view.players;
  assert.equal(view.phase,'finished');
  assert.deepEqual([ana.hits, ana.asked, ana.best, ana.streak],[3,5,2,0]);
  assert.deepEqual(ana.misses, missed);
});

test('La dificultad se adapta: quien acierta recibe preguntas más difíciles', () => {
  const average = hitAll => {
    let sum = 0, count = 0;
    for (let run = 0; run < 6; run++) {
      const {request} = createService();
      let view = request({...defaults, online:false, names:['Ana'], length:15, challenges:false});
      while (view.phase === 'question') {
        sum += view.question.level; count++;
        const answer = correctIndex(view);
        view = call(request, call(request,view,'answer',{id:view.turn, answer:hitAll ? answer : (answer + 1) % 4}), 'next');
      }
    }
    return sum / count;
  };
  const strong = average(true), weak = average(false);
  assert.ok(strong > weak + 0.4, `nivel medio ${strong} con aciertos frente a ${weak} con fallos`);
  assert.ok(weak < 1.5);
});

test('Elegir pregunta: primero las no vistas, luego la dificultad más cercana y otro tema', () => {
  const q = (id, level, category, recycled = false) => ({id, level, category, recycled, age:0});
  assert.equal(pick([q(1,1,'A',true), q(2,3,'A')], 1, null).id, 2);
  assert.equal(pick([{...q(1,1,'A',true), age:1}, {...q(2,3,'B',true), age:0}], 1, null).id, 2);
  assert.equal(pick([q(1,3,'A'), q(2,2,'A'), q(3,1,'A')], 1, null).id, 3);
  assert.equal(pick([q(1,3,'A'), q(2,2,'B')], 3, null).id, 1);
  assert.equal(pick([q(1,2,'A'), q(2,2,'B')], 2, 'A').id, 2);
  const pool = [q(1,2,'A'), q(2,2,'B')];
  pick(pool, 2, null);
  assert.equal(pool.length, 1);
});

test('Con avance automático, la siguiente pregunta llega sola tras la solución', () => {
  let now = 0;
  const {request} = createService(() => now);
  let view = request({...defaults, online:false, names:['Ana','Luis'], autoNext:true});
  assert.equal(view.autoNext, true);
  view = call(request,view,'answer',{id:view.turn, answer:0});
  assert.equal(view.phase,'reveal');
  assert.equal(view.deadline, autoSeconds * 1000);
  now += autoSeconds * 1000;
  const next = call(request,view,'state');
  assert.equal(next.phase,'question');
  assert.equal(next.round,1);
  assert.throws(() => request({...defaults, online:false, names:['Ana'], autoNext:'sí'}),/opciones/);
});

test('El sondeo sin cambios devuelve solo el reloj', () => {
  const {request} = createService();
  const view = request({...defaults, online:false, names:['Ana'], seconds:30});
  const quiet = request({action:'state', code:view.code, token:view.token, revision:view.revision});
  assert.deepEqual(Object.keys(quiet).sort(), ['deadline','revision','serverTime','unchanged']);
  assert.equal(quiet.deadline, view.deadline);
  assert.throws(() => request({action:'state', code:view.code, token:'otro', revision:view.revision}),/sala/);
  assert.ok(request({action:'state', code:view.code, token:view.token, revision:view.revision - 1}).question);
});

test('Cada participante lleva su emoji navideño, elegido o asignado', () => {
  const {request} = createService();
  const local = request({...defaults, online:false, names:['A','B','C'], emojis:['⛄','⛄']});
  assert.deepEqual(local.players.map(p => p.emoji),['⛄','⛄',emojis[0]]);
  assert.throws(() => request({...defaults, online:false, names:['A'], emojis:['🍕']}),/emoji/);
  assert.throws(() => request({...defaults, online:false, names:['A'], emojis:['']}),/emoji/);
  const host = request({...defaults, names:['Guía'], emojis:['🎄']});
  assert.equal(host.players[0].emoji,'🎄');
  const guest = request({action:'join', code:host.code, name:'Ana', emoji:'🦌'});
  const auto = request({action:'join', code:host.code, name:'Leo'});
  assert.deepEqual(auto.players.map(p => p.emoji),['🎄','🦌',emojis[0]]);
  assert.throws(() => request({action:'join', code:host.code, name:'Isa', emoji:'<b>'}),/emoji/);
  assert.equal(call(request,guest,'state').players[1].emoji,'🦌');
});

test('Exige preguntas suficientes para todos los participantes', () => {
  const {request} = createService();
  const many = Array.from({length:5}, (_,i) => 'J' + i);
  assert.throws(() => request({...defaults, online:false, length:15, categories:['Historia'], names:many}),/Faltan preguntas/);
  assert.equal(request({...defaults, online:false, length:15, categories:['Historia'], names:many.slice(1)}).phase,'question');
  const host = request({...defaults, length:15, categories:['Historia']});
  for (const name of many) request({action:'join', code:host.code, name});
  assert.throws(() => call(request,host,'start'),/Faltan preguntas/);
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
  const session = id => id === host.me ? host : user;
  const state = id => call(request,session(id),'state');
  const name = id => id === host.me ? 'Guía' : 'Ana';
  const first = host.turn, second = host.next;
  assert.deepEqual([first, second].sort(), [host.me, user.me].sort());
  const guest = state(user.me);
  assert.equal(guest.question.text,host.question.text);
  assert.notEqual(guest.me,host.me);
  assert.ok(!JSON.stringify(guest).includes(host.token));
  let answer = correctIndex(guest);
  // Nobody answers out of turn, nor on behalf of another device.
  assert.throws(() => call(request,state(second),'answer',{id:second,answer}),/turno/);
  assert.throws(() => call(request,state(second),'answer',{id:first,answer}),/turno/);
  const points1 = points[host.question.level];
  let result = call(request,state(first),'answer',{id:first,answer});
  assert.equal(result.phase,'reveal');
  const scores = () => Object.fromEntries(state(host.me).players.map(p => [p.id, p.score]));
  assert.deepEqual(scores(),{[first]:points1, [second]:0});
  assert.throws(() => call(request,state(user.me),'next'),/anfitrión/);
  const stale = state(first);
  const next = call(request,state(host.me),'next');
  assert.throws(() => call(request,stale,'answer',{id:first,answer}),/cambiado/);
  assert.equal(next.turn,second);
  answer = correctIndex(next);
  assert.throws(() => call(request,state(first),'answer',{id:second,answer}),/turno/);
  assert.throws(() => call(request,state(second),'answer',{id:second,answer:-1}),/válida/);
  result = call(request,state(second),'answer',{id:second,answer:(answer+1)%4});
  assert.equal(result.dare.name,name(second));
  assert.deepEqual(scores(),{[first]:points1, [second]:0});
  const third = call(request,state(host.me),'next');
  assert.equal(third.turn,first);
  assert.equal(third.turnRound,2);
  const early = call(request,third,'reveal');
  assert.equal(early.dare,null);
  assert.deepEqual(scores(),{[first]:points1, [second]:0});
  call(request,host,'leave');
  assert.throws(() => call(request,user,'state'),/cerró/);
});

test('Anfitrión sin jugar, salida de participantes y retos desactivados', () => {
  const {request} = createService();
  let host = request({...defaults, challenges:false});
  assert.throws(() => call(request,host,'start'),/participante/);
  const guests = ['Luis','Luz','Lalo'].map(name => request({action:'join',name,code:host.code}));
  host = call(request,host,'start');
  const byId = id => guests.find(g => g.me === id);
  const first = host.turn, second = host.next;
  const third = guests.map(g => g.me).find(id => id !== first && id !== second);
  const player = call(request,byId(first),'state');
  const answer = (correctIndex(player)+1)%4;
  assert.throws(() => call(request,host,'answer',{id:first,answer}),/turno/);
  call(request,byId(third),'leave');
  assert.equal(call(request,host,'state').phase,'question');
  const result = call(request,player,'answer',{id:first,answer});
  assert.equal(result.players.length,2);
  assert.equal(result.phase,'reveal');
  assert.equal(result.dare,null);
  const turn2 = call(request,host,'next');
  assert.equal(turn2.round,1);
  assert.equal(turn2.turn,second);
  // The third player left, so their turn (round 2) is skipped when the current one leaves too.
  call(request,byId(second),'leave');
  const back = call(request,host,'state');
  assert.equal(back.phase,'question');
  assert.equal(back.round,3);
  assert.equal(back.turn,first);
  assert.equal(back.shown.length,3);
  // Closing the question of the player who left must not close the next player's turn.
  assert.throws(() => call(request,turn2,'reveal'),/ha cambiado/);
  const still = call(request,host,'state');
  assert.equal(still.phase,'question');
  assert.equal(still.round,3);
  call(request,byId(first),'leave');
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
  const server = buildServer({trustProxy:false});
  await new Promise(resolve => server.listen(0,'127.0.0.1',resolve));
  t.after(() => server.close());
  const base = 'http://127.0.0.1:' + server.address().port;
  for (const path of ['/','/app.js','/reveal.js','/progress.js','/connection.js','/style.css','/qr.js','/sound.js','/icons.js','/art/titulo.svg','/art/noche.png','/art/noche-movil.png','/jersey.woff2','/nunito.woff2']) {
    const res = await fetch(base + path);
    assert.equal(res.status,200,path);
    if (path.endsWith('.js')) assert.match(res.headers.get('content-type'),/javascript/);
    await res.arrayBuffer();
  }
  assert.equal((await fetch(base + '/data/preguntas.json')).status,404);
  assert.deepEqual((await (await fetch(base + '/catalog')).json()).emojis,emojis);
  const post = body => fetch(base+'/api',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});
  const host = await (await post(defaults)).json();
  const guest = await (await post({action:'join',code:host.code,name:'Isa'})).json();
  assert.equal(guest.players[0].name,'Isa');
  assert.equal((await post({action:'state',code:host.code})).status,404);
  assert.equal((await post({action:'create',names:['x'.repeat(4500)]})).status,413);
});

test('Cada resultado queda en el servidor aunque un dispositivo no viera la solución, y solo lo recibe su dueño', () => {
  let now = 0;
  const {request} = createService(() => now);
  let host = request({...defaults, autoNext:true, seconds:15, names:['Guía'], length:5});
  const guest = request({action:'join', code:host.code, name:'Ana'});
  host = call(request,host,'start');
  const sessions = {[host.me]:host, [guest.me]:guest};
  const owner = host.turn;
  const category = host.question.category;
  // The owner's tab sleeps: the turn times out and auto-advances without it ever seeing the reveal.
  now += 15000; call(request,host,'state');
  now += autoSeconds * 1000;
  const back = call(request,host,'state');
  assert.equal(back.round,1);
  assert.equal(back.phase,'question');
  const mine = call(request,sessions[owner],'state');
  assert.deepEqual(mine.players.find(p => p.id === owner).results, [{round:0, category, hit:false}]);
  // Online, nobody receives someone else's results.
  const other = Object.values(sessions).find(s => s.me !== owner);
  const theirs = call(request,other,'state');
  assert.equal(theirs.players.find(p => p.id === owner).results, undefined);
});
