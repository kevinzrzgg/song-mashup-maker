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
import { attemptId, trackEvent, type EventProps } from "../../lib/telemetry";

type Phase = "idle" | "working" | "ready" | "error";

type JobNext = "play" | "download" | "adjust" | "retry" | "another" | "leave";

type PendingJob = {
  outcome: "ok" | "error" | "stopped";
  reason?: string;
  ms: number;
  durS: number;
  fmt: string;
};

function fileExt(file: File | null | undefined): string {
  const name = file?.name ?? "";
  const dot = name.lastIndexOf(".");
  return dot > 0 ? name.slice(dot + 1).toLowerCase() : "";
}

function inputSignature(first: File | null | undefined, second: File | null | undefined): string {
  return `${first?.name ?? ""}|${first?.size ?? 0}|${second?.name ?? ""}|${second?.size ?? 0}`;
}

type SongSlot = {
  file: File;
  song: DecodedSong | null;
};

const DEFAULTS = { mode: "overlay" as MixMode, lead: "f1" as LeadId, level: 80, speed: 1, pitch: 0, offset1: 0, offset2: 0 };
const PITCH_MIN = -1200;
const PITCH_MAX = 1200;
const EXAMPLE_CREDIT = "Jahzzar, So Easy and Storyteller, CC BY-SA 3.0, Internet Archive. https://archive.org/details/jamendo-102911";
const EXAMPLE_ONE = "/examples/so-easy.mp3";
const EXAMPLE_TWO = "/examples/storyteller.mp3";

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
  // Measurement of the job (owner-accounts.md, "Events"): what the last run was
  // and the tool_job waiting for the visitor's first action after it ended.
  const jobRunRef = useRef<{ startedAt: number; fmt: string } | null>(null);
  const jobPendingRef = useRef<PendingJob | null>(null);
  const lastInputSigRef = useRef("");
  const taskStartedRef = useRef(false);
  const taskErrorSentRef = useRef(false);
  const taskCompleteSentRef = useRef(false);

  useEffect(() => () => {
    if (urlRef.current) URL.revokeObjectURL(urlRef.current);
    void ctxRef.current?.close();
  }, []);

  // The job the visitor left behind: pagehide reports it as next: "leave",
  // through sendBeacon inside trackEvent.
  useEffect(() => {
    const onHide = () => resolveJob("leave");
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
      const fileA = new File([first], "So Easy.mp3", { type: "audio/mpeg" });
      const fileB = new File([second], "Storyteller.mp3", { type: "audio/mpeg" });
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
      let lastSecond: File | null = null;
      const read = () => {
        const files = Array.from(input.files ?? []);
        const file = files[0] ?? null;
        if (!same(file, last)) {
          last = file;
          lastSecond = null;
          applyFile(which, file ?? undefined);
        }
        // Two files on one picker (a driver or a drop of both songs at once):
        // the second belongs in the other well, not a "both songs first" error.
        const second = files[1] ?? null;
        if (second && !same(second, lastSecond)) {
          lastSecond = second;
          applyFile(which === 1 ? 2 : 1, second);
        }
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
      recordFailure(early, Date.now(), [file, null]);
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
      recordFailure(typeFirst ? "type" : problem, Date.now(), [file, null]);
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

  // tool_job: once per finished job, at the visitor's first action after the
  // result or the failure. Reads refs only, so the pagehide closure from the
  // first render still resolves the newest pending job.
  function resolveJob(next: JobNext) {
    const job = jobPendingRef.current;
    if (!job) return;
    jobPendingRef.current = null;
    const props: EventProps = {
      next,
      outcome: job.outcome,
      ms: job.ms,
      lane: "device",
      dur_s: job.durS,
      fmt: job.fmt,
      level_pct: Math.round(Number(levelRef.current?.value ?? level)),
      speed_x: Number(Number(speedRef.current?.value ?? speed).toFixed(2)),
      pitch_cents: Math.round(Number(pitchRef.current?.value ?? pitch)),
      offset_s: Math.round(Math.max(Number(offset1Ref.current?.value ?? offset1), Number(offset2Ref.current?.value ?? offset2))),
    };
    if (job.reason) props.reason = job.reason;
    trackEvent("tool_job", props);
  }

  // A failed core action: task_error once per attempt with a short reason code
  // of the site's own (never the error's text), and the job's tool_job waits.
  function recordFailure(reason: string, startedAt: number, files: readonly (File | null)[]) {
    if (!taskErrorSentRef.current) {
      taskErrorSentRef.current = true;
      trackEvent("task_error", { attempt_id: attemptId(), reason });
    }
    jobPendingRef.current = {
      outcome: "error",
      reason,
      ms: Math.max(0, Date.now() - startedAt),
      durS: Math.round(Math.max(slot1Ref.current?.song?.seconds ?? 0, slot2Ref.current?.song?.seconds ?? 0)),
      fmt: [fileExt(files[0]), fileExt(files[1])].filter(Boolean).join("+"),
    };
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
          recordFailure(reason, Date.now(), [fileA ?? null, fileB ?? null]);
          return;
        }
      }
      pointAtEmpty();
      return;
    }
    const bad = checkFile(fileA) || checkFile(fileB);
    if (bad) {
      setError(bad === "size" ? t.errSize : t.errType);
      setPhase("error");
      recordFailure(bad, Date.now(), [fileA, fileB]);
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
    // The visitor's previous job ends here with the action that started this
    // one: the same input again is "retry", other input is "another".
    const signature = inputSignature(fileA, fileB);
    resolveJob(signature === lastInputSigRef.current ? "retry" : "another");
    lastInputSigRef.current = signature;
    jobRunRef.current = { startedAt: started, fmt: [fileExt(fileA), fileExt(fileB)].filter(Boolean).join("+") };
    const startProps: EventProps = { attempt_id: attemptId(), source: "upload" };
    if (taskStartedRef.current) startProps.retry = true;
    taskStartedRef.current = true;
    trackEvent("task_start", startProps);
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
      if (!taskCompleteSentRef.current) {
        taskCompleteSentRef.current = true;
        trackEvent("task_complete", { attempt_id: attemptId(), duration_ms: Date.now() - started, input_seconds: Math.round(rendered.duration) });
      }
      jobPendingRef.current = {
        outcome: "ok",
        ms: Date.now() - started,
        durS: Math.round(Math.max(songA.seconds, songB.seconds)),
        fmt: jobRunRef.current?.fmt ?? "",
      };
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
      setPhase("error");
      setError(problem ? problemText(problem) : t.errGeneric);
      setResult(null);
      recordFailure(problem ?? "render_failed", started, [fileA, fileB]);
    }
  }

  function stop() {
    const run = jobRunRef.current;
    if (run) {
      jobPendingRef.current = {
        outcome: "stopped",
        ms: Math.max(0, Date.now() - run.startedAt),
        durS: Math.round(Math.max(slot1Ref.current?.song?.seconds ?? 0, slot2Ref.current?.song?.seconds ?? 0)),
        fmt: run.fmt,
      };
    }
    jobRef.current += 1;
    setPhase("error");
    setError(t.errStopped);
    setResult(null);
    audioRef.current?.pause();
    setPlaying(false);
  }

  function pageContext(): AudioContext {
    const existing = (window as unknown as { __smmCtx?: AudioContext }).__smmCtx;
    if (existing && existing.state !== "closed") return existing;
    const Ctx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    const ctx = new Ctx();
    (window as unknown as { __smmCtx?: AudioContext }).__smmCtx = ctx;
    return ctx;
  }

  async function togglePlay() {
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
        audio.muted = false;
        audio.defaultMuted = false;
        audio.volume = 1;
        resolveJob("play");
        void audio.play();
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

  function onSpeed(value: number) {
    resolveJob("adjust");
    setSpeed(value);
    setLiveSpeed(value);
    const audio = audioRef.current;
    if (audio) {
      audio.playbackRate = value;
      audio.preservesPitch = false;
    }
  }

  function onPitch(value: number) {
    const cents = Math.round(Math.max(PITCH_MIN, Math.min(PITCH_MAX, value)));
    resolveJob("adjust");
    setPitch(cents);
    setLivePitch(cents);
    const source = sourceRef.current;
    if (source) source.detune.value = cents;
  }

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
    setSlot1(null);
    setSlot2(null);
    setResult(null);
    setPhase("idle");
    setError("");
    setPlaying(false);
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
    resolveJob("download");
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
        data-shipsite-example-credit={EXAMPLE_CREDIT}
        onClick={() => void loadExample()}
      >
        {t.loadExample}
      </button>
        <a className="example-credit" href="https://archive.org/details/jamendo-102911" target="_blank" rel="noreferrer">{EXAMPLE_CREDIT}</a>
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
            <Slider inputId="speed" label={t.tempo} min={0.5} max={2} step={0.01} value={speed} display={`${tempoShown}`} onChange={onSpeed} />
            <Slider inputId="pitch" label={t.pitch} min={PITCH_MIN} max={PITCH_MAX} step={1} value={pitch} display={`${pitch}`} unit={t.cents} onChange={onPitch} />
            <Slider inputId="level" label={t.level} min={0} max={100} value={shownLevel} display={`${shownLevel}`} onChange={(value) => { resolveJob("adjust"); setLevel(value); }} />
          </div>
          <div className="row sliders">
            <Slider inputId="offset1" label={t.startFirst} min={0} max={Math.max(1, Math.floor(slot1?.song?.seconds ?? 1))} value={offset1} display={`${offset1}`} unit={t.seconds} onChange={(value) => { resolveJob("adjust"); setOffset1(value); }} />
            <Slider inputId="offset2" label={t.startSecond} min={0} max={Math.max(1, Math.floor(slot2?.song?.seconds ?? 1))} value={offset2} display={`${offset2}`} unit={t.seconds} onChange={(value) => { resolveJob("adjust"); setOffset2(value); }} />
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
