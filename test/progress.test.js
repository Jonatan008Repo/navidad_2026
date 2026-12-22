import test from 'node:test';
import assert from 'node:assert/strict';
import {accuracy, estimate, isLong, tally, optionLabel, countdownAnnouncement, pointsFor} from '../public/progress.js';
import {points} from '../game.js';

test('Los puntos que muestra la interfaz coinciden con los que suma el servidor', () => {
  for (const level of [1,2,3]) assert.equal(pointsFor(level), points[level]);
});

test('Precisión redondeada y sin dividir entre cero', () => {
  assert.equal(accuracy({hits:2, asked:3}), 67);
  assert.equal(accuracy({hits:0, asked:0}), 0);
  assert.equal(accuracy({}), 0);
});

test('La duración estimada avisa de las partidas largas', () => {
  assert.equal(estimate(10, 0), 5);
  assert.equal(estimate(10, 15), 4);
  assert.equal(estimate(1, 15), 1);
  assert.ok(isLong(90));
  assert.ok(!isLong(30));
});

test('El progreso por categoría acumula sin modificar el original', () => {
  const empty = {};
  const one = tally(empty, 'Biblia', true);
  const two = tally(one, 'Biblia', false);
  assert.deepEqual(empty, {});
  assert.deepEqual(two, {Biblia:{asked:2, hits:1}});
  assert.deepEqual(tally(null, 'Sabores', true), {Sabores:{asked:1, hits:1}});
});

test('Las respuestas anuncian su estado a los lectores de pantalla', () => {
  assert.equal(optionLabel('A', 'Belén', ''), 'A: Belén');
  assert.equal(optionLabel('B', 'Belén', 'right'), 'B: Belén, respuesta correcta, elegida');
  assert.equal(optionLabel('C', 'Roma', 'wrong'), 'C: Roma, elegida, incorrecta');
  assert.equal(optionLabel('D', 'Belén', 'solution'), 'D: Belén, respuesta correcta');
});

test('La cuenta atrás solo se anuncia en momentos clave', () => {
  assert.equal(countdownAnnouncement(10), 'Quedan 10 segundos');
  assert.equal(countdownAnnouncement(5), 'Quedan 5 segundos');
  assert.equal(countdownAnnouncement(0), 'Tiempo agotado');
  assert.equal(countdownAnnouncement(7), '');
});
