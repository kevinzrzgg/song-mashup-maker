// In-browser overlay. decodeAudioData reads each file. OfflineAudioContext
// renders both in full (overlay from a start offset, or one after the other).
// Tempo is playbackRate (pitch follows). Pitch is a separate detune in cents.
// Nothing is uploaded.

export const MAX_BYTES = 50 * 1024 * 1024;
export const MAX_SECONDS = 10 * 60;
export const SAMPLE_RATE = 44100;

export type MixMode = "overlay" | "sequence";
export type LeadId = "f1" | "f2";

export type MixSettings = {
  mode: MixMode;
  lead: LeadId;
  /** 0-100. The lead sits at this share of the pair's level. */
  level: number;
  /** Playback rate. 1 is the file's own speed. Pitch moves with it. */
  speed: number;
  /** Extra detune in cents, independent of speed. Not a key match. */
  pitch: number;
  /** Seconds skipped at the start of each file. */
  offset1: number;
  offset2: number;
};

export type DecodedSong = {
  buffer: AudioBuffer;
  name: string;
  seconds: number;
};

export type MixResult = {
  buffer: AudioBuffer;
  peaks: number[];
  duration: number;
  leadGain: number;
  bedGain: number;
};

export type FileProblem = "type" | "size" | "length" | "corrupt";

const AUDIO_TYPES = new Set([
  "audio/mpeg",
  "audio/mp3",
  "audio/wav",
  "audio/wave",
  "audio/x-wav",
  "audio/vnd.wave",
]);

export function fileKind(file: File): "mp3" | "wav" | "other" {
  const name = file.name.toLowerCase();
  if (name.endsWith(".mp3") || AUDIO_TYPES.has(file.type) && file.type.includes("mpeg")) return "mp3";
  if (name.endsWith(".wav") || name.endsWith(".wave")) return "wav";
  if (file.type === "audio/wav" || file.type === "audio/wave" || file.type === "audio/x-wav") return "wav";
  if (file.type === "audio/mpeg" || file.type === "audio/mp3") return "mp3";
  return "other";
}

export function checkFile(file: File): FileProblem | null {
  if (file.size > MAX_BYTES) return "size";
  if (fileKind(file) === "other") return "type";
  return null;
}

function gainsFor(level: number, lead: LeadId): { f1: number; f2: number } {
  const clamped = Math.min(100, Math.max(0, level));
  const leadGain = clamped / 100;
  const bedGain = (100 - clamped) / 100;
  // Keep a quiet bed audible when the visitor parks the slider at an end.
  const floor = 0.08;
  const loud = Math.max(leadGain, floor);
  const quiet = Math.max(bedGain, floor * 0.5);
  return lead === "f1" ? { f1: loud, f2: quiet } : { f1: quiet, f2: loud };
}

export async function decodeSong(file: File, context: AudioContext | OfflineAudioContext): Promise<DecodedSong> {
  const problem = checkFile(file);
  if (problem === "size" || problem === "type") {
    throw Object.assign(new Error(problem), { problem });
  }
  let buffer: AudioBuffer;
  try {
    const bytes = await file.arrayBuffer();
    buffer = await context.decodeAudioData(bytes.slice(0));
  } catch {
    throw Object.assign(new Error("corrupt"), { problem: "corrupt" as FileProblem });
  }
  if (!buffer || buffer.length === 0 || !Number.isFinite(buffer.duration)) {
    throw Object.assign(new Error("corrupt"), { problem: "corrupt" as FileProblem });
  }
  if (buffer.duration > MAX_SECONDS + 0.05) {
    throw Object.assign(new Error("length"), { problem: "length" as FileProblem });
  }
  return { buffer, name: file.name, seconds: buffer.duration };
}

function mono(buffer: AudioBuffer): Float32Array {
  const length = buffer.length;
  const out = new Float32Array(length);
  const channels = buffer.numberOfChannels;
  for (let c = 0; c < channels; c += 1) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < length; i += 1) out[i] += data[i] / channels;
  }
  return out;
}

/** Downsample a decoded buffer so a long song renders in a few seconds. */
function shrink(buffer: AudioBuffer, rate: number): AudioBuffer {
  if (buffer.sampleRate <= rate) return buffer;
  const ratio = buffer.sampleRate / rate;
  const length = Math.max(1, Math.floor(buffer.length / ratio));
  const out = new AudioBuffer({ length, numberOfChannels: 1, sampleRate: rate });
  const src = mono(buffer);
  const dst = out.getChannelData(0);
  for (let i = 0; i < length; i += 1) {
    const start = Math.floor(i * ratio);
    const end = Math.min(src.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j += 1) sum += src[j];
    dst[i] = sum / Math.max(1, end - start);
  }
  return out;
}

