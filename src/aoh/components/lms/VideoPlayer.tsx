import { useCallback, useEffect, useRef, useState } from "react";
import {
  Captions,
  CaptionsOff,
  Maximize,
  Minimize,
  Pause,
  PictureInPicture2,
  Play,
  RotateCcw,
  Volume2,
  VolumeX,
} from "lucide-react";
import { cn } from "@/aoh/lib/utils";
import { formatTime } from "@/aoh/lib/multimedia";

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];

export interface VideoPlayerProps {
  src: string;
  title: string;
  captionsUrl?: string | null;
  initialTime?: number;
  poster?: string;
  onProgress?: (seconds: number, duration: number) => void;
  onComplete?: () => void;
  className?: string;
}

/** Accessible MP4/WebM player with resume, speed, captions, PiP, full-screen and completion tracking. */
export default function VideoPlayer({
  src,
  title,
  captionsUrl,
  initialTime = 0,
  poster,
  onProgress,
  onComplete,
  className,
}: VideoPlayerProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const shellRef = useRef<HTMLDivElement>(null);
  const trackRef = useRef<HTMLTrackElement>(null);
  const resumedRef = useRef(false);
  const lastSaveRef = useRef(0);
  const completedRef = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [current, setCurrent] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const [fullscreen, setFullscreen] = useState(false);
  const [captionsOn, setCaptionsOn] = useState(Boolean(captionsUrl));
  const [resumeNotice, setResumeNotice] = useState("");
  const [error, setError] = useState("");
  const [waiting, setWaiting] = useState(false);

  // Reset state when the source changes.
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
    setCaptionsOn(Boolean(captionsUrl));
  }, [src, captionsUrl]);

  useEffect(() => {
    const onFullscreen = () => setFullscreen(document.fullscreenElement === shellRef.current);
    document.addEventListener("fullscreenchange", onFullscreen);
    return () => document.removeEventListener("fullscreenchange", onFullscreen);
  }, []);

  useEffect(() => {
    if (trackRef.current) trackRef.current.track.mode = captionsOn && captionsUrl ? "showing" : "hidden";
  }, [captionsOn, captionsUrl, src]);

  const reportProgress = useCallback((force = false) => {
    const video = videoRef.current;
    if (!video || !Number.isFinite(video.duration)) return;
    const now = Date.now();
    if (!force && now - lastSaveRef.current < 4000) return;
    lastSaveRef.current = now;
    onProgress?.(video.currentTime, video.duration || 0);
  }, [onProgress]);

  const togglePlay = () => {
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) void video.play().catch(() => setError("Your browser blocked playback. Press play again."));
    else video.pause();
  };

  const seekBy = (delta: number) => {
    const video = videoRef.current;
    if (!video) return;
    video.currentTime = Math.max(0, Math.min((video.duration || 0) - 0.2, video.currentTime + delta));
  };

  const onLoadedMetadata = () => {
    const video = videoRef.current;
    if (!video) return;
    setDuration(video.duration || 0);
    if (!resumedRef.current && initialTime > 2 && initialTime < (video.duration || Infinity) - 3) {
      try {
        video.currentTime = initialTime;
        setCurrent(initialTime);
        setResumeNotice(`Resumed from ${formatTime(initialTime)}`);
        window.setTimeout(() => setResumeNotice(""), 4500);
      } catch {
        /* seeking before enough data is buffered — ignore */
      }
    }
    resumedRef.current = true;
  };

  const onEnded = () => {
    setPlaying(false);
    const video = videoRef.current;
    if (video) onProgress?.(video.duration || 0, video.duration || 0);
    if (!completedRef.current) {
      completedRef.current = true;
      onComplete?.();
    }
  };

  const toggleFullscreen = async () => {
    try {
      if (document.fullscreenElement) await document.exitFullscreen();
      else await shellRef.current?.requestFullscreen();
    } catch {
      setError("Full-screen is not available in this browser.");
    }
  };

  const togglePip = async () => {
    const video = videoRef.current;
    if (!video) return;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await video.requestPictureInPicture();
    } catch {
      setError("Picture-in-picture is not available for this video or browser.");
    }
  };

  const pipSupported = typeof document !== "undefined" && Boolean(document.pictureInPictureEnabled);

  return (
    <div
      ref={shellRef}
      className={cn("group overflow-hidden rounded-2xl bg-black text-white shadow-lg shadow-black/20", className)}
      data-aoh-video-player
    >
      <div className="relative aspect-video w-full bg-black">
        <video
          ref={videoRef}
          key={src}
          src={src}
          poster={poster}
          playsInline
          preload="metadata"
          className="h-full w-full object-contain"
          aria-label={title}
          onClick={togglePlay}
          onDoubleClick={() => void toggleFullscreen()}
          onLoadedMetadata={onLoadedMetadata}
          onDurationChange={(e) => setDuration(e.currentTarget.duration || 0)}
          onTimeUpdate={(e) => {
            setCurrent(e.currentTarget.currentTime);
            reportProgress();
          }}
          onPlay={() => setPlaying(true)}
          onPause={() => { setPlaying(false); reportProgress(true); }}
          onWaiting={() => setWaiting(true)}
          onPlaying={() => { setWaiting(false); setError(""); }}
          onCanPlay={() => setWaiting(false)}
          onEnded={onEnded}
          onError={() => setError("This video could not be loaded. Check the file format (MP4 or WebM) and try again.")}
        >
          {captionsUrl && (
            <track ref={trackRef} kind="captions" src={captionsUrl} srcLang="en" label="Captions" default />
          )}
        </video>

        {!playing && !error && (
          <button
            type="button"
            onClick={togglePlay}
            aria-label={`Play ${title}`}
            className="absolute inset-0 m-auto flex h-16 w-16 items-center justify-center rounded-full bg-emerald-700/90 text-white shadow-xl transition hover:scale-105 hover:bg-emerald-600 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-amber-300"
          >
            <Play className="ml-1 h-7 w-7" fill="currentColor" />
          </button>
        )}

        {waiting && <div className="pointer-events-none absolute inset-0 flex items-center justify-center"><span className="h-9 w-9 animate-spin rounded-full border-2 border-white/30 border-t-white" aria-label="Buffering" /></div>}

        {resumeNotice && (
          <div className="pointer-events-none absolute left-3 top-3 rounded-full bg-black/75 px-3 py-1 text-xs font-semibold text-amber-200 backdrop-blur">
            {resumeNotice}
          </div>
        )}
        {error && (
          <div role="alert" className="absolute inset-x-3 bottom-16 rounded-xl bg-rose-950/90 p-3 text-xs text-rose-100">
            {error}
          </div>
        )}
      </div>

      <div className="space-y-2 bg-gradient-to-b from-slate-950 to-black px-3 pb-3 pt-2 sm:px-4">
        <div className="flex items-center gap-2">
          <span className="w-10 shrink-0 text-right font-mono text-[11px] tabular-nums text-white/80 sm:w-12 sm:text-xs">{formatTime(current)}</span>
          <input
            type="range"
            min={0}
            max={duration || 0}
            step={0.1}
            value={Math.min(current, duration || 0)}
            onChange={(e) => {
              const next = Number(e.target.value);
              if (videoRef.current) videoRef.current.currentTime = next;
              setCurrent(next);
            }}
            aria-label="Video progress"
            className="h-1.5 flex-1 cursor-pointer accent-emerald-500"
          />
          <span className="w-10 shrink-0 font-mono text-[11px] tabular-nums text-white/60 sm:w-12 sm:text-xs">{formatTime(duration)}</span>
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <button type="button" onClick={togglePlay} aria-label={playing ? "Pause video" : "Play video"} className="rounded-lg p-2 text-white transition hover:bg-white/10">
            {playing ? <Pause className="h-5 w-5" /> : <Play className="h-5 w-5" />}
          </button>
          <button type="button" onClick={() => seekBy(-10)} aria-label="Rewind 10 seconds" className="rounded-lg p-2 text-white/80 transition hover:bg-white/10 hover:text-white">
            <RotateCcw className="h-4 w-4" />
          </button>
          <button type="button" onClick={() => seekBy(10)} aria-label="Forward 10 seconds" className="rounded-lg p-2 text-white/80 transition hover:bg-white/10 hover:text-white">
            <RotateCcw className="h-4 w-4 rotate-180" />
          </button>
          <button
            type="button"
            onClick={() => { const v = videoRef.current; if (!v) return; v.muted = !v.muted; setMuted(v.muted); }}
            aria-label={muted ? "Unmute" : "Mute"}
            className="rounded-lg p-2 text-white/80 transition hover:bg-white/10 hover:text-white"
          >
            {muted || volume === 0 ? <VolumeX className="h-4 w-4" /> : <Volume2 className="h-4 w-4" />}
          </button>
          <input
            type="range"
            min={0}
            max={1}
            step={0.05}
            value={muted ? 0 : volume}
            onChange={(e) => {
              const next = Number(e.target.value);
              setVolume(next);
              setMuted(next === 0);
              if (videoRef.current) { videoRef.current.volume = next; videoRef.current.muted = next === 0; }
            }}
            aria-label="Volume"
            className="hidden h-1 w-20 cursor-pointer accent-emerald-500 sm:block"
          />

          <span className="mx-1 h-5 w-px bg-white/15" aria-hidden="true" />

          <label className="sr-only" htmlFor={`speed-${title.replace(/\W+/g, "-")}`}>Playback speed</label>
          <select
            id={`speed-${title.replace(/\W+/g, "-")}`}
            value={rate}
            onChange={(e) => {
              const next = Number(e.target.value);
              setRate(next);
              if (videoRef.current) videoRef.current.playbackRate = next;
            }}
            className="rounded-lg border border-white/15 bg-white/10 px-2 py-1.5 text-xs font-semibold text-white outline-none hover:bg-white/15"
            aria-label="Playback speed"
          >
            {SPEEDS.map((s) => <option key={s} value={s} className="text-slate-900">{s}x</option>)}
          </select>

          {captionsUrl && (
            <button
              type="button"
              onClick={() => setCaptionsOn((v) => !v)}
              aria-pressed={captionsOn}
              aria-label={captionsOn ? "Hide captions" : "Show captions"}
              className={cn("rounded-lg p-2 transition hover:bg-white/10", captionsOn ? "text-amber-300" : "text-white/70")}
              title={captionsOn ? "Hide captions" : "Show captions"}
            >
              {captionsOn ? <Captions className="h-4 w-4" /> : <CaptionsOff className="h-4 w-4" />}
            </button>
          )}

          <div className="ml-auto flex items-center gap-1">
            {pipSupported && (
              <button type="button" onClick={() => void togglePip()} aria-label="Picture in picture" title="Picture in picture" className="rounded-lg p-2 text-white/80 transition hover:bg-white/10 hover:text-white">
                <PictureInPicture2 className="h-4 w-4" />
              </button>
            )}
            <button type="button" onClick={() => void toggleFullscreen()} aria-label={fullscreen ? "Exit full-screen" : "Full-screen"} title={fullscreen ? "Exit full-screen" : "Full-screen"} className="rounded-lg p-2 text-white/80 transition hover:bg-white/10 hover:text-white">
              {fullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
