import {revealFeedback} from './reveal.js';
import {icon} from './icons.js';
import {play} from './sound.js';
import {accuracy, catchUp, countdownAnnouncement, estimate, isLong, levels, optionLabel, pointsFor} from './progress.js';
import {api, loadCatalog, portable, qrcode} from './connection.js';

const $ = selector => document.querySelector(selector);
const main = $('#game');
const toolbar = $('#toolbar');
const dialog = $('#dialog');
const escapeHTML = str => String(str).replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const key = 'trivia.navidad.';
// In-memory fallback, only for values the browser refused to store (private browsing, full quota).
// Stored values are always read again: another tab may have changed or deleted them.
const volatile = new Map();
function read(storage, name, fallback) {
  if (volatile.has(name)) return volatile.get(name);
  try { return JSON.parse(window[storage].getItem(key + name)) ?? fallback; }
  catch { return fallback; }
}
function write(storage, name, value) {
  try {
    window[storage].setItem(key + name, JSON.stringify(value));
    volatile.delete(name);
  } catch { volatile.set(name, value); }
}
const prefs = read('localStorage', 'settings', {sound:true, motion:!matchMedia('(prefers-reduced-motion: reduce)').matches});
prefs.progress ??= true;
let credentials = portable ? null : read('sessionStorage', 'room', null);
let catalog = [], addresses = [], emojis = [], config, room, screen, modal, noticeId, pollId;
let busy = false, reconnecting = false;
const linkCode = portable ? '' : new URLSearchParams(location.search).get('sala') || '';
function ding(type) {
  try { play(type, prefs.sound); } catch { /* A blocked audio device must not prevent play. */ }
}
const total = () => catalog.reduce((sum, c) => sum + c.count, 0);
const available = names => catalog.filter(c => names.includes(c.name)).reduce((sum, c) => sum + c.count, 0);
const world = 'Navidad en el mundo';
const shortName = name => name === world ? 'Mundo' : escapeHTML(name);
const historyKey = 'preguntasMX';
function seenQuestions() {
  const ids = read('localStorage', historyKey, []);
  return Array.isArray(ids) ? ids.filter(Number.isInteger).slice(-total()) : [];
}
// Another tab managed to store a value: it replaces any copy this tab kept only in memory.
window.addEventListener('storage', e => {
  if (e.key === null) volatile.clear();
  else if (e.key.startsWith(key)) volatile.delete(e.key.slice(key.length));
});

let deadline = 0;
let checkingTime = false;
// The countdown of a turn, or of the automatic advance after the solution.
async function refreshTime() {
  const timer = $('#timer');
  if (!timer || !deadline || !room) return;
  const asking = room.phase === 'question';
  const span = (asking ? room.seconds : room.autoSeconds) * 1000;
  const left = Math.max(0, deadline - Date.now());
  const fill = $('#timefill');
  if (fill) fill.style.width = Math.min(100, left * 100 / span) + '%';
  const seconds = Math.ceil(left / 1000);
  if (timer.dataset.time !== String(seconds)) {
    const first = !timer.dataset.time;
    timer.dataset.time = seconds;
    timer.textContent = seconds + ' s';
    timer.classList.toggle('warning', asking && seconds <= 10 && seconds > 5);
    timer.classList.toggle('urgent', asking && seconds <= 5);
    fill?.parentElement.classList.toggle('urgent', asking && seconds <= 5);
    if (asking && !first) {
      const live = $('#timer-live');
      const message = countdownAnnouncement(seconds);
      if (live && message) live.textContent = message;
      // Only the device that answers ticks, so a room full of phones stays calm.
      if (seconds > 0 && seconds <= 5 && (!room.online || room.me === room.turn)) ding('tick');
    }
  }
  if (seconds || busy || checkingTime || reconnecting) return;
  timer.closest('.board').querySelectorAll('.option').forEach(button => button.disabled = true);
  checkingTime = true;
  try { await sync(); } finally { checkingTime = false; }
}
setInterval(refreshTime, 200);

async function toggleTV() {
  if (document.fullscreenElement) {
    await document.exitFullscreen();
    return;
  }
  try {
    await document.documentElement.requestFullscreen();
    if (matchMedia('(pointer:coarse)').matches && matchMedia('(orientation:portrait)').matches) await window.screen.orientation.lock('landscape');
  } catch {
    notice('Gira el celular en horizontal y usa Duplicar pantalla en tu dispositivo.');
  }
}
document.addEventListener('fullscreenchange', () => {
  if (screen) renderToolbar();
});
const labels = s => s.teams ? ['Equipo','Equipos'] : ['Jugador','Jugadores'];
const playerName = p => escapeHTML(p.name);
const tag = p => (p.emoji ? escapeHTML(p.emoji) + ' ' : '') + playerName(p);
const emojiPicker = (value, label) => `<select name="emoji" class="emoji-pick" aria-label="${label}">` +
  emojis.map(e => `<option ${e === value ? 'selected' : ''}>${escapeHTML(e)}</option>`).join('') + '</select>';
const arrow = '<span class="arrow" aria-hidden="true"></span>';
const cross = '<span class="cross" aria-hidden="true"></span>';
const cmd = (act, text, cls = '', attrs = '') => '<button type="button" data-act="' + act + '" class="' + cls + '" ' + attrs + '>' + text + '</button>';
const primary = (act, text, attrs = '') => cmd(act, text + arrow, 'big red', attrs);
const title = text => '<h1 tabindex="-1">' + text + '</h1>';
const hint = text => '<p class="hint">' + text + '</p>';
const disabled = test => test ? 'disabled' : '';
const field = (name, placeholder, value = '') => `<input autocomplete="off" name="${name}" maxlength="20" placeholder="${placeholder}" aria-label="${placeholder}" value="${escapeHTML(value)}">`;
const spinner = '<div class="spinner" aria-label="Cargando…"></div>';