export async function renderMix(
  first: DecodedSong,
  second: DecodedSong,
  settings: MixSettings,
  onProgress?: (ratio: number) => void,
): Promise<MixResult> {
  const speed = Math.min(2, Math.max(0.5, settings.speed || 1));
  const pitch = Math.min(1200, Math.max(-1200, settings.pitch || 0));
  // playbackRate already shortens the buffer. Detune shifts pitch further
  // without changing the scheduled length, matching a live AudioContext.
  const rate = SAMPLE_RATE;
  const a = shrink(first.buffer, rate);
  const b = shrink(second.buffer, rate);
  const off1 = Math.max(0, settings.offset1) * rate;
  const off2 = Math.max(0, settings.offset2) * rate;
  const playA = Math.max(0, a.length - off1) / speed;
  const playB = Math.max(0, b.length - off2) / speed;
  const length = settings.mode === "sequence"
    ? Math.ceil(playA + playB)
    : Math.ceil(Math.max(playA, playB));
  const safeLength = Math.max(1, Math.min(length, rate * MAX_SECONDS * 2));
  const context = new OfflineAudioContext(2, safeLength, rate);
  const gains = gainsFor(settings.level, settings.lead);

  const place = (song: AudioBuffer, gainValue: number, when: number, offsetFrames: number) => {
    const source = context.createBufferSource();
    source.buffer = song;
    source.playbackRate.value = speed;
    source.detune.value = pitch;
    const gain = context.createGain();
    gain.gain.value = gainValue;
    source.connect(gain);
    gain.connect(context.destination);
    const offset = Math.min(song.duration, offsetFrames / song.sampleRate);
    source.start(when, offset);
  };

  if (settings.mode === "sequence") {
    place(a, 0.9, 0, off1);
    place(b, 0.9, playA / rate, off2);
  } else {
    place(a, gains.f1, 0, off1);
    place(b, gains.f2, 0, off2);
  }

  onProgress?.(0.15);
  const rendered = await context.startRendering();
  onProgress?.(0.92);
  return {
    buffer: rendered,
    peaks: peaksOf(rendered, 48),
    duration: rendered.duration,
    leadGain: settings.lead === "f1" ? gains.f1 : gains.f2,
    bedGain: settings.lead === "f1" ? gains.f2 : gains.f1,
  };
}

export function peaksOf(buffer: AudioBuffer, bars: number): number[] {
  const data = buffer.getChannelData(0);
  const size = Math.max(1, Math.floor(data.length / bars));
  const peaks: number[] = [];
  for (let i = 0; i < bars; i += 1) {
    let peak = 0;
    const start = i * size;
    const end = Math.min(data.length, start + size);
    for (let j = start; j < end; j += 8) peak = Math.max(peak, Math.abs(data[j]));
    peaks.push(peak);
  }
  const max = Math.max(0.001, ...peaks);
  return peaks.map((peak) => Math.round((peak / max) * 100) / 100);
}

export function bufferToWav(buffer: AudioBuffer): Blob {
  const channels = Math.min(2, buffer.numberOfChannels);
  const length = buffer.length;
  const bytes = 44 + length * channels * 2;
  const view = new DataView(new ArrayBuffer(bytes));
  const write = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i += 1) view.setUint8(offset + i, text.charCodeAt(i));
  };
  write(0, "RIFF");
  view.setUint32(4, bytes - 8, true);
  write(8, "WAVE");
  write(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * channels * 2, true);
  view.setUint16(32, channels * 2, true);
  view.setUint16(34, 16, true);
  write(36, "data");
  view.setUint32(40, length * channels * 2, true);
  let offset = 44;
  const left = buffer.getChannelData(0);
  const right = channels > 1 ? buffer.getChannelData(1) : left;
  for (let i = 0; i < length; i += 1) {
    const l = Math.max(-1, Math.min(1, left[i]));
    view.setInt16(offset, l < 0 ? l * 0x8000 : l * 0x7fff, true);
    offset += 2;
    if (channels > 1) {
      const r = Math.max(-1, Math.min(1, right[i]));
      view.setInt16(offset, r < 0 ? r * 0x8000 : r * 0x7fff, true);
      offset += 2;
    }
  }
  return new Blob([view], { type: "audio/wav" });
}

export function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const whole = Math.round(seconds);
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function creditLine(firstName: string, secondName: string): string {
  return `Preview mix made with Song Mashup Maker. Files: ${firstName} and ${secondName}.`;
}
