import test from 'node:test';
import assert from 'node:assert/strict';
import {bank, catalog, createService, points} from '../game.js';

const config = {
  action:'create', online:false, teams:false, length:15, seconds:0,
  challenges:false, categories:['Tradiciones'], names:['Ana']
};
function action(request,room,action,data={}) {
  const {code,token,game,round}=room;
  return {token,...request({code,token,game,round,action,...data})};
}

// Every participant answers `length` questions of their own, one turn each, in a fixed rotation.
function finish(request,room) {
  const ids=[];
  const n=room.players.length;
  const total=room.length*n;
  const order=[];
  for (let i=0;i<total;i++) {
    assert.equal(room.phase,'question');
    assert.equal(room.shown.length,i+1);
    if (i<n) order.push(room.turn);
    else assert.equal(room.turn,order[i%n]);
    ids.push(room.question.id);
    room=action(request,room,'answer',{id:room.turn,answer:i%4});
    assert.equal(room.phase,'reveal');
    room=action(request,room,'next');
  }
  assert.equal(room.phase,'finished');
  assert.deepEqual([...order].sort(),room.players.map(p=>p.id).sort());
  assert.deepEqual(room.shown,ids);
  assert.equal(new Set(ids).size,ids.length);
  return room;
}

test('Las siete categorías permiten cuatro partidas de 15 sin repetir, incluso en la quinta se reciclan las más viejas', () => {
  const {request}=createService();
  assert.equal(catalog.length,7);
  const all=new Set();
  for (const {name,count} of catalog) {
    assert.ok(count>=60);
    let room=request({...config,categories:[name]});
    const ids=[];
    for (let i=0;i<4;i++) {
      room=finish(request,room);
      ids.push(...room.shown);
      room=action(request,room,'again');
    }
    assert.equal(new Set(ids).size,60);
    for (const id of ids) {
      assert.ok(Number.isInteger(id) && !all.has(id));
      all.add(id);
    }
    // The fifth game recycles the 15 oldest questions, oldest first.
    if (count===60) assert.deepEqual(finish(request,room).shown,ids.slice(0,15));
  }
});

test('El historial funciona entre partidas a solas, en equipos y con invitados en distintas salas', () => {
  const {request}=createService();
  const solo=finish(request,request(config));
  const team=finish(request,request({...config,length:5,teams:true,names:['Rojo','Verde','Azul'],history:solo.shown}));
  assert.equal(team.shown.length,15);
  const history=[...solo.shown,...team.shown];
  const host=request({...config,online:true,names:[],history:solo.shown});
  const guest=request({action:'join',name:'Luz',code:host.code,history:team.shown});
  for (let i=0;i<2;i++) {
    let room=action(request,host,'state');
    room=action(request,room,'start');
    for (let j=0;j<15;j++) {
      const guestView=action(request,guest,'state');
      assert.deepEqual(guestView.question,room.question);
      history.push(room.question.id);
      action(request,guestView,'answer',{id:guest.me,answer:0});
      room=action(request,room,'next');
    }
    action(request,room,'again');
  }
  assert.equal(new Set(history).size,60);
});

test('Se agotan los temas sin usar antes de repetir preguntas al mezclar categorías', () => {
  const {request}=createService();
  const categories=['Navidad en el mundo','Sabores'];
  const questions=categories.flatMap(name=>bank[name]);
  const history=questions.slice(0,-3).map(q=>q.id);
  const {shown}=finish(request,request({...config,categories,history}));
  assert.ok(shown.slice(0,3).every(id=>!history.includes(id)));
  assert.deepEqual(shown.slice(3),history.slice(0,12));
});

test('Tiempo independiente por turno, sin puntos al vencer ni respuestas tardías', () => {
  let now=100;
  const {request}=createService(()=>now);
  const first=request({...config,names:['A','B'],seconds:15});
  const owner=first.turn, other=first.next;
  now+=15000;
  assert.throws(()=>action(request,first,'answer',{id:owner,answer:1}),/terminó/);
  const revealed=action(request,first,'state');
  assert.equal(revealed.phase,'reveal');
  assert.equal(revealed.deadline,null);
  assert.deepEqual(revealed.players.map(p=>p.timedOut),revealed.players.map(p=>p.id===owner));
  assert.ok(revealed.players.every(p=>!p.score));
  now+=60000;
  const next=action(request,revealed,'next');
  assert.equal(next.turn,other);
  assert.equal(next.deadline,now+15000);
  assert.ok(next.players.every(p=>!p.timedOut));
});

test('Reloj común en línea para el turno y vencimiento automático', () => {
  let now=0;
  const {request}=createService(()=>now);
  let host=request({...config,online:true,seconds:30});
  const guest=request({action:'join',name:'Luz',code:host.code});
  host=action(request,host,'start');
  const session=id=>id===host.me?host:guest;
  const first=host.turn, second=host.next;
  now+=12000;
  const g=action(request,guest,'state');
  assert.equal(g.deadline,host.deadline);
  assert.equal(g.turn,first);
  const q=bank.Tradiciones.find(q=>q.id===host.question.id);
  const answer=host.question.options.indexOf(q.opciones[q.correcta]);
  const gained=points[host.question.level];
  action(request,action(request,session(first),'state'),'answer',{id:first,answer});
  host=action(request,host,'state');
  host=action(request,host,'next');
  assert.equal(host.turn,second);
  assert.equal(host.deadline,42000);
  now+=30000;
  assert.throws(()=>action(request,action(request,session(second),'state'),'answer',{id:second,answer:0}),/terminó/);
  for(const player of [guest,host]) {
    const result=action(request,player,'state');
    assert.equal(result.phase,'reveal');
    assert.deepEqual(Object.fromEntries(result.players.map(p=>[p.id,[p.score,p.timedOut]])),{[first]:[gained,false],[second]:[0,true]});
  }
});

test('Se puede jugar sin límite y solo se aceptan los tiempos configurados', () => {
  let now=0;
  const {request}=createService(()=>now);
  const room=request(config);
  now+=900000;
  assert.equal(action(request,room,'state').phase,'question');
  assert.equal(room.deadline,null);
  assert.throws(()=>request({...config,seconds:-2}),/Tiempo/);
});
