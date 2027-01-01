let context: AudioContext | null = null;

/** Sound can only start from a tap, and a phone pauses it when the app goes to the background. */
export async function soundReady(): Promise<AudioContext> {
  context ??= new AudioContext();
  if (context.state !== 'running') {
    await Promise.race([context.resume(), new Promise((done) => setTimeout(done, 500))]);
  }
  return context;
}

function play(
  ctx: AudioContext,
  { hz, at, seconds, volume, type }: { hz: number; at: number; seconds: number; volume: number; type: OscillatorType }
): OscillatorNode {
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = type;
  osc.frequency.value = hz;
  const attack = Math.min(0.03, seconds / 10);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + attack);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
  osc.connect(gain).connect(ctx.destination);
  osc.start(at);
  osc.stop(at + seconds);
  return osc;
}

/** A beat of the metronome. `inSeconds` from now, so that a whole bar can be left ready. */
export function playClick(
  ctx: AudioContext,
  { inSeconds = 0, accent = false, volume = 0.08 } = {}
): OscillatorNode {
  const at = ctx.currentTime + Math.max(0, inSeconds);
  return play(ctx, { hz: accent ? 1500 : 940, at, seconds: 0.06, volume, type: 'sine' });
}

const LOWEST = 57; // A3: from here up to G#4 a phone sounds clear and everyone can sing it
const NATURALS: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

/** The MIDI note that gives a key: its first note. */
export function toneOfKey(key: string): number | null {
  const match = key.match(/^([A-G])([#b]?)/);
  if (!match) return null;
  const pitch = NATURALS[match[1]] + (match[2] === '#' ? 1 : match[2] === 'b' ? -1 : 0);
  return LOWEST + ((((pitch - LOWEST) % 12) + 12) % 12);
}

export const midiToHz = (note: number) => 440 * 2 ** ((note - 69) / 12);

let tone: OscillatorNode | null = null;

export async function giveTone(key: string): Promise<void> {
  const note = toneOfKey(key);
  if (note === null) return;
  const ctx = await soundReady();
  tone?.stop();
  tone = play(ctx, {
    hz: midiToHz(note),
    at: ctx.currentTime + 0.02,
    seconds: 3,
    volume: 0.35,
    type: 'triangle',
  });
}
