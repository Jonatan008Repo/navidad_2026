import {bank, randomInt, secret} from './platform.js';

export {bank};
export const catalog = Object.entries(bank).map(([name, questions]) => ({name, count: questions.length}));
// Each participant picks one; it appears whenever they answer.
export const emojis = ['🎅','🤶','🦌','⛄','🎄','🎁','⭐','🔔','🍪','🧦','❄️','🛷','🍬','🕯️','🎶','🌟'];
const dares = [
  'Imita la risa de Santa con voz de robot.',
  'Canta un villancico como si fueras una estrella de rock.',
  'Haz una pasarela de moda como un reno elegante.',
  'Narra la cena de Navidad como si fuera una final de fútbol.',
  'Dibuja un árbol de Navidad en el aire con la nariz.',
  'Di tres veces rápido «Tres tristes trineos trotan tras tres trenes».',
  'Haz de muñeco de nieve que se derrite a cámara lenta.',
  'Inventa un anuncio de diez segundos para vender nieve en el Polo Norte.',
  'Tararea un villancico para que alguien adivine el título.',
  'Ponle un nombre de duende a quien tengas a tu izquierda.',
  'Haz una pose de estrella de Navidad durante cinco segundos.',
  'Explica cómo envolver un regalo con voz de locutor de radio.',
  'Haz un solo de guitarra imaginaria al ritmo de un villancico.',
  'Inventa un saludo secreto para los ayudantes de Santa.',
  'Pide un regalo usando solo gestos.'
];

export class GameError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.status = status;
  }
}

function check(valid, message, status) {
  if (!valid) throw new GameError(message, status);
}

function shuffle(values) {
  const shuffled = [...values];
  for (let i = shuffled.length - 1; i > 0; i--) {
    const j = randomInt(i + 1);
    [shuffled[i], shuffled[j]] = [shuffled[j], shuffled[i]];
  }
  return shuffled;
}

const questionIds = new Set(Object.values(bank).flat().map(q => q.id));

// Histories are ordered oldest first. Keep the most recent sighting across devices.
function mergeHistory(...histories) {
  const ages = new Map();
  for (const history of histories) {
    if (!Array.isArray(history)) continue;
    history.forEach((id, index) => {
      if (questionIds.has(id)) ages.set(id, Math.min(ages.get(id) ?? Infinity, history.length - index));
    });
  }
  return [...ages.keys()].sort((a,b) => ages.get(b) - ages.get(a));
}

function deal(categories, length, history) {
  const seen = new Set(history);
  const stacks = categories.map(name => ({
    name, questions:shuffle(bank[name].filter(q => !seen.has(q.id)))
  }));
  const draw = [];
  // Exhaust all unseen questions in the selection before recycling any topic.
  while (draw.length < length && stacks.some(s => s.questions.length)) {
    for (const stack of shuffle(stacks)) {
      if (stack.questions.length) draw.push([stack.name, stack.questions.pop()]);
      if (draw.length === length) break;
    }
  }
  const fresh = draw.length;
  if (draw.length < length) {
    const eligible = new Map(categories.flatMap(name => bank[name].map(q => [q.id, [name,q]])));
    for (const id of history) {
      if (eligible.has(id)) draw.push(eligible.get(id));
      if (draw.length === length) break;
    }
  }
  return draw.map(([category, {id, pregunta, opciones, correcta, dificultad}], i) => {
    const order = shuffle([0,1,2,3]);
    return {id, category, level:dificultad, recycled:i >= fresh, age:i - fresh, text:pregunta, options:order.map(i => opciones[i]), correct:order.indexOf(correcta)};
  });
}

// Harder questions are worth more, so adapting the level never punishes a strong player.
export const points = {1:100, 2:150, 3:200};
export const autoSeconds = 8;

// The best question for a level: unseen before recycled, then closest difficulty, then a new topic.
// Recycled questions keep their oldest-first order, so the group sees what it forgot first.
export function pick(pool, level, lastCategory) {
  const cost = q => q.recycled ? 1000 + q.age * 100 : Math.abs(q.level - level) * 10 + (q.category === lastCategory ? 1 : 0);
  let best = 0;
  for (let i = 1; i < pool.length; i++) if (cost(pool[i]) < cost(pool[best])) best = i;
  return pool.splice(best, 1)[0];
}

