"use client";

// The mixer: one frame, one path — two files in, one mix out, download free.
// Controls carry the spec's data-tool-input hooks; QA drives the tool through
// them. The paid lane (cloud separation) is the Pro add-on, offered only at
// the wait, the export and the size limit — never as a gate on free use.

import { useCallback, useEffect, useRef, useState } from "react";
import { SiteEvents } from "@/components/SiteEvents";
import { entryOffer, LimitCard, OfferCard, WaitCompare } from "@/components/Paywall";
import { useAccount } from "@/components/AccountArea";
import { formatMessage, uiStringsFor, type UiStrings } from "@/lib/ui-strings";
import {
  analyzePair,
  bufferToMp3,
  bufferToWav,
  checkFile,
  creditLine,
  decodeSong,
  formatClock,
  renderMix,
  type DecodedSong,
  type FileProblem,
  type MixMode,
  type MixSettings,
} from "./mix-engine";

type Well = {
  file: File | null;
  song: DecodedSong | null;
  problem: FileProblem | null;
};

const emptyWell = (): Well => ({ file: null, song: null, problem: null });

const join = (...names: Array<string | false | null | undefined>) => names.filter(Boolean).join(" ");

const AUDIO_ACCEPT = ".mp3,.wav,audio/mpeg,audio/wav,audio/x-wav";

/** TODO(names): keep in step with scripts/fetch-examples.mjs */
const EXAMPLES = ["/examples/mashup-a.mp3", "/examples/mashup-b.mp3"];

const hiddenInput = { position: "absolute", width: 1, height: 1, opacity: 0, overflow: "hidden", clipPath: "inset(50%)" } as const;

