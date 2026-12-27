import { useCallback, useEffect, useRef, useState } from "react";
import { Headphones, Pause, Play, RotateCcw, RotateCw, Volume2, VolumeX } from "lucide-react";
import { cn } from "@/aoh/lib/utils";
import { formatTime } from "@/aoh/lib/multimedia";

const SPEEDS = [0.75, 1, 1.25, 1.5, 1.75, 2];

export interface AudioPlayerProps {
  src: string;
  title: string;
  description?: string | null;
  initialTime?: number;
  onProgress?: (seconds: number, duration: number) => void;
  onComplete?: () => void;
  className?: string;
}

/** Audio lesson player with resume, speed, skip, volume and completion tracking. */
export default function AudioPlayer({ src, title, description, initialTime = 0, onProgress, onComplete, className }: AudioPlayerProps) {
  const audioRef = useRef<HTMLAudioElement>(null);
  const resumedRef = useRef(false);
  const lastSaveRef = useRef(0);
  const completedRef = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [rate, setRate] = useState(1);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [error, setError] = useState("");
  const [resumeNotice, setResumeNotice] = useState("");

  useEffect(() => {
    resumedRef.current = false;
    lastSaveRef.current = 0;
    completedRef.current = false;
    setPlaying(false);
    setCurrent(0);
    setDuration(0);
    setError("");
    setResumeNotice("");
    setRate(1);
    setVolume(1);
    setMuted(false);
  }, [src]);

  const report = useCallback((force = false) => {
    const audio = audioRef.current;
    if (!audio || !Number.isFinite(audio.duration)) return;
    const now = Date.now();
    if (!force && now - lastSaveRef.current < 4000) return;
    lastSaveRef.current = now;
    onProgress?.(audio.currentTime, audio.duration || 0);
  }, [onProgress]);

  const togglePlay = () => {
    const audio = audioRef.current;
    if (!audio) return;
    if (audio.paused) void audio.play().catch(() => setError("Your browser blocked playback. Press play again."));
    else audio.pause();
  };

  const seekBy = (delta: number) => {
    const audio = audioRef.current;
    if (!audio) return;
    audio.currentTime = Math.max(0, Math.min((audio.duration || 0) - 0.2, audio.currentTime + delta));
  };

  return (
    <div className={cn("overflow-hidden rounded-2xl border border-emerald-900/10 bg-gradient-to-br from-emerald-950 via-emerald-900 to-slate-950 p-4 text-white shadow-lg sm:p-6", className)}>
      <audio
        ref={audioRef}
        key={src}
        src={src}
        preload="metadata"
        onLoadedMetadata={(e) => {
          const audio = e.currentTarget;
          setDuration(audio.duration || 0);
          if (!resumedRef.current && initialTime > 2 && initialTime < (audio.duration || Infinity) - 3) {
            audio.currentTime = initialTime;
            setCurrent(initialTime);
            setResumeNotice(`Resumed from ${formatTime(initialTime)}`);
            window.setTimeout(() => setResumeNotice(""), 4500);
          }
          resumedRef.current = true;
        }}
        onTimeUpdate={(e) => { setCurrent(e.currentTarget.currentTime); report(); }}
        onPlay={() => setPlaying(true)}
        onPause={() => { setPlaying(false); report(true); }}
        onEnded={() => {
          setPlaying(false);
          const audio = audioRef.current;
          if (audio) onProgress?.(audio.duration || 0, audio.duration || 0);
          if (!completedRef.current) { completedRef.current = true; onComplete?.(); }
        }}
        onError={() => setError("This audio file could not be loaded. Check the file format and try again.")}
      />

      <div className="flex items-start gap-3 sm:gap-4">
        <div className={cn("flex h-14 w-14 shrink-0 items-center justify-center rounded-2xl bg-amber-400 text-emerald-950 shadow-lg sm:h-16 sm:w-16", playing && "aoh-audio-pulse")}>
          <Headphones className="h-7 w-7" />
        </div>
        <div className="min-w-0 flex-1">
          <p className="text-[11px] font-bold uppercase tracking-[0.18em] text-amber-300">Audio lesson</p>
          <h3 className="mt-0.5 text-base font-bold leading-snug sm:text-lg">{title}</h3>
          {description && <p className="mt-1 line-clamp-2 text-xs leading-5 text-emerald-100/75">{description}</p>}
          {resumeNotice && <p className="mt-1 text-xs font-semibold text-amber-200">{resumeNotice}</p>}
        </div>
        <button
          type="button"
          onClick={togglePlay}
          aria-label={playing ? "Pause audio" : "Play audio"}
          className="flex h-14 w-14 shrink-0 items-center justify-center rounded-full bg-white text-emerald-900 shadow-xl transition hover:scale-105 hover:bg-amber-200 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-amber-300 sm:h-16 sm:w-16"
        >
          {playing ? <Pause className="h-6 w-6" fill="currentColor" /> : <Play className="ml-1 h-6 w-6" fill="currentColor" />}
        </button>
      </div>

      {error && <p role="alert" className="mt-3 rounded-lg bg-rose-950/70 px-3 py-2 text-xs text-rose-100">{error}</p>}

      <div className="mt-5 flex items-center gap-2">
        <span className="w-11 text-right font-mono text-xs tabular-nums text-white/80">{formatTime(current)}</span>
        <input
          type="range"
          min={0}
          max={duration || 0}
          step={0.1}
          value={Math.min(current, duration || 0)}
          onChange={(e) => { const next = Number(e.target.value); if (audioRef.current) audioRef.current.currentTime = next; setCurrent(next); }}
          aria-label="Audio progress"
          className="h-1.5 flex-1 cursor-pointer accent-amber-400"
        />
        <span className="w-11 font-mono text-xs tabular-nums text-white/60">{formatTime(duration)}</span>
      </div>

      <div className="mt-4 flex flex-wrap items-center gap-2">
        <button type="button" onClick={() => seekBy(-10)} aria-label="Rewind 10 seconds" className="rounded-xl bg-white/10 p-2.5 text-white transition hover:bg-white/20"><RotateCcw className="h-4 w-4" /></button>
        <button type="button" onClick={togglePlay} aria-label={playing ? "Pause audio" : "Play audio"} className="rounded-xl bg-white/10 p-2.5 text-white transition hover:bg-white/20">
          {playing ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4" />}
        </button>
        <button type="button" onClick={() => seekBy(10)} aria-label="Forward 10 seconds" className="rounded-xl bg-white/10 p-2.5 text-white transition hover:bg-white/20"><RotateCw className="h-4 w-4" /></button>

        <span className="mx-1 h-6 w-px bg-white/15" aria-hidden="true" />

        <button
          type="button"
          onClick={() => { const a = audioRef.current; if (!a) return; a.muted = !a.muted; setMuted(a.muted); }}
          aria-label={muted ? "Unmute" : "Mute"}
          className="rounded-xl bg-white/10 p-2.5 text-white transition hover:bg-white/20"
        >
          {muted || volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
        </button>
        <input
          type="range"
          min={0}
          max={1}
          step={0.05}
          value={muted ? 0 : volume}
          onChange={(e) => { const next = Number(e.target.value); setVolume(next); setMuted(next === 0); if (audioRef.current) { audioRef.current.volume = next; audioRef.current.muted = next === 0; } }}
          aria-label="Volume"
          className="h-1 w-20 cursor-pointer accent-amber-400 sm:w-28"
        />

        <label className="ml-auto flex items-center gap-1.5 text-xs font-semibold text-white/75">
          <span className="hidden sm:inline">Speed</span>
          <select
            value={rate}
            onChange={(e) => { const next = Number(e.target.value); setRate(next); if (audioRef.current) audioRef.current.playbackRate = next; }}
            className="rounded-lg border border-white/15 bg-white/10 px-2 py-1.5 text-xs font-semibold text-white outline-none"
            aria-label="Playback speed"
          >
            {SPEEDS.map((s) => <option key={s} value={s} className="text-slate-900">{s}x</option>)}
          </select>
        </label>
      </div>
    </div>
  );
}