class Room {
  constructor(code, settings, now) {
    this.now = now;
    const {online, teams, challenges, categories, length, names, autoNext = false} = settings;
    check([online, teams, challenges, autoNext].every(flag => typeof flag === 'boolean'), 'Revisa las opciones de juego.');
    this.autoNext = autoNext;
    check(Array.isArray(categories) && categories.length && categories.every(c => typeof c === 'string' && Object.hasOwn(bank, c)), 'Elige al menos una categoría.');
    this.categories = [...new Set(categories)];
    this.available = this.categories.reduce((sum, c) => sum + bank[c].length, 0);
    check([5, 10, 15].includes(length) && length <= this.available, 'Cantidad de preguntas no disponible.');
    check(Array.isArray(names) && (online ? names.length <= 1 : names.length >= 1 && names.length <= 12), 'Revisa el número de participantes.');
    Object.assign(this, {code, online, teams, challenges, length});
    this.seconds = settings.seconds ?? 0;
    check([0,15,30,60].includes(this.seconds), 'Tiempo de respuesta no válido.');
    this.deadline = null;
    this.history = mergeHistory(settings.history);
    this.host = secret();
    this.players = [];
    this.phase = 'lobby';
    this.revision = 1;
    this.game = 0;
    this.sequence = 0;
    this.lastSeen = this.now();
    const chosen = Array.isArray(settings.emojis) ? settings.emojis : [];
    names.forEach((name, i) => this.add(name, this.host, chosen[i]));
    if (!online) this.start();
  }

  add(input, token, choice) {
    check(this.phase === 'lobby', 'La partida ya comenzó. Espera a la próxima.');
    check(this.players.length < 24, 'La sala está llena.');
    const name = typeof input === 'string' ? input.trim().normalize().replace(/\s+/g, ' ') : '';
    check(name && name.length <= 20, 'Escribe un nombre de hasta 20 caracteres.');
    check(!this.players.some(p => p.name.toLowerCase() === name.toLowerCase()), 'Ese nombre ya está en uso.');
    // Without a choice, give the first emoji nobody uses yet. Repeats are allowed.
    const emoji = choice ?? emojis.find(e => !this.players.some(p => p.emoji === e)) ?? emojis[this.players.length % emojis.length];
    check(emojis.includes(emoji), 'Elige un emoji navideño de la lista.');
    this.players.push({id: ++this.sequence, token, name, emoji, score: 0});
  }

  // Turns: every participant gets `length` questions of their own, asked in rotation.
  start() {
    const count = this.players.length;
    check(count, 'Falta al menos un participante.');
    const needed = this.length * count;
    check(needed <= this.available, `Faltan preguntas: ${count} participantes con ${this.length} preguntas cada uno necesitan ${needed}. Elige más categorías o menos preguntas.`);
    // Questions are chosen when each turn starts, to match that participant's level.
    // A pool three times larger leaves room to find each level; unused questions don't count as seen.
    this.pool = deal(this.categories, Math.min(this.available, needed * 3), this.history);
    const order = shuffle(this.players.map(p => p.id));
    this.deck = Array.from({length: needed}, (_, i) => ({player: order[i % count]}));
    this.dares = shuffle(dares);
    this.matchId = secret();
    this.game++;
    this.round = 0;
    this.shown = [];
    this.lastCategory = null;
    for (const p of this.players) Object.assign(p, {score:0, hits:0, asked:0, streak:0, best:0, level:1, misses:[], results:[]});
    this.ask();
  }

  ask() {
    this.phase = 'question';
    this.dare = null;
    for (const p of this.players) Object.assign(p, {answer:null, timedOut:false});
    const question = pick(this.pool, this.turn().level, this.lastCategory);
    Object.assign(this.deck[this.round], question);
    this.lastCategory = question.category;
    this.shown.push(question.id);
    this.history = [...this.history.filter(previous => previous !== question.id), question.id];
    this.resetClock();
  }

  resetClock() {
    this.deadline = this.seconds ? this.now() + this.seconds * 1000 : null;
  }

  turn() {
    return this.players.find(p => p.id === this.deck[this.round].player);
  }

