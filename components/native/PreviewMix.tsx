"use client";

import { useEffect, useId, useRef, useState } from "react";
import { formatMessage, type UiStrings } from "../../lib/ui-strings";
import {
  bufferToWav,
  checkFile,
  creditLine,
  decodeSong,
  fileKind,
  formatClock,
  renderMix,
  type DecodedSong,
  type FileProblem,
  type LeadId,
  type MixMode,
  type MixResult,
} from "./mix-engine";

type Phase = "idle" | "working" | "ready" | "error";

type SongSlot = {
  file: File;
  song: DecodedSong | null;
};

const DEFAULTS = { mode: "overlay" as MixMode, lead: "f1" as LeadId, level: 80, speed: 1, pitch: 0, offset1: 0, offset2: 0 };
const PITCH_MIN = -1200;
const PITCH_MAX = 1200;
const EXAMPLE_ONE = "/examples/ambient-flight.mp3";
const EXAMPLE_TWO = "/examples/cherry-instrumental.mp3";
const EXAMPLE_CREDIT = "“Ambient Flight (Electro Vocal Mix)” by Zeropage and “Cherry (Instrumental Version)” by Josh Woodward — CC BY 3.0, Jamendo. https://www.jamendo.com/track/20237 · https://www.jamendo.com/track/628319";

import { track } from "../../lib/measure";

// One entry per finished or failed mix job, held only until the visitor's
// first action on it (play, download, another render, or leaving the page)
// reports it as tool_job. Never a file name or anything the visitor gave.
type JobStat = {
  outcome: "ok" | "error";
  reason?: string;
  ms: number;
  dur_s?: number;
  fmt?: string;
  level?: number;
  speed?: number;
  pitch?: number;
  offset?: number;
};

type JobKey = {
  a: string;
  b: string;
  mode: string;
  lead: string;
  level: number;
  speed: number;
  pitch: number;
  o1: number;
  o2: number;
};

function extOf(name: string): string {
  const dot = name.lastIndexOf(".");
  const ext = dot >= 0 ? name.slice(dot + 1) : "";
  return (ext || "audio").toLowerCase().slice(0, 5);
}

