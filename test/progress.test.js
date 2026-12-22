import test from 'node:test';
import assert from 'node:assert/strict';
import {accuracy, catchUp, estimate, isLong, tally, optionLabel, countdownAnnouncement, pointsFor} from '../public/progress.js';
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

test('El progreso se pone al día con los resultados del servidor sin contar nada dos veces', () => {
  const results = [{round:0, category:'Biblia', hit:true}, {round:2, category:'Sabores', hit:false}];
  const first = catchUp({}, {}, 'm1', results);
  assert.deepEqual(first.stats, {Biblia:{asked:1, hits:1}, Sabores:{asked:1, hits:0}});
  assert.deepEqual(first.counted, {m1:[0, 2]});
  // The same results polled again change nothing.
  const again = catchUp(first.stats, first.counted, 'm1', results);
  assert.equal(again.stats, first.stats);
  assert.equal(again.counted, first.counted);
  // A tab that slept through two reveals counts both when it wakes up.
  const later = catchUp(first.stats, first.counted, 'm1', [...results, {round:4, category:'Biblia', hit:false}, {round:6, category:'Biblia', hit:true}]);
  assert.deepEqual(later.stats.Biblia, {asked:3, hits:2});
  // A new match starts counting from its first round.
  assert.deepEqual(catchUp(later.stats, later.counted, 'm2', [{round:0, category:'Mundo', hit:true}]).stats.Mundo, {asked:1, hits:1});
});

test('Dos pestañas no se pisan las marcas del progreso', () => {
  // Tab A plays match m1 and tab B match m2, taking turns to save into the same storage.
  let stats = {}, counted = {};
  const save = (match, results) => ({stats, counted} = catchUp(stats, counted, match, results));
  save('m1', [{round:0, category:'Biblia', hit:true}]);
  save('m2', [{round:0, category:'Mundo', hit:true}]);
  save('m1', [{round:0, category:'Biblia', hit:true}, {round:1, category:'Biblia', hit:false}]);
  save('m2', [{round:0, category:'Mundo', hit:true}]);
  assert.deepEqual(stats, {Biblia:{asked:2, hits:1}, Mundo:{asked:1, hits:1}});
  // Two players of one match in two tabs: a late round of one is not skipped after a later round of the other.
  save('m3', [{round:4, category:'Sabores', hit:true}]);
  save('m3', [{round:3, category:'Sabores', hit:false}]);
  assert.deepEqual(stats.Sabores, {asked:2, hits:1});
  // Only the latest matches are remembered, and an old or damaged mark is ignored.
  for (const match of ['m4','m5','m6','m7']) save(match, [{round:0, category:'Historia', hit:true}]);
  assert.deepEqual(Object.keys(counted), ['m3','m4','m5','m6','m7']);
  assert.deepEqual(catchUp({}, {match:'x', round:3}, 'm8', [{round:0, category:'Mundo', hit:false}]).counted, {m8:[0]});
});
