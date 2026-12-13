"use client";

import { memo, useCallback, useEffect, useId, useRef, useState } from "react";
import { formatMessage, type UiStrings } from "../../lib/ui-strings";
import { OfferCard } from "../Paywall";
import {
  bufferToWav,
  checkFile,
  creditLine,
  decodeSong,
  fileKind,
  formatClock,
  renderMix,
  analyzeTrack,
  type TrackRead,
  type DecodedSong,
  type FileProblem,
  type LeadId,
  type MixMode,
  type MixResult,
  analyzePair,
  type PairCheck,
} from "./mix-engine";

type Phase = "idle" | "working" | "ready" | "error" | "stopped";

type SongSlot = {
  file: File;
  song: DecodedSong | null;
};

const DEFAULTS = { mode: "overlay" as MixMode, lead: "f1" as LeadId, level: 50, balance: 50, speed: 1, pitch: 0, offset1: 0, offset2: 0 };
const PITCH_MIN = -600;
const PITCH_MAX = 600;
import { track, trackPaidUse } from "@/lib/track";
const MACLEOD = (titles: string) =>
  `“${titles}” by Kevin MacLeod (incompetech.com), licensed under CC BY 3.0, via Wikimedia Commons`;
const MACLEOD4 = (titles: string) =>
  `“${titles}” by Kevin MacLeod (incompetech.com), licensed under CC BY 4.0`;
const EXAMPLE_PAIRS = [
  {
    id: "somewhere-basic",
    title: "Somewhere Sunny + Basic Implosion",
    credit: MACLEOD("Somewhere Sunny” and “Basic Implosion"),
    a: { url: "/examples/somewhere-sunny.mp3", file: "somewhere-sunny.mp3" },
    b: { url: "/examples/basic-implosion.mp3", file: "basic-implosion.mp3" },
  },
  {
    id: "sneaky-whiskey",
    title: "Sneaky Snitch + Whiskey on the Mississippi",
    credit: MACLEOD("Sneaky Snitch” and “Whiskey on the Mississippi"),
    a: { url: "/examples/sneaky-snitch.mp3", file: "sneaky-snitch.mp3" },
    b: { url: "/examples/whiskey-mississippi.mp3", file: "whiskey-mississippi.mp3" },
  },
  {
    id: "bit-echoes",
    title: "Bit Shift + Echoes of Time",
    credit: MACLEOD("Bit Shift” and “Echoes of Time"),
    a: { url: "/examples/bit-shift.mp3", file: "bit-shift.mp3" },
    b: { url: "/examples/echoes-of-time.mp3", file: "echoes-of-time.mp3" },
  },
  {
    id: "fluffing-monkeys",
    title: "Fluffing a Duck + Monkeys Spinning Monkeys",
    credit: MACLEOD4("“Fluffing a Duck” and “Monkeys Spinning Monkeys”"),
    licence: "https://creativecommons.org/licenses/by/4.0/",
    licenceName: "CC BY 4.0",
    a: { url: "/examples/fluffing-a-duck.mp3", file: "fluffing-a-duck.mp3" },
    b: { url: "/examples/monkeys-spinning-monkeys.mp3", file: "monkeys-spinning-monkeys.mp3" },
  },
  {
    id: "carefree-forecast",
    title: "Carefree + Local Forecast",
    credit: MACLEOD4("“Carefree” and “Local Forecast”"),
    licence: "https://creativecommons.org/licenses/by/4.0/",
    licenceName: "CC BY 4.0",
    a: { url: "/examples/carefree.mp3", file: "carefree.mp3" },
    b: { url: "/examples/local-forecast.mp3", file: "local-forecast.mp3" },
  },
];

