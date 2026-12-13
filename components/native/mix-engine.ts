// In-browser overlay. decodeAudioData reads each file. OfflineAudioContext
// renders both in full (overlay from a start offset, or one after the other).
// Tempo is playbackRate (pitch follows). Pitch is a separate detune in cents.
// Nothing is uploaded.

export const MAX_BYTES = 50 * 1024 * 1024;
export const MAX_SECONDS = 10 * 60;
/** Preview rate. A full song at 44.1 kHz would stall a phone tab for minutes. */
export const SAMPLE_RATE = 16000;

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
  if (name.endsWith(".mp3") || (AUDIO_TYPES.has(file.type) && file.type.includes("mpeg"))) return "mp3";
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
  const floor = 0.08;
  const loud = Math.max(leadGain, floor);
  const quiet = Math.max(bedGain, floor * 0.5);
  return lead === "f1" ? { f1: loud, f2: quiet } : { f1: quiet, f2: loud };
}

export async function decodeSong(file: File, context: BaseAudioContext): Promise<DecodedSong> {
  const problem = checkFile(file);
  if (problem === "size" || problem === "type") {
    throw Object.assign(new Error(problem), { problem });
  }
  let buffer: AudioBuffer;
  try {
    const bytes = await file.arrayBuffer();
    buffer = await Promise.race([
      context.decodeAudioData(bytes.slice(0)),
      new Promise<never>((_, reject) => window.setTimeout(() => reject(new Error("decode-timeout")), 45000)),
    ]);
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

/** Average-downsample so a full song renders in seconds, not minutes. */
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

// ---------- Pair check ----------
// Before any mix is rendered, overlay pairs are checked for three reasons a
// pair cannot sit together: no steady beat in either song, a wide tempo gap,
// or distant keys. The thresholds are deliberately loose — a real pair the
// visitor chose must never be refused by mistake.

export type PairCheck = { reason: "beat" | "tempo" | "key" } | null;

type BeatProfile = { bpm: number | null; steady: boolean };

const GOERTZEL_WIN = 4096;
const KEY_BASE_HZ = 130.813; // C3
const KEY_SEMITONES = 36; // C3..B5

/** Autocorrelation peak of the energy envelope, at 100 windows a second. */
function beatProfile(buffer: AudioBuffer): BeatProfile | null {
  const rate = buffer.sampleRate;
  const data = buffer.getChannelData(0);
  const win = Math.max(1, Math.round(rate / 100));
  const maxFrames = 100 * 90; // at most 90 seconds
  const frames = Math.min(Math.floor(data.length / win), maxFrames);
  if (frames < 300) return null;
  const energy = new Float64Array(frames);
  for (let f = 0; f < frames; f += 1) {
    const start = f * win;
    let sum = 0;
    for (let i = 0; i < win; i += 1) {
      const s = data[start + i];
      sum += s * s;
    }
    energy[f] = sum;
  }
  let mean = 0;
  for (let f = 0; f < frames; f += 1) mean += energy[f];
  mean /= frames;
  if (!(mean > 0)) return null;
  for (let f = 0; f < frames; f += 1) energy[f] -= mean;

  const normPeak = (lag: number): number => {
    let s0 = 0;
    let s1 = 0;
    let sum = 0;
    for (let f = 0; f + lag < frames; f += 1) {
      s0 += energy[f] * energy[f];
      s1 += energy[f + lag] * energy[f + lag];
      sum += energy[f] * energy[f + lag];
    }
    const denom = Math.sqrt(s0 * s1);
    return denom > 0 ? sum / denom : 0;
  };

  const lagMin = Math.max(2, Math.round(6000 / 180)); // 100 windows/s
  const lagMax = Math.min(frames - 2, Math.round(6000 / 60));
  if (lagMax <= lagMin) return null;
  let bestLag = 0;
  let best = 0;
  for (let lag = lagMin; lag <= lagMax; lag += 1) {
    const v = normPeak(lag);
    if (v > best) {
      best = v;
      bestLag = lag;
    }
  }
  let bpm: number | null = null;
  if (bestLag > 0) {
    bpm = 6000 / bestLag;
    while (bpm < 60) bpm *= 2;
    while (bpm >= 120) bpm /= 2;
    bpm = Math.round(bpm * 10) / 10;
  }
  // Steady means a clear periodic peak, not silence or speech-like energy.
  return { bpm: best >= 0.12 ? bpm : null, steady: best >= 0.12 };
}

/** One Goertzel power reading of one frequency over one window. */
function goertzel(data: Float32Array, start: number, len: number, freq: number, rate: number): number {
  const k = (2 * Math.PI * freq) / rate;
  const coeff = 2 * Math.cos(k);
  let s1 = 0;
  let s2 = 0;
  for (let i = 0; i < len; i += 1) {
    const s0 = data[start + i] + coeff * s1 - s2;
    s2 = s1;
    s1 = s0;
  }
  return s1 * s1 + s2 * s2 - coeff * s1 * s2;
}

/** Coarse 12-class chroma profile over C3..B5, normalized to sum 1. */
function keyProfile(buffer: AudioBuffer): Float64Array | null {
  const data = buffer.getChannelData(0);
  const rate = buffer.sampleRate;
  const usable = Math.min(data.length, Math.floor(rate * 90));
  if (usable < GOERTZEL_WIN * 2) return null;
  const profile = new Float64Array(12);
  const windows = 6;
  for (let w = 0; w < windows; w += 1) {
    const start = Math.floor(((w + 0.5) / windows) * (usable - GOERTZEL_WIN));
    for (let s = 0; s < KEY_SEMITONES; s += 1) {
      const freq = KEY_BASE_HZ * Math.pow(2, s / 12);
      profile[s % 12] += goertzel(data, start, GOERTZEL_WIN, freq, rate);
    }
  }
  let total = 0;
  for (let i = 0; i < 12; i += 1) total += profile[i];
  if (!(total > 0)) return null;
  for (let i = 0; i < 12; i += 1) profile[i] /= total;
  return profile;
}

export type TrackRead = { bpm: number | null; key: string | null };

const CAMELOT_MAJOR = [8, 3, 10, 5, 12, 7, 2, 9, 4, 11, 6, 1]; // C major = 8B
const CAMELOT_MINOR = [5, 12, 7, 2, 9, 4, 11, 6, 1, 8, 3, 10]; // A minor = 8A

/** Camelot code of a chroma profile: the tonic whose triad carries the most energy. */
function camelotKey(profile: Float64Array): string {
  let best = -1;
  let tonic = 0;
  let minor = false;
  for (let root = 0; root < 12; root += 1) {
    const energy = profile[root] + profile[(root + 4) % 12] + profile[(root + 7) % 12];
    if (energy > best) { best = energy; tonic = root; minor = false; }
  }
  for (let root = 0; root < 12; root += 1) {
    const energy = profile[root] + profile[(root + 3) % 12] + profile[(root + 7) % 12];
    if (energy > best) { best = energy; tonic = root; minor = true; }
  }
  return `${minor ? CAMELOT_MINOR[tonic] : CAMELOT_MAJOR[tonic]}${minor ? "A" : "B"}`;
}

/** Tempo and key read from one decoded song; shown beside each loaded track. */
export function analyzeTrack(buffer: AudioBuffer): TrackRead {
  const beat = beatProfile(buffer);
  let bpm: number | null = null;
  if (beat?.bpm) {
    // The tracker folds tempo into 60–120; a read unfolds into the usual 70–180 band.
    bpm = beat.bpm;
    while (bpm < 70) bpm *= 2;
    while (bpm >= 180) bpm /= 2;
    bpm = Math.round(bpm);
  }
  const profile = keyProfile(buffer);
  return { bpm, key: profile ? camelotKey(profile) : null };
}

export function analyzePair(a: DecodedSong, b: DecodedSong): PairCheck {
  const beatA = beatProfile(a.buffer);
  const beatB = beatProfile(b.buffer);
  if (beatA && beatB && !beatA.steady && !beatB.steady) {
    return { reason: "beat" };
  }
  if (beatA?.bpm && beatB?.bpm) {
    const hi = Math.max(beatA.bpm, beatB.bpm);
    const lo = Math.min(beatA.bpm, beatB.bpm);
    // A ratio the visitor cannot hear as one shared tempo (half or double
    // speed folds back inside, so a true 1.9×+ gap is left).
    if (lo > 0 && hi / lo > 1.9) return { reason: "tempo" };
  }
  const keyA = keyProfile(a.buffer);
  const keyB = keyProfile(b.buffer);
  if (keyA && keyB) {
    let best = 0;
    for (let rotate = 0; rotate < 12; rotate += 1) {
      let dot = 0;
      let na = 0;
      let nb = 0;
      for (let i = 0; i < 12; i += 1) {
        const va = keyA[i];
        const vb = keyB[(i + rotate) % 12];
        dot += va * vb;
        na += va * va;
        nb += vb * vb;
      }
      const cos = dot / (Math.sqrt(na * nb) || 1);
      if (cos > best) best = cos;
    }
    // Even the best rotation far below ~0.5 similarity: distant keys.
    if (best < 0.35) return { reason: "key" };
  }
  return null;
}