function notice(message, error = false) {
  const node = $('#notice');
  node.textContent = message;
  node.className = error ? 'error' : '';
  clearTimeout(noticeId);
  noticeId = setTimeout(() => node.textContent = '', 3600);
}

// A banner stays visible for as long as the connection is down; answers wait meanwhile.
function setReconnecting(value) {
  reconnecting = value;
  $('#offline').hidden = !value;
  document.body.classList.toggle('offline', value);
}

function clearSession() {
  dialog.close();
  clearTimeout(pollId);
  credentials = room = null;
  if (!portable) write('sessionStorage', 'room', null);
  setReconnecting(false);
  if (location.search) history.replaceState({}, '', location.pathname);
}

function handleError(e) {
  if (credentials && [403,404].includes(e.status)) {
    clearSession();
    show('home');
  }
  notice(e.status ? e.message : 'Sin conexión. Comprueba la red e inténtalo de nuevo.', true);
}

function schedule() {
  clearTimeout(pollId);
  if (credentials && (!room || room.online || reconnecting)) {
    pollId = setTimeout(sync, reconnecting ? 2200 : 950);
  }
}

async function sync() {
  if (busy || !credentials) return;
  const current = credentials;
  try {
    // With our revision, the server answers "unchanged" and only sends the clock.
    const result = await api({...current, action:'state', revision:room?.revision});
    if (current === credentials && !busy) update(result);
  } catch (e) {
    if (current !== credentials || busy) return;
    if (e.status) handleError(e);
    else if (!reconnecting) setReconnecting(true);
  } finally { schedule(); }
}

async function send(action, options = {}) {
  if (busy) return;
  busy = true;
  clearTimeout(pollId);
  document.body.classList.add('pending');
  try {
    if (action === 'create' || action === 'join') options.history = seenQuestions();
    const result = await api({action, ...credentials, game:room?.game, round:room?.round, ...options});
    if (action === 'leave') {
      clearSession();
      show('home');
    } else {
      if (result.token) {
        credentials = {token:result.token, code:result.code};
        if (!portable) write('sessionStorage', 'room', credentials);
        if (location.search) history.replaceState({}, '', location.pathname);
      }
      update(result);
    }
  } catch (e) {
    handleError(e);
    if (credentials && !e.status) setReconnecting(true);
  } finally {
    busy = false;
    document.body.classList.remove('pending');
    document.querySelectorAll('.loading').forEach(node => { node.classList.remove('loading'); node.removeAttribute('aria-busy'); });
    schedule();
  }
}

function update(next) {
  if (reconnecting) notice('Conexión restablecida');
  setReconnecting(false);
  if (next.unchanged && !room) return;
  if (!next.unchanged) syncProgress(next);
  if (room && room.revision > next.revision) return;
  deadline = next.deadline ? Date.now() + next.deadline - next.serverTime : 0;
  if (room && room.revision === next.revision) return;
  if (next.shown?.length && (next.matchId !== room?.matchId || next.round !== room?.round)) {
    const history = seenQuestions().filter(id => !next.shown.includes(id));
    write('localStorage', historyKey, history.concat(next.shown).slice(-total()));
  }
  const switched = !room || room.phase !== next.phase || room.round !== next.round;
  room = next;
  if (switched) {
    if (next.phase === 'finished') {
      remember();
      ding('win');
    } else if (next.phase === 'reveal') {
      ding(revealFeedback(next).sound);
      answered(next);
    } else ding('join');
  }
  // "Close question" refers to one turn: any change of turn or phase makes it stale.
  if ((modal === 'scores' || modal === 'early') && switched) dialog.close();
  if (modal === 'scores' && dialog.open) openModal('scores','Marcador',standings(next.phase === 'reveal'));
  show('room', switched);
  if (switched && next.phase === 'finished' && prefs.motion) celebrate();
  if (switched && next.phase === 'reveal') popEmoji(next);
}

// Vibrate only on the device that answered (any device on one screen).
function answered(view) {
  const player = view.players.find(p => p.id === view.turn);
  if (!player || (view.online && view.me !== view.turn)) return;
  const hit = player.answered && player.answer === view.correct;
  // Browsers refuse to vibrate before the first real tap on the page.
  if (prefs.sound && navigator.userActivation?.hasBeenActive !== false) navigator.vibrate?.(hit ? 40 : [40, 60, 40]);
}

// Per-category progress comes from the results the server keeps, not from watching each reveal:
// a suspended tab that skips a reveal still counts that question when it comes back.
function syncProgress(view) {
  if (!prefs.progress || !view.matchId || !view.players) return;
  const results = view.players.flatMap(p => p.results ?? []);
  const saved = read('localStorage', 'progressCounted', {});
  const {stats, counted} = catchUp(read('localStorage', 'progress', {}), saved, view.matchId, results);
  if (counted === saved) return;
  write('localStorage', 'progress', stats);
  write('localStorage', 'progressCounted', counted);
}

// The answering participant's emoji fades in and out; it shows without fading if animations are off.
function popEmoji(view) {
  const player = view.players.find(p => p.id === view.turn);
  if (!player?.answered || !player.emoji) return;
  const node = document.createElement('div');
  node.className = 'emoji-pop';
  node.setAttribute('aria-hidden', 'true');
  node.textContent = player.emoji;
  main.append(node);
  setTimeout(() => node.remove(), 1900);
}