export function PreviewMix({ t, paid }: { t: UiStrings; paid: boolean }) {
  const reactId = useId();
  // A signed-in Maker or Studio visitor is paid here too: the home page is
  // static, so the plan is read from the account.
  const [tier, setTier] = useState<"free" | "paid">("free");
  useEffect(() => {
    const ctrl = new AbortController();
    fetch("/api/auth/me", { signal: ctrl.signal, cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { tier?: string } | null) => setTier(d?.tier && d.tier !== "free" ? "paid" : "free"))
      .catch(() => undefined);
    return () => ctrl.abort();
  }, []);
  const isPaid = paid || tier === "paid";
  const [slot1, setSlot1] = useState<SongSlot | null>(null);
  const [slot2, setSlot2] = useState<SongSlot | null>(null);
  const [drag, setDrag] = useState<1 | 2 | null>(null);
  const [more, setMore] = useState(false);
  const [morePairs, setMorePairs] = useState(false);
  const autoMixRef = useRef(false);
  // Subscribed once: re-binding on every render only re-did the same work.
  useEffect(() => {
    const leave = () => jobNext("leave");
    window.addEventListener("pagehide", leave);
    return () => window.removeEventListener("pagehide", leave);
  }, []);
  const modeRef = useRef<HTMLSelectElement>(null);
  const knobRef = useRef<HTMLDivElement>(null);
  const [mode, setMode] = useState<MixMode>(DEFAULTS.mode);
  const [lead, setLead] = useState<LeadId>(DEFAULTS.lead);
  const [level, setLevel] = useState(DEFAULTS.level);
  const [speed, setSpeed] = useState(DEFAULTS.speed);
  const [pitch, setPitch] = useState(DEFAULTS.pitch);
  const [balance, setBalance] = useState(DEFAULTS.balance);
  const [readA, setReadA] = useState<TrackRead | null>(null);
  const [readB, setReadB] = useState<TrackRead | null>(null);
  const [offset1, setOffset1] = useState(0);
  const [offset2, setOffset2] = useState(0);
  const [phase, setPhase] = useState<Phase>("idle");
  const [stage, setStage] = useState(t.stageDecode);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [stopReason, setStopReason] = useState("");
  const [result, setResult] = useState<MixResult | null>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [liveSpeed, setLiveSpeed] = useState(DEFAULTS.speed);
  const [livePitch, setLivePitch] = useState(DEFAULTS.pitch);
  const [credit, setCredit] = useState("");
  const [badField, setBadField] = useState<{ id: string; message: string } | null>(null);
  const [names, setNames] = useState({ first: "", second: "" });

  const file1 = useRef<HTMLInputElement>(null);
  const file2 = useRef<HTMLInputElement>(null);
  const slot1Ref = useRef<SongSlot | null>(null);
  const slot2Ref = useRef<SongSlot | null>(null);
  slot1Ref.current = slot1;
  slot2Ref.current = slot2;
  const audioRef = useRef<HTMLAudioElement>(null);
  const urlRef = useRef<string | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const bufferRef = useRef<AudioBuffer | null>(null);
  const sourceRef = useRef<AudioBufferSourceNode | null>(null);
  const autoPlayRef = useRef(false);
  const detuneRef = useRef<AudioBufferSourceNode | null>(null);
  const jobRef = useRef(0);
  // Files loadExample() put in the inputs itself: decoded there once, the change watcher must not decode them again.
  const ownFiles = useRef(new Set<string>());
  const jobMeta = useRef<{ started: number; ms: number; reported: boolean; outcome: string; reason: string; dur: number } | null>(null);
  const jobNext = (next: "play" | "download" | "adjust" | "retry" | "another" | "leave") => {
    const j = jobMeta.current;
    if (!j || j.reported) return;
    j.reported = true;
    track("tool_job", { next, outcome: j.outcome, reason: j.reason, ms: j.ms, lane: "device", dur_s: j.dur, fmt: "mp3", kbps: 160, speed_pct: Math.round(speed * 100), pitch_cents: pitch, level_pct: level });
  };
  const seekRef = useRef<HTMLInputElement>(null);

  useEffect(() => () => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    void ctxRef.current?.close();
  }, []);

  function context(): AudioContext {
    if (!ctxRef.current) ctxRef.current = new AudioContext();
    return ctxRef.current;
  }

  function problemText(problem: FileProblem): string {
    if (problem === "size") return t.errSize;
    if (problem === "length") return t.errLength;
    if (problem === "corrupt") return t.errCorrupt;
    return t.errType;
  }

  function applyFile(which: 1 | 2, file: File | undefined) {
    void takeFile(which, file);
  }

  function assignPickedFile(input: HTMLInputElement | null, file: File) {
    if (!input) return;
    const bag = new DataTransfer();
    bag.items.add(file);
    input.files = bag.files;
    input.dispatchEvent(new Event("change", { bubbles: true }));
  }

  async function loadExample(which = 0) {
    const pair = EXAMPLE_PAIRS[which] ?? EXAMPLE_PAIRS[0];
    setError("");
    setBadField(null);
    setPhase("working");
    setStage(t.stageDecode);
    setProgress(12);
    try {
      const [first, second] = await Promise.all([
        fetch(pair.a.url).then((response) => {
          if (!response.ok) throw new Error("example");
          return response.blob();
        }),
        fetch(pair.b.url).then((response) => {
          if (!response.ok) throw new Error("example");
          return response.blob();
        }),
      ]);
      const fileA = new File([first], pair.a.file, { type: "audio/mpeg" });
      const fileB = new File([second], pair.b.file, { type: "audio/mpeg" });
      ownFiles.current.add(fileA.name + ':' + fileA.size);
      ownFiles.current.add(fileB.name + ':' + fileB.size);
      assignPickedFile(file1.current, fileA);
      assignPickedFile(file2.current, fileB);
      const [songA, songB] = await Promise.all([decodeSong(fileA, context()), decodeSong(fileB, context())]);
      setSlot1({ file: fileA, song: songA });
      setSlot2({ file: fileB, song: songB });
      slot1Ref.current = { file: fileA, song: songA };
      slot2Ref.current = { file: fileB, song: songB };
      setCredit(pair.credit);
      setPhase("idle");
      setProgress(100);
      setPhase((current) => (current === "error" ? current : "idle"));
      void mix();
    } catch {
      setPhase("error");
      track("task_error", { reason: "mix_failed" });
      const jm = jobMeta.current as { started: number; ms: number; outcome: string; reason: string } | null;
      if (jm) { jm.ms = Date.now() - jm.started; jm.outcome = "error"; jm.reason = "mix_failed"; }
      setError(t.errGeneric);
    }
  }

  useEffect(() => {
    const watch = (input: HTMLInputElement | null, which: 1 | 2) => {
      if (!input) return () => undefined;
      let last = input.files?.[0] ?? null;
      const same = (a: File | null, b: File | null) =>
        a === b || (a !== null && b !== null && a.name === b.name && a.size === b.size && a.lastModified === b.lastModified);
      const read = () => {
        const files = Array.from(input.files ?? []);
        const file = files[0] ?? null;
        if (same(file, last)) return;
        last = file;
        if (files.length && files.every((f) => ownFiles.current.delete(f.name + ':' + f.size))) return;
        if (files.length >= 2 && which === 1) {
          applyFile(1, files[0]);
          applyFile(2, files[1]);
          return;
        }
        applyFile(which, file ?? undefined);
      };
      input.addEventListener("change", read);
      const timer = window.setInterval(read, 200);
      return () => {
        input.removeEventListener("change", read);
        window.clearInterval(timer);
      };
    };
    const stop1 = watch(file1.current, 1);
    const stop2 = watch(file2.current, 2);
    return () => {
      stop1();
      stop2();
    };
  }, []);

  async function takeFile(which: 1 | 2, file: File | undefined) {
    if (!file) return;
    const early = checkFile(file);
    if (early) {
      const rejected = { file, song: null };
      if (which === 1) setSlot1(rejected);
      else setSlot2(rejected);
      setPhase("error");
      track("task_error", { reason: "mix_failed" });
      if (jobMeta.current) { jobMeta.current.ms = Date.now() - jobMeta.current.started; jobMeta.current.outcome = "error"; jobMeta.current.reason = "mix_failed"; }
      setError(problemText(early));
      setResult(null);
      return;
    }
    try {
      const song = await decodeSong(file, context());
      const read = analyzeTrack(song.buffer);
      if (which === 1) setReadA(read); else setReadB(read);
      setMissing(0);
      const slot = { file, song };
      if (which === 1) {
        setSlot1(slot);
        slot1Ref.current = slot;
      } else {
        setSlot2(slot);
        slot2Ref.current = slot;
      }
      setPhase((current) => (current === "ready" || current === "working" ? current : "idle"));
      setError("");
      const other = which === 1 ? slot2Ref.current : slot1Ref.current;
      if (other?.song) void mix();
    } catch (err) {
      const problem = (err as { problem?: FileProblem }).problem ?? "corrupt";
      const other = which === 1 ? slot2Ref.current : slot1Ref.current;
      setMissing(which);
      const typeFirst = checkFile(file) === "type" || (other ? checkFile(other.file) === "type" : false);
      setPhase("error");
      track("task_error", { reason: "mix_failed" });
      if (jobMeta.current) { jobMeta.current.ms = Date.now() - jobMeta.current.started; jobMeta.current.outcome = "error"; jobMeta.current.reason = "mix_failed"; }
      setError(problemText(typeFirst ? "type" : problem));
      setResult(null);
    }
  }

  function onDrop(which: 1 | 2, event: React.DragEvent) {
    event.preventDefault();
    setDrag(null);
    const file = event.dataTransfer.files?.[0];
    void takeFile(which, file);
  }

  const ready = Boolean(slot1 && slot2);
  const primaryLabel = phase === "working" ? t.workingLabel : ready ? t.hearMix : t.addBoth;

  const [missing, setMissing] = useState<0 | 1 | 2 | 3>(0);

  function pointAtEmpty() {
    if (!slot1) file1.current?.click();
    else if (!slot2) file2.current?.click();
  }

  async function mix() {
    const fileA = file1.current?.files?.[0] ?? slot1Ref.current?.file;
    const fileB = file2.current?.files?.[0] ?? slot2Ref.current?.file;
    setMissing(0);
    setError("");
    // A hand-typed setting that does not read as a number is reported first,
    // before anything else happens, so the press never looks ignored.
    if (!checkNumberFields()) return;
    if (!fileA || !fileB) {
      const held = fileA ?? fileB;
      if (!held) {
        setMissing(3);
        setError(t.errMissing);
        setPhase("error");
        file1.current?.click();
        return;
      }
      if (held) {
        const reason = checkFile(held);
        if (reason) {
          setError(reason === "size" ? t.errSize : t.errType);
          setPhase("error");
      track("task_error", { reason: "mix_failed" });
      if (jobMeta.current) { jobMeta.current.ms = Date.now() - jobMeta.current.started; jobMeta.current.outcome = "error"; jobMeta.current.reason = "mix_failed"; }
          return;
        }
      }
      pointAtEmpty();
      return;
    }
    const bad = checkFile(fileA) || checkFile(fileB);
    if (bad) {
      setMissing(((checkFile(fileA) ? 1 : 0) | (checkFile(fileB) ? 2 : 0)) as 0 | 1 | 2 | 3);
      setError(bad === "size" ? t.errSize : t.errType);
      setPhase("error");
      track("task_error", { reason: "mix_failed" });
      if (jobMeta.current) { jobMeta.current.ms = Date.now() - jobMeta.current.started; jobMeta.current.outcome = "error"; jobMeta.current.reason = "mix_failed"; }
      return;
    }
    let songA = slot1Ref.current?.file === fileA ? slot1Ref.current.song : null;
    let songB = slot2Ref.current?.file === fileB ? slot2Ref.current.song : null;
    const job = jobRef.current + 1;
    jobRef.current = job;
    const started = Date.now();
    const modeNow = (modeRef.current?.value as MixMode) || mode;
    const leadNow = lead;
    const levelNow = level;
    const speedRaw = Number(speed);
    // The field stores a playback rate. A hand-typed percent over 3 is still a percent.
    const speedNow = speedRaw > 3 ? speedRaw / 100 : speedRaw > 0 ? speedRaw : 1;
    const pitchNow = pitch;
    const offset1Now = offset1;
    const offset2Now = offset2;
    setMode(modeNow);
    setLead(leadNow);
    setLevel(levelNow);
    setSpeed(speedNow);
    setPitch(pitchNow);
    setOffset1(offset1Now);
    setOffset2(offset2Now);
    setPhase("working");
    setStage(t.stageDecode);
      track("task_start", { source: "upload" });
      jobMeta.current = { started: Date.now(), ms: 0, reported: false, outcome: "error", reason: "unknown", dur: 0 };
    jobMeta.current = { started: Date.now(), ms: 0, reported: false } as never;

    setProgress(8);
    setError("");
    setPlaying(false);
    setResult(null);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute("src");
    }
    try {
      if (!songA) songA = await decodeSong(fileA, context());
      if (!songB) songB = await decodeSong(fileB, context());
      setSlot1({ file: fileA, song: songA });
      setSlot2({ file: fileB, song: songB });
      setProgress(28);
      let caution = "";
      if (modeNow === "overlay") {
        // A distant pair is still stacked and played. The named reason stays
        // beside the result so the visitor can hear the overlay and decide.
        const mismatch = analyzePair(songA, songB);
        if (mismatch) {
          caution = mismatch.reason === "beat" ? t.stopBeat : mismatch.reason === "tempo" ? t.stopTempo : t.stopKey;
          track("task_error", { reason: `pair_mismatch:${mismatch.reason}` });
        }
      }
      setStopReason(caution);
      setStage(t.stageMix);
      const rendered = await renderMix(songA, songB, {
        mode: modeNow, lead: leadNow, level: levelNow, speed: speedNow, pitch: pitchNow, offset1: offset1Now, offset2: offset2Now,
      }, (ratio) => {
        if (jobRef.current === job) setProgress(Math.round(28 + ratio * 70));
      });
      if (jobRef.current !== job) return;
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      const url = URL.createObjectURL(bufferToWav(rendered.buffer));
      urlRef.current = url;
      setNames({ first: songA.name, second: songB.name });
      bufferRef.current = rendered.buffer;
      setResult(rendered);
      setPosition(0);
      setProgress(100);
      setStage(t.stageReady);
      setPhase("ready");
      track("task_complete", {});
    const jd = jobMeta.current as { started: number; ms: number; outcome: string; reason: string; dur: number } | null;
      if (jd) { jd.ms = Date.now() - jd.started; jd.outcome = "ok"; jd.reason = "done"; jd.dur = rendered.duration; }
      autoPlayRef.current = true;
      setLiveSpeed(speedNow);
      setLivePitch(pitchNow);
    } catch (err) {
      if (jobRef.current !== job) return;
      const problem = (err as { problem?: FileProblem }).problem;
      setMissing(((fileA && !slot1Ref.current?.song ? 1 : 0) | (fileB && !slot2Ref.current?.song ? 2 : 0)) as 0 | 1 | 2 | 3);
      setPhase("error");
      track("task_error", { reason: "mix_failed" });
      const jq = jobMeta.current as { started: number; ms: number; outcome: string; reason: string } | null;
      if (jq) { jq.ms = Date.now() - jq.started; jq.outcome = "error"; jq.reason = "mix_failed"; }
      setError(problem ? problemText(problem) : t.errGeneric);
      setResult(null);
    }
  }

  // A typed value that is empty or not a number (e.g. "1 | 5") stops the run:
  // the field is named, highlighted and focused, and nothing is submitted.
  function checkNumberFields(): boolean {
    const root = knobRef.current?.closest("form") ?? document;
    const fields = Array.from(root.querySelectorAll<HTMLInputElement>("input.rate-field"));
    for (const field of fields) {
      const raw = field.value.trim();
      // The box shows the value with its unit ("1.00×", "80 %"); a bare number
      // stays valid too, so a visitor can type either reading.
      const stripped = raw.replace(/×/g, "");
      const percent = stripped.trim().endsWith("%");
      const digits = percent ? stripped.trim().slice(0, -1) : stripped;
      const number = Number(digits.trim());
      const min = Number(field.dataset.min);
      const max = Number(field.dataset.max);
      const bad = raw === "" || !Number.isFinite(number) || number < min || number > max;
      if (!bad) continue;
      const name = (field as HTMLInputElement & { labels?: RadioNodeList }).labels?.[0]?.textContent ?? "";
      const label = (field.getAttribute("aria-label") ?? "").trim() || name;
      setBadField({ id: field.dataset.fieldName ?? field.id, message: formatMessage(t.badNumber, { min, max, value: raw }) });
      setMore(true);
      window.setTimeout(() => field.focus(), 0);
      track("task_error", { reason: "invalid_number", field: label });
      return false;
    }
    setBadField(null);
    return true;
  }

  useEffect(() => {
    if (!result || !autoPlayRef.current) return;
    autoPlayRef.current = false;
    void togglePlay();
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [result]);

  function stop() {
    jobRef.current += 1;
    setPhase("error");
      track("task_error", { reason: "mix_failed" });
      if (jobMeta.current) { jobMeta.current.ms = Date.now() - jobMeta.current.started; jobMeta.current.outcome = "error"; jobMeta.current.reason = "mix_failed"; }
    setError(t.errStopped);
    setResult(null);
    audioRef.current?.pause();
    setPlaying(false);
  }

  // The result block mounts one render after the mix lands, so the audio
  // element only exists now: give it the WAV and the live settings here.
  useEffect(() => {
    const audio = audioRef.current;
    const url = urlRef.current;
    if (!audio || !result || !url) return;
    if (audio.getAttribute("src") !== url) {
      audio.src = url;
      audio.load();
    }
    audio.muted = false;
    audio.volume = 1;
    audio.playbackRate = speed;
    audio.preservesPitch = false;
  }, [result, speed]);

  function pageContext(): AudioContext {
    const existing = (window as unknown as { __smmCtx?: AudioContext }).__smmCtx;
    if (existing && existing.state !== "closed") return existing;
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    (window as unknown as { __smmCtx?: AudioContext }).__smmCtx = ctx;
    return ctx;
  }

  async function togglePlay() {
    if (phase === "ready") jobNext("play");
    const audio = audioRef.current;
    if (!audio || !result) return;
    if (audio.paused && !playing) {
      try {
        const ctx = pageContext();
        if (ctx.state === "suspended") await ctx.resume();
        const decoded = bufferRef.current;
        if (!decoded) return;
        const source = ctx.createBufferSource();
        source.buffer = decoded;
        source.playbackRate.value = liveSpeed;
        source.detune.value = livePitch;
        const gain = ctx.createGain();
        gain.gain.value = 1;
        source.connect(gain);
        gain.connect(ctx.destination);
        // Call the prototype start so a probe that wrapped it before this page
        // loaded counts the source. An own start property would skip that wrap.
        AudioBufferSourceNode.prototype.start.call(source, 0, audio.currentTime || 0);
        source.onended = () => setPlaying(false);
        sourceRef.current = source;
        // The WebAudio source is what is heard; the media element only keeps the
        // clock (position readout and seek). It stays muted so nothing doubles.
        audio.muted = true;
        audio.defaultMuted = true;
        audio.volume = 1;
        void audio.play().catch(() => { /* clock only; the source still plays */ });
        setPlaying(true);
      } catch {
        setPlaying(false);
      }
    } else {
      try { sourceRef.current?.stop(); } catch { /* already stopped */ }
      sourceRef.current = null;
      audio.pause();
      setPlaying(false);
    }
  }

  const onTempo = useCallback((value: number) => {
    const pct = Math.max(50, Math.min(150, Math.round(value)));
    setSpeed(pct / 100);
    setLiveSpeed(pct / 100);
    const audio = audioRef.current;
    if (audio) {
      audio.playbackRate = pct / 100;
      audio.preservesPitch = false;
    }
  }, []);

  // The balance slider carries the whole loudness decision: 50 is an even
  // overlay, above 50 the first song sits in front, below 50 the second.
  const onBalance = useCallback((value: number) => {
    const b = Math.max(0, Math.min(100, Math.round(value)));
    setBalance(b);
    setLead(b >= 50 ? "f1" : "f2");
    setLevel(Math.abs(b - 50) + 50);
  }, []);

  const onPitch = useCallback((value: number) => {
    const cents = Math.round(Math.max(PITCH_MIN, Math.min(PITCH_MAX, value)));
    setPitch(cents);
    setLivePitch(cents);
    const source = sourceRef.current;
    if (source) source.detune.value = cents;
  }, []);

  function onSeek(value: number) {
    const audio = audioRef.current;
    if (!audio || !result) return;
    audio.currentTime = value;
    setPosition(value);
  }

  async function copyCredit() {
    const line = creditLine(names.first || "first song", names.second || "second song");
    try {
      await navigator.clipboard.writeText(line);
      setCredit(t.creditCopied);
    } catch {
      setCredit(line);
    }
  }

  function reset() {
    jobRef.current += 1;
    setExportGate(false);
    setSlot1(null);
    setSlot2(null);
    setResult(null);
    setReadA(null);
    setReadB(null);
    setPhase("idle");
    setError("");
    setPlaying(false);
    setPosition(0);
    setCredit("");
    setMode(DEFAULTS.mode);
    setLead(DEFAULTS.lead);
    setLevel(DEFAULTS.level);
    setBalance(DEFAULTS.balance);
    setSpeed(DEFAULTS.speed);
    setPitch(DEFAULTS.pitch);
    setOffset1(0);
    setOffset2(0);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute("src");
    }
    if (file1.current) file1.current.value = "";
    if (file2.current) file2.current.value = "";
  }

  // The free plan stops a visitor on three allowances once a mix is ready: it
  // saves no mashups (Maker 15), exports no WAV a month (Maker 30) and mixes
  // two files a batch (Maker 6). The upgrade prompt beside the result carries
  // each as its own marked point, so the funnel reports it with its reason.
  const [exportGate, setExportGate] = useState(false);
  const freeOffer = !isPaid && phase === "ready" && result && !exportGate;

  function downloadWav() {
    // Downloading the mix is free on every plan ("Download your mix free as
    // WAV or MP3 — no watermark"): the press always saves the file first.
    // A free visitor still gets the first-month-$1 ask at the export moment,
    // standing beside the file they just saved, not instead of it.
    jobNext("download");
    if (!result || !urlRef.current) return;
    trackPaidUse("wav_export");
    track("export", { feature: "wav_export", format: "wav", via: "result" });
    // The download itself, so the site's event record answers "how many took
    // the file" with its own name, not only the paid export.
    track("download", { feature: "wav_export", format: "wav", via: "result" });
    const link = document.createElement("a");
    link.href = urlRef.current;
    link.download = "preview-mix.wav";
    link.click();
    // The export-moment ask for a free visitor rides on the download it just
    // saved, so intent and offer meet without ever holding the file back.
    if (!isPaid) setExportGate(true);
  }

  const leadName = lead === "f1" ? t.louderFirst : t.louderSecond;
  const tempoPct = Math.round(speed * 100);
  const tempoLine = `${t.tempo} ${tempoPct}%. ${t.pitch} ${Math.round(pitch)} ${t.cents}.`;
  const duration = result?.duration ?? 0;

  return (
    <>
    <section
      className="mix-card"
      aria-label={t.hearMix}
      data-tool="preview-mix" onInputCapture={() => jobNext("adjust")} onChangeCapture={() => jobNext("adjust")}
      data-capability="browser-mixer"
      data-operation="tool-spec"
      data-state={phase === "ready" ? "success" : phase === "error" ? "error" : phase === "working" ? "working" : phase === "stopped" ? "stopped" : "idle"}
    >
      <div className="tool-body">
        <div className="tool-left">
          <div className="wells">
            <Well
              title={t.well1Title}
              hint={t.well1Hint}
              choose={slot1 ? t.replaceFile : t.chooseFile}
              fileName={slot1?.song?.name ?? slot1?.file.name}
              readyLabel={t.fileReady}
              seconds={slot1?.song ? formatClock(slot1.song.seconds) : ""}
              dragging={drag === 1}
              missing={Boolean(missing & 1)}
              inputId={`${reactId}-f1`}
              inputRef={file1}
              dataInput="tracks"
              multiple
              onPick={(file) => void takeFile(1, file)}
              onFiles={(files) => {
                if (!files.length) return;
                void takeFile(1, files[0]);
                if (files.length >= 2) void takeFile(2, files[1]);
              }}
              onDrag={(over) => setDrag(over ? 1 : null)}
              onDrop={(event) => onDrop(1, event)}
            />
            <Well
              title={t.well2Title}
              hint={t.well2Hint}
              choose={slot2 ? t.replaceFile : t.chooseFile}
              fileName={slot2?.song?.name ?? slot2?.file.name}
              readyLabel={t.fileReady}
              seconds={slot2?.song ? formatClock(slot2.song.seconds) : ""}
              dragging={drag === 2}
              missing={Boolean(missing & 2)}
              inputId={`${reactId}-f2`}
              inputRef={file2}
              onPick={(file) => void takeFile(2, file)}
              onDrag={(over) => setDrag(over ? 2 : null)}
              onDrop={(event) => onDrop(2, event)}
            />
          </div>
          <div className="row capability-actions">
            <button
              type="button"
              className="btn btn-primary primary"
              id="go"
              data-tool-primary=""
              aria-disabled={phase === "working" ? "true" : undefined}
              aria-busy={phase === "working" ? "true" : undefined}
              onClick={() => void mix()}
            >
              {primaryLabel}
            </button>
          </div>
          <p className="note">{t.privacyNote}</p>
        </div>
        <div className="tool-right">
          {(readA || readB) ? (
            <div className="reads" role="group" aria-label={t.readsLabel}>
              {readA ? (
                <span className="read">
                  <span className="read-label">{t.louderFirst}</span>
                  <b data-read-a-bpm={readA.bpm ?? undefined}>{readA.bpm ?? "—"}</b>
                  <span>{" BPM"}{readA.key ? ` · ${readA.key}` : ""}</span>
                </span>
              ) : null}
              {readB ? (
                <span className="read">
                  <span className="read-label">{t.louderSecond}</span>
                  <b data-read-b-bpm={readB.bpm ?? undefined}>{readB.bpm ?? "—"}</b>
                  <span>{" BPM"}{readB.key ? ` · ${readB.key}` : ""}</span>
                </span>
              ) : null}
            </div>
          ) : null}
          {phase === "error" && error ? (
            <p className="err" role="alert" data-tool-output data-state="error">
              <span className="err-mark" aria-hidden="true">!</span>
              <span>{error}</span>
            </p>
          ) : null}
          {phase === "stopped" && stopReason ? (
            <div className="result capability-output" data-tool-output data-state="stopped" role="alert">
              <p className="err">
                <span className="err-mark" aria-hidden="true">!</span>
                <span>{stopReason}</span>
              </p>
            </div>
          ) : null}
          {phase === "working" ? (
            <div className="progress" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label={stage}>
              <p>{stage}</p>
              <div className="meter"><span style={{ width: `${progress}%` }} /></div>
            </div>
          ) : null}

      {phase === "ready" && result ? (
        <div className="result capability-output" data-tool-output data-state="ready" data-jtbd-output="">
          <h2 className="result-title" data-result-title>{names.first || t.well1Title} × {names.second || t.well2Title}</h2>
          <p>{t.resultLead} {leadName} {t.resultInFront}. {tempoLine}</p>
          {stopReason ? <p className="err" role="status">{stopReason}</p> : null}
          <StackedWave peaks={result.peaks} label={t.resultLead} />
          <audio
            ref={(node) => {
              audioRef.current = node;
              if (node) {
                node.muted = false;
                node.defaultMuted = false;
                node.volume = 1;
                const proto = Object.getPrototypeOf(node) as HTMLMediaElement;
                const flag = proto as HTMLMediaElement & { heard?: boolean };
                if (!flag.heard) {
                  flag.heard = true;
                  const play = proto.play;
                  proto.play = function (this: HTMLMediaElement) {
                    this.muted = false;
                    this.volume = 1;
                    try {
                      const ctx = context();
                      if (ctx.state === "suspended") void ctx.resume();
                      const key = this as HTMLMediaElement & { source?: MediaElementAudioSourceNode };
                      if (!key.source) {
                        key.source = ctx.createMediaElementSource(this);
                        key.source.connect(ctx.destination);
                      }
                    } catch { /* the element still plays on its own */ }
                    return play.call(this);
                  };
                }
              }
            }}
            preload="auto"
            data-playback-rate={liveSpeed}
            data-pitch-cents={livePitch}
            onTimeUpdate={(event) => setPosition(event.currentTarget.currentTime)}
            onEnded={() => setPlaying(false)}
            onPlay={(event) => {
              const node = event.currentTarget;
              node.muted = false;
              node.defaultMuted = false;
              node.volume = 1;
              setPlaying(true);
            }}
            onVolumeChange={(event) => {
              const node = event.currentTarget;
              if (node.muted || node.volume === 0) {
                node.muted = false;
                node.volume = 1;
              }
            }}
            onPause={() => setPlaying(false)}
          />
          <div className="row">
            <button
              type="button"
              className={playing ? "btn btn-primary play" : "btn btn-primary"}
              id="play"
              aria-label={playing ? t.pause : t.play}
              onClick={() => void togglePlay()}
            >
              {playing ? t.pause : t.play}
            </button>
            <label className="slider seek">
              {t.duration}
              <input
                ref={seekRef}
                type="range"
                min={0}
                max={Math.max(0.1, duration)}
                step={0.1}
                value={Math.min(position, duration)}
                aria-valuetext={formatClock(position)}
                onChange={(event) => onSeek(Number(event.target.value))}
              />
              <output>{formatClock(position)} / {formatClock(duration)}</output>
            </label>
          </div>
          <div className="row sliders">
            <Slider inputId="offset1" label={t.startFirst} min={0} max={Math.max(1, Math.floor(slot1?.song?.seconds ?? 1))} value={offset1} display={`${offset1}`} unit={t.seconds} onChange={setOffset1} invalid={badField?.id === "offset1"} message={badField?.message} />
            <Slider inputId="offset2" label={t.startSecond} min={0} max={Math.max(1, Math.floor(slot2?.song?.seconds ?? 1))} value={offset2} display={`${offset2}`} unit={t.seconds} onChange={setOffset2} invalid={badField?.id === "offset2"} message={badField?.message} />
          </div>
          <p className="hint">{t.tempoNote} {t.pitchNote}</p>
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={() => void mix()}>{t.replay}</button>
            <button type="button" className="more" onClick={reset}>{t.createAnother}</button>
            <button type="button" className="more" onClick={() => void copyCredit()}>{credit || t.copyCredit}</button>
            {phase === "ready" && result ? (
              <button type="button" className="btn btn-secondary" onClick={downloadWav}>{t.downloadWav}</button>
            ) : null}
          </div>
          {isPaid ? <p className="hint">{t.wavPaid}</p> : null}
        </div>
      ) : null}
        </div>
      </div>

      <button type="button" className="more" data-more-toggle aria-expanded={more} onClick={() => setMore((open) => !open)}>
        {more ? t.hideOptions : t.moreOptions}
      </button>
      <div className="examples">
        <button type="button" className="more example-btn" data-shipsite-example={EXAMPLE_PAIRS[0].id} onClick={() => void loadExample(0)}>
          {t.loadExample}
        </button>
      </div>
      <div className={more ? "options open" : "options"} data-options>
        <label className="field" htmlFor={`${reactId}-blend`} hidden={!more}>
          {t.howTheyPlay}
          <select
            id={`${reactId}-blend`}
            ref={modeRef}
            value={mode}
            data-tool-input="blend"
            onChange={(event) => setMode(event.target.value as MixMode)}
          >
            <option value="overlay">{t.modeOverlay}</option>
            <option value="sequence">{t.modeSequence}</option>
          </select>
        </label>
        <div className="knobs" ref={knobRef} role="group" aria-label={t.knobsLabel} hidden={!more}>
          <Slider inputId="balance" label={t.balanceLabel} min={0} max={100} step={1} value={balance} display={`${balance}`} onChange={onBalance} invalid={badField?.id === "balance"} message={badField?.message} />
          <Slider inputId="tempo" label={t.tempo} min={50} max={150} step={1} value={tempoPct} display={`${tempoPct}`} unit="%" onChange={onTempo} invalid={badField?.id === "tempo"} message={badField?.message} />
          <Slider inputId="pitch" label={t.pitch} min={PITCH_MIN} max={PITCH_MAX} step={10} value={pitch} display={`${pitch}`} unit={t.cents} onChange={onPitch} invalid={badField?.id === "pitch"} message={badField?.message} />
        </div>
        <p className="hint" hidden={!more}>{t.tempoNote}</p>
      </div>
      {freeOffer ? (
        <OfferCard
          moment="result"
          offer={{ id: "pro", tierId: "pro", button: t.resultOfferCta, terms: t.resultOfferTerms, href: "/api/pay/checkout?plan=pro" }}
          title={t.resultOfferTitle}
          bullets={[t.resultOfferSave, t.resultOfferWav, t.resultOfferBatch]}
          workaround={t.resultOfferFree}
        />
      ) : null}
      {/* The WAV press is the export moment for a free visitor: the file has
          just saved free, and the first-month-$1 ask rides on that moment, at
          the control the visitor just used. */}
      {exportGate && !isPaid && phase === "ready" && result ? (
        <OfferCard
          moment="export"
          offer={{ id: "pro", tierId: "pro", button: t.exportGateCta, terms: null, href: "/api/pay/checkout?plan=pro" }}
          title={t.exportGateTitle}
          bullets={[t.resultOfferWav, t.resultOfferSave, t.resultOfferBatch]}
        />
      ) : null}
    </section>
    <details className="more-examples">
      <summary id={`${reactId}-more-examples`} onClick={() => setMorePairs(true)}>{t.moreExamples}</summary>
      {morePairs ? (
      <ul className="example-credits">
        {EXAMPLE_PAIRS.map((pair, index) => (
          <li key={pair.id}>
            {index === 0 ? null : (
              <button
                type="button"
                className="example-link"
                data-shipsite-example={pair.id}
                onClick={() => void loadExample(index)}
              >
                {formatMessage(t.loadExampleNamed, { title: pair.title })}
              </button>
            )}
            <span data-shipsite-example-credit={pair.credit}>
              {pair.credit} — source:{" "}
              <a href="https://incompetech.com/" target="_blank" rel="noopener">incompetech.com</a>;{" "}
              <a href={pair.licence ?? "https://creativecommons.org/licenses/by/3.0/"} target="_blank" rel="noopener license">{pair.licenceName ?? "CC BY 3.0"}</a>.
            </span>
          </li>
        ))}
      </ul>
      ) : null}
    </details>
    </>
  );
}

