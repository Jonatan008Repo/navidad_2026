let context;
export function play(kind, enabled) {
  if (!enabled || !window.AudioContext) return;
  context ||= new AudioContext();
  if (context.state === 'suspended') context.resume();
  const notes = {
    click: [659, 988], tick: [880], good: [523, 659, 784, 1047], miss: [440, 349],
    join: [784, 1047], win: [523, 659, 784, 1047, 988, 1047, 1319]
  }[kind];
  notes.forEach((frequency, i) => {
    const osc = context.createOscillator();
    const gain = context.createGain();
    const short = kind === 'click' || kind === 'tick';
    const at = context.currentTime + i * (short ? .045 : .115);
    osc.type = 'triangle';
    osc.frequency.value = frequency;
    gain.gain.setValueAtTime(.001, at);
    gain.gain.exponentialRampToValueAtTime(.11, at + .01);
    gain.gain.exponentialRampToValueAtTime(.001, at + (short ? .1 : .4));
    osc.connect(gain).connect(context.destination);
    osc.start(at);
    osc.stop(at + .45);
  });
}
