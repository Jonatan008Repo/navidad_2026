import test from 'node:test';
import assert from 'node:assert/strict';
import {revealFeedback} from '../public/reveal.js';
import {createService, bank} from '../game.js';

test('A solas, un fallo señala la opción elegida y no reproduce el sonido de acierto', () => {
  for (let correct = 0; correct < 4; correct++) {
    for (let answer = 0; answer < 4; answer++) {
      const result = revealFeedback({online:false, correct, turn:1, players:[{id:1, answered:true, answer}]});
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

test('En línea, quien tiene el turno ve su resultado y los demás lo ven narrado', () => {
  const players = [{id:1,name:'Ana',answer:2,answered:true},{id:2,name:'Luz',answer:null,answered:false},{id:3,name:'Leo',answer:null,answered:false,timedOut:true}];
  const feedback = (me, turn) => revealFeedback({online:true, correct:1, players, me, turn});
  assert.match(feedback(1,1).status,/incorrecta/);
  assert.deepEqual(feedback(1,1).flags,['','solution','wrong','']);
  assert.match(feedback(2,1).status,/^Ana · Respuesta incorrecta/);
  assert.match(feedback(2,1).detail,/Eligió C/);
  assert.deepEqual(feedback(undefined,1).flags,['','solution','wrong','']);
  assert.match(feedback(1,3).status,/Leo · Se acabó el tiempo/);
  assert.match(feedback(3,3).status,/Se acabó el tiempo · 0 pts/);
  players[0].answer = 1;
  assert.match(feedback(2,1).status,/¡Ana acertó!/);
  assert.equal(feedback(2,1).sound,'good');
});

test('En pantalla compartida, un fallo solo afecta a quien tenía el turno', () => {
  const {request} = createService();
  const room = request({action:'create',online:false,teams:true,length:5,categories:['Historia'],challenges:false,names:['A','B']});
  const item = bank.Historia.find(q => q.pregunta === room.question.text);
  const wrong = room.question.options.findIndex(text => text !== item.opciones[item.correcta]);
  const reveal = request({action:'answer',code:room.code,token:room.token,round:room.round,game:room.game,id:room.turn,answer:wrong});
  const result = revealFeedback(reveal);
  assert.deepEqual(reveal.players.map(p => p.score),[0,0]);
  assert.equal(result.sound,'miss');
  const owner = reveal.players.find(p => p.id === room.turn).name;
  assert.ok(result.status.startsWith(owner + ' · Respuesta incorrecta'));
  assert.equal(result.flags[wrong],'wrong');
});

test('El resultado anuncia los puntos según la dificultad de la pregunta', () => {
  const players = [{id:1, name:'Ana', answer:2, answered:true}];
  for (const [level, gain] of [[1,100],[2,150],[3,200]]) {
    assert.match(revealFeedback({online:false, correct:2, turn:1, players, question:{level}}).status, new RegExp('\\+' + gain + ' pts'));
  }
});
