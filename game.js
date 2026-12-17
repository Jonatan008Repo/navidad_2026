import {bank, randomInt, secret} from './platform.js';

export {bank};
export const catalog = Object.entries(bank).map(([name, questions]) => ({name, count: questions.length}));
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
  if (draw.length < length) {
    const eligible = new Map(categories.flatMap(name => bank[name].map(q => [q.id, [name,q]])));
    for (const id of history) {
      if (eligible.has(id)) draw.push(eligible.get(id));
      if (draw.length === length) break;
    }
  }
  return draw.map(([category, {id, pregunta, opciones, correcta}]) => {
    const order = shuffle([0,1,2,3]);
    return {id, category, text:pregunta, options:order.map(i => opciones[i]), correct:order.indexOf(correcta)};
  });
}

class Room {
  constructor(code, settings, now) {
    this.now = now;
    const {online, teams, challenges, categories, length, names} = settings;
    check([online, teams, challenges].every(flag => typeof flag === 'boolean'), 'Revisa las opciones de juego.');
    check(Array.isArray(categories) && categories.length && categories.every(c => typeof c === 'string' && Object.hasOwn(bank, c)), 'Elige al menos una categoría.');
    this.categories = [...new Set(categories)];
    const available = this.categories.reduce((sum, c) => sum + bank[c].length, 0);
    check([5, 10, 15].includes(length) && length <= available, 'Cantidad de preguntas no disponible.');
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
    for (const name of names) this.add(name, this.host);
    if (!online) this.start();
  }

  add(input, token) {
    check(this.phase === 'lobby', 'La partida ya comenzó. Espera a la próxima.');
    check(this.players.length < 24, 'La sala está llena.');
    const name = typeof input === 'string' ? input.trim().normalize().replace(/\s+/g, ' ') : '';
    check(name && name.length <= 20, 'Escribe un nombre de hasta 20 caracteres.');
    check(!this.players.some(p => p.name.toLowerCase() === name.toLowerCase()), 'Ese nombre ya está en uso.');
    this.players.push({id: ++this.sequence, token, name, score: 0});
  }

  start() {
    check(this.players.length, 'Falta al menos un participante.');
    this.deck = deal(this.categories, this.length, this.history);
    this.dares = shuffle(dares);
    this.matchId = secret();
    this.game++;
    this.round = 0;
    for (const p of this.players) p.score = 0;
    this.ask();
  }

  ask() {
    this.phase = 'question';
    this.dare = null;
    for (const p of this.players) Object.assign(p, {answer:null, timedOut:false});
    const id = this.deck[this.round].id;
    this.history = [...this.history.filter(previous => previous !== id), id];
    this.resetClock();
  }

  resetClock() {
    this.deadline = this.seconds ? this.now() + this.seconds * 1000 : null;
  }

  pending() {
    return this.players.find(p => p.answer === null && !p.timedOut);
  }

  // Authoritative even if the browser was suspended or a late answer is in flight.
  tick() {
    if (this.phase !== 'question' || this.deadline === null || this.now() < this.deadline) return;
    if (this.online) {
      for (const p of this.players) if (p.answer === null) p.timedOut = true;
    } else {
      this.pending().timedOut = true;
    }
    if (this.pending()) this.resetClock();
    else this.reveal();
    this.revision++;
  }

  reveal() {
    this.phase = 'reveal';
    this.deadline = null;
    const wrong = [];
    for (const p of this.players) {
      if (p.answer === this.deck[this.round].correct) p.score += 100;
      else if (p.answer !== null) wrong.push(p);
    }
    if (this.challenges && wrong.length) {
      this.dare = {name: wrong[randomInt(wrong.length)].name, text: this.dares.pop()};
    }
  }

  // Never send the deck, other credentials or hidden answers to the browser.
  view(token) {
    const host = token === this.host;
    const me = this.online && this.players.find(p => p.token === token);
    check(host || me, 'Ya no formas parte de esta sala.', 403);
    this.lastSeen = this.now();
    const {code, online, teams, challenges, length, categories, phase, revision, game, round} = this;
    const view = {code, online, teams, challenges, length, categories, phase, revision, game, round, host, me: me?.id, matchId:this.matchId,
      seconds:this.seconds, deadline:this.deadline, serverTime:this.now(),
      shown:phase === 'lobby' ? [] : this.deck.slice(0,round + 1).map(q => q.id)};
    view.players = this.players.map(p => ({
      id: p.id, name: p.name, score: p.score,
      answered: p.answer != null, timedOut: !!p.timedOut,
      answer: phase === 'reveal' || p === me ? p.answer : undefined
    }));
    if (phase === 'question' || phase === 'reveal') {
      const {correct, ...question} = this.deck[round];
      view.question = question;
      if (phase === 'reveal') Object.assign(view, {correct, dare: this.dare});
    }
    return view;
  }

  act({action, token, game, round, answer, id}) {
    const {host, me} = this.view(token);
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
        const player = this.online ? this.players.find(p => p.id === me) : this.pending();
        check(player && player.id === id && player.answer === null, 'No es tu turno o ya respondiste.');
        check(Number.isInteger(answer) && answer >= 0 && answer < 4, 'Opción no válida.');
        player.answer = answer;
        if (!this.pending()) this.reveal();
        else if (!this.online) this.resetClock();
        break;
      }
      case 'reveal':
        check(asking && this.online, 'No hay respuestas pendientes.');
        this.reveal();
        break;
      case 'next':
        check(this.phase === 'reveal', 'Todavía hay respuestas pendientes.');
        if (this.round === this.length - 1) this.phase = 'finished';
        else {
          this.round++;
          this.ask();
        }
        break;
      case 'again':
        check(this.phase === 'finished', 'La partida sigue en curso.');
        if (this.online) {
          this.phase = 'lobby';
          for (const p of this.players) Object.assign(p, {score: 0, answer: null, timedOut:false});
        } else this.start();
        break;
      case 'remove':
        check(inLobby && this.online && id !== me, 'No puedes retirar a ese participante.');
        this.players = this.players.filter(p => p.id !== id);
        break;
      case 'leave':
        if (host) this.phase = 'closed';
        else if (this.phase !== 'finished') {
          this.players = this.players.filter(p => p.id !== me);
          if (!this.players.length) { this.phase = 'lobby'; this.deadline = null; }
          else if (asking && this.players.every(p => p.answer !== null)) this.reveal();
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
    check(room, 'La sala no existe o ya se cerró.', 404);
    if (action === 'join') {
      check(room.online, 'Esta partida se juega en una sola pantalla.');
      const key = secret();
      room.add(body.name, key);
      room.history = mergeHistory(room.history, body.history);
      room.revision++;
      return {token: key, ...room.view(key)};
    }
    room.tick();
    if (action !== 'state') room.act(body);
    if (action === 'leave') {
      if (room.phase === 'closed') rooms.delete(code);
      return {};
    }
    return room.view(token);
  }
  function expire(now = Date.now()) {
    for (const [code, room] of rooms) {
      if (now - room.lastSeen > 6 * 3600000) rooms.delete(code);
    }
  }
  return {request, expire};
}
