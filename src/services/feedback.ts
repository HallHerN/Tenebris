/** Sons e vibração. O navegador só libera os dois depois de um toque na tela. */
export type Sound = "noite" | "dia" | "diabo" | "vila";
const NAMES: Sound[] = ["noite", "dia", "diabo", "vila"];
const KEY = "tenebris:som";

let context: AudioContext | null = null;
const buffers: Partial<Record<Sound, Promise<AudioBuffer>>> = {};

const load = (audio: AudioContext, name: Sound) => (buffers[name] ??= fetch(`/sons/${name}.mp3`)
  .then((response) => response.arrayBuffer())
  .then((data) => audio.decodeAudioData(data)));

function unlock() {
  if (typeof AudioContext === "undefined") return;
  context ??= new AudioContext();
  if (context.state !== "running") void context.resume().catch(() => {});
  for (const name of NAMES) load(context, name).catch(() => { delete buffers[name]; });
}
if (typeof document !== "undefined") document.addEventListener("pointerdown", unlock, { capture: true });

export function soundEnabled(): boolean {
  try { return localStorage.getItem(KEY) !== "off"; } catch { return true; }
}
export function setSoundEnabled(enabled: boolean): void {
  try { localStorage.setItem(KEY, enabled ? "on" : "off"); } catch { /* sem armazenamento, vale o padrão */ }
}

export function playSound(name: Sound): void {
  const audio = context;
  if (!audio || audio.state !== "running" || !soundEnabled()) return;
  load(audio, name).then((buffer) => {
    const source = audio.createBufferSource();
    source.buffer = buffer;
    source.connect(audio.destination);
    source.start();
  }).catch(() => { delete buffers[name]; });
}

/** Android vibra; o iPhone não permite vibração em sites. */
export function buzz(pattern: number[]): void {
  try { navigator.vibrate?.(pattern); } catch { /* aparelho sem vibração */ }
}