function celebrate() {
  const colors = ['#ffdc56', '#fc4c56', '#40efae', '#b4d9ff', '#ff99ff'];
  const party = document.createElement('div');
  party.className = 'confetti';
  party.setAttribute('aria-hidden', 'true');
  for (let i = 0; i < 80; i++) {
    const chip = document.createElement('i');
    chip.style.left = Math.random() * 100 + '%';
    chip.style.background = colors[i % colors.length];
    chip.style.animationDelay = Math.random() * 1.25 + 's';
    party.append(chip);
  }
  main.append(party);
  setTimeout(() => party.remove(), 4200);
}

function remember() {
  const records = read('localStorage', 'records', []);
  const id = room.matchId;
  if (records.some(r => r.id === id)) return;
  const date = new Date().toLocaleDateString('es', {day:'numeric', month:'short', year:'numeric'});
  const entries = room.players.map(p => ({id, date, name:p.name, score:p.score, accuracy:accuracy(p), best:p.best}));
  const list = [...records, ...entries].sort((a,b) => b.score - a.score);
  write('localStorage', 'records', list.slice(0, 10));
}

function renderToolbar() {
  const left = screen === 'home' ? cmd('records', icon('trophy') + 'Récords', 'tool labelled')
    : cmd('back', '<span class="back">' + arrow + '</span>' + (room ? 'Salir' : 'Volver'), 'tool labelled');
  toolbar.innerHTML = left + '<div class="tools">' +
    (room && ['question','reveal'].includes(room.phase) ? cmd('scores', icon('trophy'), 'tool', 'aria-label="Marcador"') : '') +
    cmd('tv', document.fullscreenElement ? '↙' : 'TV', 'tool tv', 'aria-label="' + (document.fullscreenElement ? 'Salir de pantalla completa' : 'Pantalla completa para TV') + '" title="Pantalla completa"') +
    cmd('sound', icon(prefs.sound ? 'sound' : 'mute'), 'tool', 'aria-label="' + (prefs.sound ? 'Silenciar' : 'Activar sonido') + '"') +
    cmd('settings', icon('gear'), 'tool', 'aria-label="Ajustes"') + '</div>';
}

function home() {
  return `<section class="home">
    <div class="brand">
      <h1><img src="/art/titulo.svg" alt="Trivia Navideña" width="920" height="410"></h1>
    </div>
    <div class="menu">
      ${cmd('create', icon('gamepad') + 'Crear partida' + arrow, 'big red')}
      ${portable ? cmd('practice', icon('trophy') + 'Jugar a solas' + arrow, 'big green') : cmd('join', icon('people') + 'Unirse a partida' + arrow, 'big green')}
      ${cmd('help', icon('book') + 'Cómo jugar' + arrow, 'big blue')}
    </div>
    <nav class="dock" aria-label="Categorías">
      ${catalog.map((c,i) => cmd('category',icon(c.name) + shortName(c.name),'category','aria-label="' + escapeHTML(c.name) + '" data-index="' + i + '"')).join('')}
    </nav>
  </section>`;
}

function defaults(categories = catalog.map(c => c.name).filter(name => name !== world)) {
  return {online:false, teams:false, seconds:prefs.seconds ?? 30, length:10, challenges:true, autoNext:false, count:2, hostPlays:false, categories, names:[]};
}

function group(name, options) {
  return '<div class="group">' + options.map(([value, text]) =>
    cmd('select',text,'choice', `data-key="${name}" data-value="${value}" aria-pressed="${config[name] === value}"`)).join('') + '</div>';
}
const timeOptions = [[0,'Sin límite'],[15,'15 s'],[30,'30 s'],[60,'60 s']];
function toggle(key, text, value) {
  return cmd('toggle', '<span>' + text + '</span><i></i>', 'toggle', `role="switch" aria-checked="${value}" data-key="${key}"`);
}

function setup() {
  const noun = labels(config)[1];
  const remaining = available(config.categories);
  const needed = config.online ? config.length : config.length * config.count;
  // Two columns in landscape; in portrait .col is display:contents and CSS order restores this sequence.
  return `${title('Crear partida')}
    <div class="fields">
      <div class="col">
      <div class="mode">${portable ? '<h3>Una pantalla</h3>' : group('online', [[false,'Una pantalla'],[true,'Varios dispositivos']])}
        ${hint((config.online ? 'Comparte un código o QR. Cada participante responde desde su dispositivo.' : 'El anfitrión anota la respuesta de cada turno en este dispositivo.') + ' Se juega por turnos, con una pregunta distinta para cada uno.')}</div>
      <div class="pair">
        <div><h3>Participantes</h3>${group('teams', [[false,'Jugadores'],[true,'Equipos']])}</div>
        <div><h3>Preguntas por ${labels(config)[0].toLowerCase()}</h3>${group('length', [[5,'5'],[10,'10'],[15,'15']])}</div>
      </div>
      ${config.online ? toggle('hostPlays','Yo también juego',config.hostPlays) :
        `<div class="line"><b>N.º de ${noun.toLowerCase()}</b>
          <div class="stepper">${cmd('minus','−','choice','aria-label="Restar" ' + disabled(config.count <= 1))}
            <strong>${config.count}</strong>${cmd('plus','+','choice','aria-label="Sumar" ' + disabled(config.count >= 12))}</div></div>`}
      <div class="late"><h3>Tiempo por turno</h3>${group('seconds',timeOptions)}</div>
      <div class="late">${toggle('challenges','Retos divertidos al fallar',config.challenges)}</div>
      </div>
      <div class="col">
      <div class="topics"><div class="line"><h3>Categorías</h3>
        ${cmd('all', config.categories.length === catalog.length ? 'Desmarcar todas' : 'Marcar todas','link')}</div>
        <div class="categories">${catalog.map((c,i) => cmd('pick', icon(c.name) + escapeHTML(c.name), 'choice' + (c.name === world ? ' worldwide' : ''), `data-index="${i}" aria-pressed="${config.categories.includes(c.name)}"`)).join('')}</div>
      </div>
      <div class="late">${toggle('autoNext','Pasar solo al siguiente turno',config.autoNext)}</div>
      <div class="finish">
        <div class="summary">${config.online ? config.length + ' preguntas por participante' : needed + ' preguntas en total · ≈ ' + estimate(needed, config.seconds) + ' min'}</div>
        ${!config.online && isLong(needed) && remaining >= needed ? hint('Partida larga. Con 5 preguntas por ' + labels(config)[0].toLowerCase() + ' termina antes.') : ''}
        ${remaining < needed ? hint(`Se necesitan ${needed} preguntas y las categorías elegidas tienen ${remaining}. Añade categorías o reduce las preguntas.`) : ''}
        ${primary('continue',config.online && !config.hostPlays ? 'Crear sala' : 'Continuar',disabled(remaining < needed))}
      </div>
      </div>
    </div>`;
}