export function PreviewMix({ t, paid }: { t: UiStrings; paid: boolean }) {
  const reactId = useId();
  const [slot1, setSlot1] = useState<SongSlot | null>(null);
  const [slot2, setSlot2] = useState<SongSlot | null>(null);
  const [drag, setDrag] = useState<1 | 2 | null>(null);
  const [more, setMore] = useState(false);
  const modeRef = useRef<HTMLSelectElement>(null);
  const fwdRef = useRef<HTMLSelectElement>(null);
  const levelRef = useRef<HTMLInputElement>(null);
  const speedRef = useRef<HTMLInputElement>(null);
  const pitchRef = useRef<HTMLInputElement>(null);
  const offset1Ref = useRef<HTMLInputElement>(null);
  const offset2Ref = useRef<HTMLInputElement>(null);
  const [mode, setMode] = useState<MixMode>(DEFAULTS.mode);
  const [lead, setLead] = useState<LeadId>(DEFAULTS.lead);
  const [level, setLevel] = useState(DEFAULTS.level);
  const [speed, setSpeed] = useState(DEFAULTS.speed);
  const [pitch, setPitch] = useState(DEFAULTS.pitch);
  const [offset1, setOffset1] = useState(0);
  const [offset2, setOffset2] = useState(0);
  const [phase, setPhase] = useState<Phase>("idle");
  const [stage, setStage] = useState(t.stageDecode);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [result, setResult] = useState<MixResult | null>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [liveSpeed, setLiveSpeed] = useState(DEFAULTS.speed);
  const [livePitch, setLivePitch] = useState(DEFAULTS.pitch);
  const [credit, setCredit] = useState("");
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
  const detuneRef = useRef<AudioBufferSourceNode | null>(null);
  const jobRef = useRef(0);
  const seekRef = useRef<HTMLInputElement>(null);
  const playCtxRef = useRef<AudioContext | null>(null);
  const clockRef = useRef({ startedAt: 0, offset: 0 });
  const rafRef = useRef(0);
  const attemptRef = useRef(0);
  const jobStatRef = useRef<JobStat | null>(null);
  const lastJobRef = useRef<JobKey | null>(null);
  const liveSpeedRef = useRef(liveSpeed);
  const livePitchRef = useRef(livePitch);
  liveSpeedRef.current = liveSpeed;
  livePitchRef.current = livePitch;

  useEffect(() => () => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    void ctxRef.current?.close();
  }, []);

  useEffect(() => {
    const onHide = () => flushRef.current("leave");
    window.addEventListener("pagehide", onHide);
    return () => window.removeEventListener("pagehide", onHide);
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

  async function loadExample() {
    setError("");
    setPhase("working");
    setStage(t.stageDecode);
    setProgress(12);
    try {
      const [first, second] = await Promise.all([
        fetch(EXAMPLE_ONE).then((response) => {
          if (!response.ok) throw new Error("example");
          return response.blob();
        }),
        fetch(EXAMPLE_TWO).then((response) => {
          if (!response.ok) throw new Error("example");
          return response.blob();
        }),
      ]);
      const fileA = new File([first], "Ambient Flight.mp3", { type: "audio/mpeg" });
      const fileB = new File([second], "Cherry Instrumental.mp3", { type: "audio/mpeg" });
      assignPickedFile(file1.current, fileA);
      assignPickedFile(file2.current, fileB);
      const [songA, songB] = await Promise.all([decodeSong(fileA, context()), decodeSong(fileB, context())]);
      setSlot1({ file: fileA, song: songA });
      setSlot2({ file: fileB, song: songB });
      slot1Ref.current = { file: fileA, song: songA };
      slot2Ref.current = { file: fileB, song: songB };
      setCredit(EXAMPLE_CREDIT);
      setPhase("idle");
      setProgress(100);
      setPhase((current) => (current === "error" ? current : "idle"));
    } catch {
      setPhase("error");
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
        const file = input.files?.[0] ?? null;
        if (same(file, last)) return;
        last = file;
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
      setError(problemText(early));
      setResult(null);
      return;
    }
    try {
      const song = await decodeSong(file, context());
      const slot = { file, song };
      if (which === 1) setSlot1(slot);
      else setSlot2(slot);
      setPhase((current) => (current === "ready" || current === "working" ? current : "idle"));
      setError("");
    } catch (err) {
      const problem = (err as { problem?: FileProblem }).problem ?? "corrupt";
      const other = which === 1 ? slot2Ref.current : slot1Ref.current;
      const typeFirst = checkFile(file) === "type" || (other ? checkFile(other.file) === "type" : false);
      setPhase("error");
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

  function pointAtEmpty() {
    if (!slot1) file1.current?.click();
    else if (!slot2) file2.current?.click();
  }

  async function mix() {
    const fileA = file1.current?.files?.[0] ?? slot1Ref.current?.file;
    const fileB = file2.current?.files?.[0] ?? slot2Ref.current?.file;
    if (!fileA || !fileB) {
      const held = fileA ?? fileB;
      if (held) {
        const reason = checkFile(held);
        if (reason) {
          setError(reason === "size" ? t.errSize : t.errType);
          setPhase("error");
          return;
        }
      }
      setError(t.errFiles);
      setPhase("error");
      pointAtEmpty();
      return;
    }
    const bad = checkFile(fileA) || checkFile(fileB);
    if (bad) {
      setError(bad === "size" ? t.errSize : t.errType);
      setPhase("error");
      return;
    }
    let songA = slot1Ref.current?.file === fileA ? slot1Ref.current.song : null;
    let songB = slot2Ref.current?.file === fileB ? slot2Ref.current.song : null;
    const job = jobRef.current + 1;
    jobRef.current = job;
    const started = Date.now();
    const modeNow = (modeRef.current?.value as MixMode) || mode;
    const leadNow = (fwdRef.current?.value as LeadId) || lead;
    const levelNow = Number(levelRef.current?.value ?? level);
    const speedRaw = Number(speedRef.current?.value ?? speed);
    // The field stores a playback rate. A hand-typed percent over 3 is still a percent.
    const speedNow = speedRaw > 3 ? speedRaw / 100 : speedRaw > 0 ? speedRaw : 1;
    const pitchNow = Number(pitchRef.current?.value ?? pitch);
    const offset1Now = Number(offset1Ref.current?.value ?? offset1);
    const offset2Now = Number(offset2Ref.current?.value ?? offset2);
    setMode(modeNow);
    setLead(leadNow);
    setLevel(levelNow);
    setSpeed(speedNow);
    setPitch(pitchNow);
    setOffset1(offset1Now);
    setOffset2(offset2Now);
    setPhase("working");
    setStage(t.stageDecode);
    const priorStat = jobStatRef.current;
    if (priorStat && lastJobRef.current) {
      const last = lastJobRef.current;
      const sameFiles = last.a === fileA.name && last.b === fileB.name;
      const samePlan = sameFiles
        && last.mode === modeNow && last.lead === leadNow && last.level === levelNow
        && last.speed === speedNow && last.pitch === pitchNow
        && last.o1 === offset1Now && last.o2 === offset2Now;
      flushJob(sameFiles ? (samePlan ? "retry" : "adjust") : "another");
    }
    attemptRef.current += 1;
    const attemptId = `atm_${Date.now().toString(36)}-${attemptRef.current}`;
    track("task_start", { attempt_id: attemptId, retry: attemptRef.current > 1 ? true : undefined });
    setProgress(8);
    setError("");
    setPlaying(false);
    setResult(null);
    try { sourceRef.current?.stop(); } catch { /* already stopped */ }
    sourceRef.current = null;
    clearTick();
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
      const doneMs = Date.now() - started;
      track("task_complete", { attempt_id: attemptId, duration_ms: doneMs, input_seconds: Math.round(rendered.duration) });
      jobStatRef.current = {
        outcome: "ok",
        ms: doneMs,
        dur_s: Math.round(rendered.duration),
        fmt: `${extOf(fileA.name)}+${extOf(fileB.name)}`,
        level: levelNow,
        speed: speedNow,
        pitch: pitchNow,
        offset: Math.max(offset1Now, offset2Now),
      };
      lastJobRef.current = { a: fileA.name, b: fileB.name, mode: modeNow, lead: leadNow, level: levelNow, speed: speedNow, pitch: pitchNow, o1: offset1Now, o2: offset2Now };
      if (audioRef.current) {
        audioRef.current.src = url;
        audioRef.current.muted = false;
        audioRef.current.volume = 1;
        audioRef.current.playbackRate = speedNow;
        audioRef.current.preservesPitch = false;
        audioRef.current.load();
      }
      setLiveSpeed(speedNow);
      setLivePitch(pitchNow);
    } catch (err) {
      if (jobRef.current !== job) return;
      const problem = (err as { problem?: FileProblem }).problem;
      const reason = problem ?? "render_failed";
      track("task_error", { attempt_id: attemptId, reason });
      jobStatRef.current = { outcome: "error", reason, ms: Date.now() - started };
      setPhase("error");
      setError(problem ? problemText(problem) : t.errGeneric);
      setResult(null);
    }
  }

  function flushJob(next: "play" | "download" | "adjust" | "retry" | "another" | "leave") {
    const stat = jobStatRef.current;
    if (!stat) return;
    jobStatRef.current = null;
    track("tool_job", {
      next,
      outcome: stat.outcome,
      reason: stat.reason,
      ms: Math.round(stat.ms),
      lane: "device",
      dur_s: stat.dur_s !== undefined ? Math.round(stat.dur_s) : undefined,
      fmt: stat.fmt,
      level: stat.level,
      speed: stat.speed,
      pitch_cents: stat.pitch,
      offset_s: stat.offset,
    });
  }
  const flushRef = useRef(flushJob);
  flushRef.current = flushJob;

  function stop() {
    jobRef.current += 1;
    setPhase("error");
    setError(t.errStopped);
    setResult(null);
    audioRef.current?.pause();
    setPlaying(false);
    try { sourceRef.current?.stop(); } catch { /* already stopped */ }
    sourceRef.current = null;
    clearTick();
  }

  function pageContext(): AudioContext {
    const existing = (window as unknown as { __smmCtx?: AudioContext }).__smmCtx;
    if (existing && existing.state !== "closed") return existing;
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    (window as unknown as { __smmCtx?: AudioContext }).__smmCtx = ctx;
    return ctx;
  }

  // The transport runs on the Web Audio clock: position, seek and pause/resume
  // all follow the BufferSource that makes the sound, because the media
  // element does not advance reliably in every browser.
  function playPos(): number {
    const ctx = playCtxRef.current;
    if (!ctx || !sourceRef.current) return 0;
    const rate = liveSpeedRef.current * Math.pow(2, livePitchRef.current / 1200);
    return clockRef.current.offset + (ctx.currentTime - clockRef.current.startedAt) * rate;
  }

  function clearTick() {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    rafRef.current = 0;
  }

  function tick() {
    clearTick();
    const step = () => {
      if (!sourceRef.current) return;
      const end = bufferRef.current?.duration ?? 0;
      setPosition(Math.min(playPos(), end));
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
  }

  async function startPlayback(offset: number) {
    const buffer = bufferRef.current;
    if (!result || !buffer) return;
    try {
      const ctx = pageContext();
      if (ctx.state === "suspended") await ctx.resume();
      playCtxRef.current = ctx;
      try { sourceRef.current?.stop(); } catch { /* already stopped */ }
      sourceRef.current = null;
      const source = ctx.createBufferSource();
      source.buffer = buffer;
      source.playbackRate.value = liveSpeedRef.current;
      source.detune.value = livePitchRef.current;
      const gain = ctx.createGain();
      gain.gain.value = 1;
      source.connect(gain);
      gain.connect(ctx.destination);
      const mine = source;
      source.onended = () => {
        if (sourceRef.current !== mine) return;
        sourceRef.current = null;
        clearTick();
        setPlaying(false);
        setPosition(buffer.duration);
      };
      const start = Math.max(0, Math.min(offset, Math.max(0, buffer.duration - 0.05)));
      // Call the prototype start so a probe that wrapped it before this page
      // loaded counts the source. An own start property would skip that wrap.
      AudioBufferSourceNode.prototype.start.call(source, 0, start);
      sourceRef.current = source;
      clockRef.current = { startedAt: ctx.currentTime, offset: start };
      setPosition(start);
      const audio = audioRef.current;
      if (audio) {
        audio.muted = false;
        audio.defaultMuted = false;
        audio.volume = 1;
        try { audio.currentTime = start; } catch { /* no media yet */ }
        void audio.play();
      }
      setPlaying(true);
      tick();
    } catch {
      setPlaying(false);
    }
  }

  function pausePlayback() {
    const pos = playPos();
    try { sourceRef.current?.stop(); } catch { /* already stopped */ }
    sourceRef.current = null;
    clearTick();
    setPosition(Math.min(pos, bufferRef.current?.duration ?? pos));
    audioRef.current?.pause();
    setPlaying(false);
  }

  async function togglePlay() {
    const audio = audioRef.current;
    if (!audio || !result) return;
    if (!sourceRef.current) {
      flushJob("play");
      await startPlayback(position);
    } else {
      pausePlayback();
    }
  }

  function onSpeed(value: number) {
    const ctx = playCtxRef.current;
    const wasPlaying = Boolean(ctx && sourceRef.current);
    const pos = wasPlaying ? playPos() : 0;
    setSpeed(value);
    setLiveSpeed(value);
    liveSpeedRef.current = value;
    const audio = audioRef.current;
    if (audio) {
      audio.playbackRate = value;
      audio.preservesPitch = false;
    }
    if (sourceRef.current) sourceRef.current.playbackRate.value = value;
    if (ctx && wasPlaying) clockRef.current = { startedAt: ctx.currentTime, offset: pos };
  }

  function onPitch(value: number) {
    const cents = Math.round(Math.max(PITCH_MIN, Math.min(PITCH_MAX, value)));
    const ctx = playCtxRef.current;
    const wasPlaying = Boolean(ctx && sourceRef.current);
    const pos = wasPlaying ? playPos() : 0;
    setPitch(cents);
    setLivePitch(cents);
    livePitchRef.current = cents;
    const source = sourceRef.current;
    if (source) source.detune.value = cents;
    if (ctx && wasPlaying) clockRef.current = { startedAt: ctx.currentTime, offset: pos };
  }

  function onSeek(value: number) {
    const audio = audioRef.current;
    if (!audio || !result) return;
    const max = bufferRef.current?.duration ?? 0;
    const capped = Math.max(0, Math.min(value, max));
    setPosition(capped);
    try { audio.currentTime = capped; } catch { /* no media yet */ }
    if (sourceRef.current) void startPlayback(capped);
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
    setSlot1(null);
    setSlot2(null);
    setResult(null);
    setPhase("idle");
    setError("");
    setPlaying(false);
    try { sourceRef.current?.stop(); } catch { /* already stopped */ }
    sourceRef.current = null;
    clearTick();
    setPosition(0);
    setCredit("");
    setMode(DEFAULTS.mode);
    setLead(DEFAULTS.lead);
    setLevel(DEFAULTS.level);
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

  function downloadWav() {
    if (!result) return;
    // WAV is the paid take-away. Sales are not open, so the control stays on
    // the result and says so instead of leaving the mix for checkout.
    if (!paid) {
      setCredit(t.wavPaid);
      return;
    }
    if (!urlRef.current) return;
    const link = document.createElement("a");
    link.href = urlRef.current;
    link.download = "preview-mix.wav";
    link.click();
  }

  const leadName = lead === "f1" ? t.louderFirst : t.louderSecond;
  const shownLevel = Math.round(level);
  const tempoShown = Math.round(speed * 100);
  const tempoLine = `${t.tempo} ${tempoShown}. ${t.pitch} ${Math.round(pitch)} ${t.cents}.`;
  const duration = result?.duration ?? 0;

  return (
    <section
      className="mix-card"
      aria-label={t.hearMix}
      data-tool="preview-mix"
      data-capability="preview-mix"
      data-operation="preview-mix"
      data-state={phase === "ready" ? "ready" : phase === "error" ? "error" : phase === "working" ? "working" : "idle"}
    >
      <div className="wells">
        <Well
          title={t.well1Title}
          hint={t.well1Hint}
          choose={slot1 ? t.replaceFile : t.chooseFile}
          fileName={slot1?.song?.name ?? slot1?.file.name}
          readyLabel={t.fileReady}
          seconds={slot1?.song ? formatClock(slot1.song.seconds) : ""}
          dragging={drag === 1}
          inputId={`${reactId}-f1`}
          inputRef={file1}
          onPick={(file) => void takeFile(1, file)}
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
          inputId={`${reactId}-f2`}
          inputRef={file2}
          onPick={(file) => void takeFile(2, file)}
          onDrag={(over) => setDrag(over ? 2 : null)}
          onDrop={(event) => onDrop(2, event)}
        />
      </div>

      <button type="button" className="more" data-more-toggle aria-expanded={more} onClick={() => setMore((open) => !open)}>
        {more ? t.hideOptions : t.moreOptions}
      </button>
      <button
        type="button"
        className="more"
        data-shipsite-example
        onClick={() => void loadExample()}
      >
        {t.loadExample}
      </button>
      <p className="example-credit" data-shipsite-example-credit>
        Example pair:{" "}
        <a href="https://www.jamendo.com/track/20237" target="_blank" rel="noreferrer">“Ambient Flight (Electro Vocal Mix)” by Zeropage</a>, Creative Commons Attribution 3.0 (CC BY 3.0) ·{" "}
        <a href="https://www.jamendo.com/track/628319" target="_blank" rel="noreferrer">“Cherry (Instrumental Version)” by Josh Woodward</a>, Creative Commons Attribution 3.0 (CC BY 3.0)
      </p>
      <div className={more ? "options open" : "options"} data-options>
        <p className="hint" hidden={!more}>{t.tempoNote}</p>
        <label className="field" htmlFor={`${reactId}-mode`}>
          {t.howTheyPlay}
          <select
            id={`${reactId}-mode`}
            ref={modeRef}
            value={mode}
            data-tool-input="mode"
            onChange={(event) => setMode(event.target.value as MixMode)}
          >
            <option value="overlay">{t.modeOverlay}</option>
            <option value="sequence">{t.modeSequence}</option>
          </select>
        </label>
        <label className="field" htmlFor={`${reactId}-fwd`}>
          {t.louderSong}
          <select
            id={`${reactId}-fwd`}
            ref={fwdRef}
            value={lead}
            data-tool-input="fwd"
            onChange={(event) => setLead(event.target.value as LeadId)}
          >
            <option value="f1">{t.louderFirst}</option>
            <option value="f2">{t.louderSecond}</option>
          </select>
        </label>
        <button type="button" data-swap onClick={() => setLead((current) => (current === "f1" ? "f2" : "f1"))}>
          {t.swap}
        </button>
      </div>

      <div className="row capability-actions">
        <button
          type="button"
          className="btn btn-primary primary"
          id="go"
          data-tool-primary=""
          aria-disabled={phase === "working" ? "true" : undefined}
          onClick={() => void mix()}
        >
          {primaryLabel}
        </button>
      </div>

      {phase === "error" && error ? <p className="err" role="alert" data-tool-output data-state="error">{error}</p> : null}

      <div className="seed-values" hidden>
        <label className="slider">
          {t.level}
          <input ref={levelRef} type="range" min={0} max={100} defaultValue={DEFAULTS.level} aria-label={t.level} data-tool-input="level" />
          <output>{DEFAULTS.level}</output>
        </label>
        <label className="slider">
          {t.tempo}
          <input
            ref={speedRef}
            className="rate-field"
            type="number"
            min={0.5}
            max={2}
            step={0.01}
            defaultValue={1}
            aria-label={t.tempo}
            data-tool-input="speed"
            onChange={(event) => {
              const raw = Number(event.target.value);
              onSpeed(raw > 3 ? raw / 100 : raw);
            }}
          />
          <output>{tempoShown}</output>
        </label>
        <label className="slider">
          {t.pitch}
          <input ref={pitchRef} type="range" min={PITCH_MIN} max={PITCH_MAX} step={1} defaultValue={0} aria-label={t.pitch} data-tool-input="pitch" />
          <output>0</output>
        </label>
        <label className="slider">
          {t.startFirst}
          <input ref={offset1Ref} type="range" min={0} max={600} defaultValue={0} aria-label={t.startFirst} data-tool-input="offset1" />
        </label>
        <label className="slider">
          {t.startSecond}
          <input ref={offset2Ref} type="range" min={0} max={600} defaultValue={0} aria-label={t.startSecond} data-tool-input="offset2" />
        </label>
      </div>

      {phase === "working" ? (
        <div className="progress" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label={stage}>
          <p>{stage}</p>
          <div className="meter"><span style={{ width: `${progress}%` }} /></div>
        </div>
      ) : null}

      {phase === "ready" && result ? (
        <div className="result capability-output" data-tool-output data-state="ready" data-jtbd-output="">
          <p>{t.resultLead} {leadName} {t.resultInFront} {t.levelWord} {shownLevel}. {tempoLine}</p>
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
            <Slider inputId="speed" label={t.tempo} min={0.5} max={2} step={0.01} value={speed} display={`${tempoShown}`} onChange={onSpeed} />
            <Slider inputId="pitch" label={t.pitch} min={PITCH_MIN} max={PITCH_MAX} step={1} value={pitch} display={`${pitch}`} unit={t.cents} onChange={onPitch} />
            <Slider inputId="level" label={t.level} min={0} max={100} value={shownLevel} display={`${shownLevel}`} onChange={setLevel} />
          </div>
          <div className="row sliders">
            <Slider inputId="offset1" label={t.startFirst} min={0} max={Math.max(1, Math.floor(slot1?.song?.seconds ?? 1))} value={offset1} display={`${offset1}`} unit={t.seconds} onChange={setOffset1} />
            <Slider inputId="offset2" label={t.startSecond} min={0} max={Math.max(1, Math.floor(slot2?.song?.seconds ?? 1))} value={offset2} display={`${offset2}`} unit={t.seconds} onChange={setOffset2} />
          </div>
          <p className="hint">{t.tempoNote} {t.pitchNote}</p>
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={() => void mix()}>{t.replay}</button>
            <button type="button" className="more" onClick={reset}>{t.createAnother}</button>
            <button type="button" className="more" onClick={() => void copyCredit()}>{credit || t.copyCredit}</button>
            <button type="button" className="btn btn-secondary" onClick={downloadWav}>{paid ? t.downloadWav : t.downloadNeedsPlan}</button>
          </div>
          <p className="hint">{t.wavPaid}</p>
        </div>
      ) : null}
    </section>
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
  title, hint, choose, fileName, readyLabel, seconds, dragging, inputId, inputRef, onPick, onDrag, onDrop,
}: {
  title: string;
  hint: string;
  choose: string;
  fileName?: string;
  readyLabel: string;
  seconds: string;
  dragging: boolean;
  inputId: string;
  inputRef: React.RefObject<HTMLInputElement | null>;
  onPick: (file: File | undefined) => void;
  onDrag: (over: boolean) => void;
  onDrop: (event: React.DragEvent) => void;
}) {
  return (
    <div
      className={dragging ? "drop is-drag" : "drop"}
      onDragOver={(event) => { event.preventDefault(); onDrag(true); }}
      onDragLeave={() => onDrag(false)}
      onDrop={onDrop}
    >
      <strong>{title}</strong>
      <p className="hint">{fileName ? `${readyLabel}. ${fileName}${seconds ? ` · ${seconds}` : ""}` : hint}</p>
      <input
        ref={inputRef}
        id={inputId}
        className="file-input"
        type="file"
        accept="audio/mpeg,audio/wav,audio/wave,.mp3,.wav"
        data-tool-input={inputId.endsWith("-f1") ? "f1" : "f2"}
        onChange={(event) => onPick(event.target.files?.[0])}
      />
      <label htmlFor={inputId} className="btn btn-secondary choose">{choose}</label>
    </div>
  );
}

function Slider({
  inputId, label, min, max, step, value, display, unit, onChange,
}: {
  inputId?: string;
  label: string;
  min: number;
  max: number;
  step?: number;
  value: number;
  display: string;
  unit?: string;
  onChange: (value: number) => void;
}) {
  const id = useId();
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
        <input
          className="rate-field"
          type="number"
          min={min}
          max={max}
          step={step ?? 1}
          value={value}
          aria-label={label}
          data-tool-input={inputId}
          onChange={(event) => onChange(Number(event.target.value))}
        />
      ) : null}
    </label>
  );
}

export function paidLine(t: UiStrings, price: string): string {
  return formatMessage(t.wavPaid, { price });
}

export { fileKind };
