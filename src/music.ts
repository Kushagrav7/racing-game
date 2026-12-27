let ctx: AudioContext | null = null;
let master: GainNode | null = null;
let timer = 0;
let nextAt = 0;
let step = 0;
let playing = false;
let hatBuffer: AudioBuffer | null = null;
let snareBuffer: AudioBuffer | null = null;

const CHORDS = [
  [48, 52, 55],
  [48, 52, 55],
  [45, 48, 52],
  [45, 48, 52],
  [41, 45, 48],
  [41, 45, 48],
  [43, 47, 50],
  [43, 47, 50],
];

const MELODY = [
  [72, 76, 79, 76, 74, 72, 74, 67, 72, 76, 79, 81, 79, 76, 74, 72],
  [76, 79, 81, 84, 81, 79, 76, 74, 72, 74, 76, 79, 76, 72, 71, 72],
];

function midi(note: number) {
  return 440 * 2 ** ((note - 69) / 12);
}

function envGain(vol: number, when: number, attack: number, dur: number) {
  if (!ctx || !master) return null;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(0.0001, when);
  gain.gain.exponentialRampToValueAtTime(vol, when + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  gain.connect(master);
  return gain;
}

function tone(note: number, when: number, dur: number, type: OscillatorType, vol: number) {
  if (!ctx) return;
  const gain = envGain(vol, when, 0.015, dur);
  if (!gain) return;
  const osc = ctx.createOscillator();
  osc.type = type;
  osc.frequency.value = midi(note);
  osc.connect(gain);
  osc.start(when);
  osc.stop(when + dur + 0.02);
}

function noiseBurst(when: number, dur: number, vol: number, freq: number, type: BiquadFilterType) {
  if (!ctx || !master) return;
  const buffer = type === "highpass" ? hatBuffer : snareBuffer;
  if (!buffer) return;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  const filter = ctx.createBiquadFilter();
  filter.type = type;
  filter.frequency.value = freq;
  const gain = ctx.createGain();
  gain.gain.setValueAtTime(vol, when);
  gain.gain.exponentialRampToValueAtTime(0.0001, when + dur);
  src.connect(filter);
  filter.connect(gain);
  gain.connect(master);
  src.start(when);
  src.stop(when + dur + 0.02);
}

function kick(when: number, vol = 0.2) {
  if (!ctx) return;
  const gain = envGain(vol, when, 0.004, 0.16);
  if (!gain) return;
  const osc = ctx.createOscillator();
  osc.type = "sine";
  osc.frequency.setValueAtTime(156, when);
  osc.frequency.exponentialRampToValueAtTime(46, when + 0.12);
  osc.connect(gain);
  osc.start(when);
  osc.stop(when + 0.18);
}

function pump() {
  if (!ctx || !playing) return;
  const sixteenth = 60 / 118 / 4;
  while (nextAt < ctx.currentTime + 0.25) {
    const bar = Math.floor(step / 16) % 8;
    const phrase = Math.floor(step / 128) % 2;
    const six = step % 16;
    const chord = CHORDS[bar];
    const eighth = Math.floor(six / 2);

    if (six === 0 || six === 8) kick(nextAt, six === 8 && bar % 2 === 1 ? 0.12 : 0.18);
    if (six === 4 || six === 12) noiseBurst(nextAt, 0.12, 0.07, 1800, "bandpass");
    if (bar === 7 && six >= 12) noiseBurst(nextAt, 0.08, 0.08, 1400, "bandpass");
    if (six % 2 === 0) noiseBurst(nextAt, 0.03, six % 4 === 0 ? 0.018 : 0.03, 7000, "highpass");

    if (six === 0) tone(chord[0], nextAt, sixteenth * 6, "triangle", 0.05);
    if (six === 6) tone(chord[2] - 12, nextAt, sixteenth * 4, "triangle", 0.035);
    if (six === 10) tone(chord[1] - 12, nextAt, sixteenth * 4, "triangle", 0.03);

    if (six % 2 === 0) {
      const note = MELODY[phrase][(bar % 2) * 8 + eighth];
      tone(note, nextAt, sixteenth * 1.7, "triangle", 0.045);
      if (phrase === 1 && bar >= 4) tone(note - 12, nextAt, sixteenth * 1.6, "sine", 0.02);
    }
    if (six === 0 && bar % 2 === 0) {
      tone(chord[1] + 12, nextAt, sixteenth * 10, "sine", 0.012);
      tone(chord[2] + 12, nextAt, sixteenth * 10, "sine", 0.01);
    }

    nextAt += sixteenth;
    step += 1;
  }
}

function makeNoise(seconds: number) {
  if (!ctx) return null;
  const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * seconds), ctx.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return buffer;
}

export function startMusic() {
  const AC = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
  if (!ctx) {
    ctx = new AC();
    master = ctx.createGain();
    master.gain.value = 0.22;
    master.connect(ctx.destination);
    hatBuffer = makeNoise(0.08);
    snareBuffer = makeNoise(0.2);
    nextAt = ctx.currentTime + 0.05;
    timer = window.setInterval(pump, 40);
  }
  playing = true;
  void ctx.resume();
}

export function stopMusic() {
  playing = false;
}

export function musicOn() {
  return playing;
}
