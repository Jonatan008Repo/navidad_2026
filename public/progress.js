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

// Adds the server's results not counted yet on this device. `counted` lists the rounds already
// counted per match, so polling the same results again never counts them twice, and two tabs
// playing different matches (or different players of one match) don't overwrite each other's marks.
export function catchUp(stats, counted, matchId, results) {
  const marks = counted && typeof counted === 'object' ? counted : {};
  const done = Array.isArray(marks[matchId]) ? marks[matchId] : [];
  const fresh = results.filter(r => !done.includes(r.round));
  if (!fresh.length) return {stats, counted};
  // Only the latest few matches are remembered; older ones are over.
  const others = Object.entries(marks).filter(([match, rounds]) => match !== matchId && Array.isArray(rounds)).slice(-4);
  return {
    stats: fresh.reduce((total, r) => tally(total, r.category, r.hit), stats),
    counted: {...Object.fromEntries(others), [matchId]: [...done, ...fresh.map(r => r.round)]}
  };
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