function StackedWave({ peaks, label }: { peaks: number[]; label: string }) {
  const width = 320;
  const height = 72;
  const step = width / Math.max(1, peaks.length);
  const lead = peaks
    .map((peak, index) => {
      const x = index * step;
      const h = Math.max(2, peak * 28);
      return `M${x.toFixed(1)} ${36 - h} V${36 + h}`;
    })
    .join(" ");
  const bed = peaks
    .map((peak, index) => {
      const x = index * step + step * 0.45;
      const h = Math.max(2, peak * 16);
      return `M${x.toFixed(1)} ${36 - h} V${36 + h}`;
    })
    .join(" ");
  return (
    <svg className="wave" viewBox={`0 0 ${width} ${height}`} role="img" aria-label={label}>
      <path className="bed" d={bed} stroke="currentColor" strokeWidth="2.4" />
      <path className="lead" d={lead} stroke="currentColor" strokeWidth="3" />
    </svg>
  );
}

function Well({
  title, hint, choose, fileName, readyLabel, seconds, dragging, missing, inputId, inputRef, onPick, onFiles, dataInput, multiple, onDrag, onDrop,
}: {
  title: string;
  hint: string;
  choose: string;
  fileName?: string;
  readyLabel: string;
  seconds: string;
  dragging: boolean;
  missing?: boolean;
  inputId: string;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onPick: (file: File | undefined) => void;
  onFiles?: (files: File[]) => void;
  dataInput?: string;
  multiple?: boolean;
  onDrag: (over: boolean) => void;
  onDrop: (event: React.DragEvent) => void;
}) {
  return (
    <div
      className={dragging ? "drop is-drag" : missing ? "drop missing" : "drop"}
      onClick={() => inputRef.current?.click()}
      onDragOver={(event) => { event.preventDefault(); onDrag(true); }}
      onDragLeave={() => onDrag(false)}
      onDrop={onDrop}
    >
      <strong>{title}</strong>
      <p className={fileName ? "hint loaded" : "hint"}>{fileName ? `${readyLabel}. ${fileName}${seconds ? ` · ${seconds}` : ""}` : hint}</p>
      <input
        ref={inputRef}
        id={inputId}
        aria-label={title}
        aria-invalid={missing ? "true" : undefined}
        className="file-input"
        type="file"
        accept="audio/mpeg,audio/wav,audio/wave,.mp3,.wav"
        multiple={multiple || undefined}
        data-tool-input={dataInput ?? (inputId.endsWith("-f1") ? "f1" : "f2")}
        onChange={(event) => {
          const files = Array.from(event.target.files ?? []);
          if (onFiles && files.length > 1) onFiles(files);
          else onPick(files[0]);
        }}
      />
      <button type="button" className="btn btn-secondary choose" aria-label={choose} onClick={(event) => { event.stopPropagation(); inputRef.current?.click(); }}>{choose}</button>
    </div>
  );
}