export function PreviewMix({ t = uiStringsFor("en") }: { t?: UiStrings }) {
  const account = useAccount();
  const paid = account.status === "signed-in" && account.plan !== "free";

  const [wells, setWells] = useState<[Well, Well]>([emptyWell(), emptyWell()]);
  const [balance, setBalance] = useState(50);
  const [tempo, setTempo] = useState(100);
  const [pitch, setPitch] = useState(0);
  const [blend, setBlend] = useState<MixMode>("overlay");
  const [offsets, setOffsets] = useState<[number, number]>([0, 0]);
  const [phase, setPhase] = useState<"idle" | "working" | "ready" | "error">("idle");
  const [progress, setProgress] = useState(0);
  const [stage, setStage] = useState("");
  const [status, setStatus] = useState<{ text: string; kind: "error" | "notice" } | null>(null);
  const [pairNotice, setPairNotice] = useState<string | null>(null);
  const [highlight, setHighlight] = useState<0 | 1 | null>(null);
  const [result, setResult] = useState<{ url: string; peaks: number[]; duration: number } | null>(null);
  const [playing, setPlaying] = useState(false);
  const [position, setPosition] = useState(0);
  const [exporting, setExporting] = useState<"" | "wav" | "mp3">("");
  const [waitShown, setWaitShown] = useState(false);
  const [waitDismissed, setWaitDismissed] = useState(false);
  const [offerShown, setOfferShown] = useState(false);
  const [dragOver, setDragOver] = useState(false);
  const [copied, setCopied] = useState(false);

  const audioRef = useRef<HTMLAudioElement | null>(null);
  const ctxRef = useRef<AudioContext | null>(null);
  const fullRef = useRef<AudioBuffer | null>(null);
  const startedRef = useRef(0);

  const first = wells[0]?.song ?? null;
  const second = wells[1]?.song ?? null;
  const ready = Boolean(first || second);
  const busy = phase === "working" || exporting !== "";
  const sizeLimitHit = wells.some((w) => w.problem === "size");
  const dataState = phase === "error" || status?.kind === "error" ? "error" : phase === "ready" ? "success" : phase;

  const ensureCtx = () => {
    if (!ctxRef.current) ctxRef.current = new AudioContext();
    return ctxRef.current;
  };

  const setWell = useCallback((index: 0 | 1, well: Well) => {
    setWells((prev) => {
      const next: [Well, Well] = [prev[0], prev[1]];
      next[index] = well;
      return next;
    });
    fullRef.current = null;
  }, []);

  const apply = useCallback(
    async (index: 0 | 1, file: File) => {
      const problem = checkFile(file);
      if (problem === "size" || problem === "type") {
        setWell(index, { file, song: null, problem });
        setStatus({ text: problem === "size" ? t.errSize : t.errType, kind: "error" });
        return;
      }
      setWell(index, { file, song: null, problem: null });
      setStatus(null);
      try {
        const song = await decodeSong(file, ensureCtx());
        setWell(index, { file, song, problem: null });
      } catch (error) {
        const p: FileProblem = (error as { problem?: FileProblem }).problem ?? "corrupt";
        setWell(index, { file, song: null, problem: p });
        setStatus({
          text: p === "length" ? t.errLength : p === "size" ? t.errSize : p === "type" ? t.errType : t.errCorrupt,
          kind: "error",
        });
      }
    },
    [setWell, t],
  );

  const takeFiles = (list: File[]) => {
    if (list.length === 0) return;
    if (list.length >= 2) {
      void apply(0, list[0]);
      void apply(1, list[1]);
      return;
    }
    const target: 0 | 1 = !wells[0].file ? 0 : !wells[1].file ? 1 : 0;
    void apply(target, list[0]);
  };

  const onMainChange = (event: React.ChangeEvent<HTMLInputElement>) => {
    const files = event.target.files;
    event.target.value = "";
    if (!files || files.length === 0) return;
    takeFiles(Array.from(files));
  };

  const onDrop = (event: React.DragEvent) => {
    event.preventDefault();
    setDragOver(false);
    takeFiles(Array.from(event.dataTransfer.files));
  };

  const swapWells = () => {
    setWells((prev) => [prev[1], prev[0]]);
    fullRef.current = null;
  };

  // Pair notice: both songs still play together; the reason says why a pair
  // may not sit right, in plain words.
  useEffect(() => {
    const a = wells[0]?.song;
    const b = wells[1]?.song;
    if (!a || !b) {
      setPairNotice(null);
      return;
    }
    const reason = analyzePair(a, b);
    setPairNotice(reason ? (reason.reason === "beat" ? t.stopBeat : reason.reason === "tempo" ? t.stopTempo : t.stopKey) : null);
  }, [wells, t]);

  const mixSettings = (): MixSettings => ({
    mode: blend,
    balance,
    tempo,
    pitch,
    offset1: offsets[0],
    offset2: offsets[1],
  });

  const showPreview = useCallback(
    async (markWorking: boolean) => {
      const a = wells[0]?.song ?? wells[1]?.song;
      const b = wells[0]?.song && wells[1]?.song ? wells[1].song : null;
      if (!a) return;
      startedRef.current = performance.now();
      if (markWorking) {
        setPhase("working");
        setStage(t.stageMix);
        setProgress(0.05);
      }
      try {
        const res = await renderMix(a, b, mixSettings(), (r) => setProgress(Math.max(0.05, r)), false);
        const blob = bufferToWav(res.buffer);
        const url = URL.createObjectURL(blob);
        setResult((prev) => {
          if (prev) URL.revokeObjectURL(prev.url);
          return { url, peaks: res.peaks, duration: res.duration };
        });
        setPosition(0);
        setPlaying(false);
        setProgress(1);
        setStage(t.stageReady);
        setPhase("ready");
        setStatus(null);
      } catch {
        if (markWorking) {
          setPhase("error");
          setStatus({ text: t.errGeneric, kind: "error" });
        }
      }
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [wells, blend, balance, tempo, pitch, offsets, t],
  );

  const start = () => {
    if (busy) return;
    if (!ready) {
      setHighlight(first ? 1 : 0);
      setStatus({ text: t.errMissing, kind: "error" });
      return;
    }
    setHighlight(null);
    setStatus(null);
    void showPreview(true);
  };

  // A changed setting re-renders the preview the visitor is listening to.
  useEffect(() => {
    fullRef.current = null;
    if (phase !== "ready" || !ready) return;
    const id = window.setTimeout(() => void showPreview(false), 450);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [balance, tempo, pitch, blend, offsets, phase, wells]);

  // Soft wait offer: only while a render is actually taking time.
  useEffect(() => {
    if (phase !== "working") {
      setWaitShown(false);
      return;
    }
    const id = window.setTimeout(() => setWaitShown(true), 3000);
    return () => window.clearTimeout(id);
  }, [phase]);

  const waitFree = (() => {
    const elapsed = (performance.now() - startedRef.current) / 1000;
    if (progress > 0.2) return Math.max(2, Math.round((elapsed * (1 - progress)) / progress));
    return Math.max(5, Math.round(elapsed + 15));
  })();

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) void audio.play();
    else audio.pause();
  };

  const seekTo = (seconds: number) => {
    const audio = audioRef.current;
    if (!audio || !result) return;
    audio.currentTime = Math.max(0, Math.min(result.duration, seconds));
    setPosition(audio.currentTime);
  };

  const onWaveClick = (event: React.MouseEvent) => {
    if (!result) return;
    const rect = event.currentTarget.getBoundingClientRect();
    const fraction = (event.clientX - rect.left) / Math.max(1, rect.width);
    seekTo(fraction * result.duration);
  };

  const onWaveKey = (event: React.KeyboardEvent) => {
    if (!result) return;
    if (event.key === "ArrowRight") seekTo((audioRef.current?.currentTime ?? 0) + 5);
    else if (event.key === "ArrowLeft") seekTo((audioRef.current?.currentTime ?? 0) - 5);
  };

  const triggerDownload = (blob: Blob, name: string) => {
    const anchor = document.createElement("a");
    anchor.href = URL.createObjectURL(blob);
    anchor.download = name;
    anchor.click();
    window.setTimeout(() => URL.revokeObjectURL(anchor.href), 10000);
  };

  const download = async (kind: "wav" | "mp3") => {
    if (!result || exporting) return;
    setExporting(kind);
    setStatus(null);
    try {
      let buffer = fullRef.current;
      if (!buffer) {
        const a = wells[0]?.song ?? wells[1]?.song;
        const b = wells[0]?.song && wells[1]?.song ? wells[1].song : null;
        if (!a) return;
        const res = await renderMix(a, b, mixSettings(), undefined, true);
        buffer = res.buffer;
        fullRef.current = buffer;
      }
      const blob = kind === "wav" ? bufferToWav(buffer) : await bufferToMp3(buffer);
      const base = (wells[0]?.song?.name ?? "mix").replace(/\.[^.]+$/, "").replace(/[^\w-]+/g, "-") || "mix";
      triggerDownload(blob, `${base}-mashup.${kind}`);
      setOfferShown(true);
    } catch {
      setStatus({ text: t.errGeneric, kind: "error" });
    }
    setExporting("");
  };

  const copyCredit = async () => {
    try {
      await navigator.clipboard.writeText(creditLine(wells[0]?.song?.name ?? "", wells[1]?.song?.name ?? ""));
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2500);
    } catch {
      setStatus({ text: t.errGeneric, kind: "error" });
    }
  };

  const loadExample = async () => {
    setStatus(null);
    try {
      const [a, b] = await Promise.all(EXAMPLES.map(async (path) => {
        const res = await fetch(path);
        if (!res.ok) throw new Error("example-missing");
        const blob = await res.blob();
        return new File([blob], path.split("/").pop() ?? "example.mp3", { type: "audio/mpeg" });
      }));
      void apply(0, a);
      void apply(1, b);
    } catch {
      setStatus({ text: t.errGeneric, kind: "notice" });
    }
  };

  const offer = entryOffer();
  const offerVisible = offerShown && !paid;

  return (
    <section id="tool" className="mix" aria-label={t.toolLabel} data-capability="browser" data-operation="mashup" data-state={dataState}>
      <SiteEvents />
      <div className="mix-frame">
        <div className={join("mix-drop", dragOver && "is-over")}>
          <p className="mix-drop-title">{t.dropLabel}</p>
          <label className="ss-secondary mix-drop-btn">
            {t.chooseFile}
            <input
              type="file"
              accept={AUDIO_ACCEPT}
              multiple
              data-tool-input="tracks"
              className="ss-file-input"
              onChange={onMainChange}
            />
          </label>
          <p className="mix-drop-hint">{t.dropHint}</p>
        </div>
        <div className="mix-body">
          <div className="mix-side">
            <div className={join("mix-ch", highlight === 0 && "is-empty")} data-ch="a">
              <div className="mix-ch-head">
                <h3 className="mix-ch-title">{t.well1Title}</h3>
                {first && second ? (
                  <button type="button" className="ss-link mix-swap" onClick={swapWells}>
                    {t.swap}
                  </button>
                ) : null}
              </div>
              {first ? (
                <>
                  <p className="mix-ch-name">{first.name}</p>
                  <p className="mix-ch-meta">
                    {formatMessage(t.songMeta, {
                      clock: formatClock(first.seconds),
                      bpm: first.bpm ? String(Math.round(first.bpm)) : "—",
                      key: first.key ?? "—",
                    })}
                  </p>
                </>
              ) : (
                <p className="mix-ch-meta">{t.well1Hint}</p>
              )}
              <label className="ss-link mix-ch-pick">
                {first ? t.replaceFile : t.chooseFile}
                <input
                  type="file"
                  accept={AUDIO_ACCEPT}
                  aria-label={`${first ? t.replaceFile : t.chooseFile}: ${t.well1Title}`}
                  className="ss-file-input"
                  style={hiddenInput}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) void apply(0, f);
                  }}
                />
              </label>
            </div>
            <div className={join("mix-ch", highlight === 1 && "is-empty")} data-ch="b">
              <div className="mix-ch-head">
                <h3 className="mix-ch-title">{t.well2Title}</h3>
              </div>
              {second ? (
                <>
                  <p className="mix-ch-name">{second.name}</p>
                  <p className="mix-ch-meta">
                    {formatMessage(t.songMeta, {
                      clock: formatClock(second.seconds),
                      bpm: second.bpm ? String(Math.round(second.bpm)) : "—",
                      key: second.key ?? "—",
                    })}
                  </p>
                </>
              ) : (
                <p className="mix-ch-meta">{t.well2Hint}</p>
              )}
              <label className="ss-link mix-ch-pick">
                {second ? t.replaceFile : t.chooseFile}
                <input
                  type="file"
                  accept={AUDIO_ACCEPT}
                  aria-label={`${second ? t.replaceFile : t.chooseFile}: ${t.well2Title}`}
                  className="ss-file-input"
                  style={hiddenInput}
                  onChange={(e) => {
                    const f = e.target.files?.[0];
                    e.target.value = "";
                    if (f) void apply(1, f);
                  }}
                />
              </label>
            </div>
            <div className="knobs">
              <div className="field">
                <label htmlFor="mix-balance">{t.balance}</label>
                <input
                  id="mix-balance"
                  type="range"
                  min={0}
                  max={100}
                  step={1}
                  value={balance}
                  data-tool-input="balance"
                  aria-label={t.balance}
                  onChange={(e) => setBalance(Number(e.target.value))}
                />
                <output htmlFor="mix-balance">{balance}</output>
              </div>
              <div className="field">
                <label htmlFor="mix-tempo">{t.tempo}</label>
                <input
                  id="mix-tempo"
                  type="range"
                  min={50}
                  max={200}
                  step={1}
                  value={tempo}
                  data-tool-input="tempo"
                  aria-label={t.tempo}
                  onChange={(e) => setTempo(Number(e.target.value))}
                />
                <output htmlFor="mix-tempo">{tempo}%</output>
              </div>
              <div className="field">
                <label htmlFor="mix-pitch">{t.pitch}</label>
                <input
                  id="mix-pitch"
                  type="range"
                  min={-1200}
                  max={1200}
                  step={10}
                  value={pitch}
                  data-tool-input="pitch"
                  aria-label={t.pitch}
                  onChange={(e) => setPitch(Number(e.target.value))}
                />
                <output htmlFor="mix-pitch">{pitch}¢</output>
              </div>
              <div className="field">
                <label htmlFor="mix-blend">{t.blendLabel}</label>
                <select
                  id="mix-blend"
                  className="mix-select"
                  data-tool-input="blend"
                  value={blend}
                  onChange={(e) => setBlend(e.target.value as MixMode)}
                >
                  <option value="overlay">{t.modeOverlay}</option>
                  <option value="sequence">{t.modeSequence}</option>
                </select>
              </div>
            </div>
            <div className="ss-action">
              <button
                type="button"
                className="ss-primary mix-start"
                data-tool-primary=""
                onClick={start}
                aria-disabled={!ready || undefined}
              >
                {ready ? t.hearMix : t.addBoth}
              </button>
              {!ready ? <p className="ss-hint">{t.errMissing}</p> : null}
            </div>
          </div>
          <div className="mix-res">
            <p className={join("mix-status", status?.kind === "error" && "is-error")} data-tool-status role="status">
              {status?.text}
            </p>
            {pairNotice ? <p className="mix-pair">{pairNotice}</p> : null}
            {sizeLimitHit ? (
              <LimitCard
                offer={offer}
                title={t.errSize}
                limit={{ free: 50, paid: 100, unit: "MB" }}
                freeLabel={t.limitFreeLabel}
                paidLabel={t.limitPaidLabel}
                workaround={t.limitWorkaround}
              />
            ) : null}
            {phase === "working" ? (
              <div className="mix-working">
                <p className="mix-stage">{stage}</p>
                <div
                  className="mix-progress"
                  role="progressbar"
                  aria-valuemin={0}
                  aria-valuemax={100}
                  aria-valuenow={Math.round(progress * 100)}
                >
                  <span className="mix-progress-fill" style={{ width: `${Math.max(4, Math.round(progress * 100))}%` }} />
                </div>
                {waitShown && !waitDismissed ? (
                  <WaitCompare
                    offer={offer}
                    title={t.workingLabel}
                    freeSeconds={waitFree}
                    paidSeconds={60}
                    freeLabel={t.waitFreeLabel}
                    paidLabel={t.waitPaidLabel}
                    dismissLabel={t.waitDismiss}
                  />
                ) : null}
              </div>
            ) : null}
            {result ? (
              <div className="mix-result" data-tool-output="">
                <p className="mix-res-lead">
                  {t.resultLead} <span>{formatMessage(t.resultBalance, { balance: String(balance) })}</span>
                </p>
                <div
                  className="mix-wave"
                  role="slider"
                  tabIndex={0}
                  aria-label={t.seek}
                  aria-valuemin={0}
                  aria-valuemax={Math.round(result.duration)}
                  aria-valuenow={Math.round(position)}
                  aria-valuetext={formatClock(position)}
                  onClick={onWaveClick}
                  onKeyDown={onWaveKey}
                >
                  {result.peaks.map((peak, index) => {
                    const played = index / Math.max(1, result.peaks.length) < position / Math.max(0.5, result.duration);
                    return (
                      <span
                        key={index}
                        className={join("mix-bar", played && "is-played")}
                        style={{ height: `${Math.max(6, Math.round(peak * 100))}%` }}
                      />
                    );
                  })}
                </div>
                <div className="mix-transport">
                  <button
                    type="button"
                    className="mix-play"
                    onClick={togglePlay}
                    aria-label={playing ? t.pause : t.play}
                    data-playing={playing ? "" : undefined}
                  >
                    <svg viewBox="0 0 24 24" aria-hidden="true" className="mix-play-icon">
                      {playing ? <path d="M8 5h3.4v14H8zM12.6 5H16v14h-3.4z" /> : <path d="M8 5l11 7-11 7z" />}
                    </svg>
                    <span>{playing ? t.pause : t.play}</span>
                  </button>
                  <span className="mix-clock">
                    <output>{formatClock(position)}</output> / {formatClock(result.duration)}
                  </span>
                </div>
                <audio
                  ref={audioRef}
                  src={result.url}
                  preload="auto"
                  style={hiddenInput}
                  onPlay={() => setPlaying(true)}
                  onPause={() => setPlaying(false)}
                  onTimeUpdate={() => setPosition(audioRef.current?.currentTime ?? 0)}
                  onEnded={() => {
                    setPlaying(false);
                    setPosition(0);
                  }}
                />
                <div className="mix-downloads">
                  <button
                    type="button"
                    className="ss-primary mix-dl"
                    aria-busy={exporting === "wav" || undefined}
                    onClick={() => void download("wav")}
                  >
                    {exporting === "wav" ? t.workingLabel : t.downloadWav}
                  </button>
                  <button
                    type="button"
                    className="ss-secondary mix-dl"
                    aria-busy={exporting === "mp3" || undefined}
                    onClick={() => void download("mp3")}
                  >
                    {exporting === "mp3" ? t.workingLabel : t.downloadMp3}
                  </button>
                </div>
                <p className="mix-credit">
                  <span>{creditLine(wells[0]?.song?.name ?? "", wells[1]?.song?.name ?? "")}</span>
                  <button type="button" className="ss-link" onClick={() => void copyCredit()}>
                    {copied ? t.creditCopied : t.copyCredit}
                  </button>
                </p>
                {offerVisible ? (
                  <OfferCard
                    offer={offer}
                    moment="export"
                    title={t.exportGateTitle}
                    bullets={[t.exportGatePoint]}
                  />
                ) : null}
              </div>
            ) : null}
          </div>
        </div>
        <div className="more-row">
          <details className="ss-tool-more">
            <summary>{t.moreOptions}</summary>
            <div className="ss-tool-part">
              <div className="field opt-slider">
                <label htmlFor="mix-offset1">{t.startFirst}</label>
                <input
                  id="mix-offset1"
                  type="range"
                  min={0}
                  max={60}
                  step={0.5}
                  value={offsets[0]}
                  aria-label={t.startFirst}
                  onChange={(e) => setOffsets(([o1]) => [Number(e.target.value), o1])}
                />
                <output htmlFor="mix-offset1">{offsets[0].toFixed(1)}s</output>
              </div>
              <div className="field opt-slider">
                <label htmlFor="mix-offset2">{t.startSecond}</label>
                <input
                  id="mix-offset2"
                  type="range"
                  min={0}
                  max={60}
                  step={0.5}
                  value={offsets[1]}
                  aria-label={t.startSecond}
                  onChange={(e) => setOffsets(([, o2]) => [o2, Number(e.target.value)])}
                />
                <output htmlFor="mix-offset2">{offsets[1].toFixed(1)}s</output>
              </div>
            </div>
          </details>
          <button type="button" className="ss-link more-example" onClick={() => void loadExample()}>
            {t.loadExample}
          </button>
        </div>
      </div>
    </section>
  );
}
