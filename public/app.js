import {revealFeedback} from './reveal.js';
import {icon} from './icons.js';
import {play} from './sound.js';
import {api, loadCatalog, portable, qrcode} from './connection.js';

const $ = selector => document.querySelector(selector);
const main = $('#game');
const toolbar = $('#toolbar');
const dialog = $('#dialog');
const escapeHTML = str => String(str).replace(/[&<>"']/g, c => ({'&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;'}[c]));
const key = 'trivia.navidad.';
const volatile = new Map();
function read(storage, name, fallback) {
  if (volatile.has(name)) return volatile.get(name);
  try { return JSON.parse(window[storage].getItem(key + name)) ?? fallback; }
  catch { return fallback; }
}
function write(storage, name, value) {
  volatile.set(name, value);
  try { window[storage].setItem(key + name, JSON.stringify(value)); } catch { /* Private browsing */ }
}
const prefs = read('localStorage', 'settings', {sound:true, motion:!matchMedia('(prefers-reduced-motion: reduce)').matches});
let credentials = portable ? null : read('sessionStorage', 'room', null);
let catalog = [], addresses = [], config, room, screen, modal, noticeId, pollId;
let busy = false, reconnecting = false;
const linkCode = portable ? '' : new URLSearchParams(location.search).get('sala') || '';
function ding(type) {
  try { play(type, prefs.sound); } catch { /* A blocked audio device must not prevent play. */ }
}
const total = () => catalog.reduce((sum, c) => sum + c.count, 0);
const world = 'Navidad en el mundo';
const shortName = name => name === world ? 'Mundo' : escapeHTML(name);
const waiting = p => !p.answered && !p.timedOut;
const historyKey = 'preguntasMX';
function seenQuestions() {
  const ids = read('localStorage', historyKey, []);
  return Array.isArray(ids) ? ids.filter(Number.isInteger).slice(-total()) : [];
}
window.addEventListener('storage', e => {
  if (e.key === key + historyKey || e.key === null) volatile.delete(historyKey);
});

let deadline = 0;
let checkingTime = false;
async function refreshTime() {
  const timer = $('#timer');
  if (!timer || !deadline) return;
  const seconds = Math.max(0, Math.ceil((deadline - Date.now())/1000));
  if (timer.dataset.time !== String(seconds)) {
    timer.dataset.time = seconds;
    timer.textContent = seconds + ' s';
    timer.classList.toggle('urgent', seconds <= 5);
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
const arrow = '<span class="arrow" aria-hidden="true"></span>';
const cross = '<span class="cross" aria-hidden="true"></span>';
const cmd = (act, text, cls = '', attrs = '') => '<button type="button" data-act="' + act + '" class="' + cls + '" ' + attrs + '>' + text + '</button>';
const primary = (act, text, attrs = '') => cmd(act, text + arrow, 'big red', attrs);
const title = text => '<h1>' + text + '</h1>';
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

function clearSession() {
  dialog.close();
  clearTimeout(pollId);
  credentials = room = null;
  if (!portable) write('sessionStorage', 'room', null);
  reconnecting = false;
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
    const result = await api({...current, action:'state'});
    if (current === credentials && !busy) update(result);
  } catch (e) {
    if (current !== credentials || busy) return;
    if (e.status) handleError(e);
    else if (!reconnecting) {
      reconnecting = true;
      notice('Conexión perdida. Reconectando…', true);
    }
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
    if (credentials) reconnecting = true;
  } finally {
    busy = false;
    document.body.classList.remove('pending');
    schedule();
  }
}

function update(next) {
  if (reconnecting) notice('Conexión restablecida');
  reconnecting = false;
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
    } else ding('join');
  }
  if ((modal === 'scores' && switched) || (modal === 'early' && next.phase !== 'question')) dialog.close();
  if (modal === 'scores' && dialog.open) openModal('scores','Marcador',standings(next.phase === 'reveal'));
  show('room', switched);
  if (switched && next.phase === 'finished' && prefs.motion) celebrate();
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
  const entries = room.players.map(p => ({id, date, name:p.name, score:p.score, max:room.length * 100}));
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
  return {online:false, teams:false, seconds:prefs.seconds ?? 30, length:10, challenges:true, count:2, hostPlays:false, categories, names:[]};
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
  const remaining = catalog.filter(c => config.categories.includes(c.name)).reduce((sum, c) => sum + c.count, 0);
  return `${title('Crear partida')}
    <div class="fields">
      <div>${portable ? '<h3>Una pantalla</h3>' : group('online', [[false,'Una pantalla'],[true,'Varios dispositivos']])}
        ${hint(config.online ? 'Comparte un código o QR para que cada participante responda.' : 'El anfitrión anota las respuestas de todos en este dispositivo.')}</div>
      <div class="pair">
        <div><h3>Participantes</h3>${group('teams', [[false,'Jugadores'],[true,'Equipos']])}</div>
        <div><h3>Preguntas</h3>${group('length', [[5,'5'],[10,'10'],[15,'15']])}</div>
      </div>
      ${config.online ? toggle('hostPlays','Yo también juego',config.hostPlays) :
        `<div class="line"><b>N.º de ${noun.toLowerCase()}</b>
          <div class="stepper">${cmd('minus','−','choice','aria-label="Restar" ' + disabled(config.count <= 1))}
            <strong>${config.count}</strong>${cmd('plus','+','choice','aria-label="Sumar" ' + disabled(config.count >= 12))}</div></div>`}
      <div><div class="line"><h3>Categorías</h3>
        ${cmd('all', config.categories.length === catalog.length ? 'Desmarcar todas' : 'Marcar todas','link')}</div>
        <div class="categories">${catalog.map((c,i) => cmd('pick', icon(c.name) + escapeHTML(c.name), 'choice' + (c.name === world ? ' worldwide' : ''), `data-index="${i}" aria-pressed="${config.categories.includes(c.name)}"`)).join('')}</div>
      </div>
      <div><h3>Tiempo por ${config.online ? 'pregunta' : 'turno'}</h3>${group('seconds',timeOptions)}</div>
      ${toggle('challenges','Retos divertidos al fallar',config.challenges)}
      ${remaining < config.length ? hint('Selecciona suficientes categorías para completar la partida.') : ''}
      ${primary('continue',config.online && !config.hostPlays ? 'Crear sala' : 'Continuar',disabled(remaining < config.length))}
    </div>`;
}

function namesForm() {
  const {online, count, names} = config;
  const noun = labels(config)[0];
  return `<form id="names">${title(online ? 'Tu nombre' : '¿Quién juega?')}
    ${hint(online ? 'También dirigirás la sala.' : 'Puedes usar los nombres sugeridos o escribir los tuyos.')}
    <div class="name-list">${Array.from({length:online ? 1 : count}, (_,i) =>
      '<label><span>' + (i+1) + '</span>' + field('player',noun + ' ' + (i+1),names[i] || '') + '</label>').join('')}</div>
    ${primary('begin',online ? 'Crear sala' : 'Empezar partida')}
  </form>`;
}

function join() {
  return `<form id="join" class="fields">
    ${title('Unirse a partida')}
    <label>Código de la sala<input type="text" name="code" class="pin" required autocomplete="off" inputmode="numeric" maxlength="5" pattern="[0-9]{5}" placeholder="00000" value="${/^\d{5}$/.test(linkCode) ? linkCode : ''}"></label>
    <label>Tu nombre o el de tu equipo<input name="player" maxlength="20" autocomplete="nickname" required placeholder="Ej. Los renos"></label>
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
  return `${title('Sala de espera')}
    <div class="invite"><div class="room-code">Código de sala<strong>${room.code}</strong></div>
    ${room.host ? `
      <div class="share" id="share">${shareBox()}</div>
      ${addresses.length > 1 ? '<label class="network">Red local <select id="network">' + addresses.map((ip,i) => `<option value="${i}" ${$('#network')?.value === String(i) ? 'selected' : ''}>${ip}</option>`).join('') + '</select></label>' : ''}
      ${hint('Escaneen el QR o entren con el código desde la misma web.' + (addresses.length ? ' Usen la misma red Wi-Fi.' : ''))}` :
      hint('Ya estás dentro. El anfitrión iniciará la partida.')}
    </div><div class="guests"><div class="summary">${room.length} preguntas · ${room.seconds ? room.seconds + ' s' : 'Sin límite'} · ${room.categories.length} categorías · ${room.challenges ? 'Con' : 'Sin'} retos</div>
    <h3>${labels(room)[1]} (${room.players.length}/24)</h3>
    <div class="roster">${room.players.map(p => `<div>${playerName(p)}${p.id === room.me ? ' (tú)' :
      room.host ? cmd('remove',cross,'tiny',`data-id="${p.id}" aria-label="Quitar a ${playerName(p)}"`) : ''}</div>`).join('') ||
      hint('Para empezar, pide a un jugador que se una con el QR o el código.')}</div>
    ${room.host ? primary('start','Empezar partida',disabled(!room.players.length)) : ''}</div>`;
}

function standings(results = false, activeId) {
  const players = [...room.players].sort((a,b) => b.score - a.score);
  return '<ol class="standings">' + players.map(p => {
    const rank = players.findIndex(other => other.score === p.score) + 1;
    const hit = p.answered && p.answer === room.correct;
    const delta = p.timedOut ? 'Tiempo' : !p.answered ? '—' : 'ABCD'[p.answer] + (hit ? ' ✓ +100' : ' × +0');
    return `<li class="${activeId === p.id ? 'active-player' : ''}" title="${playerName(p)}"><span class="place">${rank}</span><span class="pname">${playerName(p)}${p.id === room.me ? ' (tú)' : ''}</span>
      ${results ? '<span class="' + (hit ? 'plus' : 'miss') + '">' + delta + '</span>' : ''}
      ${!results && room.phase === 'question' ? '<span class="response" aria-label="' + (p.timedOut ? 'Tiempo agotado' : p.answered ? 'Respondió' : 'Pendiente') + '">' + (p.timedOut ? '×' : p.answered ? '✓' : '·') + '</span>' : ''}
      <strong>${p.score} pts</strong></li>`;
  }).join('') + '</ol>';
}

function question() {
  const {question:q, length, round, players, online, host, phase, dare} = room;
  const me = players.find(p => p.id === room.me);
  const turn = online ? me : players.find(waiting);
  const pending = players.filter(waiting);
  const revealed = phase === 'reveal';
  const canAnswer = !revealed && turn && !turn.answered;
  const result = revealed ? revealFeedback(room) : null;
  const personal = online ? me : players.length === 1 ? players[0] : turn;
  let status;
  if (result) status = result.status;
  else if (!online) status = 'Turno de ' + playerName(turn);
  else if (!me) status = 'Esperando respuestas…';
  else status = canAnswer ? 'Elige tu respuesta, ' + playerName(me) : '¡Respuesta enviada!';
  const size = players.length > 12 ? 'many' : players.length > 7 ? 'medium' : '';
  return `<div class="board${me || !online && players.length === 1 ? ' individual' : ''}"><div class="line question-top">
      <span>${icon(q.category)}${escapeHTML(q.category)}</span>
      ${!revealed && room.seconds ? '<span id="timer" role="timer" aria-label="Tiempo restante"></span>' : ''}
      <span>${round+1} / ${length}</span>
    </div>
    <div class="progress"><div style="width:${(round+1)*100/length}%"></div></div>
    <div class="turn" role="status"><span class="${result?.sound === 'miss' ? 'miss' : result?.sound === 'good' ? 'plus' : ''}">${status}</span>
      ${personal ? '<span class="personal">' + (revealed ? 'Total ' : ' · ') + personal.score + ' pts</span>' : ''}
      ${result?.detail ? '<small>' + result.detail + '</small>' : ''}</div>
    <h1 class="question">${escapeHTML(q.text)}</h1>
    <div class="options">${q.options.map((option,i) => {
      const flag = result ? result.flags[i] : me?.answer === i ? 'selected' : '';
      const marker = flag === 'right' ? '✓' : flag === 'wrong' ? '×' : '';
      return cmd('answer',`<span>${'ABCD'[i]}</span>${escapeHTML(option)}${marker ? '<b>' + marker + '</b>' : ''}`,'option ' + flag, 'data-index="' + i + '" ' + disabled(!canAnswer));
    }).join('')}</div>
    ${revealed ? `
      ${dare ? `<div class="dare"><strong>Reto opcional · ${escapeHTML(dare.name)}</strong>${escapeHTML(dare.text)}</div>` : ''}
      ${host ? primary('next',round + 1 === length ? 'Ver resultados' : 'Siguiente pregunta') : hint('Esperando al anfitrión…')}` :
      `<div class="summary">${online ? (players.length - pending.length) + ' de ' + players.length + ' respuestas' : 'Turno ' + (players.length - pending.length + 1) + ' de ' + players.length}</div>
      ${online && host ? cmd('early','Cerrar pregunta','link') : ''}
      ${!online && players.length > 1 ? hint('El anfitrión registra una respuesta por ' + labels(room)[0].toLowerCase() + '.') : ''}`}
    </div>
    <aside class="live ${size}" aria-label="Puntos de la partida">
      <h3>${icon('trophy')} Marcador</h3>
      ${standings(revealed,online ? me?.id : turn?.id)}
    </aside>`;
}

function finished() {
  const best = Math.max(...room.players.map(p => p.score));
  const winners = room.players.filter(p => p.score === best);
  return `<div class="end-summary"><div class="trophy">${icon('trophy')}</div>
    ${title(!best ? '¡Fin de la partida!' : winners.length > 1 ? '¡Empate!' : '¡Tenemos ganador!')}
    ${best ? '<div class="turn">' + winners.map(playerName).join(' · ') + '</div>' : ''}
    ${hint('Resultado final · ' + room.length + ' preguntas')}
    ${room.host ? primary('again',room.online ? 'Volver a la sala' : 'Jugar de nuevo') : hint('Espera en esta pantalla para la revancha.')}
    ${cmd('home','Ir al inicio','link')}</div>${standings()}`;
}

function show(next, reset = true) {
  screen = next;
  renderToolbar();
  const inRoom = next === 'room';
  const page = inRoom ? room.phase : next;
  const views = {home,setup,names:namesForm,join,lobby,question,reveal:question,finished};
  document.body.dataset.page = page;
  const view = views[page]();
  main.innerHTML = page === 'home' ? view : '<section class="panel ' + page + (reset ? ' enter' : '') + '">' + view + '</section>';
  refreshTime();
  fitLandscape();
  if (reset) window.scrollTo(0,0);
}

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
    toggle('sound','Efectos de sonido',prefs.sound) + toggle('motion','Nieve y animaciones',prefs.motion) +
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
    <p><b>Una pantalla</b> · El anfitrión lee la pregunta y registra una opción por participante. Para que sea un secreto, decidan todos su letra antes de indicarla.</p>
    ${portable ? '<p><b>Jugar a solas</b> · Practica con cinco preguntas al azar sin retos. Para jugar desde varios dispositivos, usa la versión con servidor.</p>' : '<p><b>Varios dispositivos</b> · Entren con el código en esta misma web o escaneen el QR. Un dispositivo por jugador o equipo. El anfitrión puede jugar y decide cuándo avanzar.</p>'}
    <p>Para jugar en la tele, activa <b>Duplicar pantalla</b> en tu celular, gíralo en horizontal y toca <b>TV</b> para ampliar la imagen.</p>
    <h3>3. ¡A sumar puntos!</h3>
    <p>En una pantalla, cada turno tiene su tiempo. En línea todos comparten el reloj. Si se acaba el tiempo, esa respuesta vale 0 puntos.</p>
    <p>Cada acierto vale <b>100 puntos</b>. Al responder todos se muestra la solución. Si activaron los retos, alguien que falló recibe un desafío opcional. ¡Gana quien más puntos acumule!</p>
    </div>${primary('dismiss','¡Entendido!')}`);
}
function records() {
  const list = read('localStorage', 'records', []);
  openModal('records','Récords',hint('Las 10 mejores puntuaciones en este dispositivo.') +
    (list.length ? '<ol class="standings">' + list.map((r,i) => `<li><span class="place">${i+1}</span>
      <span class="pname">${escapeHTML(r.name)}<small>${escapeHTML(r.date)}</small></span>
      <strong>${r.score} / ${r.max}</strong></li>`).join('') + '</ol>' :
      '<div class="empty">' + icon('trophy') + '<p>Termina tu primera partida para ver los resultados aquí.</p></div>') +
    primary('dismiss','Volver'));
}
function category(i) {
  const item = catalog[i];
  openModal('category', escapeHTML(item.name), `<div class="empty">${icon(item.name)}
    <p>${item.count} de las ${total()} preguntas del juego</p>
    ${hint('Juega solo con esta categoría o añade otras al configurar tu partida.')}</div>
    ${primary('choose','Jugar esta categoría','data-index="' + i + '"')}`);
}

