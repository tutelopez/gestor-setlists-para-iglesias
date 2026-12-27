/** A microphone or an audio interface that the browser lets the person choose. */
export interface AudioInput {
  id: string;
  name: string;
}

/** Chrome on Android gives these fixed names, in English, instead of the ones of each device. */
const ANDROID_NAMES: Record<string, string> = {
  Speakerphone: 'Micrófono del dispositivo',
  'Headset earpiece': 'Micrófono del dispositivo',
  'Wired headset': 'Auriculares con cable',
  'Bluetooth headset': 'Auriculares Bluetooth',
  'USB audio': 'Interfaz USB',
};

/** What can be chosen. Names are only known once the person allows the microphone. */
export function audioInputs(devices: Pick<MediaDeviceInfo, 'kind' | 'deviceId' | 'label'>[]): AudioInput[] {
  const inputs: AudioInput[] = [];
  for (const { kind, deviceId, label } of devices) {
    // "default" is the automatic choice, which the app offers on its own
    if (kind !== 'audioinput' || !label || !deviceId || deviceId === 'default') continue;
    if (deviceId === 'communications') continue;
    const name = ANDROID_NAMES[label] ?? label;
    // On Android the speaker and the earpiece are two entries for the same microphone
    if (label in ANDROID_NAMES && inputs.some((input) => input.name === name)) continue;
    inputs.push({ id: deviceId, name });
  }
  return inputs;
}

/** Safari gives a device another id each time, so its name counts too. */
export function findInput(inputs: AudioInput[], wanted: AudioInput | null): AudioInput | null {
  if (!wanted) return null;
  return (
    inputs.find((input) => input.id === wanted.id) ??
    inputs.find((input) => input.name === wanted.name) ??
    null
  );
}

const KEY = 'ipc_voice_input_v1';

/** Kept on each device: the one with the interface is not the one of the singer. */
export function savedInput(): AudioInput | null {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) ?? 'null') as Partial<AudioInput> | null;
    return typeof saved?.id === 'string' && typeof saved.name === 'string'
      ? { id: saved.id, name: saved.name }
      : null;
  } catch {
    return null;
  }
}

export function saveInput(input: AudioInput | null) {
  try {
    if (input) localStorage.setItem(KEY, JSON.stringify(input));
    else localStorage.removeItem(KEY);
  } catch {
    // It is asked again next time
  }
}

export type SoundLevel = 'none' | 'good' | 'loud';

/** From the loudest sample (0 to 1) of a moment to a bar from 0 to 100, on the scale of a mixer. */
export function levelPercent(peak: number): number {
  const decibels = 20 * Math.log10(Math.max(peak, 1e-4));
  return Math.round(Math.max(0, Math.min(100, ((decibels + 60) / 60) * 100)));
}

export function describeLevel(peak: number): SoundLevel {
  return peak >= 0.98 ? 'loud' : peak < 0.01 ? 'none' : 'good';
}
