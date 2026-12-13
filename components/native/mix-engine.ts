// In-browser mixer. decodeAudioData reads each file; OfflineAudioContext renders
// the mix in full — overlay from a start offset, or one song after the other.
// Track B takes the tempo change (playbackRate) and the pitch nudge (detune);
// balance sets which song sits in front. Nothing is uploaded.

export const MAX_BYTES = 50 * 1024 * 1024;
export const MAX_SECONDS = 10 * 60;
/** Preview rate. A full song at 44.1 kHz would stall a phone tab for minutes. */
export const SAMPLE_RATE = 16000;
/** Full-quality rate for the download render. */
export const FULL_RATE = 44100;

export type MixMode = "overlay" | "sequence";

export type MixSettings = {
  mode: MixMode;
  /** 0-100. Which song is louder: 0 = Track B, 100 = Track A. */
  balance: number;
  /** Track B's tempo as a percent of its original speed: 100 is 1.0x. */
  tempo: number;
  /** Extra detune in cents on Track B, independent of tempo. Not a key match. */
  pitch: number;
  /** Seconds skipped at the start of each file. */
  offset1: number;
  offset2: number;
};

export type DecodedSong = {
  buffer: AudioBuffer;
  name: string;
  seconds: number;
  /** Detected tempo readout, null when no steady beat was found. */
  bpm: number | null;
  /** Detected key readout, null when the profile was too quiet. */
  key: string | null;
};

export type MixResult = {
  buffer: AudioBuffer;
  peaks: number[];
  duration: number;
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
  if (AUDIO_TYPES.has(file.type) && file.type.includes("wav")) return "wav";
  return "other";
}

export function checkFile(file: File): FileProblem | null {
  if (file.size > MAX_BYTES) return "size";
  if (fileKind(file) === "other") return "type";
  return null;
}

function balanceGains(balance: number): { f1: number; f2: number } {
  const clamped = Math.min(100, Math.max(0, balance));
  // 0 = Track B in front, 100 = Track A. A whisper of the quiet side stays in
  // (0.04) so an extreme setting still reads as one mashup, not a solo.
  const f1 = Math.max(clamped / 100, 0.04);
  const f2 = Math.max((100 - clamped) / 100, 0.04);
  return { f1, f2 };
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
  const beat = beatProfile(buffer);
  const profile = keyProfile(buffer);
  return {
    buffer,
    name: file.name,
    seconds: buffer.duration,
    bpm: beat && beat.steady ? beat.bpm : null,
    key: profile ? keyName(profile) : null,
  };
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

/** Average-downsample so a full song previews in seconds, not minutes. */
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
  second: DecodedSong | null,
  settings: MixSettings,
  onProgress?: (ratio: number) => void,
  full = false,
): Promise<MixResult> {
  const rate = full ? FULL_RATE : SAMPLE_RATE;
  const a = full ? first.buffer : shrink(first.buffer, rate);
  const b = second ? (full ? second.buffer : shrink(second.buffer, rate)) : null;
  const tempoRate = Math.min(2, Math.max(0.5, (settings.tempo || 100) / 100));
  const cents = Math.min(1200, Math.max(-1200, settings.pitch || 0));
  const off1 = Math.max(0, settings.offset1 || 0);
  const off2 = Math.max(0, settings.offset2 || 0);
  const playA = Math.max(0, a.duration - off1);
  const playB = b ? Math.max(0, b.duration - off2) / tempoRate : 0;
  const seconds = settings.mode === "sequence" ? playA + playB : Math.max(playA, playB);
  const length = Math.max(1, Math.min(Math.ceil(seconds * rate), Math.ceil(rate * MAX_SECONDS * 2)));
  const context = new OfflineAudioContext(2, length, rate);
  const gains = balanceGains(settings.balance);

  const place = (song: AudioBuffer, gainValue: number, when: number, offset: number, speed: number, detune: number) => {
    const source = context.createBufferSource();
    source.buffer = song;
    source.playbackRate.value = speed;
    if (detune !== 0) {
      if (typeof source.detune?.value === "number") {
        try {
          source.detune.value = detune;
        } catch {
          source.playbackRate.value = speed * Math.pow(2, detune / 1200);
        }
      } else {
        // No detune support: fold the shift into the rate so the nudge is heard.
        source.playbackRate.value = speed * Math.pow(2, detune / 1200);
      }
    }
    const gain = context.createGain();
    gain.gain.value = gainValue;
    source.connect(gain);
    gain.connect(context.destination);
    source.start(when, Math.min(song.duration, offset));
  };

  if (settings.mode === "sequence") {
    place(a, 0.9, 0, off1, 1, 0);
    if (b) place(b, 0.9, playA, off2, tempoRate, cents);
  } else {
    place(a, gains.f1, 0, off1, 1, 0);
    if (b) place(b, gains.f2, 0, off2, tempoRate, cents);
  }

  onProgress?.(0.15);
  const rendered = await context.startRendering();
  onProgress?.(0.92);
  return { buffer: rendered, peaks: peaksOf(rendered, 48), duration: rendered.duration };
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

function toInt16(samples: Float32Array): Int16Array {
  const out = new Int16Array(samples.length);
  for (let i = 0; i < samples.length; i += 1) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    out[i] = s < 0 ? s * 0x8000 : s * 0x7fff;
  }
  return out;
}