function namesForm() {
  const {online, count, names} = config;
  const noun = labels(config)[0];
  return `<form id="names">${title(online ? 'Tu nombre' : '¿Quién juega?')}
    ${hint((online ? 'También dirigirás la sala.' : 'Puedes usar los nombres sugeridos o escribir los tuyos.') + ' Elige un emoji navideño: aparecerá cada vez que respondas.')}
    <div class="name-list">${Array.from({length:online ? 1 : count}, (_,i) =>
      '<div><span>' + (i+1) + '</span>' + emojiPicker(config.emojis?.[i] ?? emojis[i % emojis.length], 'Emoji de ' + noun.toLowerCase() + ' ' + (i+1)) +
      field('player',noun + ' ' + (i+1),names[i] || '') + '</div>').join('')}</div>
    ${primary('begin',online ? 'Crear sala' : 'Empezar partida')}
  </form>`;
}

function join() {
  return `<form id="join" class="fields">
    ${title('Unirse a partida')}
    <label>Código de la sala<input type="text" name="code" class="pin" required autocomplete="off" inputmode="numeric" maxlength="5" pattern="[0-9]{5}" placeholder="00000" value="${/^\d{5}$/.test(linkCode) ? linkCode : ''}"></label>
    <label>Tu nombre o el de tu equipo<input name="player" maxlength="20" autocomplete="nickname" required placeholder="Ej. Los renos"></label>
    <label>Tu emoji navideño${emojiPicker(emojis[Math.floor(Math.random() * emojis.length)], 'Tu emoji navideño')}</label>
    ${hint('Aparecerá cada vez que respondas.')}
    <button class="big green">Entrar a la sala${arrow}</button>
  </form>`;
}

function shareURL() {
  const url = new URL('/', location.href);
  if (addresses.length) url.hostname = addresses[Number($('#network')?.value || 0)];
  url.searchParams.set('sala', room.code);
  return url.href;
}
function shareBox() {
  const url = shareURL();
  const qr = qrcode(0,'M');
  qr.addData(url);
  qr.make();
  return `<div class="qr">${qr.createSvgTag({scalable:true, margin:8})}</div>
    <div><div class="address">${escapeHTML(url)}</div>${cmd('copy','Copiar enlace','choice')}</div>`;
}
function lobby() {
  const needed = room.length * room.players.length;
  const remaining = available(room.categories);
  const short = needed > remaining;
  return `${title('Sala de espera')}
    <div class="invite"><div class="room-code">Código de sala<strong>${room.code}</strong></div>
    ${room.host ? `
      <div class="share" id="share">${shareBox()}</div>
      ${addresses.length > 1 ? '<label class="network">Red local <select id="network">' + addresses.map((ip,i) => `<option value="${i}" ${$('#network')?.value === String(i) ? 'selected' : ''}>${ip}</option>`).join('') + '</select></label>' : ''}
      ${hint('Escaneen el QR o entren con el código desde la misma web.' + (addresses.length ? ' Usen la misma red Wi-Fi.' : ''))}` :
      hint('Ya estás dentro. El anfitrión iniciará la partida.')}
    </div><div class="guests"><div class="summary">${room.length} preguntas por ${labels(room)[0].toLowerCase()} · ${room.seconds ? room.seconds + ' s' : 'Sin límite'} · ${room.categories.length} categorías · ${room.challenges ? 'Con' : 'Sin'} retos</div>
    <h3>${labels(room)[1]} (${room.players.length}/24)</h3>
    <div class="roster">${room.players.map(p => `<div>${tag(p)}${p.id === room.me ? ' (tú)' :
      room.host ? cmd('remove',cross,'tiny',`data-id="${p.id}" aria-label="Quitar a ${playerName(p)}"`) : ''}</div>`).join('') ||
      hint('Para empezar, pide a un jugador que se una con el QR o el código.')}</div>
    ${room.players.length ? '<div class="summary">' + needed + ' preguntas en total · ≈ ' + estimate(needed, room.seconds) + ' min' + (room.autoNext ? ' · avance automático' : '') + '</div>' : ''}
    ${room.host && !short && isLong(needed) ? hint('Partida larga. Si prefieren algo más corto, creen otra sala con 5 preguntas por participante.') : ''}
    ${room.host && short ? hint(`Con ${room.players.length} ${labels(room)[1].toLowerCase()} se necesitan ${needed} preguntas y las categorías elegidas tienen ${remaining}. Quita participantes o crea otra sala con más categorías.`) : ''}
    ${room.host ? primary('start','Empezar partida',disabled(!room.players.length || short)) : ''}</div>`;
}

