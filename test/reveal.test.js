import test from 'node:test';
import assert from 'node:assert/strict';
import {revealFeedback} from '../public/reveal.js';
import {createService, bank} from '../game.js';

test('A solas, un fallo señala la opción elegida y no reproduce el sonido de acierto', () => {
  for (let correct = 0; correct < 4; correct++) {
    for (let answer = 0; answer < 4; answer++) {
      const result = revealFeedback({online:false, correct, players:[{id:1, answered:true, answer}]});
      if (answer === correct) {
        assert.equal(result.sound,'good');
        assert.equal(result.flags[answer],'right');
        assert.match(result.status,/Acertaste/);
      } else {
        assert.equal(result.sound,'miss');
        assert.equal(result.flags[answer],'wrong');
        assert.equal(result.flags[correct],'solution');
        assert.ok(!result.flags.includes('right'));
        assert.match(result.status,/incorrecta/);
        assert.ok(result.detail.includes('Elegiste ' + 'ABCD'[answer]));
      }
    }
  }
});

test('El resultado personal en línea no depende de las respuestas de los demás', () => {
  const players = [{id:1,answer:1,answered:true},{id:2,answer:2,answered:true},{id:3,answer:null,answered:false}];
  const feedback = me => revealFeedback({online:true, correct:1, players, me});
  assert.equal(feedback(1).sound,'good');
  assert.deepEqual(feedback(2).flags,['','solution','wrong','']);
  assert.match(feedback(3).status,/Sin respuesta/);
  assert.equal(feedback(3).sound,'miss');
  assert.match(feedback(undefined).status,/1 de 3/);
});

test('En pantalla compartida, dos fallos dan cero aciertos y cero puntos', () => {
  const {request} = createService();
  const room = request({action:'create',online:false,teams:true,length:5,categories:['Historia'],challenges:false,names:['A','B']});
  const answer = (view,id,index) => request({action:'answer',code:room.code,token:room.token,round:view.round,game:view.game,id,answer:index});
  const players = room.players.map(p => p.id);
  const item = bank.Historia.find(q => q.pregunta === room.question.text);
  const wrong = room.question.options.findIndex(text => text !== item.opciones[item.correcta]);
  const first = answer(room,players[0],wrong);
  const reveal = answer(first,players[1],wrong);
  const result = revealFeedback(reveal);
  assert.deepEqual(reveal.players.map(p => p.score),[0,0]);
  assert.equal(result.sound,'miss');
  assert.match(result.status,/0 de 2/);
  assert.equal(result.flags[wrong],'wrong');
});