  // Skip the turns of participants who left the room.
  upcoming() {
    const ids = new Set(this.players.map(p => p.id));
    return this.deck.findIndex((q, i) => i > this.round && ids.has(q.player));
  }

  advance() {
    const next = this.upcoming();
    if (next === -1) {
      this.phase = 'finished';
      this.deadline = null;
    } else {
      this.round = next;
      this.ask();
    }
  }

  // Authoritative even if the browser was suspended or a late answer is in flight.
  tick() {
    if (this.deadline === null || this.now() < this.deadline) return;
    if (this.phase === 'question') {
      this.turn().timedOut = true;
      this.reveal();
    } else if (this.phase === 'reveal') this.advance();
    else return;
    this.revision++;
  }

  // Two hits in a row raise the level; any miss lowers it.
  reveal() {
    this.phase = 'reveal';
    this.deadline = this.autoNext ? this.now() + autoSeconds * 1000 : null;
    const player = this.turn();
    const q = this.deck[this.round];
    player.asked++;
    // Every result stays on the server, so a device that missed this reveal can still catch up.
    player.results.push({round:this.round, category:q.category, hit:player.answer === q.correct});
    if (player.answer === q.correct) {
      player.score += points[q.level];
      player.hits++;
      player.streak++;
      player.best = Math.max(player.best, player.streak);
      if (player.streak % 2 === 0) player.level = Math.min(3, player.level + 1);
      return;
    }
    player.streak = 0;
    player.level = Math.max(1, player.level - 1);
    player.misses.push({category:q.category, text:q.text, correct:q.options[q.correct], answer:player.answer === null ? null : q.options[player.answer]});
    if (this.challenges && player.answer !== null) {
      if (!this.dares.length) this.dares = shuffle(dares);
      this.dare = {name: player.name, text: this.dares.pop()};
    }
  }

  access(token) {
    const host = token === this.host;
    const me = this.online && this.players.find(p => p.token === token);
    check(host || me, 'Ya no formas parte de esta sala.', 403);
    this.lastSeen = this.now();
    return {host, me};
  }

  // Never send the deck, other credentials or hidden answers to the browser.
  view(token) {
    const {host, me} = this.access(token);
    const {code, online, teams, challenges, autoNext, length, categories, phase, revision, game, round} = this;
    const view = {code, online, teams, challenges, autoNext, length, categories, phase, revision, game, round, host, me: me?.id, matchId:this.matchId,
      seconds:this.seconds, autoSeconds, deadline:this.deadline, serverTime:this.now(),
      shown:phase === 'lobby' ? [] : [...this.shown]};
    view.players = this.players.map(p => ({
      id: p.id, name: p.name, emoji: p.emoji, score: p.score,
      hits: p.hits ?? 0, asked: p.asked ?? 0, streak: p.streak ?? 0, best: p.best ?? 0,
      answered: p.answer != null, timedOut: !!p.timedOut,
      answer: phase === 'reveal' || p === me ? p.answer : undefined,
      // The review of missed questions is only shown once the game is over.
      misses: phase === 'finished' ? p.misses : undefined,
      // Online, each device only gets its own results; on one screen, everyone's.
      results: !online || p === me ? p.results ?? [] : undefined
    }));
    if (phase === 'question' || phase === 'reveal') {
      const {correct, player, recycled, age, ...question} = this.deck[round];
      view.question = question;
      const next = this.upcoming();
      // turnRound counts this participant's own questions, from 1 to length.
      Object.assign(view, {turn: player, next: next === -1 ? null : this.deck[next].player, last: next === -1,
        turnRound: this.deck.slice(0, round + 1).filter(q => q.player === player).length});
      if (phase === 'reveal') Object.assign(view, {correct, dare: this.dare});
    }
    return view;
  }

