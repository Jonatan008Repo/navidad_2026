// Pure helpers for results, local progress and setup estimates. Shared by the browser and the tests.

export const levels = {1:'Fácil', 2:'Media', 3:'Difícil'};
// Must match `points` in game.js, which is what actually scores.
export const pointsFor = level => ({1:100, 2:150, 3:200})[level] ?? 100;

export const accuracy = ({hits = 0, asked = 0}) => asked ? Math.round(hits * 100 / asked) : 0;

// About 20 s to read and answer (or the shorter time limit) plus 10 s for the solution.
export function estimate(questions, seconds) {
  const answer = seconds ? Math.min(seconds, 20) : 20;
  return Math.max(1, Math.round(questions * (answer + 10) / 60));
}
export const isLong = questions => questions > 40;

// One more answered question in this device's per-category tally. Returns a new object.
export function tally(stats, category, hit) {
  const previous = stats?.[category] ?? {asked:0, hits:0};
  return {...stats, [category]: {asked: previous.asked + 1, hits: previous.hits + (hit ? 1 : 0)}};
}

// What a screen reader hears for an answer button, before and after the solution.
export function optionLabel(letter, text, flag) {
  const state = {right:'respuesta correcta, elegida', solution:'respuesta correcta', wrong:'elegida, incorrecta', selected:'tu respuesta'}[flag];
  return letter + ': ' + text + (state ? ', ' + state : '');
}

// Spoken countdown: only at a few moments, so it informs without interrupting.
export function countdownAnnouncement(seconds) {
  if (seconds === 0) return 'Tiempo agotado';
  if (seconds === 10 || seconds === 5) return `Quedan ${seconds} segundos`;
  return '';
}