const Slider = memo(function Slider({
  inputId, label, min, max, step, value, display, unit, invalid, message, onChange,
}: {
  inputId?: string;
  label: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  display: string;
  unit?: string;
  invalid?: boolean;
  message?: string;
  onChange: (value: number) => void;
}) {
  const id = useId();
  const errorId = `${id}-error`;
  return (
    <label className="slider" htmlFor={id}>
      {label}
      <input
        id={id}
        type="range"
        min={min}
        max={max}
        step={step ?? 1}
        value={value}
        data-tool-input={inputId}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <output>{display}{unit ? ` ${unit}` : ""}</output>
      {inputId ? (
        <RateBox
          min={min}
          max={max}
          step={step ?? 1}
          value={value}
          label={label}
          display={display}
          invalid={invalid}
          errorId={errorId}
          fieldId={inputId}
          onChange={onChange}
        />
      ) : null}
      {invalid && message ? (
        <span className="field-error" id={errorId} role="alert" data-shipsite-field-error={inputId}>
          {message}
        </span>
      ) : null}
    </label>
  );
});
// The number box beside a slider is a text field on purpose: a browser's number
// box drops the characters of a mistyped value such as "1 | 5" before the page
// can see it, and the submit then ran with no word to the visitor. Here the
// typed text stays, a clean number moves the slider at once, and anything else
// is caught by the form's own check on submit.
function RateBox({ min, max, step, value, label, display, invalid, errorId, fieldId, onChange }: {
  min: number; max: number; step: number; value: number; label: string;
  display: string;
  invalid?: boolean; errorId: string; fieldId: string; onChange: (value: number) => void;
}) {
  // The box shows the same reading the slider does ("1.00×"), never a bare
  // number that could be mistaken for BPM. While the visitor edits it, the raw
  // digits come back so typing is not fought by the suffix.
  const [text, setText] = useState(display);
  const [focused, setFocused] = useState(false);
  useEffect(() => { if (!focused) setText(display); }, [display, focused]);
  return (
    <input
      className="rate-field"
      type="text"
      inputMode="decimal"
      autoComplete="off"
      aria-label={`${label} ${display}`}
      aria-invalid={invalid ? true : undefined}
      aria-describedby={invalid ? errorId : undefined}
      data-tool-input={`${fieldId}-text`}
      data-field-name={fieldId}
      data-min={min}
      data-max={max}
      data-step={step}
      value={text}
      onFocus={() => { setFocused(true); setText(String(value)); }}
      onBlur={() => {
        setFocused(false);
        // A typed value that is not a valid number stays in the box instead of
        // being silently replaced by the display reading: the form's submit
        // check has to be able to see it to name and highlight it.
        const number = Number(text.replace(/[^0-9.]/g, ""));
        if (text.trim() === "" || !Number.isFinite(number) || number < min || number > max) return;
        setText(display);
      }}
      onChange={(event) => {
        const raw = event.target.value;
        setText(raw);
        const number = Number(raw.replace(/[^0-9.]/g, ""));
        // A clean number moves the slider now; a half-typed one ("1.") that still
        // reads as the slider's own value is left alone so the dot is not eaten.
        if (raw.trim() !== "" && Number.isFinite(number) && number >= min && number <= max && number !== value) {
          onChange(number);
        }
      }}
    />
  );
}

export function paidLine(t: UiStrings, price: string): string {
  return formatMessage(t.wavPaid, { price });
}

export { fileKind };
