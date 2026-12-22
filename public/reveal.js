// Each question belongs to one participant: the one whose turn it is.
// Speak to them directly when it is their own device (online) or a solo game; otherwise narrate.
// Returns plain text: escape status and detail before inserting them as HTML.
export function revealFeedback({players, online, me, correct, turn, question}) {
  const gain = ({1:100, 2:150, 3:200})[question?.level] ?? 100;
  const player = players.find(p => p.id === turn);
  const letters = 'ABCD';
  const flags = Array.from(letters, (_, i) => {
    const picked = player?.answer === i;
    if (i === correct) return picked ? 'right' : 'solution';
    return picked ? 'wrong' : '';
  });
  const solution = 'La opción correcta era ' + letters[correct];
  if (!player) return {status:solution, detail:'', sound:'click', flags};
  const hit = player.answer === correct;
  const own = online ? me === turn : players.length === 1;
  if (own) {
    if (hit) return {status:`¡Acertaste! +${gain} pts`, detail:'', sound:'good', flags};
    return {
      status: player.answered ? 'Respuesta incorrecta · 0 pts' : player.timedOut ? 'Se acabó el tiempo · 0 pts' : 'Sin respuesta · 0 pts',
      detail: player.answered ? `Elegiste ${letters[player.answer]}. ${solution}.` : solution,
      sound:'miss', flags
    };
  }
  if (hit) return {status:`¡${player.name} acertó! +${gain} pts`, detail:'', sound:'good', flags};
  return {
    status: `${player.name} · ` + (player.answered ? 'Respuesta incorrecta' : player.timedOut ? 'Se acabó el tiempo' : 'Sin respuesta') + ' · 0 pts',
    detail: player.answered ? `Eligió ${letters[player.answer]}. ${solution}.` : solution,
    sound:'miss', flags
  };
}
