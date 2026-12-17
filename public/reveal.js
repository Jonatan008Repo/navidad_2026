// A shared screen has no personal player ID. In solo mode its only answer is yours.
export function revealFeedback({players, online, me, correct}) {
  const player = online ? players.find(p => p.id === me) : players.length === 1 ? players[0] : null;
  const participants = player ? [player] : players;
  const hits = participants.filter(p => p.answer === correct).length;
  const letters = 'ABCD';
  const flags = Array.from(letters, (_, i) => {
    const picked = participants.some(p => p.answer === i);
    if (i === correct) return picked ? 'right' : 'solution';
    return picked ? 'wrong' : '';
  });

  const solution = 'La opción correcta era ' + letters[correct];
  if (!player) {
    return {
      status: `Aciertos · ${hits} de ${players.length}`,
      detail: solution,
      sound: hits === players.length ? 'good' : hits ? 'click' : 'miss',
      flags
    };
  }
  if (hits) return {status:'¡Acertaste! +100 pts', detail:'', sound:'good', flags};
  return {
    status: player.answered ? 'Respuesta incorrecta · 0 pts' : player.timedOut ? 'Se acabó el tiempo · 0 pts' : 'Sin respuesta · 0 pts',
    detail: player.answered ? `Elegiste ${letters[player.answer]}. ${solution}.` : solution,
    sound:'miss', flags
  };
}