  act({action, token, game, round, answer, id}) {
    const {host, me: self} = this.access(token);
    const me = self?.id;
    const inLobby = this.phase === 'lobby';
    const asking = this.phase === 'question';
    check(host || ['leave', 'answer'].includes(action), 'Solo el anfitrión puede hacerlo.', 403);
    if (action !== 'leave') check(this.game === game && this.round === round, 'La partida ha cambiado. Inténtalo de nuevo.');
    switch (action) {
      case 'start':
        check(inLobby, 'La partida ya comenzó.');
        this.start();
        break;
      case 'answer': {
        check(asking, 'Esta pregunta ya terminó.');
        // Online only the participant whose turn it is answers; on one screen the host enters it.
        const player = this.turn();
        check(player && player.id === id && (!this.online || id === me) && player.answer === null, 'No es tu turno o ya respondiste.');
        check(Number.isInteger(answer) && answer >= 0 && answer < 4, 'Opción no válida.');
        player.answer = answer;
        this.reveal();
        break;
      }
      case 'reveal':
        check(asking && this.online, 'No hay respuestas pendientes.');
        this.reveal();
        break;
      case 'next':
        check(this.phase === 'reveal', 'Todavía hay respuestas pendientes.');
        this.advance();
        break;
      case 'again':
        check(this.phase === 'finished', 'La partida sigue en curso.');
        if (this.online) {
          this.phase = 'lobby';
          for (const p of this.players) Object.assign(p, {score:0, hits:0, asked:0, streak:0, best:0, misses:[], results:[], answer:null, timedOut:false});
        } else this.start();
        break;
      case 'remove':
        check(inLobby && this.online && id !== me, 'No puedes retirar a ese participante.');
        this.players = this.players.filter(p => p.id !== id);
        break;
      case 'leave':
        if (host) this.phase = 'closed';
        else if (this.phase !== 'finished') {
          const hadTurn = !inLobby && this.deck[this.round].player === me;
          this.players = this.players.filter(p => p.id !== me);
          if (!this.players.length) { this.phase = 'lobby'; this.deadline = null; }
          else if (hadTurn) this.advance();
        } else {
          // Keep the final standings intact, but don't count leavers in a rematch.
          this.players.find(p => p.id === me).left = true;
        }
        break;
      default: throw new GameError('Acción desconocida.');
    }
    if (this.phase === 'lobby') this.players = this.players.filter(p => !p.left);
    this.revision++;
  }
}

export function createService(now = Date.now) {
  const rooms = new Map();
  function request(body) {
    check(body && typeof body === 'object', 'Petición no válida.');
    const {action, code, token} = body;
    if (action === 'create') {
      check(rooms.size < 2000, 'Servidor lleno. Prueba más tarde.', 503);
      let number;
      do number = String(randomInt(10000, 100000)); while (rooms.has(number));
      const room = new Room(number, body, now);
      rooms.set(number, room);
      return {token: room.host, ...room.view(room.host)};
    }
    const room = rooms.get(code);
    // Without a valid seat, a missing room and someone else's room must look the same,
    // or any action would tell whether a code exists without spending a join attempt.
    if (action !== 'join') check(member(body), 'La sala no existe, ya se cerró o ya no formas parte de ella.', 404);
    check(room, 'La sala no existe o ya se cerró.', 404);
    if (action === 'join') {
      check(room.online, 'Esta partida se juega en una sola pantalla.');
      const key = secret();
      room.add(body.name, key, body.emoji);
      room.history = mergeHistory(room.history, body.history);
      room.revision++;
      return {token: key, ...room.view(key)};
    }
    room.tick();
    // Polling with an up-to-date revision only needs the clock, not the whole view again.
    if (action === 'state' && body.revision === room.revision) {
      room.access(token);
      return {revision: room.revision, deadline: room.deadline, serverTime: room.now(), unchanged: true};
    }
    if (action !== 'state') room.act(body);
    if (action === 'leave') {
      if (room.phase === 'closed') rooms.delete(code);
      return {};
    }
    return room.view(token);
  }
  function expire(now = Date.now()) {
    // A waiting room's host polls every second, so 30 idle minutes means it was abandoned (or spammed).
    for (const [code, room] of rooms) {
      const idle = now - room.lastSeen;
      if (idle > 6 * 3600000 || (room.phase === 'lobby' && idle > 30 * 60000)) rooms.delete(code);
    }
  }
  // Whether a request carries a real seat in a room, without touching the room (used for rate limits).
  function member({code, token} = {}) {
    const room = typeof code === 'string' && rooms.get(code);
    return !!room && typeof token === 'string' && (token === room.host || (room.online && room.players.some(p => p.token === token)));
  }
  return {request, expire, member};
}