// Only the participant whose turn it is answers each question.
const streakBadge = p => p.streak >= 2 ? `<span class="streak" title="Racha de ${p.streak} aciertos">🔥${p.streak}</span>` : '';
function standings(results = false, activeId, final = false) {
  const players = [...room.players].sort((a,b) => b.score - a.score);
  const gain = pointsFor(room.question?.level);
  return '<ol class="standings">' + players.map(p => {
    const rank = players.findIndex(other => other.score === p.score) + 1;
    const hit = p.answered && p.answer === room.correct;
    const delta = p.timedOut ? 'Tiempo' : !p.answered ? '—' : 'ABCD'[p.answer] + (hit ? ' ✓ +' + gain : ' × +0');
    const current = p.id === room.turn;
    return `<li class="${activeId === p.id ? 'active-player' : ''}" title="${playerName(p)}"><span class="place">${rank}</span><span class="pname">${tag(p)}${p.id === room.me ? ' (tú)' : ''}${final ? '' : streakBadge(p)}
        ${final ? `<small>${accuracy(p)} % de aciertos · mejor racha ${p.best}</small>` : ''}</span>
      ${results && current ? '<span class="' + (hit ? 'plus' : 'miss') + '">' + delta + '</span>' : ''}
      ${!results && current && room.phase === 'question' ? '<span class="response" aria-label="Turno actual">▶</span>' : ''}
      <strong>${p.score} pts</strong></li>`;
  }).join('') + '</ol>';
}

function question() {
  const {question:q, length, players, online, host, phase, dare, turnRound, last} = room;
  const me = players.find(p => p.id === room.me);
  const turn = players.find(p => p.id === room.turn);
  const following = players.find(p => p.id === room.next && p.id !== room.turn);
  const mine = online ? me && me === turn : true;
  const revealed = phase === 'reveal';
  const canAnswer = !revealed && turn && mine && !turn.answered;
  const result = revealed ? revealFeedback(room) : null;
  const personal = online ? me : turn;
  const solo = !online && players.length === 1;
  let status;
  if (result) status = (turn?.answered && turn.emoji ? escapeHTML(turn.emoji) + ' ' : '') + escapeHTML(result.status);
  else if (solo) status = escapeHTML(turn.emoji) + ' Elige tu respuesta';
  else if (online && mine) status = 'Tu turno, ' + tag(me);
  else status = 'Turno de ' + tag(turn) + (online ? ' <span class="thinking">está pensando<i>.</i><i>.</i><i>.</i></span>' : '');
  const size = players.length > 12 ? 'many' : players.length > 7 ? 'medium' : '';
  const clock = revealed ? room.autoNext && room.deadline : room.seconds;
  return `<div class="board${me || solo ? ' individual' : ''}"><div class="line question-top">
      <span>${icon(q.category)}${escapeHTML(q.category)} <em class="level l${q.level}">${levels[q.level]} · ${pointsFor(q.level)}</em></span>
      ${clock ? `<span id="timer" role="timer" aria-label="${revealed ? (last ? 'Resultados en' : 'Siguiente turno en') : 'Tiempo restante'}"></span>` : ''}
      <span>${turnRound} / ${length}</span>
    </div>
    ${clock ? '<div class="timebar' + (revealed ? ' auto' : '') + '" aria-hidden="true"><div id="timefill"></div></div>' : `<div class="progress"><div style="width:${turnRound*100/length}%"></div></div>`}
    <span id="timer-live" class="sr-only" aria-live="assertive"></span>
    <div class="turn" role="status"><span class="${result?.sound === 'miss' ? 'miss' : result?.sound === 'good' ? 'plus' : ''}">${status}</span>
      ${turn ? streakBadge(turn) : ''}
      ${personal ? '<span class="personal">' + (revealed ? 'Total ' : ' · ') + personal.score + ' pts</span>' : ''}
      ${result?.detail ? '<small>' + escapeHTML(result.detail) + '</small>' : ''}</div>
    <h1 class="question" tabindex="-1">${escapeHTML(q.text)}</h1>
    <div class="options">${q.options.map((option,i) => {
      const flag = result ? result.flags[i] : me?.answer === i ? 'selected' : '';
      const marker = flag === 'right' ? '✓' : flag === 'wrong' ? '×' : '';
      return cmd('answer',`<span>${'ABCD'[i]}</span>${escapeHTML(option)}${marker ? '<b aria-hidden="true">' + marker + '</b>' : ''}`,'option ' + flag,
        'data-index="' + i + '" aria-label="' + escapeHTML(optionLabel('ABCD'[i], option, flag)) + '" ' + disabled(!canAnswer));
    }).join('')}</div>
    ${revealed ? `
      ${dare ? `<div class="dare"><strong>Reto opcional · ${escapeHTML(dare.name)}</strong>${escapeHTML(dare.text)}</div>` : ''}
      ${host ? primary('next',last ? 'Ver resultados' : 'Siguiente turno') : hint('Esperando al anfitrión…')}` :
      `${solo ? '' : '<div class="summary">Pregunta ' + turnRound + ' de ' + length + ' para ' + playerName(turn) + (following ? ' · Después: ' + tag(following) : '') + '</div>'}
      ${online && host ? cmd('early','Cerrar pregunta','link') : ''}
      ${online && !mine ? hint('Solo responde ' + playerName(turn) + '. ¡Sin soplar!') : ''}
      ${canAnswer && matchMedia('(pointer:fine)').matches ? hint('Atajos de teclado: A–D o 1–4') : ''}`}
    </div>
    <aside class="live ${size}" aria-label="Puntos de la partida">
      <h3>${icon('trophy')} Marcador</h3>
      ${standings(revealed,turn?.id)}
    </aside>`;
}

