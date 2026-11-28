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
  song: DecodedSong;
};

const DEFAULTS = { mode: "overlay" as MixMode, lead: "f1" as LeadId, level: 80, speed: 1, pitch: 0, offset1: 0, offset2: 0 };

export function PreviewMix({ t, paid }: { t: UiStrings; paid: boolean }) {
  const reactId = useId();
  const [slot1, setSlot1] = useState<SongSlot | null>(null);
  const [slot2, setSlot2] = useState<SongSlot | null>(null);
  const [drag, setDrag] = useState<1 | 2 | null>(null);
  const [more, setMore] = useState(false);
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
  const audioRef = useRef<HTMLAudioElement>(null);
  const urlRef = useRef<string | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const jobRef = useRef(0);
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

  async function takeFile(which: 1 | 2, file: File | undefined) {
    if (!file) return;
    const early = checkFile(file);
    if (early) {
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
      setPhase("idle");
      setError("");
      setResult(null);
      setPlaying(false);
    } catch (err) {
      const problem = (err as { problem?: FileProblem }).problem ?? "corrupt";
      setPhase("error");
      setError(problemText(problem));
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
    if (!slot1 || !slot2) {
      pointAtEmpty();
      return;
    }
    const job = jobRef.current + 1;
    jobRef.current = job;
    setPhase("working");
    setStage(t.stageDecode);
    setProgress(8);
    setError("");
    setPlaying(false);
    setResult(null);
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.removeAttribute("src");
    }
    try {
      setProgress(28);
      setStage(t.stageMix);
      const rendered = await renderMix(slot1.song, slot2.song, {
        mode, lead, level, speed, pitch, offset1, offset2,
      }, (ratio) => {
        if (jobRef.current === job) setProgress(Math.round(28 + ratio * 70));
      });
      if (jobRef.current !== job) return;
      if (urlRef.current) URL.revokeObjectURL(urlRef.current);
      const url = URL.createObjectURL(bufferToWav(rendered.buffer));
      urlRef.current = url;
      setNames({ first: slot1.song.name, second: slot2.song.name });
      setResult(rendered);
      setPosition(0);
      setProgress(100);
      setStage(t.stageReady);
      setPhase("ready");
      if (audioRef.current) {
        audioRef.current.src = url;
        audioRef.current.load();
      }
    } catch (err) {
      if (jobRef.current !== job) return;
      const problem = (err as { problem?: FileProblem }).problem;
      setPhase("error");
      setError(problem ? problemText(problem) : t.errGeneric);
      setResult(null);
    }
  }

  function stop() {
    jobRef.current += 1;
    setPhase("error");
    setError(t.errStopped);
    setResult(null);
    audioRef.current?.pause();
    setPlaying(false);
  }

  async function togglePlay() {
    const audio = audioRef.current;
    if (!audio || !result) return;
    if (audio.paused) {
      try {
        await audio.play();
        setPlaying(true);
      } catch {
        setPlaying(false);
      }
    } else {
      audio.pause();
      setPlaying(false);
    }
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
    if (!paid || !urlRef.current || !result) return;
    const link = document.createElement("a");
    link.href = urlRef.current;
    link.download = "preview-mix.wav";
    link.click();
  }

  const leadName = lead === "f1" ? t.louderFirst : t.louderSecond;
  const shownLevel = Math.round(level);
  const tempoShown = Math.round(speed * 100);
  const duration = result?.duration ?? 0;

  return (
    <section className="mix-card" aria-label={t.hearMix} data-tool="preview-mix" data-capability="preview-mix">
      <div className="wells">
        <Well
          title={t.well1Title}
          hint={t.well1Hint}
          choose={slot1 ? t.replaceFile : t.chooseFile}
          fileName={slot1?.song.name}
          readyLabel={t.fileReady}
          seconds={slot1 ? formatClock(slot1.song.seconds) : ""}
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
          fileName={slot2?.song.name}
          readyLabel={t.fileReady}
          seconds={slot2 ? formatClock(slot2.song.seconds) : ""}
          dragging={drag === 2}
          inputId={`${reactId}-f2`}
          inputRef={file2}
          onPick={(file) => void takeFile(2, file)}
          onDrag={(over) => setDrag(over ? 2 : null)}
          onDrop={(event) => onDrop(2, event)}
        />
      </div>

      <button type="button" className="more" aria-expanded={more} onClick={() => setMore((open) => !open)}>
        {more ? t.hideOptions : t.moreOptions}
      </button>
      <div className={more ? "options open" : "options"}>
        <label className="field" htmlFor={`${reactId}-mode`}>
          {t.howTheyPlay}
          <select
            id={`${reactId}-mode`}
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
            value={lead}
            data-tool-input="fwd"
            onChange={(event) => setLead(event.target.value as LeadId)}
          >
            <option value="f1">{t.louderFirst}</option>
            <option value="f2">{t.louderSecond}</option>
          </select>
        </label>
        <button type="button" className="btn btn-secondary" onClick={() => setLead((current) => (current === "f1" ? "f2" : "f1"))}>
          {t.swap}
        </button>
      </div>

      <div className="row">
        <button
          type="button"
          className="btn btn-primary"
          id="go"
          data-tool-primary=""
          aria-disabled={ready ? undefined : "true"}
          onClick={() => void mix()}
        >
          {primaryLabel}
        </button>
        {phase === "working" ? (
          <button type="button" className="more" onClick={stop}>{t.pause}</button>
        ) : null}
      </div>

      {phase === "error" && error ? <p className="err" role="alert">{error}</p> : null}

      {phase === "working" ? (
        <div className="progress" role="progressbar" aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} aria-label={stage}>
          <p>{stage}</p>
          <div className="meter"><span style={{ width: `${progress}%` }} /></div>
        </div>
      ) : null}

      {phase === "ready" && result ? (
        <div className="result" data-tool-output data-state="ready">
          <p>{t.resultLead} {leadName} {t.resultInFront} {t.levelWord} {shownLevel}.</p>
          <StackedWave peaks={result.peaks} />
          <audio
            ref={audioRef}
            preload="auto"
            onTimeUpdate={(event) => setPosition(event.currentTarget.currentTime)}
            onEnded={() => setPlaying(false)}
            onPlay={() => setPlaying(true)}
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
            <Slider label={t.tempo} min={50} max={200} value={tempoShown} display={`${tempoShown}`} onChange={(value) => setSpeed(value / 100)} />
            <Slider label={t.pitch} min={-12} max={12} value={pitch} display={`${pitch}`} unit={t.cents} onChange={setPitch} />
            <Slider label={t.level} min={0} max={100} value={shownLevel} display={`${shownLevel}`} onChange={setLevel} />
          </div>
          <div className="row sliders">
            <Slider label={t.startFirst} min={0} max={Math.max(1, Math.floor(slot1?.song.seconds ?? 1))} value={offset1} display={`${offset1}`} unit={t.seconds} onChange={setOffset1} />
            <Slider label={t.startSecond} min={0} max={Math.max(1, Math.floor(slot2?.song.seconds ?? 1))} value={offset2} display={`${offset2}`} unit={t.seconds} onChange={setOffset2} />
          </div>
          <p className="hint">{t.tempoNote} {t.pitchNote}</p>
          <div className="row">
            <button type="button" className="btn btn-primary" onClick={() => void mix()}>{t.replay}</button>
            <button type="button" className="more" onClick={reset}>{t.createAnother}</button>
            <button type="button" className="more" onClick={() => void copyCredit()}>{credit || t.copyCredit}</button>
            {paid ? (
              <button type="button" className="btn btn-secondary" onClick={downloadWav}>{t.downloadWav}</button>
            ) : (
              <a className="more" href="/pricing/">{t.downloadNeedsPlan}</a>
            )}
          </div>
          <p className="hint">{t.wavPaid}</p>
        </div>
      ) : null}
    </section>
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
        data-tool-input={inputId === "f1" ? "f1" : "f2"}
        onChange={(event) => onPick(event.target.files?.[0])}
      />
      <button type="button" className="btn btn-secondary" onClick={() => inputRef.current?.click()}>{choose}</button>
    </div>
  );
}

function Slider({
  label, min, max, value, display, unit, onChange,
}: {
  label: string;
  min: number;
  max: number;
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
        value={value}
        onChange={(event) => onChange(Number(event.target.value))}
      />
      <output>{display}{unit ? ` ${unit}` : ""}</output>
    </label>
  );
}

export function paidLine(t: UiStrings, price: string): string {
  return formatMessage(t.wavPaid, { price });
}

export { fileKind };
