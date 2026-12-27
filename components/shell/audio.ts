/** One shared audio context for the app's small sound effects. Made on first use, so it starts from a tap. */
let audio: AudioContext | null = null;

export function getAudio(): AudioContext | null {
  const Context = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!Context) return null;
  audio ??= new Context();
  if (audio.state === "suspended") void audio.resume();
  return audio;
}

/** One soft note, starting `delay` seconds from now. */
export function tone(frequency: number, duration: number, volume = 0.035, type: OscillatorType = "sine", delay = 0) {
  const context = getAudio();
  if (!context) return;
  const start = context.currentTime + delay;
  const oscillator = context.createOscillator();
  const gain = context.createGain();
  oscillator.type = type;
  oscillator.frequency.setValueAtTime(frequency, start);
  gain.gain.setValueAtTime(volume, start);
  gain.gain.exponentialRampToValueAtTime(0.001, start + duration);
  oscillator.connect(gain);
  gain.connect(context.destination);
  oscillator.start(start);
  oscillator.stop(start + duration);
}