// Online each player reviews their own misses; on one screen, everyone's.
function review() {
  const people = room.online ? room.players.filter(p => p.id === room.me) : room.players;
  const items = people.flatMap(p => (p.misses ?? []).map(m => ({...m, who:p})));
  if (!people.length) return '';
  if (!items.length) return hint('¡Sin fallos! No hay preguntas que repasar.');
  return `<details class="review"><summary>Repasar ${items.length} ${items.length === 1 ? 'pregunta fallada' : 'preguntas falladas'}</summary><ul>
    ${items.map(m => `<li>${people.length > 1 ? '<b>' + tag(m.who) + '</b> · ' : ''}<small>${escapeHTML(m.category)}</small>
      <p>${escapeHTML(m.text)}</p>
      <span class="plus">✓ ${escapeHTML(m.correct)}</span> ${m.answer === null ? '<span class="miss">Sin respuesta</span>' : '<span class="miss">× ' + escapeHTML(m.answer) + '</span>'}</li>`).join('')}
  </ul></details>`;
}

function finished() {
  const best = Math.max(...room.players.map(p => p.score));
  const winners = room.players.filter(p => p.score === best);
  const me = room.players.find(p => p.id === room.me);
  const solo = !room.online && room.players.length === 1 ? room.players[0] : null;
  const own = me ?? solo;
  return `<div class="end-summary"><div class="trophy">${icon('trophy')}</div>
    ${title(!best ? '¡Fin de la partida!' : winners.length > 1 ? '¡Empate!' : '¡Tenemos ganador!')}
    ${best ? '<div class="turn">' + winners.map(tag).join(' · ') + '</div>' : ''}
    ${own ? `<div class="mystats"><div><strong>${own.score}</strong>puntos</div><div><strong>${accuracy(own)} %</strong>aciertos (${own.hits} de ${own.asked})</div><div><strong>🔥${own.best}</strong>mejor racha</div></div>` : ''}
    ${hint('Resultado final · ' + room.length + ' preguntas por ' + labels(room)[0].toLowerCase())}
    ${review()}
    ${room.host ? primary('again',room.online ? 'Volver a la sala' : 'Jugar de nuevo') : hint('Espera en esta pantalla para la revancha.')}
    ${cmd('home','Ir al inicio','link')}</div>${standings(false, null, true)}`;
}

function show(next, reset = true) {
  screen = next;
  renderToolbar();
  const inRoom = next === 'room';
  const page = inRoom ? room.phase : next;
  const views = {home,setup,names:namesForm,join,lobby,question,reveal:question,finished};
  document.body.dataset.page = page;
  const view = views[page]();
  // Re-rendering replaces the buttons: remember which one had focus to give it back.
  const active = document.activeElement;
  const focused = active && active !== main && main.contains(active);
  const signature = focused ? focusSignature(active) : null;
  main.innerHTML = page === 'home' ? view : '<section class="panel ' + page + (reset ? ' enter' : '') + '">' + view + '</section>';
  refreshTime();
  fitLandscape();
  if (reset) window.scrollTo(0,0);
  if (!focused) return;
  const same = [...main.querySelectorAll('[data-act], [id]')].find(node => focusSignature(node) === signature);
  if (same && !same.disabled && !reset) same.focus({preventScroll:true});
  else (main.querySelector('.option:not([disabled])') ?? main.querySelector('h1'))?.focus({preventScroll:true});
}
const focusSignature = node => [node.id, ...['act', 'key', 'value', 'index', 'id'].map(k => node.dataset?.[k] ?? '')].join('|');

// Fit long questions, large groups and optional challenges when mirroring a phone.
function fitLandscape() {
  const panel = main.querySelector('.panel:is(.question,.reveal,.finished)');
  if (!panel) return;
  panel.classList.remove('compact','tight');
  if (!matchMedia('(orientation:landscape)').matches) return;
  if (main.offsetHeight > window.innerHeight + 1) panel.classList.add('compact');
  if (main.offsetHeight > window.innerHeight + 1) panel.classList.add('tight');
}
window.addEventListener('resize', fitLandscape);
document.fonts.ready.then(fitLandscape);

function openModal(kind, heading, content) {
  modal = kind;
  dialog.innerHTML = cmd('dismiss',cross,'tiny close','aria-label="Cerrar"') + '<h2 id="modal-title">' + heading + '</h2>' + content;
  if (!dialog.open) dialog.showModal();
}
dialog.addEventListener('close', () => {
  if (dialog.open) return;
  modal = null;
  dialog.replaceChildren();
});
dialog.addEventListener('click', event => {
  if (event.target === dialog) {
    const rect = dialog.getBoundingClientRect();
    if (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom) dialog.close();
  }
});