/** MP3 export of a rendered buffer (192 kbps), encoded on the visitor's device. */
export async function bufferToMp3(buffer: AudioBuffer): Promise<Blob> {
  const mod = (await import("@breezystack/lamejs")) as unknown as {
    Mp3Encoder?: new (channels: number, sampleRate: number, kbps: number) => LameEncoder;
    default?: { Mp3Encoder: new (channels: number, sampleRate: number, kbps: number) => LameEncoder };
  };
  const Encoder = mod.Mp3Encoder ?? mod.default?.Mp3Encoder;
  if (!Encoder) throw new Error("mp3-encoder-missing");
  const channels = Math.min(2, buffer.numberOfChannels);
  const encoder = new Encoder(channels, buffer.sampleRate, 192);
  const left = toInt16(buffer.getChannelData(0));
  const right = channels > 1 ? toInt16(buffer.getChannelData(1)) : null;
  const parts: BlobPart[] = [];
  const block = 1152;
  for (let i = 0; i < left.length; i += block) {
    const l = left.subarray(i, Math.min(left.length, i + block));
    const r = right ? right.subarray(i, Math.min(right.length, i + block)) : undefined;
    const encoded = r ? encoder.encodeBuffer(l, r) : encoder.encodeBuffer(l);
    if (encoded.length > 0) parts.push(new Uint8Array(encoded));
  }
  const tail = encoder.flush();
  if (tail.length > 0) parts.push(new Uint8Array(tail));
  return new Blob(parts, { type: "audio/mpeg" });
}

type LameEncoder = {
  encodeBuffer(left: Int16Array, right?: Int16Array): Uint8Array;
  flush(): Uint8Array;
};

export function formatClock(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 0) return "0:00";
  const whole = Math.round(seconds);
  const m = Math.floor(whole / 60);
  const s = whole % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export function creditLine(firstName: string, secondName: string): string {
  const files = [firstName, secondName].filter(Boolean).join(" and ");
  return `Preview mix made with Song Mashup Maker. Files: ${files}.`;
}

// ---------- Pair check ----------
// Before the mix renders, overlay pairs are checked for three reasons a pair
// may not sit together: no steady beat in either song, a wide tempo gap, or
// distant keys. The thresholds are deliberately loose — a real pair the
// visitor chose must never be refused by mistake. A reason shows as a notice
// in plain words; both songs still play together.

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

const NOTE_NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
const MAJOR_TEMPLATE = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const MINOR_TEMPLATE = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

/** Best-fitting key name for a chroma profile ("G major", "A minor", ...). */
function keyName(profile: Float64Array): string {
  let bestMajor = 0;
  let majorScore = -1;
  let bestMinor = 0;
  let minorScore = -1;
  for (let rotate = 0; rotate < 12; rotate += 1) {
    let dotM = 0;
    let dotN = 0;
    for (let i = 0; i < 12; i += 1) {
      dotM += profile[i] * MAJOR_TEMPLATE[(i + rotate) % 12];
      dotN += profile[i] * MINOR_TEMPLATE[(i + rotate) % 12];
    }
    if (dotM > majorScore) {
      majorScore = dotM;
      bestMajor = rotate;
    }
    if (dotN > minorScore) {
      minorScore = dotN;
      bestMinor = rotate;
    }
  }
  return majorScore >= minorScore ? `${NOTE_NAMES[bestMajor]} major` : `${NOTE_NAMES[bestMinor]} minor`;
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
    // speed folds back inside, so a true 1.9x+ gap is left).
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