function confirmChoice(heading, message, action, text) {
  openModal(action === 'reveal' ? 'early' : 'confirm', heading, '<p>' + message + '</p>' + primary(action,text) + cmd('dismiss','Cancelar','link'));
}

function back() {
  if (room) {
    if (room.phase === 'finished' && (!room.online || !room.host)) return send('leave');
    return confirmChoice('¿Salir de la partida?',room.host ? 'La partida se cerrará para todos.' :
      'Se borrará tu puntuación y solo podrás volver a entrar si la sala sigue en espera.', 'leave', 'Sí, salir');
  }
  if (screen === 'names') {
    config.names = new FormData($('#names')).getAll('player');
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
  return send('create',{...config,names});
}

document.addEventListener('click', event => {
  const button = event.target.closest('[data-act]');
  if (!button || busy || button.disabled) return;
  const {act,key,value,index,id} = button.dataset;
  const i = Number(index);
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
      return show('names');
    case 'copy': return copyLink();
    case 'remove': return send('remove',{id:Number(id)});
    case 'early': return confirmChoice('¿Cerrar pregunta?', 'Quienes no hayan respondido se quedarán sin puntos en esta pregunta.', 'reveal','Mostrar solución');
    case 'answer': {
      const who = room.online ? room.me : room.players.find(waiting).id;
      return send('answer',{id:who,answer:i});
    }
    case 'leave':
    case 'reveal':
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
  const data = new FormData(event.target);
  ding('click');
  if (event.target.id === 'join') send('join',{code:data.get('code'), name:data.get('player')});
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
});
document.addEventListener('visibilitychange', () => {
  if (!document.hidden && credentials) sync();
});

async function init() {
  main.innerHTML = spinner;
  try {
    ({catalog, addresses} = await loadCatalog());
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