function settings() {
  openModal('settings','Ajustes','<div class="fields">' +
    toggle('sound','Sonido y vibración',prefs.sound) + toggle('motion','Nieve y animaciones',prefs.motion) +
    toggle('progress','Guardar mi progreso en este dispositivo',prefs.progress) +
    '<label>Tiempo predeterminado<select id="default-time">' + timeOptions.map(([n,text]) => '<option value="' + n + '" ' + (n === (prefs.seconds ?? 30) ? 'selected' : '') + '>' + text + '</option>').join('') + '</select></label>' +
    hint('Para partidas nuevas y el modo a solas. El reloj sigue corriendo durante el juego.') +
    primary('dismiss','Listo') + '</div>');
}
function help() {
  openModal('help','Cómo jugar',`<div class="guide">
    <h3>1. Reúnan al grupo</h3>
    <p>En <b>Crear partida</b>, elijan si compiten individualmente o por equipos. Seleccionen las categorías y el número de preguntas.</p>
    <p>Por defecto juegas con temas para México. Activa <b>Navidad en el mundo</b> para incluir otros países. Primero salen las preguntas que nadie ha visto. Cuando se acaban, vuelven las más antiguas.</p>
    <h3>2. Elijan cómo responder</h3>
    <p>Se juega <b>por turnos</b>. Cada jugador o equipo recibe su propia pregunta y solo él responde. El número de preguntas elegido es para cada participante.</p>
    <p><b>Una pantalla</b> · El anfitrión lee la pregunta de quien tiene el turno y registra su respuesta.</p>
    ${portable ? '<p><b>Jugar a solas</b> · Practica con cinco preguntas al azar sin retos. Para jugar desde varios dispositivos, usa la versión con servidor.</p>' : '<p><b>Varios dispositivos</b> · Entren con el código en esta misma web o escaneen el QR. Un dispositivo por jugador o equipo. Todos ven la pregunta, pero solo responde quien tiene el turno. El anfitrión puede jugar y decide cuándo avanzar.</p>'}
    <p>Para jugar en la tele, activa <b>Duplicar pantalla</b> en tu celular, gíralo en horizontal y toca <b>TV</b> para ampliar la imagen.</p>
    <h3>3. ¡A sumar puntos!</h3>
    <p>Las preguntas son <b>fáciles (100 puntos)</b>, <b>medias (150)</b> o <b>difíciles (200)</b>. Todos empiezan con fáciles: dos aciertos seguidos suben el nivel y un fallo lo baja.</p>
    <p>Cada turno tiene su tiempo. Si se acaba, esa pregunta vale 0 puntos. Si activaron los retos, quien falla recibe un desafío opcional. ¡Gana quien más puntos acumule!</p>
    <p>Al final verán la precisión, la mejor racha 🔥 y un repaso de las preguntas falladas. Con teclado, responde con <b>A–D</b> o <b>1–4</b>.</p>
    </div>${primary('dismiss','¡Entendido!')}`);
}
function records() {
  const list = read('localStorage', 'records', []);
  const progress = read('localStorage', 'progress', {});
  const topics = catalog.filter(c => progress[c.name]?.asked);
  openModal('records','Récords',hint('Las 10 mejores puntuaciones en este dispositivo.') +
    (list.length ? '<ol class="standings">' + list.map((r,i) => `<li><span class="place">${i+1}</span>
      <span class="pname">${escapeHTML(r.name)}<small>${escapeHTML(r.date)}${r.accuracy === undefined ? '' : ' · ' + r.accuracy + ' % · 🔥' + r.best}</small></span>
      <strong>${r.score}${r.max ? ' / ' + r.max : ' pts'}</strong></li>`).join('') + '</ol>' :
      '<div class="empty">' + icon('trophy') + '<p>Termina tu primera partida para ver los resultados aquí.</p></div>') +
    (topics.length ? '<h3>Tu progreso por categoría</h3><ul class="progress-list">' + topics.map(c => {
      const score = accuracy(progress[c.name]);
      return `<li><span>${icon(c.name)}${shortName(c.name)}</span><span>${score} % · ${progress[c.name].asked} preguntas</span>
        <div class="meter" role="img" aria-label="${score} % de aciertos en ${escapeHTML(c.name)}"><div style="width:${score}%"></div></div></li>`;
    }).join('') + '</ul>' + cmd('askClear','Borrar mi progreso','link') : '') +
    primary('dismiss','Volver'));
}
function category(i) {
  const item = catalog[i];
  openModal('category', escapeHTML(item.name), `<div class="empty">${icon(item.name)}
    <p>${item.count} de las ${total()} preguntas del juego</p>
    ${hint('Juega solo con esta categoría o añade otras al configurar tu partida.')}</div>
    ${primary('choose','Jugar esta categoría','data-index="' + i + '"')}`);
}

// The round a "close question" confirmation was opened for, so it can never close a later turn.
let earlyRound = null;
function confirmChoice(heading, message, action, text) {
  earlyRound = action === 'reveal' ? room.round : null;
  openModal(action === 'reveal' ? 'early' : 'confirm', heading, '<p>' + message + '</p>' + primary(action,text) + cmd('dismiss','Cancelar','link'));
}

function back() {
  if (room) {
    if (room.phase === 'finished' && (!room.online || !room.host)) return send('leave');
    return confirmChoice('¿Salir de la partida?',room.host ? 'La partida se cerrará para todos.' :
      'Se borrará tu puntuación y solo podrás volver a entrar si la sala sigue en espera.', 'leave', 'Sí, salir');
  }
  if (screen === 'names') {
    const form = new FormData($('#names'));
    config.names = form.getAll('player');
    config.emojis = form.getAll('emoji');
    show('setup');
  } else {
    clearSession();
    show('home');
  }
}

function applyPrefs() {
  document.body.classList.toggle('still', !prefs.motion);
  write('localStorage', 'settings', prefs);
  renderToolbar();
}

async function copyLink() {
  const url = shareURL();
  try {
    await navigator.clipboard.writeText(url);
    notice('Enlace copiado');
  } catch {
    openModal('copy','Enlace de la sala',hint('Selecciona y copia el enlace para compartirlo.') + '<input aria-label="Enlace" readonly value="' + escapeHTML(url) + '">');
    dialog.querySelector('input').select();
  }
}

function beginGame() {
  const names = [...document.querySelectorAll('#names input[name=player]')].map((input,i) =>
    input.value.trim() || labels(config)[0] + ' ' + (i+1));
  const chosen = [...document.querySelectorAll('#names select[name=emoji]')].map(select => select.value);
  return send('create',{...config,names,emojis:chosen});
}

