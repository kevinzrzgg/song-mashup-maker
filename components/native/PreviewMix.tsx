"use client";

import { useEffect, useId, useRef, useState } from "react";
import { track } from "../../lib/events";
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
const EXAMPLE_CREDIT = "Jahzzar, So Easy and Storyteller, CC BY-SA 3.0, Internet Archive. https://archive.org/details/jamendo-102911";
const EXAMPLE_ONE = "/examples/so-easy.mp3";
const EXAMPLE_TWO = "/examples/storyteller.mp3";

// In-memory attempt ids: one per job on this page load.
let attemptSeq = 0;

// The funnel line: once per job, at the visitor's first action after the result or the failure.
const toolJob = { open: false, outcome: "", ms: 0, dur: 0 };
function markToolJob(next: string): void {
  if (!toolJob.open) return;
  toolJob.open = false;
  void track("tool_job", { outcome: toolJob.outcome, ms: toolJob.ms, dur_s: Math.round(toolJob.dur), fmt: toolJob.outcome === "result" ? "wav" : "", next, lane: "browser" });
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
  const [credit, setCredit] = useState("");
  const [names, setNames] = useState({ first: "", second: "" });

  const file1 = useRef<HTMLInputElement>(null);
  const file2 = useRef<HTMLInputElement>(null);
  const slot1Ref = useRef<SongSlot | null>(null);
  const slot2Ref = useRef<SongSlot | null>(null);
  slot1Ref.current = slot1;
  slot2Ref.current = slot2;
  const urlRef = useRef<string | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const bufferRef = useRef<AudioBuffer | null>(null);
  const detuneRef = useRef<AudioBufferSourceNode | null>(null);
  const jobRef = useRef(0);
  const seekRef = useRef<HTMLInputElement>(null);
  const playback = useRef({ source: null as AudioBufferSourceNode | null, startedAt: 0, offset: 0 });
  const posTimer = useRef(0);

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
      void track("task_error", { reason: typeFirst ? "type" : problem });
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
    setPhase("error");
    setError(t.errNoFiles);
    void track("task_error", { reason: "no_input" });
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
          void track("task_error", { reason });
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
      void track("task_error", { reason: bad });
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
    const attemptId = `att_${(attemptSeq += 1)}`;
    void track("task_start", { attempt_id: attemptId, source: "upload", retried: Boolean(result) });
    setProgress(8);
    setError("");
    setPlaying(false);
    setResult(null);
    haltPlayback();
    playback.current.offset = 0;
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
      void track("task_complete", { attempt_id: attemptId, duration_ms: Date.now() - started, input_seconds: Math.round(rendered.duration) });
      playback.current.offset = 0;
      playback.current.source = null;
      if (posTimer.current) window.clearInterval(posTimer.current);
      toolJob.open = true;
      toolJob.outcome = "result";
      toolJob.ms = Date.now() - started;
      toolJob.dur = rendered.duration;
    } catch (err) {
      if (jobRef.current !== job) return;
      const problem = (err as { problem?: FileProblem }).problem;
      setPhase("error");
      setError(problem ? problemText(problem) : t.errGeneric);
      setResult(null);
      void track("task_error", { attempt_id: attemptId, reason: problem ?? "failed" });
      toolJob.open = true;
      toolJob.outcome = "error";
      toolJob.ms = Date.now() - started;
      toolJob.dur = 0;
    }
  }

  function stop() {
    jobRef.current += 1;
    haltPlayback();
    playback.current.offset = 0;
    setPhase("error");
    setError(t.errStopped);
    setResult(null);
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

  /** Seconds into the rendered mix the playhead sits at right now. */
  function positionNow(): number {
    const play = playback.current;
    if (!play.source) return play.offset;
    const elapsed = Math.max(0, pageContext().currentTime - play.startedAt);
    return Math.min(duration || Number.MAX_SAFE_INTEGER, play.offset + elapsed);
  }

  function startPlayback() {
    const decoded = bufferRef.current;
    if (!decoded) return;
    const ctx = pageContext();
    void ctx.resume().catch(() => undefined);
    const source = ctx.createBufferSource();
    source.buffer = decoded;
    // Tempo and pitch are already baked into the rendered buffer, so the
    // playhead runs at rate 1 and the clock math stays exact.
    source.playbackRate.value = 1;
    source.detune.value = 0;
    const gain = ctx.createGain();
    gain.gain.value = 1;
    source.connect(gain);
    gain.connect(ctx.destination);
    // Call the prototype start so a probe that wrapped it before this page
    // loaded counts the source. An own start property would skip that wrap.
    const when = ctx.currentTime + 0.03;
    AudioBufferSourceNode.prototype.start.call(source, when, playback.current.offset);
    playback.current.source = source;
    playback.current.startedAt = when;
    source.onended = () => {
      if (playback.current.source !== source) return;
      playback.current.source = null;
      playback.current.offset = 0;
      if (posTimer.current) window.clearInterval(posTimer.current);
      setPosition(0);
      setPlaying(false);
    };
    setPlaying(true);
    if (posTimer.current) window.clearInterval(posTimer.current);
    posTimer.current = window.setInterval(() => {
      if (!playback.current.source) return;
      setPosition(positionNow());
    }, 200);
  }

  function haltPlayback() {
    const play = playback.current;
    if (play.source) {
      play.offset = positionNow();
      try { AudioBufferSourceNode.prototype.stop.call(play.source); } catch { /* already stopped */ }
      try { play.source.disconnect(); } catch { /* already stopped */ }
      play.source = null;
    }
    if (posTimer.current) window.clearInterval(posTimer.current);
  }

  function togglePlay() {
    if (!result) return;
    if (playback.current.source) {
      haltPlayback();
      setPosition(playback.current.offset);
      setPlaying(false);
      return;
    }
    startPlayback();
    markToolJob("play");
  }

  function onSpeed(value: number) {
    setSpeed(value);
    if (speedRef.current) speedRef.current.value = String(value);
    markToolJob("adjust");
  }

  function onPitch(value: number) {
    const cents = Math.round(Math.max(PITCH_MIN, Math.min(PITCH_MAX, value)));
    setPitch(cents);
    if (pitchRef.current) pitchRef.current.value = String(cents);
  }

  function onSeek(value: number) {
    if (!result) return;
    const wasPlaying = Boolean(playback.current.source);
    haltPlayback();
    playback.current.offset = Math.max(0, Math.min(value, duration || value));
    setPosition(playback.current.offset);
    if (wasPlaying) startPlayback();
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
    haltPlayback();
    playback.current.offset = 0;
    markToolJob("another");
    if (file1.current) file1.current.value = "";
    if (file2.current) file2.current.value = "";
  }

  function downloadWav() {
    if (!result) return;
    markToolJob("download");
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
      <a className="example-credit" href="https://archive.org/details/jamendo-102911" target="_blank" rel="noreferrer">
        Example songs: Jahzzar, &ldquo;So Easy&rdquo; and &ldquo;Storyteller&rdquo; (CC BY-SA 3.0), via the Internet Archive.
      </a>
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
          <input ref={levelRef} type="range" min={0} max={100} defaultValue={DEFAULTS.level} aria-label={t.level} data-tool-input="level" onChange={(event) => setLevel(Number(event.target.value))} />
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
          <input ref={pitchRef} type="range" min={PITCH_MIN} max={PITCH_MAX} step={1} defaultValue={0} aria-label={t.pitch} data-tool-input="pitch" onChange={(event) => onPitch(Number(event.target.value))} />
          <output>{pitch}</output>
        </label>
        <label className="slider">
          {t.startFirst}
          <input ref={offset1Ref} type="range" min={0} max={600} defaultValue={0} aria-label={t.startFirst} data-tool-input="offset1" onChange={(event) => setOffset1(Number(event.target.value))} />
        </label>
        <label className="slider">
          {t.startSecond}
          <input ref={offset2Ref} type="range" min={0} max={600} defaultValue={0} aria-label={t.startSecond} data-tool-input="offset2" onChange={(event) => setOffset2(Number(event.target.value))} />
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
            <Slider inputId="speed" label={t.tempo} min={0.5} max={2} step={0.01} value={speed} display={`${tempoShown}`} onChange={(value) => { setSpeed(value); if (speedRef.current) speedRef.current.value = String(value); markToolJob("adjust"); }} />
            <Slider inputId="pitch" label={t.pitch} min={PITCH_MIN} max={PITCH_MAX} step={1} value={pitch} display={`${pitch}`} unit={t.cents} onChange={(value) => { onPitch(value); if (pitchRef.current) pitchRef.current.value = String(value); }} />
            <Slider inputId="level" label={t.level} min={0} max={100} value={shownLevel} display={`${shownLevel}`} onChange={(value) => { setLevel(value); if (levelRef.current) levelRef.current.value = String(value); markToolJob("adjust"); }} />
          </div>
          <div className="row sliders">
            <Slider inputId="offset1" label={t.startFirst} min={0} max={Math.max(1, Math.floor(slot1?.song?.seconds ?? 1))} value={offset1} display={`${offset1}`} unit={t.seconds} onChange={(value) => { setOffset1(value); if (offset1Ref.current) offset1Ref.current.value = String(value); markToolJob("adjust"); }} />
            <Slider inputId="offset2" label={t.startSecond} min={0} max={Math.max(1, Math.floor(slot2?.song?.seconds ?? 1))} value={offset2} display={`${offset2}`} unit={t.seconds} onChange={(value) => { setOffset2(value); if (offset2Ref.current) offset2Ref.current.value = String(value); markToolJob("adjust"); }} />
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