document.addEventListener('click', event => {
  const button = event.target.closest('[data-act]');
  if (!button || busy || button.disabled) return;
  const {act,key,value,index,id} = button.dataset;
  const i = Number(index);
  const sends = ['answer','next','start','again','reveal','remove','leave','begin','continue','practice'].includes(act);
  if (reconnecting && sends && act !== 'leave') return notice('Sin conexión. Espera a que vuelva la red para continuar.', true);
  if (sends) { button.classList.add('loading'); button.setAttribute('aria-busy', 'true'); }
  if (act !== 'sound' && key !== 'sound') ding('click');
  switch (act) {
    case 'dismiss': return dialog.close();
    case 'records': return records();
    case 'settings': return settings();
    case 'tv': return toggleTV();
    case 'scores': return openModal('scores','Marcador',standings(room.phase === 'reveal'));
    case 'help': return help();
    case 'sound':
      prefs.sound = !prefs.sound;
      applyPrefs();
      return ding('click');
    case 'category': return category(i);
    case 'practice': return send('create',{...defaults(), length:5, names:['Tú'], challenges:false});
    case 'create': config = defaults(); return show('setup');
    case 'choose':
      dialog.close();
      config = defaults([catalog[i].name]);
      return show('setup');
    case 'join': return show('join');
    case 'home':
    case 'back': return back();
    case 'select':
      config[key] = JSON.parse(value);
      if (key === 'seconds') {
        prefs.seconds = config.seconds;
        write('localStorage','settings',prefs);
      }
      break;
    case 'toggle':
      if (key in prefs) {
        prefs[key] = !prefs[key];
        applyPrefs();
        settings();
        if (key === 'sound') ding('click');
        return;
      }
      config[key] = !config[key];
      break;
    case 'minus': config.count--; break;
    case 'plus': config.count++; break;
    case 'pick': {
      const name = catalog[i].name;
      config.categories = config.categories.includes(name) ? config.categories.filter(c => c !== name) : [...config.categories, name];
      break;
    }
    case 'all': config.categories = config.categories.length === catalog.length ? [] : catalog.map(c => c.name); break;
    case 'begin': return beginGame();
    case 'continue':
      if (config.online && !config.hostPlays) return send('create',{...config,names:[]});
      button.classList.remove('loading');
      return show('names');
    case 'copy': return copyLink();
    case 'askClear': return confirmChoice('¿Borrar tu progreso?', 'Se borrarán los aciertos por categoría guardados en este dispositivo. Los récords se conservan.', 'clearProgress', 'Sí, borrar');
    case 'clearProgress':
      write('localStorage', 'progress', {});
      dialog.close();
      return notice('Progreso borrado');
    case 'remove': return send('remove',{id:Number(id)});
    case 'early': return confirmChoice('¿Cerrar pregunta?', 'Si aún no respondió, ' + playerName(room.players.find(p => p.id === room.turn)) + ' se quedará sin puntos en esta pregunta.', 'reveal','Mostrar solución');
    case 'answer': return send('answer',{id:room.turn,answer:i});
    case 'reveal':
      dialog.close();
      // Sent with the round it was confirmed for: if the turn changed, the server refuses it.
      return send('reveal', earlyRound === null ? {} : {round:earlyRound});
    case 'leave':
    case 'start':
    case 'next':
    case 'again':
      dialog.close();
      return send(act);
    default: return;
  }
  show('setup',false);
  const equivalent = [...main.querySelectorAll('[data-act]')].find(b =>
    ['act','key','value','index'].every(k => b.dataset[k] === button.dataset[k]));
  equivalent?.focus({preventScroll:true});
});

document.addEventListener('submit', event => {
  event.preventDefault();
  if (busy) return;
  const data = new FormData(event.target);
  event.submitter?.classList.add('loading');
  ding('click');
  if (event.target.id === 'join') send('join',{code:data.get('code'), name:data.get('player'), emoji:data.get('emoji')});
  else if (event.target.id === 'names') beginGame();
});
document.addEventListener('change', e => {
  if (e.target.id === 'default-time') {
    prefs.seconds = Number(e.target.value);
    if (screen === 'setup') {
      config.seconds = prefs.seconds;
      show('setup',false);
    }
    write('localStorage','settings',prefs);
  }
  if (e.target.id === 'network') $('#share').innerHTML = shareBox();
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape' && !document.fullscreenElement && !busy && !dialog.open && screen !== 'home') back();
  // Answer with A–D or 1–4 when the buttons are enabled, unless typing in a field.
  if (screen !== 'room' || room?.phase !== 'question' || dialog.open || e.ctrlKey || e.metaKey || e.altKey || e.target.closest?.('input, select, textarea')) return;
  const index = Math.max('abcd'.indexOf(e.key.toLowerCase()), '1234'.indexOf(e.key));
  const option = index >= 0 && main.querySelector(`.option[data-index="${index}"]`);
  if (option && !option.disabled) {
    e.preventDefault();
    option.click();
  }
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && credentials) sync();
});

async function init() {
  main.innerHTML = spinner;
  try {
    ({catalog, addresses, emojis} = await loadCatalog());
    applyPrefs();
    if (linkCode && linkCode !== credentials?.code) clearSession();
    if (credentials) await sync();
    else show(linkCode ? 'join' : 'home');
  } catch {
    main.innerHTML = '<section class="panel">No se pudo cargar el juego. <button class="choice" id="retry">Reintentar</button></section>';
    $('#retry').onclick = init;
  }
}

$('#snow').innerHTML = Array.from({length:85}, () =>
  `<i style="left:${Math.random()*100}%;--size:${Math.round(Math.random()*3)+2}px;animation-duration:${Math.random()*13+9}s;animation-delay:-${Math.random()*22}s;opacity:${Math.random()*.6+.22}"></i>`).join('');
init();
